# Content Studio · Phase 4 · Bước 4A (viết bản nháp thủ công)

Ngày: 18/12/2026. Phạm vi: chỉ 4A. Dừng sau 4A; chưa làm 4B trở đi.

## Đã làm

- `lib/content-opportunities/draft-rules.ts`: luật thuần. Điều kiện viết (APPROVED + READY, đúng revision, đúng vân tay, đúng phiên bản KB, không còn blocker). Schema đầu ra, kiểm tra ngoài schema, chuyển đoạn văn thành khối CMS qua `sanitizeContent`, danh sách chặn xuất bản do hệ thống xác định.
- `lib/content-opportunities/draft-service.ts`: tạo bản nháp `origin=ai`, `status=draft`, `published_at=null`. Dùng `runStudioAi` (ngân sách, timeout, quyết toán có sẵn). Không đi qua `savePostAction`, nên không làm mới trang, không IndexNow, không email.
- Giới hạn: một bản nháp AI mỗi ngày (giờ Việt Nam), tối đa `weekly_post_target` trong 7 ngày.
- Chống gọi lặp: cùng đề cương + revision + vân tay + phiên bản prompt thì trả bản nháp đã có, không gọi AI.
- Claim do AI soạn luôn ở trạng thái `UNVERIFIED`. `ai_review` lưu `brief_id`, `revision`, `fingerprint`, `kb_version`, `prompt_version`, `prompt_hash`, `model`, `usage_id`, `source_ids`, `blockers`, `publish_blocked`, `requires_human_review`.
- Action `createDraftAction` (cần `seo.manage` và `blog.manage`) và nút "Viết bản nháp" trên trang đề cương, chỉ hiện khi đề cương APPROVED + READY. Nút có hộp xác nhận vì tốn ngân sách.
- Test: `tests/content-opportunities/draft.test.ts` (12 ca). Dùng `fetch` giả, không gọi OpenAI thật.

## Kết quả kiểm thử (trên nhánh này)

| Kiểm tra | Kết quả |
|---|---|
| `tsc --noEmit` | Đạt |
| `test:content-opportunities` | 110/110 |
| `check:content-studio` | 31/31 |
| `check:copy` | 6727 chuỗi |
| `kb-manifest --check` | KB 1.0 khớp 10 tệp |

## Chưa làm (để bước sau)

- Lưu đề xuất riêng khi người dùng đang sửa lúc AI chạy. Hiện chưa có khóa chỉnh sửa, nên chưa xử lý xung đột.
- Viết lại có chủ đích (khác với retry). Hiện chỉ có tái sử dụng bản đã có.
- Chống đua đồng thời: hai yêu cầu cùng lúc có thể tạo hai bản nháp. Chưa kiểm chứng trên Supabase thật; posts không có khóa duy nhất theo operation.
- UPDATE (cập nhật trang cũ): bị chặn, chưa có đề xuất sửa riêng.
- Đánh giá của người duyệt chuyên môn, xem trước, thư viện ảnh, Reviewer AI: thuộc 4B–4D.
- Migration: không thêm migration nào trong 4A. Không chạy migration production.

## Ghi chú về phiên bản

- Bộ Phase 4 nằm ở `docs/content-studio-phase-4/`. KB 1.0 (`docs/seo-knowledge-base/`) không thay đổi.
- Bản C01 chuẩn cho Phase 4 là `03-C01.md`. `07-C01-Editorial.md` là bản biên tập khác, không đưa vào thư mục này.
- Phiên bản prompt viết: `writer-4a-1.0`.

## Phase 4B — Hoàn thiện 4A và kiểm duyệt biên tập

Phạm vi: sửa tồn đọng 4A, xây engine kiểm duyệt (Lớp 1 xác định, Lớp 2 AI có budget), giao diện "Kiểm tra bài viết". Không tự động xuất bản, không Media Library, không tạo ảnh AI, không cron, không migration production.

