import type { DrizzleDb } from '../db';
import type { AuthTokens, SafeUser } from '../types';
import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { users } from '~/models';
import { AuthenticationError, AuthorizationError, ConflictError, NotFoundError, ValidationError } from '../errors';
import { signJwt, verifyJwt } from '../jwt';
import { comparePassword, hashPassword, timingSafeEqual } from '../password';
import { toSafeUser } from './_user-mapper';

// ─── Token TTL constants ──────────────────────────────────────────────────────
const ACCESS_TOKEN_TTL = 60 * 60 * 24; // 24 hours
const REFRESH_TOKEN_TTL = 60 * 60 * 24 * 30; // 30 days

// ─── Dummy hash for timing-safe login ────────────────────────────────────────
// Prevents email enumeration via timing side-channel.
let _dummyHash: string | null = null;
async function getDummyHash(): Promise<string> {
  if (!_dummyHash) _dummyHash = await hashPassword('__dummy_password__');
  return _dummyHash;
}

// ─── Internal helpers (SRP) ───────────────────────────────────────────────────

function buildJwtPayload(user: { id: string; email: string; role: string | null }) {
  return { sub: user.id, email: user.email, role: user.role ?? 'user' };
}

async function issueTokens(payload: { sub: string; email: string; role: string }, jwtSecret: string): Promise<AuthTokens> {
  const [token, refreshToken] = await Promise.all([
    signJwt({ ...payload, type: 'access' }, jwtSecret, ACCESS_TOKEN_TTL),
    signJwt({ ...payload, type: 'refresh' }, jwtSecret, REFRESH_TOKEN_TTL),
  ]);
  return { token, refreshToken };
}

async function persistRefreshToken(db: DrizzleDb, userId: string, refreshToken: string): Promise<void> {
  await db.update(users).set({ refreshToken, updatedAt: new Date() }).where(eq(users.id, userId));
}

/** Fresh access + refresh pair for a user (refresh hash stored), e.g. right after email verification. */
export async function issueSessionFor(
  db: DrizzleDb,
  user: { id: string; email: string; role: string | null },
  jwtSecret: string,
): Promise<AuthTokens> {
  const tokens = await issueTokens(buildJwtPayload(user), jwtSecret);
  await persistRefreshToken(db, user.id, tokens.refreshToken);
  return tokens;
}

// ─── Service functions ───────────────────────────────────────────────────────

/**
 * Verify credentials and issue JWT + refresh token
 */
export async function login(
  db: DrizzleDb,
  jwtSecret: string,
  email: string,
  password: string,
): Promise<AuthTokens & { user: SafeUser }> {
  const [user] = await db
    .select()
    .from(users)
    // Retired (deleted) rows can share the email/phone with the live account: never pick them.
    .where(and(or(eq(users.email, email.toLowerCase().trim()), eq(users.phone, email.trim())), isNull(users.deletedAt)))
    .limit(1);

  // Always run comparePassword regardless of user existence — prevents timing attack.
  const passwordMatch = await comparePassword(password, user?.password ?? (await getDummyHash()));

  if (!user || !passwordMatch) {
    throw new AuthenticationError('Email/số điện thoại hoặc mật khẩu không đúng', 'UNAUTHORIZED');
  }
  if (user.deletedAt || user.status === 'LOCKED') {
    throw new AuthenticationError('Tài khoản đã bị khóa hoặc vô hiệu hóa', 'UNAUTHORIZED');
  }
  // Only after the password matched: a wrong password never reveals whether the account is verified.
  if (!user.emailVerifiedAt) {
    throw new AuthorizationError('Tài khoản chưa xác thực email. Nhập mã 6 số VCA vừa gửi để kích hoạt', 'EMAIL_NOT_VERIFIED', {
      email: user.email,
      name: user.name,
      userId: user.id,
    });
  }

  const tokens = await issueTokens(buildJwtPayload(user), jwtSecret);
  await persistRefreshToken(db, user.id, tokens.refreshToken);

  return { ...tokens, user: toSafeUser(user) };
}

/**
 * Register a new user and return an access token
 */
export async function register(
  db: DrizzleDb,
  jwtSecret: string,
  input: {
    email: string;
    password: string;
    name: string;
    phone: string;
    provinceId?: string | null;
    districtId?: string | null;
    wardId?: string | null;
    detailedAddress?: string | null;
    addressType?: string | null;
  },
  /** When true the account stays inactive until the mailed code is entered (mail must be configured). */
  opts: { requireEmailVerification?: boolean } = {},
): Promise<{ token: string; user: SafeUser }> {
  if (input.password.length < 8) {
    throw new ValidationError('Mật khẩu phải có ít nhất 8 ký tự', 'VALIDATION_FAILED');
  }

  const email = input.email.toLowerCase().trim();
  const phone = input.phone.trim();
  const clashes = await db
    .select({ id: users.id, email: users.email, phone: users.phone, verifiedAt: users.emailVerifiedAt })
    .from(users)
    .where(and(or(eq(users.email, email), eq(users.phone, phone)), isNull(users.deletedAt)));

  // A verified account owns its email/phone. A sign-up never confirmed by code does not: it is
  // retired so the person (or the real owner of the address) can register again.
  for (const c of clashes) {
    if (!c.verifiedAt) continue;
    if (c.email === email) throw new ConflictError('Email này đã được đăng ký', 'CONFLICT');
    if (c.phone === phone) throw new ConflictError('Số điện thoại này đã được đăng ký', 'CONFLICT');
  }
  const stale = clashes.filter((c) => !c.verifiedAt).map((c) => c.id);
  if (stale.length) {
    await db.update(users).set({ deletedAt: new Date(), refreshToken: null }).where(inArray(users.id, stale));
  }

  const hashedPassword = await hashPassword(input.password);
  const [user] = await db
    .insert(users)
    .values({
      email,
      password: hashedPassword,
      name: input.name,
      phone,
      provinceId: input.provinceId ?? null,
      districtId: input.districtId ?? null,
      wardId: input.wardId ?? null,
      detailedAddress: input.detailedAddress ?? null,
      addressType: input.addressType ?? null,
      role: 'user',
      emailVerifiedAt: opts.requireEmailVerification ? null : new Date(),
    })
    .returning();

  const token = await signJwt({ ...buildJwtPayload(user), type: 'access' }, jwtSecret, ACCESS_TOKEN_TTL);

  return { token, user: toSafeUser(user) };
}

