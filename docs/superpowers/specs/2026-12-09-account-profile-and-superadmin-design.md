# Hồ sơ tài khoản, vai trò superadmin và trang "Nội dung website"

Ngày: 2026-12-09 · Trạng thái: chờ duyệt

## 1. Ý định

- **Người dùng** tự sửa hồ sơ và đổi mật khẩu ngay trong trang tài khoản. Hiện API chỉ có `GET /auth/me`, chưa có cập nhật hồ sơ hay đổi mật khẩu.
- **Admin (vận hành)** cấu hình được nội dung hiển thị của web mà không phải nhờ dev: ảnh bìa, chữ hero, dải chữ trên cùng, các dòng cam kết, footer, link chat. Admin vẫn giữ toàn bộ nghiệp vụ vận hành hiện có, kể cả cấu hình tỷ lệ thẻ.
- **Superadmin (chủ dự án, là dev)** giữ phần lõi: phân quyền, tài khoản admin, nhật ký, cấu hình kỹ thuật, bật/tắt tính năng. Mục tiêu nói thẳng: admin không được có toàn quyền.

## 2. Mục tiêu / không làm / phản mục tiêu

**Mục tiêu**
1. Trang Hồ sơ gộp chung: thông tin cá nhân và khối đổi mật khẩu trong cùng một trang.
2. Thêm vai trò `superadmin`, chặn ở server các mục chỉ dành cho superadmin.
3. Thêm trang admin "Nội dung website". Trang công khai đọc chữ và ảnh từ cài đặt; ô để trống thì dùng chữ mặc định hiện tại.

**Không làm**
- Không dựng CMS theo khối, không kéo-thả bố cục.
- Không làm đa ngôn ngữ.
- Không đổi luồng nghiệp vụ hiện có: đơn hàng, túi mù, nạp ví, giao thẻ.

**Phản mục tiêu** (vẫn tính là hỏng dù chạy được)
- Admin tự nâng quyền mình, tạo admin khác, sửa phân quyền, hoặc xoá/ẩn nhật ký.
- Chỉ ẩn menu mà server không chặn.
- Người dùng đổi được email hoặc số điện thoại qua API.
- Tỷ lệ công khai lệch khỏi trọng số thật. Hiện tỷ lệ được tính thẳng từ trọng số, phải giữ nguyên.
- Trang công khai bị trống chữ hoặc vỡ ảnh khi admin xoá một trường.

## 3. Ràng buộc từ hệ thống hiện tại

- **Phân quyền:** `app/.server/rbac.ts` có `enforce()`. Vai trò `admin` có quyền wildcard. Ngoài ra có 12 chỗ kiểm tra cứng `role === 'admin'` / `!== 'admin'`, gồm: `guard.ts` (`requireAdmin`), `user.service.ts` (2 chỗ), `Header.tsx` (4 chỗ), `account+/_layout.tsx`, `account+/grading+/$id.tsx`, `orders+/$id.tsx`, `login.tsx` (2 chỗ).
- **Cài đặt:** bảng `settings` dạng khoá–giá trị có `group` và `autoload`, xử lý trong `settings.service.ts` (`getSiteSettings`, `updateSettingsMap`). Các cấu hình kỹ thuật đang là khoá rời: `wallet.topup_*`, `mystery.delivery_*`, `grading.slaDays`, `site.domain`.
- **Upload ảnh:** đã có `ImageUploader` và media service.
- **Chữ viết cứng trong code:** hero ở `(main)+/_index.tsx`, dải chữ trên cùng và tagline ở `Header.tsx`, cột link và các dòng ở `Footer.tsx`.
- **Trang trí Noel:** đang bật tự động theo mùa qua `isChristmasSeason()`.
- **Typecheck:** baseline hiện có 167 lỗi, không được tăng.

## 4. Các phương án đã cân nhắc

