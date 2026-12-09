#!/usr/bin/env node
/**
 * Top a wallet up to a target balance for testing, through the ledger (an ADJUSTMENT
 * transaction), so balance == sum of transactions stays true.
 *
 *   npm run grant:balance                         # local: every customer account → 1.000.000.000 ₫
 *   npm run grant:balance -- --email a@b.com      # local: only that account
 *   npm run grant:balance -- --remote --email a@b.com   # production D1: explicit emails only
 *   --amount 500000000                            # other target
 *
 * Idempotent: accounts already at or above the target are left untouched.
 */
import { execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const values = (n) => args.flatMap((a, i) => (a === `--${n}` && args[i + 1] ? [args[i + 1]] : []));

const remote = flag('remote');
const emails = values('email').map((e) => e.trim().toLowerCase()).filter(Boolean);
const target = Number(values('amount')[0] ?? 1_000_000_000);

if (!Number.isInteger(target) || target <= 0 || target > 10_000_000_000) {
  console.error('✖ --amount phải là số nguyên dương ≤ 10 tỷ');
  process.exit(1);
}
if (remote && emails.length === 0) {
  console.error('✖ Với --remote phải chỉ rõ --email (không cộng tiền hàng loạt trên production).');
  process.exit(1);
}
for (const e of emails) {
  if (!/^[^\s@']+@[^\s@']+\.[^\s@']+$/.test(e)) {
    console.error(`✖ Email không hợp lệ: ${e}`);
    process.exit(1);
  }
}

const filter = emails.length
  ? `lower(email) IN (${emails.map((e) => `'${e}'`).join(',')})`
  : `role = 'user'`;
const where = `${filter} AND deleted_at IS NULL AND wallet_balance < ${target}`;
const stamp = Date.now().toString(36);

const sql = `
INSERT INTO wallet_transactions (id, user_id, type, amount, balance_after, status, ref_type, ref_id, description, created_at)
SELECT 'adj_test_' || id || '_${stamp}', id, 'ADJUSTMENT', ${target} - wallet_balance, ${target}, 'APPROVED', 'TEST_BALANCE', NULL,
       'Cộng số dư test lên ${target.toLocaleString('vi-VN')} ₫', unixepoch()
FROM users WHERE ${where};
UPDATE users SET wallet_balance = ${target}, updated_at = unixepoch() WHERE ${where};
SELECT email, wallet_balance FROM users WHERE ${filter} AND deleted_at IS NULL;
`;

const dir = mkdtempSync(join(tmpdir(), 'vca-grant-'));
const file = join(dir, 'grant.sql');
writeFileSync(file, sql);
const out = execSync(`npx wrangler d1 execute DB ${remote ? '--remote' : '--local'} --file="${file}" --json`, {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'],
});
const results = JSON.parse(out);
const rows = results.at(-1)?.results ?? [];
console.log(`✔ ${remote ? 'REMOTE' : 'LOCAL'} — số dư sau khi cộng:`);
for (const r of rows) console.log(`  ${r.email}: ${Number(r.wallet_balance).toLocaleString('vi-VN')} ₫`);
if (!rows.length) console.log('  (không tìm thấy tài khoản phù hợp)');
