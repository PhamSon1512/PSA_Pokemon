---
trigger: always_on
---

# Project-Level Agent Rules

## GITNEXUS INDEX — MANDATORY

**If any GitNexus tool returns a warning that the index is stale or outdated, you MUST:**

1. **STOP** the current task immediately — do not proceed with any code edits.
2. **Run re-indexing** in terminal:
   ```bash
   npx gitnexus analyze
   ```
3. **Wait** for the command to complete successfully.
4. **Re-run** the original GitNexus tool call that triggered the stale warning.
5. **Only then** continue with the task.

> **NEVER skip or ignore a stale index warning.** Proceeding on an outdated index produces incorrect impact analysis and may cause undetected breakages.

## D1 MIGRATIONS & DEPLOY — MANDATORY

- **Remote D1 phải luôn đồng bộ migration với code production.** Mọi lỗi `D1PreparedQuery.queryWithCache` / 500 ngay sau khi deploy thường do thiếu chạy migration trên remote D1 (`cms`).
- Khi thêm migration mới (`migrations/*.sql`), luôn chạy `npm run db:apply:local` để test local và nhắc user / chạy `npm run db:apply:remote` (`wrangler d1 migrations apply cms --remote`) **trước** khi deploy lên production.
- Script `npm run deploy` bắt buộc phải chạy `npm run db:apply:remote` trước `wrangler deploy`.

