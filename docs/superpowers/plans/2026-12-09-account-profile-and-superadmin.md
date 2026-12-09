# Hồ sơ tài khoản, superadmin và Nội dung website — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Mục tiêu:** người dùng tự sửa hồ sơ và đổi mật khẩu; tách vai trò superadmin khỏi admin; admin sửa được nội dung hiển thị của web.

**Kiến trúc:**
- Role slug mới `superadmin`, kèm helper dùng chung ở `app/lib/roles.ts`. Guard `requireSuperadmin` đọc role từ DB.
- Nội dung và cờ tính năng lưu trong bảng `settings` (nhóm `content` và `feature`), parse về `SiteSettings` với giá trị mặc định.

**Công nghệ:** React Router v7 SSR trên Cloudflare Workers, D1 + Drizzle, Hono zod-openapi, Tailwind v4, vitest (`npm run test:unit`).

**Spec:** `docs/superpowers/specs/2026-12-09-account-profile-and-superadmin-design.md`

## Ràng buộc chung

- Typecheck (`npm run typecheck`) không vượt quá 167 lỗi.
- Toàn bộ chữ trên giao diện viết bằng tiếng Việt, câu ngắn, viết hoa kiểu câu thường. Nút dùng dạng động từ + danh từ.
- `PATCH /api/auth/me` dùng `.strict()`: chỉ nhận `name` (2–80 ký tự), `detailedAddress` (≤ 255) và `avatar` (rỗng hoặc http(s), ≤ 500).
- Link trong nội dung chỉ nhận đường dẫn bắt đầu bằng `/` hoặc `https://`. Chữ hiển thị là text thuần, không render HTML.
- Rate limit đổi mật khẩu dùng khoá `auth:pwchange:<userId>`.
- Không commit trừ khi người dùng yêu cầu.

## Những trường hợp cần soát kỹ khi review

1. Admin gõ thẳng URL hoặc gọi thẳng API của mục chỉ dành cho superadmin. Kỳ vọng: 403, hoặc chuyển về `/admin` (task 2, 3).
2. Admin hoặc superadmin tự đổi role, khoá hay xoá chính mình. Kỳ vọng: bị từ chối (task 3).
3. Admin xoá trống một trường nội dung. Kỳ vọng: web công khai hiện chữ mặc định (task 4).
4. Gửi `email`/`phone` trong body của `PATCH /auth/me`. Kỳ vọng: 400 (task 1).
5. Đổi mật khẩu khi mật khẩu mới trùng mật khẩu cũ, hoặc nhập lại không khớp. Kỳ vọng: 400, có `field` chỉ ra ô sai (task 1).

---

### Task 1: API hồ sơ và đổi mật khẩu, trang Hồ sơ

**Files:**
- Modify: `app/openapi/auth-users.openapi.ts` (thêm `UpdateMeBodySchema`, `ChangePasswordBodySchema`, `updateMeRoute`, `changePasswordRoute`)
- Modify: `app/.server/services/auth.service.ts` (thêm `updateMyProfile`, `changeMyPassword`)
- Modify: `app/.server/api.ts` (đăng ký 2 route, rate limit)
- Modify: `app/routes/(main)+/account+/_index.tsx` (trang Hồ sơ)
- Test: `app/.server/__tests__/profile-schema.test.ts` (thêm vào `vitest.unit.config.ts`)

**Interfaces:**
- Produces:
  - `updateMyProfile(db, userId, {name, detailedAddress?, avatar?}) → AuthUser-like {id,name,email,phone,avatar,role}`
  - `changeMyPassword(db, jwtSecret, userId, current, next) → {token, refreshToken}`; ném `ValidationError` kèm `field`.

- [ ] Test: `UpdateMeBodySchema.safeParse({name:'An', email:'x@y.z'}).success === false`; `{name:'Nguyễn An', detailedAddress:'', avatar:''}` thì thành công; `avatar:'javascript:x'` thì thất bại.
- [ ] Test: `ChangePasswordBodySchema` báo thất bại khi `confirmPassword !== newPassword`, với `path` là `confirmPassword`.
- [ ] Chạy `npm run test:unit`. Kỳ vọng: FAIL.
- [ ] Viết các schema. Viết service:
  - đổi mật khẩu kiểm tra mật khẩu cũ bằng hàm verify password hiện có;
  - từ chối khi mật khẩu mới trùng mật khẩu cũ;
  - hash mật khẩu mới, cấp token mới và lưu refreshToken mới (thay thế các phiên khác);
  - ghi audit `PASSWORD_CHANGED`.
