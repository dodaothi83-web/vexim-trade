# Bảo vệ đăng ký và đăng nhập

Tài liệu này mô tả kiểm soát trong mã. Cấu hình Production vẫn phải được kiểm tra trên Vercel, Cloudflare, Upstash và Supabase trước khi mở luồng thật.

## Phạm vi áp dụng

| Luồng | Kiểm soát |
| --- | --- |
| Đăng nhập email và mật khẩu | Challenge chống bot tự chủ (proof-of-work) phía server, giới hạn theo IP và theo cặp IP + email, giới hạn độ dài đầu vào, phản hồi không kèm lỗi hệ thống thô |
| Đăng ký nhà cung cấp bằng email | Challenge chống bot tự chủ phía server, honeypot, giới hạn theo IP và theo cặp IP + email, kiểm tra consent và mật khẩu, phản hồi chung cho email mới hoặc đã tồn tại |
| Thiết lập quản trị viên đầu tiên | Challenge chống bot tự chủ và giới hạn lượt trước khi đọc hoặc tạo tài khoản; điều kiện hệ thống chưa có người dùng vẫn giữ nguyên |
| Đăng ký dịch vụ ở trang chủ | Challenge chống bot tự chủ phía server, honeypot, body limit và giới hạn lượt trước audit log hoặc gửi email |
| Đăng nhập hoặc đăng ký bằng Google | Giới hạn lượt khởi tạo theo IP, PKCE, cookie flow HttpOnly, origin allowlist và email Google đã xác minh |
| Câu hỏi cho nhà cung cấp | Giữ nguyên kiểm soát hiện có; dùng chung hàm xác minh challenge (tín hiệu mềm cho chấm điểm spam) |

Challenge chống bot là proof-of-work tự chủ (`lib/security/challenge.ts`): server phát challenge có chữ ký HMAC theo từng form, trình duyệt tính ngầm ~1 giây rồi submit kèm nonce; server kiểm chứng chữ ký, hạn dùng, kết quả băm và salt đã tiêu. KHÔNG còn phụ thuộc dịch vụ ngoài (Cloudflare) nên không có trạng thái mất kết nối. Token thiếu, sai, hết hạn hoặc dùng lại sẽ không tới bước xác thực mật khẩu hoặc tạo tài khoản. Form tạo challenge mới sau mỗi lần gửi lỗi vì một salt chỉ được tiêu một lần.

## Cửa vào tài khoản

Các trang tài khoản (`/login`, `/register`, `/supplier/register`) dùng chung một khung hai cột
(`components/auth-split-shell.tsx`): cột trái là ảnh thật của đội Vexim trong xưởng
(`/images/hero-scene.jpg`, ảnh có sẵn của site, không tải từ nguồn ngoài) kèm vài dòng mô tả;
cột phải là **form thuần**. Mọi đoạn giải thích dài được đưa ra ngoài form — nội dung quy trình
nằm ở màn chọn loại tài khoản và ở danh sách ghi chú của khung, không nhồi vào biểu mẫu.

`/register` là trang chọn loại tài khoản duy nhất, tách rõ hai loại người dùng ngay từ đầu
(hai thẻ radio + nút Continue, mặc định là Buyer):

| Lựa chọn | Dẫn tới | Ghi chú |
| --- | --- | --- |
| Buyer | `/rfq` (gửi yêu cầu báo giá) | **Chưa có tài khoản người mua.** Trang phải nói thật điều này, không mời tạo tài khoản chưa tồn tại |
| Supplier | `/supplier/register?type=supplier` (biểu mẫu đa ngôn ngữ, mặc định tiếng Anh) | Giữ nguyên hai bước: tài khoản → hồ sơ doanh nghiệp → Vexim duyệt |

