# Thiết lập SLA cron cho RFQ

Vexim Trade không phụ thuộc vào Vercel Cron (giới hạn 1 lần/ngày trên gói Hobby).
Thay vào đó, dùng **[cron-job.org](https://cron-job.org/en/)** (miễn phí, hỗ trợ mỗi phút).

## Bước 1: Sinh secret
```bash
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```
Thêm vào `.env` (và Vercel Environment Variables → Production):
```
CRON_SECRET=<chuỗi vừa sinh>
```

## Bước 2: Tạo job trên cron-job.org
1. Đăng nhập https://console.cron-job.org/
2. **CREATE CRONJOB**:
   - **Title**: `Vexim RFQ SLA`
   - **URL**: `https://www.veximtrade.com/api/cron/rfq-sla`
   - **Method**: `GET`
   - **Schedule (UTC)**: `0 2 * * *` — chạy 09:00 giờ Hà Nội mỗi ngày (phù hợp SLA 24h).
     Nếu bạn muốn cảnh báo chính xác hơn, đặt `0 */4 * * *` (mỗi 4 giờ) — route được thiết kế idempotent, sẽ không gửi trùng email.
   - **Headers** (mục `HTTP headers`):
     ```
     Authorization: Bearer <CRON_SECRET>
     ```
   - Bật **Notify on failure** nếu muốn nhận email khi cron lỗi.
3. Lưu và bật job bằng toggle Enabled.

## Bước 3: Kiểm tra
```bash
curl -i -H "Authorization: Bearer <CRON_SECRET>" https://www.veximtrade.com/api/cron/rfq-sla
```
Response JSON (ví dụ):
```json
{
  "ok": true,
  "provider": "cron-job.org (external)",
  "checked": 12,
  "unassigned": 1,
  "due": 0
}
```

## Idempotency — tại sao không sợ spam
- Route ghi timestamp vào `rfqs.specs.sla_unassigned_alerted_at` sau khi gửi cảnh báo chưa phân công.
- Ghi `rfqs.specs.sla_due_alerted_at` sau khi gửi cảnh báo sắp hết hạn phản hồi.
- Dù cron gọi mỗi giờ hay mỗi phút, mỗi loại cảnh báo trên mỗi RFQ sẽ được gửi đúng 1 lần.
- Không có giới hạn tần suất — bạn có thể tăng tần suất cron bất kỳ lúc nào mà không sợ đôi công việc.

## Chuyển đổi giữa nhà cung cấp
Route này chỉ kiểm tra `Authorization: Bearer <CRON_SECRET>` — có thể gọi từ:
- cron-job.org (khuyến nghị cho Hobby)
- GitHub Actions schedule
- UptimeRobot, healthchecks.io, hay bất kỳ webcron nào
- Vercel Cron (nếu nâng lên Pro): chỉ cần thêm lại `vercel.json` với schedule mong muốn.

## Cron 2: Nhắc hết hạn chứng nhận L1 (đã gộp chung vào `/api/cron/rfq-sla` + có route riêng `/api/cron/certificate-expiry`)
- **Không cần tạo thêm biến môi trường hay cron job mới:** `/api/cron/rfq-sla` đã tự động chạy kèm bước kiểm tra nhắc hết hạn chứng nhận L1 (`60 / 30 / 7 / 1` ngày) trong cùng một lần gọi, dùng chung đúng biến `CRON_SECRET` hiện có.
- Nếu muốn tách lịch gọi riêng, bạn cũng có thể trỏ thêm 1 job vào `GET https://www.veximtrade.com/api/cron/certificate-expiry` với **cùng header `Authorization: Bearer <CRON_SECRET>`** (dùng chung chính mã `CRON_SECRET` đã cài).
- **Idempotent:** mỗi mốc (`d60`, `d30`, `d7`, `d1`) được ghi nhận trong `certificates.expiry_notified` nên dù gọi gộp trong `/api/cron/rfq-sla` hay gọi riêng `/api/cron/certificate-expiry` nhiều lần trong ngày cũng không bao giờ gửi trùng email; khi NCC tải bản mới có `valid_until` mới, các mốc được đặt lại từ đầu.

## Cron 3: Nghiên cứu và cập nhật lịch mùa vụ

Tạo một job chạy mỗi ngày:

- **URL**: `https://www.veximtrade.com/api/cron/harvest-research`
- **Method**: `GET`
- **Header**: `Authorization: Bearer <CRON_SECRET>`
- **Schedule gợi ý**: `30 18 * * *` UTC, tức 01:30 giờ Hà Nội.

Cần `OPENAI_API_KEY` trên môi trường Production. `OPENAI_HARVEST_RESEARCH_MODEL` là tùy chọn, mặc định `gpt-6-luna`. Mỗi lần chạy xử lý một danh mục; có thể đặt `HARVEST_RESEARCH_BATCH_SIZE=2` nếu thời gian chạy và hạn mức API cho phép, tối đa 4.

Cơ chế an toàn:

- Chỉ dùng thông tin mùa thu hoạch có URL nguồn và trích dẫn nguyên văn. Hệ thống tự tải lại nguồn để đối chiếu, kiểm tra tháng, vùng và nhãn vụ chính/vụ phụ.
- Kết quả hợp lệ ghi trực tiếp vào `categories.harvest`, gồm ngày rà soát và danh sách nguồn. Không có bảng đề xuất hoặc bước duyệt thủ công.
- Nguồn không đọc được, trích dẫn không khớp, dữ liệu mâu thuẫn hoặc thiếu bằng chứng thì giữ nguyên lịch cũ.
- Trước khi ghi, hệ thống đọc lại danh mục. Nếu nhân sự vừa sửa trong lúc AI chạy, kết quả tự động bị bỏ qua.
- Mọi lần cập nhật hoặc bỏ qua được ghi vào `audit_log` với action `category.harvest_research_updated` hoặc `category.harvest_research_failed`. Lịch sử này cũng giúp luân phiên danh mục, tránh một danh mục lỗi chặn các danh mục khác.

Kiểm tra thủ công:

```bash
curl -i -H "Authorization: Bearer <CRON_SECRET>" \
  "https://www.veximtrade.com/api/cron/harvest-research?batch=1"
```

Response có `updated`, `unchanged` và chi tiết `results[].code`. `unchanged` không làm mất lịch hiện tại. Nguồn PDF hoặc trang không cho đọc HTML sẽ bị bỏ qua, không được thay bằng kiến thức từ bộ nhớ của model.

## Cron 4: Nhắc nhà cung cấp hoàn thiện hồ sơ xác minh

- **Không cần tạo job mới:** `/api/cron/rfq-sla` đã gọi kèm bước này trong cùng lần chạy, dùng chung `CRON_SECRET`. Response có thêm `supplierReminders`.
- Muốn tách lịch riêng thì trỏ thêm một job vào `GET https://www.veximtrade.com/api/cron/supplier-reminders` với cùng header, gợi ý `0 2 * * *` (09:00 ICT).
- Đây là **thư dịch vụ**, không phải email quảng cáo: chỉ nhắc bước nhà cung cấp đã tự bắt đầu hoặc đã tự yêu cầu kiểm định, không nhắc khi hồ sơ đang chờ Vexim duyệt.
- Chống trùng: mỗi nhà cung cấp tối đa 1 thư/14 ngày, tối đa 6 thư, mỗi lượt tối đa 40 thư; nhật ký ghi vào `email_messages` với `kind = 'supplier_reminder'`.
- **Chạy migration trước khi deploy:** `supabase/migrations/20261101_supplier_progress_reminders.sql` (chỉ mở rộng CHECK kind, không thêm bảng/cột). Chưa chạy thì route trả `ok: false` vì không ghi được nhật ký.
- Kiểm thử offline: `npm run check:email-lifecycle`. Chi tiết chính sách: [email-lifecycle-plan.md](email-lifecycle-plan.md).

## Cron thông báo chat và RFQ (`/api/cron/chat-notify`), bắt buộc cho luồng RFQ
- **URL**: `https://www.veximtrade.com/api/cron/chat-notify`
- **Method**: `GET`, **Schedule**: `*/5 * * * *` (mỗi 5 phút)
- **Headers**: `Authorization: Bearer <CRON_SECRET>` (dùng chung mã đã cài)
- Job này làm các việc độc lập: email báo tin chat, nhắc chat chưa trả lời, email báo báo
  giá và tin nhắn RFQ (`rfq_portal_alerts`), dọn tệp chat, và thử lại việc chuyển RFQ trực
  tiếp vào cổng nhà cung cấp.
- **Nếu không tạo job này:** chỉ email chat còn được gửi nhờ bộ quét dự phòng khi có người
  mở chat. Email báo tin nhắn RFQ sẽ không đi, và RFQ trực tiếp bị lỗi lúc chuyển sẽ
  không bao giờ tới nhà cung cấp.
- Một nhánh lỗi trả `503` nhưng các nhánh khác vẫn chạy. Bật **Notify on failure**.
- Cùng lượt này dọn tệp đính kèm chat (`attachments` trong response): tệp tải lên mà không gửi
  quá 24 giờ, tệp đã gửi quá 6 tháng. Lỗi dọn tệp chỉ ghi log, không làm job trả `503`.

## Theo dõi RFQ trực tiếp (chạy gộp trong `/api/cron/rfq-sla`)
- Không cần job mới. Mỗi lần `/api/cron/rfq-sla` chạy sẽ nhắc nhà cung cấp trước hạn
  phản hồi 24 giờ, chuyển lời mời quá hạn sang `no_response`, báo người mua, và gửi lại
  thư mời đã ghi nhận lỗi. Kết quả nằm ở trường `directFollowUps` của response.
- Lịch `0 2 * * *` làm các mốc này trễ tối đa một ngày. Đặt `0 * * * *` (mỗi giờ) nếu
  muốn sát giờ hơn; chạy dày hơn không gửi trùng thư.

## Cron tự viết bản nháp theo lộ trình (`/api/cron/content-roadmap`)
- **URL**: `https://www.veximtrade.com/api/cron/content-roadmap`
- **Method**: `GET`, **Schedule**: `*/15 * * * *` (mỗi 15 phút)
- **Headers**: `Authorization: Bearer <CRON_SECRET>` (dùng chung mã đã cài)
- Mặc định không làm gì. Chỉ chạy khi bật **Tự viết bản nháp theo lộ trình** trong Cài đặt nội dung, đúng ngày và từ giờ đã chọn (giờ Việt Nam).
- Mỗi lần gọi làm một chặng: lập dàn ý, viết, rồi tự kiểm tra. Một bài xong sau khoảng 45 phút. Vì vậy cần gọi mỗi 15 phút, không gọi một lần mỗi ngày.
- Mỗi ngày trong lịch tối đa một bài, mỗi tuần tối đa bằng mục tiêu tuần. Bài luôn là bản nháp, người duyệt mới đăng được.
- Lỗi lặp lại không tốn tiền vô hạn: tối đa 3 lần lập dàn ý mỗi ngày, 3 lần viết mỗi bài, 2 lần kiểm tra. Ngân sách tháng và Dừng khẩn cấp vẫn áp dụng.
- Cùng lần gọi này, hệ thống dịch lại tối đa 2 hồ sơ nhà cung cấp đang đăng có bản tiếng Anh thiếu, cũ hoặc còn tiếng Việt. Việc này chạy cả khi lộ trình bài viết đang tắt. Hồ sơ dịch lỗi được thử lại sau 24 giờ.
- Response `state`: `off` (chưa bật), `paused`, `stopped`, `not_due` (chưa tới lịch), `due` (đang chạy phía sau). Kết quả từng chặng nằm trong log Vercel, tìm `[content-roadmap]`.