**Superadmin**
- **A. Vai trò `superadmin` mới, kèm `isAdminRole()` và `requireSuperadmin()` (đã chọn).** Đi cùng hệ phân quyền có sẵn, kiểm tra quyền chỉ ở một chỗ.
- B. Thêm cờ `is_superadmin` trên tài khoản: ít sửa hơn, nhưng thành hai khái niệm quyền chạy song song, dễ sót.
- C. Chỉ dùng bảng phân quyền và gỡ quyền của admin: loại, vì 12 chỗ kiểm tra cứng sẽ bỏ qua bảng.

**Nội dung website**
- **Mở rộng bảng `settings` với nhóm `content` (đã chọn).**
- Bảng khối nội dung kiểu CMS: loại, vì nặng mà chưa cần.

## 5. Thiết kế

### 5.1 Hồ sơ tài khoản

**API mới**
- `PATCH /api/auth/me`
  - Chỉ nhận `name` (2–80 ký tự), `detailedAddress` (≤ 255, cho phép trống) và `avatar` (URL http(s) hoặc rỗng, ≤ 500).
  - Schema zod dùng `.strict()`: gửi kèm `email`, `phone`, `role`… sẽ bị từ chối 400. Server không bao giờ đọc các trường đó từ body.
- `POST /api/auth/change-password`
  - Nhận `currentPassword`, `newPassword` (dùng lại `passwordField` hiện có), `confirmPassword`.
  - Mật khẩu hiện tại sai trả 400, kèm `field: 'currentPassword'`.
  - Mật khẩu mới trùng mật khẩu cũ trả 400.
  - Rate limit dùng chung bộ đếm với login, khoá theo user id.
  - Đổi thành công thì thu hồi các refresh token khác, chỉ giữ phiên hiện tại.
  - Ghi nhật ký `PASSWORD_CHANGED`.

**Giao diện:** trang `account+/_index.tsx` (Tổng quan) đổi thành Hồ sơ. Một form gồm hai khối:
- **Thông tin:**
  - Ảnh đại diện có upload.
  - Họ tên, địa chỉ.
  - Email và SĐT ở dạng chỉ đọc, kèm dòng ghi "Liên hệ VCA để đổi".
- **Đổi mật khẩu:**
  - Ba ô mật khẩu, có nút ẩn/hiện.
  - Bỏ trống cả ba thì chỉ lưu thông tin.
  - Điền một phần thì báo lỗi ngay tại ô.

Một nút "Lưu thay đổi" gọi các API cần thiết. Lưu xong cập nhật `store.user` để header đổi tên/ảnh ngay. Lỗi hiện ngay tại ô, dữ liệu đã nhập được giữ lại.

### 5.2 Vai trò superadmin

**Dữ liệu và seed**
- Thêm role slug `superadmin` vào bảng `roles`, với quyền wildcard trong RBAC.
- Script `scripts/promote-superadmin.mjs --email <email> [--remote]` đổi role của đúng một tài khoản. Không có giao diện nào để tự nâng lên superadmin.

**Hàm dùng chung** (`app/lib/roles.ts`, dùng được ở cả client lẫn server)
- `isAdminRole(role)`: đúng với `admin` và `superadmin`.
- `isSuperadmin(role)`.
- 12 chỗ kiểm tra cứng đổi sang `isAdminRole`. `requireAdmin` dùng `isAdminRole`.
- Thêm `requireSuperadmin(user)` và `requireSuperadminSession()` trong `guard.ts`.

**Chỉ superadmin** (chặn ở loader/action của trang và ở API)
- `/admin/roles` (Vai trò & phân quyền) cùng toàn bộ `/api/admin/roles*` và `/api/admin/permissions*`.
- Tài khoản admin:
  - Trong `/admin/users`, admin chỉ xem và khoá/mở khoá tài khoản `user`.
  - Tạo user mang vai trò admin/superadmin, đổi vai trò, hay khoá/xoá một admin đều chỉ superadmin làm được.
  - `user.service.ts` kiểm tra quyền của người thao tác. Không ai tự đổi vai trò của chính mình.
- `/admin/audit-logs` và API của nó.
- Trang mới `/admin/system`, gom các cấu hình kỹ thuật đang rải rác:
  - `site.domain`;
  - `wallet.topup_min`, `wallet.topup_max`, `wallet.topup_prefix`;
  - `mystery.delivery_fee`, `mystery.delivery_min_cards`;
  - `grading.slaDays`.