### Tồn đọng 4A đã xử lý
- Chống trùng đồng thời: mỗi đề cương READY/UPDATE có một khóa `ai_operation_key`. Bản thứ hai cùng khóa bị từ chối ở tầng dữ liệu (`createPost`), local và Supabase.
- Một hàng bài cho một khóa: generate lần đầu tạo hàng; retry và regenerate cập nhật đúng hàng đó, không tạo bản mới. Giới hạn `MAX_DRAFT_ATTEMPTS = 3`.
- Người đã sửa trong lúc AI viết: không ghi đè. Kết quả mới lưu thành đề xuất riêng (`pending_proposal`) để so sánh.
- UPDATE: bản nháp luôn là đề xuất riêng, không ghi đè bài công khai. URL dùng `blogPostPath`, không dùng `/blog/${slug}` cứng.
- Claim do AI soạn lưu ở `UNVERIFIED` (đúng quy định 4A). Trạng thái kiểm chứng được tính lại từ nguồn khi kiểm duyệt.

### Lớp 1 — kiểm tra xác định (không tốn AI)
Luật trong `lib/content-studio/editorial-rules.ts`: bảo đảm tuyệt đối, lẫn lộn Verified/owned factory, MOQ gộp hai phạm vi, đổi đơn vị, dữ liệu riêng tư (email, mã RFQ, số điện thoại), nhóm pháp lý/an toàn thực phẩm (cần chuyên gia), liên kết CTA không thuộc danh sách công khai, dữ liệu thiếu bị coi là 0, thông số bị khái quát hóa, văn bản giống chỉ dẫn gửi cho máy, cụm từ bán lẻ bị cấm.

Nếu Lớp 1 có lỗi BLOCK, AI không được gọi.

### Lớp 2 — AI đánh giá
Chạy qua `runStudioAi` (có budget, kiểm dừng khẩn cấp, ghi nhật ký). Đầu ra đi qua `parseAiReview`: điểm phải là số nguyên 0–2, thiếu hoặc sai kiểu bị từ chối. Trường trạng thái claim và `decision` do AI trả về bị bỏ qua. AI không đặt được `HUMAN_VERIFIED` hay `PUBLISHED`.

### Quyết định và điểm
- Năm tiêu chí, mỗi tiêu chí 0–2. Cần tổng từ 9/10 và không có tiêu chí nào 0 mới đạt.
- `decideReview`: có lỗi BLOCK → BLOCK; có lỗi REVISE hoặc điểm chưa đạt → REVISE; còn lại → HUMAN_REVIEW. Điểm cao không ghi đè lỗi chặn.
- Không có trạng thái xuất bản trong engine.

### Cổng đăng bài
`publishGateForSave` (gắn trong `app/blog-actions.ts`): bài thủ công không bị ảnh hưởng. Bài AI chỉ được chuyển sang published khi: vân tay nội dung khớp với lần kiểm duyệt, quyết định là HUMAN_REVIEW, có người duyệt biên tập cho đúng nội dung đó, và (nếu thuộc nhóm chuyên gia) có xác nhận chuyên gia cho đúng nội dung đó. Mọi thay đổi nội dung làm đổi vân tay và vô hiệu hóa duyệt cũ.

### Phân quyền
Mọi action kiểm duyệt đều gọi `guard("blog.manage")` ở máy chủ và lấy người thao tác từ phiên, không từ form. Không có trường nào từ client quyết định trạng thái xuất bản.

### Kiểm thử
- `tests/content-opportunities/editorial-rules.test.ts`: 20 ca (luật thuần, claim, điều kiện xuất bản, đa ngành, chuyển khối CMS).
- `tests/content-opportunities/editorial-service.test.ts`: 12 ca (chạy đồng thời, chống trùng dữ liệu, retry/regenerate, người sửa giữa chừng, UPDATE, dừng khẩn cấp, ngân sách, kiểm duyệt đến duyệt và đăng, claim làm mất duyệt, bài thủ công).
- `tests/content-opportunities/draft.test.ts`: 12 ca 4A, đã cập nhật kỳ vọng claim thành `UNVERIFIED`.
- Tổng: 142/142 trong `npm run test:content-opportunities`.
- `08-Evaluation.json` có 18 ca (không phải 24). Các ca 1–9, 13–15 và 18 có kiểm thử trực tiếp. Ca 10–12, 16, 17 cần lớp dịch vụ (trạng thái đề cương, trùng ý định, vi phạm trạng thái) và được bảo vệ bởi luồng đề cương/bản nháp; chưa có kiểm thử riêng cho từng ca này.

### Demo W320
`docs/content-studio-phase-4/09-W320-demo.md` là bản mô phỏng, không gọi AI thật. Ba bản độc lập: A BLOCK, B REVISE, C HUMAN_REVIEW (điểm AI giả lập). Không xuất bản.