**Bước 1 luôn là chọn loại tài khoản.** Vào `/supplier/register` mà thiếu `?type=supplier`
(bookmark cũ, link cũ) sẽ được `redirect("/register")`, nên không ai rơi thẳng vào biểu mẫu đăng
ký bán hàng. Vì vậy mọi lối vào đăng ký (`/login`, `/for-suppliers`, `/supplier/apply`) đều trỏ
về `/register`; riêng luồng Google đăng ký dùng `/supplier/register?type=supplier&oauth=...` để
người dùng quay lại đúng biểu mẫu sau khi lỗi (query ghép bằng `URLSearchParams`, không nối
chuỗi `?`).

Lý do có trang này: header công khai chỉ có "Supplier sign in", nên người mua quốc tế bấm vào
sẽ gặp biểu mẫu đăng ký bán hàng bằng tiếng Việt. Nay `/login` dẫn tiếp tới `/register`, và
người mua được chỉ thẳng về phễu báo giá.

Nguyên tắc không đổi: **gửi yêu cầu báo giá không cần tài khoản**. Không thêm bước đăng nhập
vào phễu RFQ, kể cả khi mở tài khoản người mua ở giai đoạn sau; khi đó bảng riêng
`buyer_accounts` (nối `auth_user_id` với `buyers.id`) sẽ được dùng, **không** thêm vai trò vào
`app_users` vì bảng đó giữ mật khẩu băm và quyền nội bộ.

`scripts/check-register-chooser.mjs` (chạy trong `npm run check:entry`, có trong CI) render thật
cả trang và bộ chọn, rồi chặn: dẫn chéo giữa hai loại, trỏ tới route chưa tồn tại, hứa hẹn tài
khoản người mua, nhồi lại đoạn văn dài vào form đăng ký nhà cung cấp, tải ảnh từ nguồn ngoài, và
việc biến yêu cầu báo giá thành phải đăng nhập.

## Ngôn ngữ của khu vực tài khoản

Các trang tài khoản chạy bằng bộ từ điển (`lib/i18n/auth.ts`, đọc qua `lib/i18n/server.ts`),
mặc định **tiếng Anh**, đổi sang tiếng Việt bằng công tắc EN/VI trong khung hai cột. Ngôn ngữ
lưu ở cookie `vexim_locale`; **URL không đổi** (không có `/en/...`, `/vi/...`) nên link cũ,
email đã gửi và hướng dẫn cho nhà cung cấp vẫn dùng được. Chi tiết và lộ trình: `docs/i18n.md`.

Hai điểm dễ vỡ khi sửa phần này:

- `<html lang>` trong `app/layout.tsx` phải **ưu tiên cookie** cho các đường dẫn thuộc
  `isLocalizedAuthPath()`; nếu không, người chọn tiếng Anh vẫn bị trình đọc màn hình đọc theo
  tiếng Việt.
- Chuỗi mới phải thêm vào **cả hai** ngôn ngữ. Kiểu dữ liệu suy ra từ bản `en` nên thiếu khoá
  là lỗi biên dịch, còn `npm run check:i18n` kiểm thêm: đủ khoá, không lẫn tiếng Việt trong bản
  tiếng Anh, không còn chuỗi viết cứng trong component, không đổi URL.

Thông báo lỗi trả về từ server action (`app/auth-actions.ts`) và API (`/api/supplier-signup`)
vẫn là tiếng Việt ở giai đoạn 1; khi chuyển sang từ điển thì phải trả **mã lỗi** chứ không trả
câu chữ.

## Giới hạn lượt

Các bucket dùng fixed window và chỉ gửi SHA-256 fingerprint tới Redis, không gửi IP hoặc email thô.

| Flow | IP | IP + email |
| --- | --- | --- |
| Login | 30 lượt / 15 phút | 5 lượt / 15 phút |
| Supplier signup | 10 lượt / giờ | 5 lượt / 15 phút |
| Admin setup | 3 lượt / giờ | 3 lượt / 24 giờ |
| Service inquiry | 5 lượt / giờ | 3 lượt / 24 giờ |

Bucket IP của Google và password cùng flow được dùng chung để tránh đổi kênh nhằm vượt giới hạn. Google start không có email nên chỉ dùng bucket IP. Bucket theo email luôn gồm cả IP, nên kẻ tấn công ở mạng khác không thể tự khóa tài khoản của nạn nhân bằng email đã biết.

