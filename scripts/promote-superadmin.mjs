#!/usr/bin/env node
/**
 * Promote exactly one account to `superadmin` (the developer role).
 *
 *   npm run promote:superadmin -- --email dev@vca.vn             # local D1
 *   npm run promote:superadmin -- --remote --email dev@vca.vn    # production D1
 *   --demote   → set that account back to `admin`
 *
 * Ensures the `superadmin` role exists (inherits `admin`, plus its own ["*","*"] grant),
 * then changes the role and clears the refresh token so the account must sign in again.
 * There is deliberately no UI path that creates a superadmin.
 */
import { execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const value = (n) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const remote = flag('remote');
const demote = flag('demote');
const email = (value('email') ?? '').trim().toLowerCase();

if (!email) {
  console.error('✖ Phải chỉ rõ --email (chỉ nâng quyền đúng một tài khoản).');
  process.exit(1);
}
if (!/^[^\s@']+@[^\s@']+\.[^\s@']+$/.test(email)) {
  console.error(`✖ Email không hợp lệ: ${email}`);
  process.exit(1);
}

const newRole = demote ? 'admin' : 'superadmin';
const sql = `
INSERT OR IGNORE INTO roles (slug, name, description, parent_slug, created_at)
VALUES ('superadmin', 'Superadmin', 'Developer — system config, roles, audit logs, admin accounts', 'admin', unixepoch());
INSERT OR IGNORE INTO role_permissions (role_slug, permission_id, created_at)
SELECT 'superadmin', id, unixepoch() FROM permissions WHERE resource = '*' AND action = '*' LIMIT 1;
UPDATE users SET role = '${newRole}', refresh_token = NULL, updated_at = unixepoch()
WHERE lower(email) = '${email}' AND deleted_at IS NULL;
`;

const dir = mkdtempSync(join(tmpdir(), 'vca-promote-'));
const file = join(dir, 'promote.sql');
writeFileSync(file, sql);
const target = remote ? '--remote' : '--local';
execSync(`npx wrangler d1 execute DB ${target} --file="${file}" --yes`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
// Remote --file runs as an import and returns no SELECT rows, so read the result with a separate command.
const out = execSync(
  `npx wrangler d1 execute DB ${target} --json --command "SELECT email, role FROM users WHERE lower(email) = '${email}' AND deleted_at IS NULL"`,
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
);
const rows = JSON.parse(out.slice(out.indexOf('['))).at(-1)?.results ?? [];
if (!rows.length) {
  console.error(`✖ Không tìm thấy tài khoản đang hoạt động với email ${email}`);
  process.exit(1);
}
console.log(`✔ ${remote ? 'REMOTE' : 'LOCAL'} — ${rows[0].email}: ${rows[0].role}. Tài khoản cần đăng nhập lại.`);