### Chưa làm / cần xác minh
- Hàm RPC `ai_budget_reserve` trên Supabase thật chưa được kiểm chứng. Migration `20270122_content_studio_editorial_review.sql` chưa chạy ở bất kỳ môi trường nào.
- Build: `next build` (Turbopack) thành công với font mock; build thật cần mạng để tải Google Fonts.


## Phase 4B — Bổ sung (lượt hoàn thiện)

Tài liệu đối chiếu đầy đủ: `docs/content-studio-phase-4/10-Phase4B-Audit.md` (trạng thái từng mục) và `11-Test-Traceability.md` (08 và 06).

- **Quyền chuyên môn tách khỏi biên tập.** `blog.expert_review` (admin, reviewer) để xác nhận pháp lý, chứng nhận, an toàn thực phẩm. `blog.publish` (admin, sale, editor) để đăng bài AI. `blog.manage` giữ nguyên. Kiểm tại máy chủ bằng guard hoặc hasPermission.
- **Chỉnh sửa từng đoạn bằng AI.** Sáu thao tác. AI chỉ nhận đoạn đang sửa và tiêu đề. Đề xuất lưu riêng, nội dung không đổi cho đến khi bấm Áp dụng. Số liệu thương mại phải còn. Khẳng định mới được đánh dấu UNVERIFIED. Đề xuất gây lỗi chặn mới bị từ chối. Dùng ngân sách và dừng khẩn cấp của runStudioAi.
- **Gợi ý liên kết nội bộ.** Ứng viên chỉ là bài đã đăng và danh mục đã công khai, URL lấy từ dữ liệu thật. Anchor tiếng Anh phải có sẵn trong đoạn. Tối đa ba gợi ý, một liên kết mỗi đoạn. Chưa có sản phẩm, nhà cung cấp, mùa vụ, xác minh, RFQ làm ứng viên.
- **CTA theo mục đích.** Ba CTA, đều trỏ tới trang có thật (`/compare`, `/rfq`, `/buying-requests`).
- **Migration 20270122 chạy trên PGlite** (PostgreSQL biên dịch WASM). Kiểm unique index, budget RPC, quyền thực thi. Chưa kiểm tranh chấp đồng thời thật và chưa chạy trên staging.
- **Demo W320** (`09-W320-demo.md`): bản A BLOCK, bản B REVISE (chiều sâu 3/4), bản C HUMAN_REVIEW (chiều sâu 5/4). Điểm AI là giả lập.

Phase 4B.1 (lượt này) đã nối `applyDepthCaps` vào pipeline, đã kiểm mã AI Reviewer và quyền server action, cập nhật `12-Progress.md`. Dừng sau 4B.1; chưa làm 4B.2, 4B.3, 4C.

Chưa làm trong lượt này: Related Products, Related Suppliers, Product Comparison block, Request a Quote block trong trình soạn; tri thức theo ngành và thông số động; kiểm trình duyệt (360 px, trang công khai không lộ nháp); Media (4C).

## Trạng thái Phase 4B.2C (cập nhật)

- Code Complete: đạt về mặt triển khai và kiểm thử cục bộ (lớp 1), gồm nhóm 1–5A, 2, 3, A1–A4, nhóm 4 (B1–B9), nhóm 5B (hoàn thiện), nghiệm thu nhóm 6 lớp 1 (14/14).
- Staging Verified: CHƯA. Staging `veximtrade-staging` đang INACTIVE; migration chưa áp dụng.
- Production Ready: CHƯA. Chưa có nghiệm thu trình duyệt, chưa kiểm trên Supabase thật, build đầy đủ chưa đạt trong sandbox.
- Migration theo thứ tự áp dụng: 20270120 (nền Content Studio, đã có production), 20270121 (cơ hội nội dung, đã có production), 20270122 (duyệt biên tập; cần bảng posts), 20270123 (phiên bản và sự kiện tri thức), 20270124 (duyệt nguyên tử), 20270125 (thu hồi quyền hàm RPC), 20270126 (job đề xuất AI và feature knowledge).
- Quy tắc tri thức đã dùng trong đề cương và cổng A/B/C: xem docs/content-studio-knowledge-architecture.md, mục Đề cương.