/**
 * Rotate access token and refresh token using a valid refresh token
 */
export async function refreshAccessToken(
  db: DrizzleDb,
  jwtSecret: string,
  refreshToken: string,
): Promise<{ token: string; refreshToken: string }> {
  let payload: Awaited<ReturnType<typeof verifyJwt>>;
  try {
    // Enforce refresh-token type — prevents access tokens from being used to rotate
    payload = await verifyJwt(refreshToken, jwtSecret, 'refresh');
  } catch {
    throw new AuthenticationError('Refresh token invalid or expired', 'UNAUTHORIZED');
  }

  const [user] = await db.select().from(users).where(eq(users.id, payload.sub)).limit(1);

  if (!user) throw new AuthenticationError('Invalid refresh token', 'UNAUTHORIZED');

  // Constant-time comparison — prevents timing attacks on the token string
  const enc = new TextEncoder();
  if (!timingSafeEqual(enc.encode(user.refreshToken ?? ''), enc.encode(refreshToken))) {
    throw new AuthenticationError('Invalid refresh token', 'UNAUTHORIZED');
  }

  if (user.deletedAt || user.status === 'LOCKED') {
    throw new AuthenticationError('Tài khoản đã bị khóa hoặc vô hiệu hóa', 'UNAUTHORIZED');
  }

  const tokens = await issueTokens(buildJwtPayload(user), jwtSecret);
  await persistRefreshToken(db, user.id, tokens.refreshToken);

  return tokens;
}

/**
 * Fetch the currently authenticated user's profile
 */
export async function getMe(db: DrizzleDb, userId: string): Promise<SafeUser> {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);

  if (!user || user.deletedAt) throw new NotFoundError('User');

  return toSafeUser(user);
}

// ─── Self-service profile ────────────────────────────────────────────────────

export type MyProfile = {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatar: string | null;
  detailedAddress: string | null;
  role: string | null;
};

function toMyProfile(u: typeof users.$inferSelect): MyProfile {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    avatar: u.avatar ?? null,
    detailedAddress: u.detailedAddress ?? null,
    role: u.role ?? null,
  };
}

async function getActiveUserRow(db: DrizzleDb, userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user || user.deletedAt) throw new NotFoundError('User');
  if (user.status === 'LOCKED') throw new AuthenticationError('Tài khoản đã bị khóa', 'UNAUTHORIZED');
  return user;
}

/**
 * Update the caller's own editable fields. Email, phone and role are never touched here:
 * the input type does not carry them and the route schema is strict.
 */
export async function updateMyProfile(
  db: DrizzleDb,
  userId: string,
  input: { name: string; detailedAddress?: string; avatar?: string },
): Promise<MyProfile> {
  await getActiveUserRow(db, userId);
  const patch: Partial<typeof users.$inferInsert> = { name: input.name.trim(), updatedAt: new Date() };
  if (input.detailedAddress !== undefined) patch.detailedAddress = input.detailedAddress.trim() || null;
  if (input.avatar !== undefined) patch.avatar = input.avatar.trim() || null;
  const [row] = await db.update(users).set(patch).where(eq(users.id, userId)).returning();
  return toMyProfile(row);
}

/**
 * Change the caller's password. Verifies the current one, rejects re-use, then rotates the
 * refresh token so every other session dies; the caller gets a fresh token pair.
 */
export async function changeMyPassword(
  db: DrizzleDb,
  jwtSecret: string,
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<AuthTokens> {
  const user = await getActiveUserRow(db, userId);
  if (!(await comparePassword(currentPassword, user.password))) {
    throw new ValidationError('Mật khẩu hiện tại không đúng', 'VALIDATION_FAILED', { field: 'currentPassword' });
  }
  if (await comparePassword(newPassword, user.password)) {
    throw new ValidationError('Mật khẩu mới phải khác mật khẩu hiện tại', 'VALIDATION_FAILED', { field: 'newPassword' });
  }
  const hashed = await hashPassword(newPassword);
  const tokens = await issueTokens(buildJwtPayload(user), jwtSecret);
  await db
    .update(users)
    .set({ password: hashed, refreshToken: tokens.refreshToken, updatedAt: new Date() })
    .where(eq(users.id, userId));
  return tokens;
}

/** Own profile for the account page (includes phone and avatar, never password/token). */
export async function getMyProfile(db: DrizzleDb, userId: string): Promise<MyProfile> {
  return toMyProfile(await getActiveUserRow(db, userId));
}
