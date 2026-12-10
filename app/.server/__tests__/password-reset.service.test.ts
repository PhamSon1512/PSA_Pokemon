/// <reference types="@cloudflare/vitest-pool-workers" />
import type { DrizzleDb } from '../db';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { passwordResetTokens, roles, users } from '~/models';
import { comparePassword } from '../password';
import { login, register } from '../services/auth.service';
import {
  checkResetToken,
  issuePasswordReset,
  RESET_COOLDOWN_SECONDS,
  RESET_TTL_MINUTES,
  resetPasswordWithToken,
} from '../services/password-reset.service';
import { execDDL, getDb as getTestDb, PASSWORD_RESET_DDL, ROLES_DDL, USERS_DDL } from './helpers';

// The test helper's Drizzle instance is typed without the app schema; the runtime object is the same.
const getDb = () => getTestDb() as unknown as DrizzleDb;

const JWT_SECRET = 'test-secret-32-chars-minimum-ok!!';
const EMAIL = 'linh@example.com';
const PHONE = '0912345678';

beforeAll(async () => {
  await execDDL(ROLES_DDL, USERS_DDL, PASSWORD_RESET_DDL);
  await getDb().insert(roles).values({ slug: 'user', name: 'User' }).onConflictDoNothing();
});

beforeEach(async () => {
  await getDb().delete(passwordResetTokens);
  await getDb().delete(users);
  await register(getDb(), JWT_SECRET, { email: EMAIL, password: 'OldPass123', name: 'Linh', phone: PHONE });
});

const minutes = (n: number, from = new Date()) => new Date(from.getTime() + n * 60_000);

describe('issuePasswordReset', () => {
  it('finds the account by email (any case) or phone', async () => {
    const byEmail = await issuePasswordReset(getDb(), '  LINH@Example.com ');
    expect(byEmail?.user.email).toBe(EMAIL);
    expect(byEmail?.token).toBeTruthy();
    await getDb().delete(passwordResetTokens);
    const byPhone = await issuePasswordReset(getDb(), PHONE);
    expect(byPhone?.user.email).toBe(EMAIL);
  });

  it('returns null for an unknown address, so the API answers the same either way', async () => {
    expect(await issuePasswordReset(getDb(), 'nobody@example.com')).toBeNull();
  });

  it('waits out the cooldown, then replaces the old link', async () => {
    const t0 = new Date();
    const first = await issuePasswordReset(getDb(), EMAIL, t0);
    const again = await issuePasswordReset(getDb(), EMAIL, new Date(t0.getTime() + 10_000));
    expect(again?.token).toBeNull();
    expect(again?.retryAfter).toBe(RESET_COOLDOWN_SECONDS - 10);

    const later = new Date(t0.getTime() + (RESET_COOLDOWN_SECONDS + 1) * 1000);
    const second = await issuePasswordReset(getDb(), EMAIL, later);
    expect(second?.token).toBeTruthy();
    expect(await checkResetToken(getDb(), first!.token!, later)).toBeNull();
    expect(await checkResetToken(getDb(), second!.token!, later)).toEqual({ email: 'li•••@example.com' });
  });
});

describe('resetPasswordWithToken', () => {
  it('sets the new password, signs every session out and burns the link', async () => {
    const { refreshToken } = await login(getDb(), JWT_SECRET, EMAIL, 'OldPass123');
    expect(refreshToken).toBeTruthy();
    const { token } = (await issuePasswordReset(getDb(), EMAIL))!;

    const user = await resetPasswordWithToken(getDb(), token!, 'NewPass456');
    expect(user.email).toBe(EMAIL);

    const [row] = await getDb().select().from(users);
    expect(await comparePassword('NewPass456', row.password)).toBe(true);
    expect(row.refreshToken).toBeNull();
    await expect(login(getDb(), JWT_SECRET, EMAIL, 'OldPass123')).rejects.toThrow();
    expect((await login(getDb(), JWT_SECRET, EMAIL, 'NewPass456')).user.email).toBe(EMAIL);

    await expect(resetPasswordWithToken(getDb(), token!, 'Another789')).rejects.toMatchObject({ code: 'RESET_TOKEN_INVALID' });
  });

  it('refuses an expired link', async () => {
    const t0 = new Date();
    const { token } = (await issuePasswordReset(getDb(), EMAIL, t0))!;
    const late = minutes(RESET_TTL_MINUTES + 1, t0);
    expect(await checkResetToken(getDb(), token!, late)).toBeNull();
    await expect(resetPasswordWithToken(getDb(), token!, 'NewPass456', late)).rejects.toMatchObject({
      code: 'RESET_TOKEN_INVALID',
    });
  });

  it('refuses the current password and a forged token', async () => {
    const { token } = (await issuePasswordReset(getDb(), EMAIL))!;
    await expect(resetPasswordWithToken(getDb(), token!, 'OldPass123')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(resetPasswordWithToken(getDb(), 'A'.repeat(43), 'NewPass456')).rejects.toMatchObject({
      code: 'RESET_TOKEN_INVALID',
    });
  });

  it('counts the email as verified: only its owner could open the link', async () => {
    await getDb().update(users).set({ emailVerifiedAt: null });
    const { token } = (await issuePasswordReset(getDb(), EMAIL))!;
    await resetPasswordWithToken(getDb(), token!, 'NewPass456');
    const [row] = await getDb().select().from(users);
    expect(row.emailVerifiedAt).toBeInstanceOf(Date);
  });

  it('refuses a locked account', async () => {
    const { token } = (await issuePasswordReset(getDb(), EMAIL))!;
    await getDb().update(users).set({ status: 'LOCKED' });
    expect(await checkResetToken(getDb(), token!)).toBeNull();
    expect(await issuePasswordReset(getDb(), EMAIL)).toBeNull();
  });
});