- [ ] Viết các route: `PATCH /auth/me` và `POST /auth/change-password`, đều yêu cầu đăng nhập. Change-password đi qua limiter với khoá `auth:pwchange:<userId>`.
- [ ] Làm trang Hồ sơ theo spec 5.1:
  - một form; avatar dùng `ImageUploader`;
  - email và SĐT ở dạng chỉ đọc;
  - khối mật khẩu bỏ trống cả ba ô thì chỉ lưu phần thông tin;
  - lưu xong cập nhật `store.user`.
- [ ] Chạy `npm run test:unit`, kỳ vọng PASS. Chạy `npm run typecheck`, kỳ vọng ≤ 167 lỗi.

### Task 2: Vai trò superadmin và guard

**Files:**
- Create: `app/lib/roles.ts`
- Modify: `app/.server/guard.ts`, 12 chỗ kiểm tra `role === 'admin'` (liệt kê ở spec §3)
- Create: `scripts/promote-superadmin.mjs` (thêm lệnh `npm run promote:superadmin` vào package.json)
- Test: `app/lib/__tests__/roles.test.ts`

**Interfaces:**
- Produces:
  - `isAdminRole(role?: string|null): boolean`
  - `isSuperadmin(role?: string|null): boolean`
  - `requireSuperadmin(db, user): Promise<void>`: đọc role từ DB, ném lỗi 403.
  - `requireSuperadminSession(request, context)`: dạng giống `requireAdminSession`, cộng thêm kiểm tra superadmin.

- [ ] Test: `isAdminRole('admin')`, `isAdminRole('superadmin')` đều true; `isAdminRole('user')` false; `isSuperadmin('admin')` false.
- [ ] Chạy test, kỳ vọng FAIL. Viết `roles.ts`, chạy lại, kỳ vọng PASS.
- [ ] Đổi 12 chỗ kiểm tra cứng sang `isAdminRole`.
- [ ] Viết `requireSuperadmin` và `requireSuperadminSession`.
- [ ] Viết script promote:
  - đảm bảo role `superadmin` tồn tại trong `roles`, với policy wildcard giống của admin;
  - đổi role đúng một email, xoá refreshToken của tài khoản đó;
  - cờ `--remote` bắt buộc đi kèm `--email`.
- [ ] Chạy `node scripts/promote-superadmin.mjs --email admin@gmail.com` trên local, đăng nhập lại và kiểm tra vẫn vào `/admin` được.

### Task 3: Chặn các mục chỉ dành cho superadmin, trang Cấu hình hệ thống

**Files:**
- Modify:
  - `app/routes/admin+/roles+/_index.tsx`, `audit-logs+/_index.tsx`: loader dùng `requireSuperadminSession`;
  - `app/.server/api.ts`: các route `/api/admin/roles*`, `/api/admin/permissions*`, `/api/admin/audit-logs`, `/api/admin/system*` gọi `requireSuperadmin`.
- Modify: `app/.server/services/user.service.ts` (luật tại spec 5.4 mục 2)
- Modify: `app/routes/admin+/users+/_index.tsx` (ẩn thao tác không được phép)
- Create: `app/routes/admin+/system+/_index.tsx` (cấu hình kỹ thuật + cờ tính năng)
- Modify: `app/routes/admin+/settings/_index.tsx` (bỏ domain và SLA), `app/routes/admin+/_layout.tsx` (nhóm "Hệ thống" chỉ hiện với superadmin)
- Modify: `app/.server/services/settings.service.ts` (thêm `features` vào `SiteSettings`: `{shop:boolean, grading:boolean, mysteryOpen:boolean, xmas:'auto'|'on'|'off'}`, mặc định bật / `auto`)

**Interfaces:**
- Consumes: `requireSuperadmin`, `requireSuperadminSession`, `isSuperadmin` (task 2).
- Produces: `settings.features` cho task 5.

- [ ] Cập nhật `user.service.ts`:
  - khi người thao tác không phải superadmin: mọi thao tác lên tài khoản có role admin/superadmin, và mọi lần đổi `role`, ném 403;
  - không ai thao tác đổi role, khoá hay xoá chính mình.
