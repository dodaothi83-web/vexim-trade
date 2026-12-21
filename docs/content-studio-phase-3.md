# Content Studio – Phase 3: Cơ hội nội dung (SEO Intelligence)

Trạng thái: hoàn thành trong mã và kiểm thử cục bộ. **Chưa chạy migration trên production, chưa kiểm thử trên tài khoản OpenAI thật, chưa kiểm thử trình duyệt.** Phase 4 chưa bắt đầu.

## 1. Phạm vi đã làm

| Nhóm | Nội dung | Ghi chú |
|---|---|---|
| Tri thức | 10 file `docs/seo-knowledge-base/` là KB 1.0; `VERSION.json` ghi version và băm từng file | `npx tsx scripts/kb-manifest.ts --check` xác minh băm; không tự sửa nội dung nghiệp vụ |
| Phân loại | Mục đích tìm kiếm (6 nhãn), chấm ưu tiên 4 tiêu chí × 0–2 | Thiếu bằng chứng then chốt thì ghi đè mức ưu tiên; không bịa số liệu từ khóa |
| Kiểm kê | KEEP / OPTIMIZE / EXPAND / MERGE / REVIEW | Chỉ đọc; không sửa bài |
| Chống trùng | Theo mục đích (UPDATE / HOLD / RESEARCH) | Trùng rõ thì không gọi AI |
| Nhập CSV | `03-Topics.csv`: xem trước từng dòng, chọn dòng, chống trùng trong tệp và với danh sách hiện có | Kiểm tra lại trên máy chủ khi nhập |
| Nhóm chủ đề | 7 nhóm mở rộng cho mỗi ngành hàng công khai (quy cách, so sánh grade, đóng gói, MOQ, xác thực NCC, thời vụ, thủ tục nhập khẩu) | Chỉ tạo chủ đề ứng viên; không gọi AI |
| Đề cương | 19 trường, validate theo schema 05; trạng thái HOLD / UPDATE / READY | READY không tự duyệt; HOLD không duyệt khi còn việc chặn; UPDATE cần URL công khai đã xác thực |
| Duyệt và sửa | Duyệt, chỉnh H1/heading/truy vấn, từ chối, nghiên cứu lại, lịch sử phiên bản | Sửa bằng chứng quan trọng làm mất hiệu lực phê duyệt |
| AI nghiên cứu | Chỉ khi bấm "Tạo đề cương" cho chủ đề đã duyệt | Đi qua `runStudioAi`: dừng khẩn cấp, ngân sách, giữ chỗ, chống gọi trùng |
| Analytics | Hợp đồng sự kiện (5 sự kiện), chống trùng, consent, không thông tin cá nhân | Chỉ sẵn sàng; chưa có endpoint ghi sự kiện |
| Kiểm kê ảnh | Kiểm kê sản phẩm có ảnh cho người mua (chỉ đọc) | Không sinh ảnh; dùng lại `productReadiness` |

Không làm trong Phase 3: Keyword Manager, AI viết bài, AI ảnh, cron, tự đăng, deploy, migration production, gọi API trả phí trong test.

## 2. Giao diện

- Điều hướng nhóm "Quản lý nội dung": Tổng quan · Bài viết · **Cơ hội nội dung** · Cài đặt nội dung. Thư viện hình ảnh để Phase 4.
- Trang `/crm/content-studio/opportunities`: nút chính "Tìm cơ hội nội dung", nút phụ "Thêm chủ đề", ba tab "Cơ hội mới / Đề cương / Nội dung cần cập nhật".
- Trang `/crm/content-studio/opportunities/import`: nhập CSV có xem trước.
- Trang `/crm/content-studio/opportunities/briefs/[id]`: 8 mục (tóm tắt, tiêu đề, dàn ý, nguồn, khẳng định, liên kết và CTA, việc cần làm, lịch sử). Nút "Duyệt đề cương", "Chỉnh sửa", "Nghiên cứu lại".
- Thông tin kỹ thuật (phiên bản bộ tri thức, hướng dẫn, mô hình) chỉ nằm trong "Chi tiết kỹ thuật (quản trị viên)".

**Trạng thái kiểm thử giao diện:** chỉ kiểm tra tĩnh (tsc, check:copy, check:content-studio). Chưa kiểm thử trên trình duyệt; chưa có ảnh chụp.