- **Bật/tắt tính năng** (khoá mới, nhóm `feature`):
  - `feature.shop`, `feature.grading`, `feature.mystery_open`;
  - `feature.xmas`: `auto` / `on` / `off`, thay cho việc chỉ dựa vào ngày.
  - Tắt một tính năng thì ẩn menu của nó trên web công khai. Riêng `feature.mystery_open` tắt thì API mở túi trả 403 kèm thông báo tạm ngưng.
- Các trường kỹ thuật trên được chuyển khỏi trang "Cài đặt cửa hàng" của admin.

**Admin giữ nguyên:**
- Đơn hàng, sản phẩm, danh mục, nhãn.
- Túi mù, gồm cả trọng số/tỷ lệ.
- Đơn giao, duyệt nạp, tài khoản nhận tiền VietQR.
- Thẩm định, chứng nhận, bài viết, đánh giá, nổi bật.
- Nội dung website.
- Cài đặt cửa hàng phần không kỹ thuật: tên, slogan, logo, liên hệ, chat.

**Menu admin:** nhóm "Hệ thống" (Vai trò, Nhật ký, Cấu hình hệ thống) chỉ hiện với superadmin. Server vẫn chặn kể cả khi gõ thẳng URL: trả 403, hoặc chuyển về `/admin` kèm toast.

**Thay đổi trọng số túi mù:** đã có `PUT /api/admin/mystery-packs/:id/weights`. Cần đảm bảo mỗi lần đổi đều ghi nhật ký (người đổi, trọng số cũ → mới). Nếu chưa có thì bổ sung. Tỷ lệ công khai vẫn tính trực tiếp từ trọng số.

### 5.3 Trang "Nội dung website" (admin)

**Lưu trữ:** các khoá mới thuộc nhóm `content`, `autoload = true`. Kiểu `SiteSettings` thêm khối `content`, và `DEFAULT_SITE_SETTINGS.content` chứa đúng chữ đang viết cứng trong code. Hàm parse dùng giá trị mặc định khi khoá thiếu hoặc rỗng.

**Các khu vực và trường**
- **Dải trên cùng:** 2 dòng cam kết bên phải. Dòng trái đã có sẵn từ `site.name` và `site.tagline`.
- **Hero trang chủ:**
  - nhãn nhỏ phía trên;
  - tiêu đề phần thường;
  - tiêu đề phần nhấn ánh vàng;
  - đoạn mô tả bên phải;
  - ảnh nền hero (tuỳ chọn; trống thì giữ nền gradient hiện tại).
- **Dải cam kết / trust items:** danh sách tối đa 4 mục, mỗi mục có tiêu đề và mô tả ngắn.
- **Footer:**
  - đoạn giới thiệu;
  - 3 cột link, mỗi cột có tiêu đề và tối đa 6 link (nhãn + đường dẫn nội bộ `/…` hoặc https);
  - dòng bản quyền;
  - dòng miễn trừ trách nhiệm.
- **Ảnh chia sẻ mạng xã hội (og:image)** và mô tả SEO mặc định.
- Liên hệ và link chat Zalo/Messenger vẫn ở "Cài đặt cửa hàng", không chuyển.

**Kiểm tra dữ liệu**
- Giới hạn độ dài từng trường.
- Link chỉ nhận đường dẫn nội bộ bắt đầu bằng `/` hoặc `https://`.
- Chữ hiển thị dạng text thuần, không render HTML, để tránh XSS.

**Giao diện admin**
- Trang `/admin/content` có các tab theo khu vực trên, kèm khung xem trước nhỏ cho hero và footer.
- Mỗi tab có một nút "Lưu thay đổi". Mỗi trường có nút "Khôi phục mặc định".
- Ảnh dùng `ImageUploader`.
- Lưu xong ghi nhật ký `CONTENT_UPDATED`, kèm danh sách khoá đã đổi.

