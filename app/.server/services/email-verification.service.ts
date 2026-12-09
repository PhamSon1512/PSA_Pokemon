import type { DrizzleDb } from '../db';
import type { AuthTokens, SafeUser } from '../types';
import { and, eq, isNull } from 'drizzle-orm';
import { emailVerificationCodes, users } from '~/models';
import { ValidationError } from '../errors';
import { timingSafeEqual } from '../password';
import { toSafeUser } from './_user-mapper';
import { issueSessionFor } from './auth.service';

export const CODE_TTL_MINUTES = 10;
export const MAX_CODE_ATTEMPTS = 5;
export const RESEND_COOLDOWN_SECONDS = 60;

/** Uniform 6-digit code (rejection sampling: no modulo bias), leading zeros kept. */
export function generateCode(): string {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return String(buf[0] % 1_000_000).padStart(6, '0');
  }
}

/** Salted with the user id so the same code for two people never hashes alike. */
export async function hashCode(userId: string, code: string): Promise<string> {
  const data = new TextEncoder().encode(`${userId}:${code}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function normalizeCode(raw: string): string {
  return String(raw ?? '').replace(/\D/g, '');
}

type UnverifiedUser = { id: string; email: string; name: string };

/** Active, not yet verified account for this email; null when there is none (callers stay silent about why). */
export async function findUnverifiedUser(db: DrizzleDb, email: string): Promise<UnverifiedUser | null> {
  const [user] = await db
    .select({ id: users.id, email: users.email, name: users.name, verifiedAt: users.emailVerifiedAt, status: users.status })
    .from(users)
    .where(and(eq(users.email, email.toLowerCase().trim()), isNull(users.deletedAt)))
    .limit(1);
  if (!user || user.verifiedAt || user.status === 'LOCKED') return null;
  return { id: user.id, email: user.email, name: user.name };
}

/**
 * New code for this user, replacing any earlier one. Inside the resend cooldown nothing changes and
 * `code` is null: the caller then just reports how long to wait.
 */
export async function issueVerificationCode(
  db: DrizzleDb,
  userId: string,
  now = new Date(),
): Promise<{ code: string | null; retryAfter: number }> {
  const [existing] = await db
    .select({ sentAt: emailVerificationCodes.sentAt })
    .from(emailVerificationCodes)
    .where(eq(emailVerificationCodes.userId, userId))
    .limit(1);
  if (existing) {
    const elapsed = Math.floor((now.getTime() - existing.sentAt.getTime()) / 1000);
    if (elapsed < RESEND_COOLDOWN_SECONDS) return { code: null, retryAfter: RESEND_COOLDOWN_SECONDS - elapsed };
  }
  const code = generateCode();
  const row = {
    codeHash: await hashCode(userId, code),
    expiresAt: new Date(now.getTime() + CODE_TTL_MINUTES * 60_000),
    attempts: 0,
    sentAt: now,
  };
  await db
    .insert(emailVerificationCodes)
    .values({ userId, ...row })
    .onConflictDoUpdate({ target: emailVerificationCodes.userId, set: row });
  return { code, retryAfter: RESEND_COOLDOWN_SECONDS };
}

const WRONG = 'Mã xác thực không đúng hoặc đã hết hạn';

/**
 * Check the code; on success mark the email verified and sign the user in (fresh token pair).
 * Five wrong tries burn the code: the user must ask for a new one.
 */
export async function verifyEmailCode(
  db: DrizzleDb,
  jwtSecret: string,
  email: string,
  rawCode: string,
  now = new Date(),
): Promise<AuthTokens & { user: SafeUser }> {
  const code = normalizeCode(rawCode);
  if (code.length !== 6) throw new ValidationError('Mã xác thực gồm 6 chữ số', 'VALIDATION_FAILED', { field: 'code' });

  const user = await findUnverifiedUser(db, email);
  if (!user) throw new ValidationError(WRONG, 'VALIDATION_FAILED', { field: 'code' });

  const [row] = await db.select().from(emailVerificationCodes).where(eq(emailVerificationCodes.userId, user.id)).limit(1);
  if (!row || row.expiresAt.getTime() <= now.getTime()) {
    throw new ValidationError('Mã đã hết hạn. Bấm "Gửi lại mã" để nhận mã mới', 'VALIDATION_FAILED', { field: 'code' });
  }
  if (row.attempts >= MAX_CODE_ATTEMPTS) {
    throw new ValidationError('Bạn đã nhập sai quá nhiều lần. Bấm "Gửi lại mã" để nhận mã mới', 'VALIDATION_FAILED', {
      field: 'code',
    });
  }

  const enc = new TextEncoder();
  if (!timingSafeEqual(enc.encode(await hashCode(user.id, code)), enc.encode(row.codeHash))) {
    const attempts = row.attempts + 1;
    await db.update(emailVerificationCodes).set({ attempts }).where(eq(emailVerificationCodes.userId, user.id));
    const left = MAX_CODE_ATTEMPTS - attempts;
    throw new ValidationError(
      left > 0 ? `Mã không đúng. Bạn còn ${left} lần thử` : 'Mã không đúng. Bấm "Gửi lại mã" để nhận mã mới',
      'VALIDATION_FAILED',
      { field: 'code' },
    );
  }

  const [verified] = await db.batch([
    db.update(users).set({ emailVerifiedAt: now, updatedAt: now }).where(eq(users.id, user.id)).returning(),
    db.delete(emailVerificationCodes).where(eq(emailVerificationCodes.userId, user.id)),
  ]);
  const tokens = await issueSessionFor(db, verified[0], jwtSecret);
  return { ...tokens, user: toSafeUser(verified[0]) };
}