Mỗi tiến trình có limiter trong RAM. Upstash thêm limiter dùng chung giữa các serverless instance. Code nhận một trong hai cặp biến, không trộn credentials giữa hai cặp:

```env
UPSTASH_REDIS_REST_URL=...
UPSTASH_REDIS_REST_TOKEN=...
```

hoặc:

```env
KV_REST_API_URL=...
KV_REST_API_TOKEN=...
```

Nếu Upstash thiếu cấu hình hoặc lỗi, login và signup vẫn phải qua limiter cục bộ và challenge, đồng thời server ghi cảnh báo. Đây là lựa chọn để không khóa toàn bộ người dùng khi Redis mất kết nối. Trong trạng thái này giới hạn giữa nhiều instance không còn hiệu lực. Câu hỏi cho nhà cung cấp không đổi hành vi: yêu cầu vẫn được đưa vào `needs_review` thay vì gửi trực tiếp.

## Phản hồi và tài khoản

- Supplier signup không còn trả HTTP 409 riêng khi email đã tồn tại. Phản hồi chấp nhận có cùng nội dung cho email mới, email trùng và honeypot. Yêu cầu trùng không tạo tài khoản và không gửi thông báo nhân viên mới.
- API không trả trạng thái gửi thư nội bộ hoặc cấu hình xác nhận email cho browser. Lỗi Supabase, migration và network chỉ nằm trong log server.
- Login không trả `details` chứa lỗi backend cho browser. Lỗi không mong đợi có thông báo chung.
- Khi dùng mật khẩu nội bộ, tài khoản không tồn tại hoặc không có mật khẩu vẫn đi qua scrypt với dummy hash. Trạng thái khóa chỉ được tiết lộ sau khi mật khẩu đúng. Nhà cung cấp vẫn không thể dùng local password fallback.
- Tài khoản nhà cung cấp mới vẫn có `supplier_id=null`. Không thay đổi điều kiện xác nhận email, duyệt hồ sơ, quyền sản phẩm hoặc quyền RFQ.
- Cookie phiên vẫn HttpOnly, SameSite=Lax và Secure theo HTTPS. Không bao giờ dùng `SUPABASE_ANON_KEY` để suy ra khóa ký phiên vì anon key là công khai. Production cần `AUTH_SECRET` riêng, đủ mạnh.

## Cấu hình Production cần kiểm tra

1. Challenge chống bot tự chủ không cần đăng ký dịch vụ nào. Khoá ký mặc định suy từ `AUTH_SECRET` (HKDF riêng); nếu muốn tách khoá, đặt `CHALLENGE_SECRET`. Độ khó điều chỉnh bằng `CHALLENGE_DIFFICULTY` (mặc định 4):

   ```env
   # CHALLENGE_SECRET=...
   # CHALLENGE_DIFFICULTY=4
   ```

2. Không có hostname/domain nào cần khai báo bên ngoài nữa — challenge phát từ chính site (`/api/challenge`), chạy được ở preview/staging/production không cần cấu hình thêm.
3. Kiểm tra một trong hai cặp Upstash REST credentials trên Vercel Production. Không dùng `KV_URL` cho REST client.
4. Đặt `AUTH_SECRET` ngẫu nhiên, tối thiểu 32 byte. Không dùng anon key và không commit secret.
5. Sau deploy, thử đăng ký và đăng nhập hợp lệ, token đã dùng lại, challenge hết hạn và vượt giới hạn. Không gửi mật khẩu thật hoặc secret trong ticket/log/chat.
6. `CHALLENGE_DISABLED=true` chỉ dành cho sự cố khẩn cấp — xoá biến ngay khi hết lý do.

Kiểm tra offline:

```sh
node scripts/check-auth-security.mjs
node scripts/check-form-challenge.mjs
node scripts/check-service-inquiry-security.mjs
node scripts/check-google-oauth.mjs
node scripts/check-supplier-self-registration.mjs
node scripts/check-supplier-question.mjs
node scripts/check-supplier-question-rate-limit.mjs
npm run typecheck
```