**Trang công khai:** `Header`, `Footer` và `(main)+/_index.tsx` đọc từ `settings.content` (đã có `settings` trong context của layout). Không thêm query mới cho mỗi lần tải trang.

## 5.4 Quyết định sau review (người viết tự chốt, chủ dự án duyệt khi đọc)

1. **Tắt tính năng nghĩa là chặn thật, không chỉ ẩn menu.**
   - `feature.shop` tắt: ẩn menu Cửa hàng; các trang `/products*`, `/cart`, `/checkout` chuyển về trang chủ kèm thông báo; API tạo đơn trả 403.
   - `feature.grading` tắt: ẩn menu; `/grading*` chuyển về trang chủ; API tạo hồ sơ thẩm định trả 403.
   - `feature.mystery_open` tắt: API mở túi trả 403; trang chủ vẫn hiển thị túi, nhưng nút mở báo tạm ngưng.
   - Admin vẫn xem và xử lý được đơn/hồ sơ cũ.
2. **Quyền của admin với tài khoản thường:**
   - Admin vẫn sửa thông tin, khoá/mở khoá, xoá mềm tài khoản `user`, như hiện nay.
   - Mọi thao tác lên tài khoản `admin`/`superadmin`, và mọi lần đổi `role`, chỉ superadmin làm được.
   - Không ai tự đổi role, khoá hay xoá chính mình.
3. **RBAC:**
   - `admin` và `superadmin` giữ quyền wildcard. Trang "Vai trò & phân quyền" chỉ dùng cho các vai trò khác về sau.
   - Hiện DB chỉ có `admin` và `user`, nên `isAdminRole` không khoá nhầm ai.
   - API chỉ dành cho superadmin dùng kiểm tra cứng `requireSuperadmin`, đặt sau `enforce()`.
4. **Hiệu lực khi đổi quyền hoặc đổi mật khẩu:**
   - `requireSuperadmin` và các thao tác nhạy cảm (đổi role, quản lý admin) đọc lại role từ DB, không tin role trong JWT.
   - Khi đổi role hoặc đổi mật khẩu, xoá `users.refreshToken` của người bị ảnh hưởng. Riêng người tự đổi mật khẩu thì được cấp token mới cho phiên hiện tại.
   - Access token cũ hết hạn theo TTL hiện có. Chấp nhận khoảng trễ này, không làm cơ chế token-version.
5. **Rate limit đổi mật khẩu** dùng bucket riêng `auth:pwchange:<userId>`, không chung với login, để tránh việc đổi mật khẩu sai nhiều lần khoá luôn đăng nhập.

## 6. Kiểm thử chấp nhận

1. User sửa tên → header hiển thị tên mới ngay, F5 vẫn còn.
2. Gọi `PATCH /api/auth/me` có `email` → 400, email trong DB không đổi.
3. Đổi mật khẩu với mật khẩu hiện tại sai → lỗi hiện tại ô, form giữ nguyên dữ liệu.
4. Đổi mật khẩu đúng → đăng nhập lại bằng mật khẩu mới được, mật khẩu cũ bị từ chối.
5. Tài khoản admin vào `/admin/roles`, `/admin/audit-logs`, `/admin/system` → bị chặn. Gọi API tương ứng → 403.
6. Admin không đổi được vai trò của ai, không khoá được admin khác. Superadmin làm được, nhưng không tự đổi vai trò của chính mình.
7. Superadmin thấy và dùng được toàn bộ mục admin.
8. Admin sửa tiêu đề hero → trang chủ đổi theo. Xoá trống → hiện lại chữ mặc định.
9. Tắt `feature.mystery_open` → nút mở túi báo tạm ngưng, API trả 403.
10. Admin đổi trọng số một thẻ → tỷ lệ công khai đổi đúng theo, và nhật ký có bản ghi.
11. Typecheck không vượt baseline 167 lỗi.

## 7. Để người làm tự quyết

- Vị trí file con, cách tách component cho trang "Nội dung website".
- Kiểu khung xem trước: thu nhỏ bằng CSS hay mở tab mới.
- Câu chữ của toast và thông báo lỗi, viết bằng tiếng Việt, ngắn.
