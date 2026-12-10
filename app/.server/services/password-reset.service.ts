import type { DrizzleDb } from '../db';
import { and, eq, isNull } from 'drizzle-orm';
import { passwordResetTokens, users } from '~/models';
import { ValidationError } from '../errors';
import { comparePassword, hashPassword } from '../password';

export const RESET_TTL_MINUTES = 30;
export const RESET_COOLDOWN_SECONDS = 60;

/** 32 random bytes, base64url: unguessable and safe in a URL without escaping. */
export function generateResetToken(): string {
  const buf = new Uint8Array(32);
  crypto.getRandomValues(buf);
  let bin = '';
  for (const b of buf) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function hashResetToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Tokens are exactly what generateResetToken makes; anything else is rejected before touching the DB. */
export function isWellFormedToken(token: unknown): token is string {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{40,64}$/.test(token);
}

type ResetUser = { id: string; email: string; name: string };

/**
 * New reset link for the account behind this email or phone. Returns null when there is no active
 * account (the caller answers the same either way) and `token: null` inside the resend cooldown.
 */
export async function issuePasswordReset(
  db: DrizzleDb,
  identifier: string,
  now = new Date(),
): Promise<{ user: ResetUser; token: string | null; retryAfter: number } | null> {
  const id = identifier.trim();
  const [user] = await db
    .select({ id: users.id, email: users.email, name: users.name, status: users.status })
    .from(users)
    .where(and(eq(id.includes('@') ? users.email : users.phone, id.includes('@') ? id.toLowerCase() : id), isNull(users.deletedAt)))
    .limit(1);
  if (!user || user.status === 'LOCKED') return null;

  const [existing] = await db
    .select({ sentAt: passwordResetTokens.sentAt })
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.userId, user.id))
    .limit(1);
  const who = { id: user.id, email: user.email, name: user.name };
  if (existing) {
    const elapsed = Math.floor((now.getTime() - existing.sentAt.getTime()) / 1000);
    if (elapsed < RESET_COOLDOWN_SECONDS) return { user: who, token: null, retryAfter: RESET_COOLDOWN_SECONDS - elapsed };
  }

  const token = generateResetToken();
  const row = {
    tokenHash: await hashResetToken(token),
    expiresAt: new Date(now.getTime() + RESET_TTL_MINUTES * 60_000),
    sentAt: now,
  };
  await db
    .insert(passwordResetTokens)
    .values({ userId: user.id, ...row })
    .onConflictDoUpdate({ target: passwordResetTokens.userId, set: row });
  return { user: who, token, retryAfter: RESET_COOLDOWN_SECONDS };
}

const EXPIRED = 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn';

async function findLiveToken(db: DrizzleDb, token: string, now: Date) {
  if (!isWellFormedToken(token)) return null;
  const [row] = await db
    .select({
      userId: passwordResetTokens.userId,
      expiresAt: passwordResetTokens.expiresAt,
      email: users.email,
      password: users.password,
      status: users.status,
      deletedAt: users.deletedAt,
    })
    .from(passwordResetTokens)
    .innerJoin(users, eq(users.id, passwordResetTokens.userId))
    .where(eq(passwordResetTokens.tokenHash, await hashResetToken(token)))
    .limit(1);
  if (!row || row.expiresAt.getTime() <= now.getTime() || row.deletedAt || row.status === 'LOCKED') return null;
  return row;
}

/** For the reset page: is the link still usable, and for which (masked) email. */
export async function checkResetToken(db: DrizzleDb, token: string, now = new Date()): Promise<{ email: string } | null> {
  const row = await findLiveToken(db, token, now);
  return row ? { email: maskEmail(row.email) } : null;
}

/**
 * Set the new password. The link works once; every session is signed out (refresh token cleared), and
 * the email counts as verified: only its owner could open the link.
 */
export async function resetPasswordWithToken(
  db: DrizzleDb,
  token: string,
  newPassword: string,
  now = new Date(),
): Promise<{ id: string; email: string; name: string }> {
  const row = await findLiveToken(db, token, now);
  if (!row) throw new ValidationError(EXPIRED, 'RESET_TOKEN_INVALID', { field: 'token' });
  if (await comparePassword(newPassword, row.password)) {
    throw new ValidationError('Mật khẩu mới phải khác mật khẩu cũ', 'VALIDATION_FAILED', { field: 'password' });
  }
  const hashed = await hashPassword(newPassword);
  const [updated] = await db.batch([
    db
      .update(users)
      .set({ password: hashed, refreshToken: null, updatedAt: now })
      .where(eq(users.id, row.userId))
      .returning({ id: users.id, email: users.email, name: users.name, verifiedAt: users.emailVerifiedAt }),
    db.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, row.userId)),
  ]);
  const u = updated[0];
  if (!u.verifiedAt) await db.update(users).set({ emailVerifiedAt: now }).where(eq(users.id, u.id));
  return { id: u.id, email: u.email, name: u.name };
}

/** "linh.nguyen@gmail.com" → "li••••••@gmail.com": enough to recognise, not enough to harvest. */
export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return email;
  const keep = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${keep}${'•'.repeat(Math.max(3, Math.min(8, local.length - keep.length)))}@${domain}`;
}