- [ ] Gắn guard cho các trang và API đã liệt kê. Menu "Hệ thống" ẩn khi không phải superadmin.
- [ ] Trang `/admin/system` gồm hai phần:
  - form cho `site.domain`, `wallet.topup_min/max/prefix`, `mystery.delivery_fee/min_cards`, `grading.slaDays`;
  - khối 4 cờ tính năng.
  Lưu qua `updateSettingsMap` và ghi audit.
- [ ] Kiểm tra trên trình duyệt: đăng nhập tài khoản admin thường (tạo bằng seed hoặc dùng admin chưa promote), vào 3 URL chỉ dành cho superadmin → bị chặn.

### Task 4: Nội dung website (lưu trữ và trang admin)

**Files:**
- Modify: `app/.server/services/settings.service.ts` (khối `content` trong `SiteSettings`, mặc định bằng chữ đang viết cứng, parse dùng mặc định khi rỗng)
- Create: `app/lib/content-validate.ts` (`isSafeLink(href)`, giới hạn độ dài)
- Create: `app/routes/admin+/content+/_index.tsx`, thêm mục vào menu admin
- Test: `app/lib/__tests__/content-validate.test.ts`, `app/.server/__tests__/content-settings.test.ts`

**Interfaces:**
- Produces: `SiteSettings['content']` với các trường:
  - `topbarRight: string[2]`;
  - `heroEyebrow`, `heroTitle`, `heroTitleAccent`, `heroLede`, `heroImageUrl`;
  - `trust: {title, body}[≤4]`;
  - `footerAbout`;
  - `footerColumns: {title, links: {label, href}[≤6]}[3]`;
  - `copyright`, `disclaimer`, `ogImageUrl`, `seoDescription`.
  Mảng được lưu dưới dạng chuỗi JSON trong một khoá.

- [ ] Test:
  - `isSafeLink('/products')` true, `isSafeLink('https://a.vn')` true, `isSafeLink('javascript:alert(1)')` false, `isSafeLink('http://a.vn')` false;
  - parse settings với `content.hero_title = ''` trả về chữ mặc định;
  - JSON hỏng trong `content.footer_columns` cũng trả về mặc định.
- [ ] Chạy test, kỳ vọng FAIL. Viết code, chạy lại, kỳ vọng PASS.
- [ ] Trang `/admin/content`:
  - tab Dải trên cùng / Hero / Cam kết / Footer / SEO;
  - xem trước gọn cho hero;
  - mỗi trường có "Khôi phục mặc định";
  - ảnh dùng `ImageUploader`.
  Server validate link và độ dài trước khi lưu, ghi audit `CONTENT_UPDATED`.

### Task 5: Trang công khai đọc nội dung và cờ tính năng

**Files:**
- Modify: `app/components/layout/Header.tsx`, `Footer.tsx`, `app/routes/(main)+/_index.tsx`, `app/root.tsx` (meta og/description)
- Modify: `app/routes/(main)+/_layout.tsx` (`xmas` theo `features.xmas`: `on`/`off`, hoặc `auto` thì dùng `isChristmasSeason()`)
- Modify: loader các trang `/products*`, `/cart`, `/checkout*`, `/grading*` (cờ tắt thì chuyển về `/`); API tạo đơn, tạo hồ sơ thẩm định, mở túi (cờ tắt thì 403)

**Interfaces:**
- Consumes: `settings.content`, `settings.features`.

- [ ] Thay toàn bộ chữ viết cứng bằng `settings.content.*`. Ảnh hero nếu có thì đặt dưới lớp gradient.
- [ ] Cờ tính năng:
  - ẩn menu tương ứng;
  - chặn loader và API như spec 5.4 mục 1;
  - nút mở túi hiện "Tạm ngưng mở túi" khi `mysteryOpen` tắt.
- [ ] Kiểm tra trên trình duyệt:
  - sửa tiêu đề hero ở `/admin/content` → trang chủ đổi theo; xoá trống → hiện lại mặc định;
  - tắt cửa hàng → menu ẩn, `/products` chuyển về trang chủ.
- [ ] `npm run test:unit` PASS. `npm run typecheck` ≤ 167 lỗi.