## 3. Tích hợp Knowledge Base

- KB 1.0, 10 file. Mỗi đề cương lưu: KB version, băm KB, phiên bản prompt (`co-1`), băm prompt, mô hình, phiên bản bảng giá.
- Không đưa toàn bộ KB vào request: `selectKnowledge` chỉ lấy đoạn liên quan theo ngành hàng và mục đích.
- Dữ liệu ví dụ trong KB không được dùng làm dữ liệu thật.
- Nguồn có ngày: ngày truy xuất, ngày nguồn cập nhật, ngày hiệu lực, ngày cần kiểm tra lại, ngày hết hiệu lực. Nguồn đến hạn kiểm tra lại không đồng nghĩa sai; nguồn hết hạn là chặn.
- AI không là nguồn bằng chứng. Nội dung từ web là dữ liệu không tin cậy. Giá chào NCC không là giá thị trường. Xác thực NCC không là đảm bảo chất lượng. Pháp lý, chứng nhận, an toàn thực phẩm cần chuyên gia duyệt.

## 4. Migration (theo thứ tự)

1. `supabase/migrations/20270120_content_studio_foundation.sql` (Phase 2) – chưa chạy production.
2. `supabase/migrations/20270121_content_opportunities.sql` (Phase 3) – thêm `seo_agent_settings.ai_model` (mặc định `gpt-6-luna`) và bốn bảng `seo_topics`, `seo_briefs`, `seo_brief_revisions`, `seo_jobs` với RLS bật, không có chính sách công khai, thu quyền anon/authenticated.

**Đã kiểm chứng trên PostgreSQL 16 cục bộ** (không phải Supabase; có stub cho bảng `categories`, `posts` và schema `auth`):
- Chạy hai migration thành công; chạy lại 20270121 không lỗi (idempotent).
- Bật RLS cho bốn bảng; không có policy; anon không có quyền.
- Ràng buộc: trùng `source_key` → 23505; trùng `normalized_key` đang hoạt động → 23505; lưu trữ rồi chèn lại được; hai job đang chạy cùng chủ đề → 23505; trùng `idempotency_key` → 23505; hai đề cương đang mở cùng chủ đề → 23505.

**Chưa kiểm chứng:** chạy trên Supabase thật; policy RLS Supabase; hành vi đồng thời của `ai_budget_reserve` dưới tải.

## 5. Chi phí AI và model

- Mặc định `gpt-6-luna` (lib/content-studio/models.ts). Giá Standard: 0.10 USD/1M token đầu vào, 0.01 cached, 0.50 đầu ra. Bảng giá phiên bản `2026-12-18.2`.
- Model chỉ được dùng khi có trong registry đã xác minh. Không fallback sang model đắt hơn. Không hardcode ở nhiều nơi: nguồn duy nhất là `models.ts`.
- Người dùng đổi trong Cài đặt nâng cao, chỉ chọn model đã có giá và tương thích.
- Web search: công cụ `web_search` (không dùng `web_search_preview`), $10/1k lượt cộng token nội dung tìm kiếm theo giá model.
- Giữ chỗ trước mỗi lượt gọi: ước tính có cộng 8000 token nội dung tìm kiếm cho mỗi lượt tối đa. Sau khi gọi, quyết toán bằng token thật, token cached và số lượt web search thật.
- Lỗi 400 không retry và không tính phí. Retry tối đa 2 lần, có timeout.
- Ngân sách mặc định 20 USD/tháng.
- Chống gọi AI trùng (lib/content-opportunities/idempotency.ts): khóa thao tác `research:{chủ đề}:{vân tay}#{n}`. Vân tay băm: chủ đề, revision đề cương, bằng chứng công khai (không gồm ngày kiểm tra), phiên bản và băm KB, phiên bản và băm prompt, model. `n` = số lần đã yêu cầu cùng vân tay.
  - Bấm đúp, tải lại, thử lại mạng: cùng khóa hoặc trong cửa sổ 10 phút → không gọi AI. Khóa unique trong DB chặn yêu cầu đồng thời.
  - Nghiên cứu lại thủ công, dữ liệu không đổi: sau cửa sổ 10 phút được phép (n tăng). Dữ liệu, KB hoặc prompt đổi: được phép ngay.
  - Job đang chạy/chờ quá 15 phút: đánh dấu `interrupted`. Giữ chỗ ngân sách không được giải phóng vì chi phí thực chưa xác định.
  - Không thêm cột hay migration: khóa nằm trên `seo_jobs.idempotency_key` (đã có ràng buộc unique).

**Dự kiến:** một đề cương dùng vài nghìn token đầu vào và vài nghìn token đầu ra cộng vài lượt web search. Con số thật chưa đo được vì chưa gọi API thật.

## 6. Kiểm thử

| Kiểm tra | Kết quả |
|---|---|
| `npx tsc --noEmit` | Đạt |
| `npm run test:content-opportunities` | 98/98 đạt |
| `npm run check:content-studio` | 31/31 đạt |
| `npm run check:copy` | Đạt (6727 chuỗi) |
| Migration trên PostgreSQL 16 cục bộ | Đạt (xem mục 4) |
| `npm run build` | Chưa hoàn tất trong sandbox này: tiến trình bị kill khi tạo bản production (RAM 3.9 GB, không swap; thử Turbopack, webpack với heap 2–3.4 GB, và `NEXT_CPU_COUNT=1`). Cần build trên máy có nhiều RAM hơn hoặc CI trước khi triển khai |

Nhóm test mới trong Phase 3:
- `store.test.ts` (5): chống trùng, khóa lạc quan, job chống trùng, lịch sử phiên bản (DataStore local).
- `service.test.ts` (6): tìm cơ hội không gọi AI, không nghiên cứu chủ đề chưa duyệt, AI trả JSON sai không tạo đề cương (kiểm tra đúng thông báo kiểm tra nội bộ), không duyệt khi thiếu bằng chứng, chỉnh heading sai số bị từ chối, lý do từ chối.
- `idempotency.test.ts` (14): vân tay ổn định, ngày kiểm tra không đổi khóa, dữ liệu/KB/prompt/model đổi khóa; bấm đúp đồng thời chỉ một lần gọi AI; tải lại không gọi AI; lỗi mạng và cửa sổ 10 phút; hết cửa sổ thì thử lại được; job treo trước và sau khi giữ chỗ được phục hồi, giữ chỗ không bị giải phóng; giữ chỗ ngân sách đồng thời; nghiên cứu lại thủ công bấm đúp không tạo bản lưu trữ thừa; dữ liệu đổi cho phép nghiên cứu lại ngay.
- `topic-input.test.ts` (5): kiểm tra form thêm chủ đề.
- `analytics.test.ts` (5): consent, thuộc tính cho phép, chống trùng, generate_lead một lần, kiểm kê ảnh.
- Các bộ Phase 3A (logic 11, brief 13 gồm ca 08 #10–#18, ai-mock 10, kb, freshness, models-pricing) vẫn đạt.

Mock: lớp AI được kiểm thử bằng fetch giả. Không gửi request trả phí trong test.

## 7. Analytics readiness

Sự kiện (`lib/content-opportunities/analytics.ts`):

| Sự kiện | Thuộc tính cho phép | Chống trùng |
|---|---|---|
| `seo_article_view` | `post_slug` | theo ngày |
| `seo_product_click` | `product_id`, `category_slug` | theo ngày |
| `seo_supplier_click` | `supplier_id` | theo ngày |
| `rfq_start` | `category_slug` | theo phiên |
| `generate_lead` | `rfq_id` | một lần cho mỗi RFQ |

Quy tắc: không có consent phân tích thì không ghi; từ chối khóa chứa email, phone, name, message, note, ip, address, token, company, contact; từ chối giá trị ngoài `[A-Za-z0-9_-]`. Chưa có endpoint ghi sự kiện và chưa có bảng lưu.

## 8. Việc còn lại trước khi đưa lên production

1. Người phụ trách chạy migration 20270120 rồi 20270121 trên Supabase, theo đúng thứ tự, sau khi sao lưu.
2. Xác minh quyền tài khoản OpenAI cho `gpt-6-luna` bằng một lệnh nhỏ (ngoài test tự động), đối chiếu tên tham số `web_search`.
3. Kiểm thử trình duyệt các trang mới (desktop, tablet, mobile), và chụp ảnh.
4. Xác minh `ai_budget_reserve` dưới đồng thời.
5. Duyệt nội dung KB với chuyên gia (pháp lý, chứng nhận, an toàn thực phẩm).
