# Tiến độ Phase 4B (theo mốc)

Trạng thái: [ ] chưa làm · [~] một phần · [x] xong và có test tự động.

Lượt này hoàn thành **4B.1 – Editorial Review Integration**. Không bắt đầu 4B.2, 4B.3 hay 4C.

Mốc:
- **4B.1** Kiểm duyệt biên tập tích hợp đầu-cuối (lượt này).
- **4B.2** Kiến trúc tri thức đa ngành (knowledge resolver). Chưa làm.
- **4B.3** Khối nội dung động và liên kết nội bộ. Chưa làm.

## 4B.1 — Kiểm duyệt biên tập

### 1. Kết nối Depth Engine
- [x] `applyDepthCaps` được gọi trong `runEditorialReview` (`lib/content-studio/editorial-service.ts`), sau khi AI trả điểm và trước `decideReview`.
- [x] Điểm sau khi hạ là điểm dùng để quyết định BLOCK / REVISE / HUMAN_REVIEW. Điểm AI gốc lưu ở `ai_review.editorial.scores_raw`.
- [x] Lỗi `DEPTH_SHALLOW` (REVISE) với giải thích và gợi ý tiếng Việt, kèm tóm tắt chiều sâu lưu ở `ai_review.editorial.depth`.
- [x] Lưu đúng phiên bản bài qua vân tay nội dung; chính sách lưu `editorial-policy-4b-1.1`.
- [x] Xác nhận chuyên gia tính lại quyết định vẫn giữ lỗi chiều sâu (test trong `editorial-service.test.ts`).
- [x] Panel CRM hiển thị mục đích, trạng thái chiều sâu, tiêu chí bị hạ (`editorial-review-panel.tsx`, `editorial-panel-data.ts`).
- [x] Integration test: bài nông bị hạ điểm, quyết định đổi REVISE, điểm AI gốc vẫn lưu.

### 2. Chiều sâu theo mục đích
- [x] Chín tín hiệu là nền, không phải checklist bắt buộc cho mọi bài.
- [x] Mỗi `SearchIntent` của Phase 3 có tập tín hiệu ưu tiên và ngưỡng riêng (không tạo bảng phân loại mới). Ánh xạ: PRODUCT_COMPARISON, PURCHASE_PREPARATION (chuẩn bị mua), IMPORT_GUIDANCE, SUPPLIER_VERIFICATION, SUPPLIER_DISCOVERY, PRODUCT_SPECIFICATION, PRICE_RESEARCH (giá và báo giá), MARKET_RESEARCH (thị trường và mùa vụ).
- [x] Thiếu intent: fallback B2B chung (9 tín hiệu, ngưỡng 5).
- [x] Không dùng số từ; không khuyến khích kéo dài bài; không bao giờ tăng điểm.
- [~] Phát hiện bằng mẫu từ khóa (heuristic). Đây là tín hiệu thô để hạ điểm; không thay thế người duyệt. Các nhóm yêu cầu như "harvest calendar", "limitations", "currency", "delivery terms" được bắt bằng mẫu từ khóa tương ứng, chưa có kiểm chứng ngữ nghĩa.
- [x] Intent lấy từ chủ đề của brief (`intentForPost`).

### 3. Lớp AI Reviewer (đã kiểm mã nguồn)
- [x] Luồng: `reviewDraftAction` (guard `blog.manage`) → `runEditorialReview` → lớp 1 → nếu không có lỗi chặn → `runStudioAi` (feature `review`) → `parseAiReview` (schema nghiêm, điểm nguyên 0–2) → chiều sâu → `decideReview` → `persistReview` + nhật ký kiểm toán.
- [x] Không gọi AI khi lớp 1 có lỗi chặn (test `editorial-service.test.ts`).
- [x] Đường AI thật (không mock `runAi`): giữ chỗ ngân sách, gọi đúng một lần, quyết toán chi phí, ghi nhật ký `review`; hết ngân sách và dừng khẩn cấp đều không gọi API; đầu ra sai cấu trúc bị từ chối (`review-ai-wiring.test.ts`).
- [x] AI không đặt được trạng thái claim SUPPORTED / HUMAN_VERIFIED và không quyết định xuất bản.
- [~] Đầu vào AI gồm tiêu đề, trích đoạn, các đoạn văn và trạng thái khẳng định. **Chưa đưa KB và nội dung nguồn đầy đủ vào prompt kiểm duyệt.** Đây là khoảng trống so với yêu cầu gốc; cần quyết định riêng vì ảnh hưởng chi phí và prompt.
- [ ] Chưa có đánh giá AI thật trên bản W320 (không gọi API trong lượt này).

### 4. Điểm chất lượng
- [x] Năm tiêu chí 0–2, tối đa 10. HUMAN_REVIEW cần ≥ 9/10 và không có tiêu chí 0 (`decideReview`, không đổi).
- [x] Nội dung định nghĩa chung không tự đạt tối đa chiều sâu (hạ tới 1).
- [x] Phân biệt "chưa kiểm tra hình ảnh" (INFO, panel hiển thị) với ảnh lỗi. Không giả lập kết quả ảnh.

### 5. Demo W320 hồi quy
- [x] `09-W320-demo.md` viết lại: bản A BLOCK (engine thật, không gọi AI), bản B REVISE (chiều sâu), bản C HUMAN_REVIEW (engine, AI giả lập).
- [x] Test `w320-demo.test.ts` chạy engine thật trên ba fixture. Không hardcode kết quả.
- [x] Điểm AI trong demo là giả lập (2/2), được ghi rõ ở mọi nơi.
- [x] Bản C đầy đủ (tiếng Anh) nằm trong tài liệu; fixture là nguồn chuẩn.

### 6. Kiểm quyền tại server action
- [x] `action-permissions.test.ts` (11 ca) gọi action thật với phiên giả lập: người chỉ xem, không có phiên, biên tập viên không xác nhận chuyên môn, reviewer và admin xác nhận được, danh tính lấy từ phiên, vai trò không có blog.manage/blog.publish không đăng được, client không đổi trạng thái kiểm duyệt qua payload, duyệt cũ mất hiệu lực khi sửa, admin đăng được khi đủ điều kiện, seo.manage chỉ admin.
- [x] Lưu ý: `editor`, `sale`, `admin` đều có `blog.manage` và `blog.publish`. Theo thiết kế hiện tại, người có cả hai quyền có thể tự duyệt biên tập rồi tự đăng. Chưa tách hai người. **Cần quyết định của người dùng.**

### 7. Cơ sở dữ liệu (PGlite cục bộ)
- [x] Migration 20270120–20270122 chạy và lặp lại an toàn (7 ca PGlite, gồm ca bài thủ công có sẵn trước migration).
- [x] Unique `ai_operation_key`, RPC budget, quyền thực thi, không có ràng buộc đăng bài ở DB (chặn ở ứng dụng).
- [~] Đồng thời: tạo bản nháp và giữ chỗ ngân sách đồng thời được kiểm trên store cục bộ (`Promise.all`). PGlite là một kết nối nên tranh chấp thật chưa được kiểm.
- [ ] Chưa chạy trên staging hoặc Postgres server thật.
- [ ] Chưa kiểm "revision protection" riêng bằng PGlite.

### 8. Giao diện
- [x] Không thêm menu; vẫn năm mục điều hướng Content Studio.
- [x] Kết quả hiển thị trong panel "Kiểm tra bài viết" hiện có, chỉ khi có kết quả.
- [ ] Chưa kiểm trên trình duyệt (360 px, trang công khai không lộ nháp). Sandbox không có trình duyệt.

### 9. Kiểm thử và giao nhận
- [x] `tsc --noEmit` sạch.
- [x] `npm run test:content-opportunities`: 222/222 (trước lượt này 192).
- [x] `npm run check:content-studio`: 31/0.
- [x] `npm run check:copy`: đạt.
- [x] `npm run build`: thành công (cần font mock cục bộ vì sandbox không tải được Google Fonts).
- [~] `scripts/check-permissions.mjs`: 19 lỗi có sẵn từ trước, ngoài phạm vi lượt này, chưa phân loại.

## 4B.2 — Tri thức đa ngành (chưa làm)
- [ ] Phân cấp tri thức L1–L4, kế thừa danh mục cha, thuộc tính và đơn vị động.
- [ ] Fixture độc lập theo ngành (cashew, hồ tiêu, hải sản, nội thất, dệt may, unknown).
- [ ] Fallback không suy diễn khi thiếu tri thức ngành.

## 4B.3 — Khối nội dung động và liên kết nội bộ (chưa làm)
- [ ] Khối Related Products, Related Suppliers, Product Comparison, Request a Quote trong trình soạn (chèn, đổi, xóa, xem trước).
- [ ] Tham chiếu theo id, không lưu cứng giá, MOQ, trạng thái xác minh; kiểm công khai khi render.
- [ ] Liên kết nội bộ sản phẩm, nhà cung cấp, mùa vụ, xác minh, RFQ; nút "Thay liên kết".

## Ràng buộc
Không merge; không deploy production; không chạy migration production; không gọi API trả phí; không xuất bản bài; không Media Library; không ảnh AI; dừng sau 4B.1.

---

# Phase 4B.2 — Hệ tri thức đa ngành (checklist trước khi làm)

Trạng thái ban đầu của lượt này: tất cả mục chưa làm. Đánh dấu [x] chỉ khi có code, migration (nếu cần), test và đã chạy.

## 4B.2A — Lưu trữ tri thức, phân cấp, kế thừa
- [ ] Bảng `category_knowledge_versions` (additive) + `category_knowledge_events`; RLS; chỉ mục; khóa ngoại tới `categories(id)`
- [ ] Hai DataStore (local, Supabase) có cùng phương thức
- [ ] Phân cấp dùng `categories.parent_id` hiện có; không tạo cây thứ hai
- [ ] Gốc, trung gian, lá, danh mục không có sản phẩm, không có tri thức
- [ ] Đổi slug giữ nguyên ID; đổi cha; lưu trữ; khôi phục
- [ ] Cha bị thiếu; vòng lặp; danh mục lưu trữ
- [ ] Chính sách hợp nhất: kế thừa thuật ngữ, nối câu hỏi, tinh chỉnh định nghĩa, loại trừ tùy chọn, cờ xung đột
- [ ] Bảo vệ toàn cục không bị con làm yếu đi
- [ ] Nguồn gốc của từng mục kế thừa (editor thấy được)
- [ ] Không dùng slug trong logic nghiệp vụ mới

## 4B.2B — Thuộc tính động, đơn vị, phiên bản, duyệt
- [ ] Khám phá thuộc tính từ `product_fields` (không đọc `spec_rows` như dữ liệu sản phẩm)
- [ ] Metadata thuộc tính: mã, nhãn, mô tả, kiểu, đơn vị, khả năng so sánh, ưu tiên, yêu cầu nguồn, liên quan người mua, phạm vi, hiển thị, bản địa hóa
- [ ] Đơn vị thương mại có cấu hình; quy đổi chỉ khi cùng chiều và đủ căn cứ
- [ ] Phân biệt: không áp dụng / chưa công bố / chưa biết / bằng 0 / giá trị xác nhận
- [ ] Phiên bản độc lập; vân tay tất định; không đổi vì metadata không liên quan
- [ ] Duyệt theo revision; danh tính người duyệt từ phiên; không nhận từ client
- [ ] Không ghi đè bản đã duyệt; sửa tạo bản nháp mới
- [ ] Yêu cầu chuyên gia cho thông tin pháp lý/chứng nhận/an toàn
- [ ] Kiểm tra hết hạn cho nguồn chuyên gia

## 4B.2C — Giao diện CRM và đề xuất AI
- [ ] Trang "Kiến thức ngành hàng" trong Cài đặt nội dung (không thêm menu)
- [ ] Bảng/cây: tìm kiếm, lọc theo ngành, lọc theo trạng thái, duyệt theo cây cha
- [ ] Hành động theo quyền: Xem, Thiết lập, Hoàn thiện, Chỉnh sửa, Gửi duyệt, Duyệt, Xem lịch sử
- [ ] Biểu mẫu theo 8 mục, tiết lộ dần; không JSON thô
- [ ] "Đề xuất bằng AI": quyền, dừng khẩn cấp, ngân sách, chi phí tối đa, bấm thủ công; lưu bản nháp
- [ ] Không tự duyệt tri thức do AI tạo

## 4B.2D — Tích hợp dịch vụ thật
- [ ] Đề cương (research): đưa tri thức ngành đã duyệt vào chỉ dẫn
- [ ] AI Writer: tri thức hiệu lực trong input, có vân tay
- [ ] AI Reviewer: quy tắc theo danh mục (giả định cấm, thuật ngữ không liên quan) trong lớp 1
- [ ] Chỉnh sửa theo khối: giữ thuật ngữ được bảo vệ
- [ ] Cơ hội nội dung: tín hiệu thiếu tri thức
- [ ] Hợp đồng cho 4B.3 (so sánh) và 4C (ảnh): chỉ hợp đồng, không triển khai
- [ ] Tác động thay đổi: liệt kê đề cương/bản nháp/bài bị ảnh hưởng; không tự gỡ bài

## 4B.2E — Kiểm thử đa ngành và tài liệu
- [ ] Ma trận 7 ngành (cashew, black pepper, seafood, wooden furniture, textiles, industrial packaging, unknown) với fixture cô lập
- [ ] Kịch bản A–T
- [ ] Kiểm tra: furniture không kế thừa harvest; textiles không kế thừa cashew grading; seafood không kế thừa pepper density; industrial packaging dùng đơn vị cấu hình; unknown dùng kiến thức B2B chung và không khẳng định kỹ thuật
- [ ] Demo Kraft Paper Bags (14 bước)
- [ ] Migration trên PGlite (nếu có)
- [ ] Hướng dẫn thêm ngành qua CRM
- [ ] Tài liệu cập nhật: AI_SEO_MASTER_PLAN, content-studio-phase-4, knowledge-architecture, ui-ux, 12-Progress, 11-Test-Traceability

## Ràng buộc
Không merge, không deploy, không migration production, không sửa danh mục production, không xuất bản, không cron, không gọi API trả phí trong test, không làm 4B.3/4C, dừng sau 4B.2.

---

## Trạng thái thực hiện 4B.2 (cập nhật)

Chưa hoàn thành 4B.2. Các mục dưới đây là trạng thái thực tế, không phải dấu hoàn thành.

| Mục | Trạng thái | Ghi chú |
|---|---|---|
| 4B.2A lõi thuần (phân cấp, kế thừa, hợp nhất, resolver) | Đã commit `6f60fc1`, đã test | Thuần, chưa nối DB |
| 4B.2A migration bảng phiên bản | Đã commit `3095dc8`, chưa chạy production | Kiểm trên PGlite với khung tối thiểu: 7/7 ràng buộc |
| 4B.2B thuộc tính, đo lường, băm | Đã test (trong `rules.test.ts`) | |
| 4B.2B vòng đời duyệt | Đã commit `9dd8b3b`, đã test 9/9 | Kiểm quyền server-side |
| 4B.2D tích hợp Content Brief Engine | Đã commit `9e72ca0`, đã test 3/3 | Chỉ dùng bản đã duyệt |
| 4B.2C duyệt nguyên tử (RPC + local) | Đã commit `2ac9898`, đã test | Hàm SQL chạy thật trên PGlite, 5 nhánh |
| 4B.2C tách quyền quản lý tri thức | Đã commit `2ac9898` | seo.manage; sale không có quyền này; duyệt vẫn dùng chung blog.expert_review |
| 4B.2C giao diện CRM, route, đề xuất AI thủ công, trình biên tập | Chưa làm | Cần thiết trước khi nghiệm thu UI |
| 4B.2C theo dõi phiên bản đã dùng trong đề cương; hiển thị "kiến thức được sử dụng" | Chưa làm | |
| Demo Kraft Paper Bags end-to-end (bước 13–14: đánh dấu đề cương bị ảnh hưởng) | Chưa làm | |
| 4B.2D AI Writer, AI Reviewer, Contextual Editing | Chưa làm | |
| 4B.2D nhãn ghi nguồn tri thức trên brief | Chưa làm | |
| 4B.2E ma trận đa ngành đầy đủ, demo Kraft Paper Bags | Chưa làm | |
| check:content-studio (31/31), check:copy, KB manifest (khớp 1.0), build (với font giả lập cục bộ) | Đã chạy, đạt | Build không có font giả lập bị lỗi do sandbox không tới Google Fonts |
| Thay đổi tri thức đánh dấu brief bị ảnh hưởng | Chưa làm | |

Quyết định chờ người dùng từ 4B.1 vẫn chưa được trả lời: (1) prompt kiểm duyệt có đưa KB và nội dung nguồn đầy đủ hay không; (2) có tách quyền xuất bản và quyền duyệt biên tập hay không.

## Phase 4B.2C (Part 2) — tiến độ theo nhóm

Mỗi mục chỉ đánh dấu khi đã tích hợp và kiểm thử. Trạng thái trình duyệt được ghi riêng.

- [x] Nhóm 1 — Giao diện danh sách, chi tiết, trình biên tập, duyệt, lưu trữ (`25530d8`). Test: lớp xem 12/12, content-opportunities 302/302.
- [x] Nhóm 5A — Kiểm thử quyền và server action trực tiếp (`50c6cd8`). Logic tách sang `handlers.ts`, test không qua giao diện. `server-actions.test.ts` 20/20 (chưa đăng nhập, sale, editor, viewer, reviewer, admin tự duyệt, thu hồi quyền, ID không khớp, revision cũ, payload lỗi, sửa bản APPROVED, băm lỗi, khôi phục, ghi đúng một lần). Migration bổ sung `20270125` thu hồi EXECUTE của `anon`/`authenticated` với hàm duyệt; `rpc-grants` 1/1 trên PGlite. Chỉ `service_role` được gọi.
- [x] Nhóm 2 — Trình biên tập kiến thức động đa ngành (`8e54a7a`). Form theo nhóm thu gọn; thông số có sẵn đọc từ `product_fields` (chỉ đọc); thông số bổ sung, nguồn có tình trạng xác minh, kinh nghiệm thương mại nhập bằng hàng (không JSON); khôi phục phiên bản thành bản nháp; so sánh thay đổi bằng số đếm. `form-rows` 5/5. Chưa kiểm trên trình duyệt thật.
- [x] Nhóm 3 — Kinh nghiệm thương mại và quyền sử dụng công khai/nội bộ/chưa phân loại (`1d1ba04`). Bộ lọc allowlist `selectAiExperiences` gắn vào `researchBrief`. `ai-filter` 8/8. Integration 4/4 kiểm request gửi đi thật: mục đủ điều kiện có mặt; mục nội bộ, chưa phân loại, chưa xác nhận, mẫu, nháp, nội bộ của cha, bằng chứng và người xác nhận đều vắng mặt. `multi-industry-acceptance` 4/4 (hai ngành fixture mới).
- [x] A1 — Kiểm kê quyền dữ liệu và bộ lọc AI theo allowlist (commit nhóm 1 của lượt này). Quyền sử dụng theo nhóm (`section_usage`), chiếu payload trước resolver, danh mục công khai nhất quán (`isCategoryPublicForAi`), kinh nghiệm chỉ lấy khi nhóm `experiences` công khai, giữ người xác nhận khi lưu. Kiểm kê trong `docs/content-studio-knowledge-architecture.md`. `field-visibility` 15/15, `outgoing-request` 3/3, `ai-filter` 9/9. Chưa làm: render thêm các nhóm vào prompt (chuyển sang B4).
- [x] A2 — Lối vào "Kiến thức chờ duyệt" cho người có `blog.expert_review`. Mục nằm trong nhóm "Quản lý nội dung" của sidebar, chỉ hiện với người duyệt; trang `/crm/content-studio/knowledge-review` có số chờ duyệt thật, lọc ngành (mã lạ bị bỏ), lịch sử quyết định gần đây kèm lý do từ chối. Duyệt/từ chối thực hiện ở trang chi tiết ngành qua server action có kiểm quyền. Không cấp quyền mới; không mở Cài đặt; không lộ bản nháp. Ngành đã lưu trữ bị loại khỏi hàng đợi. `review-access` 7/7 (chỉ kiểm bằng handler và store thật, chưa kiểm trên trình duyệt).
- [x] A3 — Thông số động gắn với product_field (liên kết bằng khóa ổn định; đổi tên giữ liên kết; trường đã mất giữ kiến thức và có cảnh báo; trường NCC thêm không liên kết; không ghi catalog). Form có liên kết, ý nghĩa, tác động, cách đánh giá, rủi ro, câu hỏi NCC, phạm vi trong phần mở rộng. `spec-links` 7/7. Chưa làm: kiểm đơn vị (catalog không có đơn vị); kế thừa thông số giữa cha-con chưa có kiểm thử riêng trên giao diện.
- [x] A4 — Kiểm thử đa ngành bằng hành vi, 8 ngành fixture độc lập (Cashew Kernels, Black Pepper, Kraft Paper Bags, Cotton T-shirts, Wooden Furniture, Ceramic Tiles, Industrial Fasteners, Bamboo Cutting Boards là ngành mới). Bảng kết quả trong `docs/content-studio-knowledge-architecture.md`. `industry-matrix` 11/11. Fixture không vào production.
- [x] Nhóm 4 — Đề xuất tri thức bằng AI thủ công (B1–B9). Migration `20270126` (bảng job, mở rộng feature `knowledge`). Service `lib/content-knowledge/ai-proposal-service.ts` dùng `runStudioAi`; kiểm đầu ra ở `ai-proposal.ts`; hộp xác nhận, khu vực kết quả và áp dụng vào bản nháp trên trang chi tiết ngành. Kiểm: `ai-proposal.test.ts` 30/30 (27 kịch bản B9 + 3 kiểm thuần); `ai-jobs.sql.test.ts` 1/1 (PGlite). Giới hạn: nhóm thông số, nguồn và kinh nghiệm không đưa vào đề xuất AI; chưa kiểm trên trình duyệt.
  - Thứ tự migration: 20270123 → 20270124 → 20270125 → 20270126. Chưa áp dụng production.
  - Không có ngân sách riêng: dùng ngân sách chung Content Studio. Không tính vào giới hạn bài/ngày.
  - Chống gọi trùng: khóa idempotency theo mã yêu cầu của hộp xác nhận (duy nhất ở DB), chỉ một job chờ/đang chạy mỗi ngành (chỉ mục từng phần), refresh và bấm lại không gọi AI.
  - AI không tự duyệt, không đặt verified, không xuất bản; không ghi đè bản đang dùng, bản nháp đang mở, hay nội dung đã có; dữ liệu đổi khi AI chạy thì yêu cầu đề xuất lại.
 (mock; budget reservation, emergency stop, idempotency, chống gọi trùng). Chưa làm.
- [ ] Nhóm 5B — Theo dõi phiên bản khi lập đề cương; "kiến thức được sử dụng"; đánh dấu đề cương cần kiểm tra lại. Chưa làm.
- [ ] Nhóm 6 — E2E Kraft Paper Bags 14 bước trên trình duyệt; cập nhật tài liệu bắt buộc. Chưa làm.

Kiểm chứng ở mức đã có:
- `tsc --noEmit`: 0 lỗi.
- `npm run test:content-opportunities`: 416/416 (gồm B9 30/30 và SQL 1/1 chạy riêng).
- `check:content-studio`: đạt. `check:copy`: đạt.
- KB 1.0 `kb-manifest --check`: khớp (không ghi lại manifest).
- `npm run build` trên `4261523` với font giả lập cục bộ (ngoài repo, `/tmp/fontmock`): đạt (exit 0). Build thường: thất bại do không kết nối được Google Fonts trong sandbox (không liên quan mã mới).
- Server production (build font giả lập): admin 200 ở danh sách, chi tiết, chỉnh sửa; sale và editor bị chuyển hướng; chưa đăng nhập về `/login`; reviewer vào được danh sách và chi tiết ở chế độ chỉ xem, không có nút sửa.

Chưa kiểm chứng:
- Giao diện trên trình duyệt thật: sandbox không tải được trình duyệt, nên chưa có ảnh chụp và chưa kiểm thao tác. Không đánh dấu nghiệm thu giao diện.
- Người có `blog.expert_review` nhưng không có `seo.manage` chỉ có ở mức phân quyền; hiện không có vai trò nào như vậy trong ma trận. Đường vào khu vực duyệt đã có tại `/crm/content-studio/settings/knowledge` nhưng chưa có liên kết dẫn tới từ giao diện nào người duyệt có thể thấy.
- Các trường tri thức cũ (rủi ro, câu hỏi người mua, ...) chưa phân loại quyền sử dụng từng mục. Chỉ kinh nghiệm thương mại được lọc bằng allowlist.
- Chưa tách quyền xác nhận chuyên môn khỏi `blog.expert_review` (quyết định còn mở).
- Migration `20270123`, `20270124`, `20270125`: chưa áp dụng production. Thứ tự: 20270123 → 20270124 → 20270125.

### Trạng thái cuối lượt (A1–A4)

- Đã có: kiểm kê quyền dữ liệu và allowlist (A1); đường vào và hàng đợi duyệt cho `blog.expert_review` (A2); thông số liên kết product_field (A3); 8 ngành fixture kiểm thử hành vi (A4).
- Kiểm chứng: `tsc --noEmit` 0 lỗi; `test:content-opportunities` 385/385; `check:content-studio` 31/31; `check:copy` đạt; KB 1.0 `kb-manifest --check` khớp (10 tệp, không ghi lại manifest).
- Build thường: lỗi do không truy cập được Google Fonts (không liên quan thay đổi).
- Build font giả lập (lượt này): KHÔNG đạt. Webpack hết bộ nhớ (3,9 GB RAM); Turbopack không resolve được module CSS của font mock trong môi trường này. Không đưa mock vào repo. Cần chạy lại ở môi trường có đủ RAM.
- Trình duyệt: không có; chưa nghiệm thu giao diện trực quan (desktop/mobile). Các màn hình mới: trang `/crm/content-studio/knowledge-review`, mục "Dùng cho trợ lý AI", cảnh báo liên kết thông số. Không ghi "đã nghiệm thu giao diện".
- Migration: lượt này không thêm migration. Quyền sử dụng và liên kết nằm trong payload JSON (khóa tùy chọn, hash cũ không đổi). Thứ tự migration của Part 2 vẫn là 20270123 → 20270124 → 20270125, chưa áp dụng production.
- Đã biết: renderer prompt chưa đưa các nhóm phân loại, thuộc tính, tiêu chí NCC, tiêu chuẩn, ghi chú, nguồn, thông số vào prompt (đã được lọc đúng, sẽ bổ sung trong B4); đơn vị thông số không kiểm được từ catalog; kiểm thử hàng đợi duyệt ở mức handler + store, chưa qua trình duyệt.

### Trạng thái cuối lượt (nhóm 4 — B1–B9)

- Đã có: migration bổ sung `20270126` (job đề xuất, khóa idempotency duy nhất, một job đang chạy mỗi ngành, feature `knowledge` trong nhật ký AI); service đề xuất với kiểm quyền ở lớp dịch vụ, dừng khẩn cấp, ngân sách, giá, cấu hình trước khi gọi AI; kiểm đầu ra server (nhãn căn cứ, nguồn công khai đã xác minh, từ chối tự nhận verified/kinh nghiệm Vexim/URL giả/lẫn ngành); server action và giao diện (hộp xác nhận, kết quả theo nhóm, chọn từng mục, áp dụng vào bản nháp mới qua workflow).
- Kiểm chứng: `tsc --noEmit` 0 lỗi; `test:content-opportunities` 416/0; `check:content-studio` 31/31; `check:copy` đạt; `check:i18n` đạt. `check:supabase` không chạy được vì sandbox thiếu biến Supabase (không phải lỗi mã). Không chạy migration trên production.
- Chưa làm trong nhóm 4: thông số (specs), nguồn và kinh nghiệm không nằm trong đề xuất AI (mới chỉ đưa vào ngữ cảnh dưới dạng đã chiếu công khai). Không có bước "ghi đè có xác nhận" cho từng trường đã có chữ.
- Chưa kiểm trên trình duyệt: hộp xác nhận, khu vực kết quả, desktop/mobile. Không đánh dấu nghiệm thu giao diện.
- Build: chưa chạy lại trong lượt này (build thường và build font giả lập đều có vấn đề đã ghi ở trên).

### Lượt nhóm 4 (bổ sung): chỉnh sửa, phạm vi theo trạng thái, demo bốn ngành

- Commit: `8f3031c` (kiểm lại nội dung người dùng sửa trước khi áp dụng), `c464235` (phạm vi mặc định theo trạng thái, sửa từng mục trong khu vực kết quả, demo bốn ngành).
- Chưa có kiến thức → mặc định "Tổng thể"; đã có → "Bổ sung nhóm còn thiếu"; kế thừa từ cha → hiển thị trạng thái và vẫn cho bổ sung.
- Sửa mục trước khi đưa vào bản nháp: nội dung sửa được kiểm lại ở server bằng cùng luật với đầu ra AI (tự xác nhận, kinh nghiệm công ty, URL, ngành khác, độ dài).
- Demo bốn ngành (fixture): Hạt điều (Cashew Kernels), Túi giấy kraft (Kraft Paper Bags), Thớt tre (Bamboo Cutting Boards), Ốc vít công nghiệp (Industrial Fasteners, thiếu kiến thức). Mỗi ngành một lần gọi AI, reserve/settle đúng, không chứa dấu ngành khác.
- Kiểm chứng: `test:content-opportunities` 419/0; `check:content-studio` 31/31; `check:copy` đạt; `check:i18n` đạt; KB 1.0 khớp 10 tệp; `ai-jobs.sql` 1/1; `tsc --noEmit` 0 lỗi.
- Build (font giả lập, `/tmp/fontmock/mock.js`): Turbopack lỗi `failed to parse [mock]/loader.js` khi xử lý module CSS của font; webpack bị tiến trình kết thúc (exit 137) khi tối ưu hóa production trong sandbox 3,9 GB RAM. Đây là lỗi môi trường và cấu hình mock, không phải lỗi mã nguồn; không đưa mock vào repo, không sửa cấu hình production.
- Chưa kiểm trên trình duyệt: hộp xác nhận, khu vực kết quả, chỉnh sửa, desktop và mobile. Không báo nghiệm thu giao diện.
- Chưa làm: đề xuất nhóm thông số, nguồn và kinh nghiệm; ảnh chụp giao diện.

### Trạng thái cuối lượt (nhóm 5B — kiến thức đã dùng trong đề cương)

- Đã có: khi lập đề cương, hệ thống chụp snapshot tri thức đã dùng (phiên bản tri thức của ngành và tổ tiên, chuỗi kế thừa, đường dẫn danh mục, định nghĩa thuộc tính công khai, nguồn hết hạn, phiên bản chính sách/resolver, fingerprint, thời điểm resolve). Snapshot lưu trong `meta` của đề cương, không cần migration mới.
- So sánh với tri thức hiện tại bằng resolver thật (chỉ đọc, không gọi AI). Thay đổi quan trọng (phiên bản đang dùng, kế thừa, cấu trúc danh mục, thuộc tính, nguồn hết hạn, chính sách) hiện thông báo "Kiến thức ngành hàng đã thay đổi. Vui lòng kiểm tra lại đề cương." Thay đổi nhỏ chỉ ghi nhận trong khối chi tiết. Đề cương cũ không có snapshot được ghi là "chưa ghi nhận", không báo.
- Khối "Kiến thức được sử dụng" nằm trong mục Dàn ý, thu gọn: ngành gốc, ngành hàng, nguồn (riêng hoặc kế thừa từ cha, kèm số phiên bản), thuộc tính công khai đã dùng, thời điểm đối chiếu. Không hiện hash, fingerprint, ID hay tên bảng.
- Không tự xóa, viết lại, gỡ bài hay sửa lịch sử đề cương khi tri thức đổi.
- Kiểm chứng: `test:content-opportunities` 426/0 (gồm `knowledge-usage.test.ts` 7/7); `tsc --noEmit` 0 lỗi; `check:copy` đạt; `check:i18n` đạt; `check:content-studio` 31/31.
- Giới hạn: chưa kiểm trên trình duyệt (khối thu gọn, thông báo, desktop/mobile). Kiểm thử chưa đi qua luồng AI đầy đủ để xác nhận snapshot được ghi khi AI trả đề cương; chỉ kiểm qua store và resolver thật. Chưa đưa "kiến thức đã dùng" vào đề cương dạng khác ngoài trang chi tiết. Chưa thay đổi quy trình duyệt đề cương (không chặn duyệt khi tri thức đổi, chỉ thông báo).
- Không chạy migration nào trong nhóm 5B. Thứ tự migration chờ áp dụng vẫn là 20270122 → 20270126 (xem các mục trước).

- Commit nhóm 5B: `0144534`.

### Trạng thái cuối lượt (nhóm 5B hoàn thiện và nghiệm thu nhóm 6, lớp 1)

- Commit: `9908af0` (5B hoàn thiện), `e879395` (nghiệm thu Kraft 14 bước). Nhóm 5B trước đó: `0144534`, `d7306a3`.
- 5B hoàn thiện:
  - Snapshot lưu digest SHA-256 của đúng đoạn tri thức đã lọc và gửi cho AI (không lưu nội dung). Kiểm bằng researchBrief với OpenAI mock: digest khớp đoạn trong đề cương; nội bộ không vào request và không vào meta.
  - Ba mức: A không ảnh hưởng (digest giống); B có ý nghĩa nghiệp vụ (digest khác, chặn duyệt và AI Writer đến khi nghiên cứu lại); C vi phạm điều kiện (thu hồi tri thức đã dùng, nguồn hết hạn, ngành không công khai, không xác minh được) chặn ở server (`approveBrief`, `createAiDraftFromBrief`), không chỉ vô hiệu hóa nút.
  - Đề cương cũ không có snapshot: không tạo snapshot giả; được duyệt để giữ lịch sử nhưng bị chặn AI Writer.
  - Kiểm ảnh hưởng có chọn lọc: cha đổi làm đề cương con bị báo; con đã ghi đè không bị báo sai; ngành khác không bị ảnh hưởng; nội bộ đổi không ảnh hưởng; đổi version ID giữ nguyên nội dung không báo; bản nháp chờ duyệt không được coi là đã dùng; đổi giữa lúc AI chạy được phát hiện.
- Nghiệm thu Kraft Paper Bags (lớp 1, service integration): 14/14 PASS. Bảng kết quả: `data/kraft-acceptance-results.tsv` (không commit).
- Sửa khi nghiệm thu: không có lỗi code mới. Các lỗi trong quá trình là lỗi kỳ vọng của test (tên hiển thị tiếng Anh; bản nháp mở chặn tạo bản mới đúng quy trình; thiếu `section_usage.experiences` nên kinh nghiệm bị loại đúng fail-closed).
- Kiểm chứng: `test:content-opportunities` 447/0; `tsc --noEmit` 0 lỗi; `check:copy` đạt; `check:i18n` đạt; `check:content-studio` 31/31; W320 (BLOCK, REVISE, HUMAN_REVIEW), tám ngành, idempotency, đề xuất AI: 52/52 trong nhóm kiểm riêng.
- Build thường (`npm run build`): thất bại do không tải được Google Fonts từ sandbox (`Failed to fetch Inter`). Lỗi môi trường, không phải mã nguồn.
- Build font giả lập (`NEXT_FONT_GOOGLE_MOCKED_RESPONSES=/tmp/fontmock/mock.js`, webpack, 3 GB heap): hết thời gian 1200 giây khi tối ưu production; chưa có kết quả đạt. Không đưa mock vào repo.
- Chưa làm: nghiệm thu trình duyệt (lớp 3); kiểm chứng trên Supabase thật; nghiệm thu lớp 2 đầy đủ (chỉ có PGlite cho migration 20270126 và chuỗi 20270122–20270126).
- Migration chờ áp dụng (chưa áp dụng production, xem mục Migration bên dưới): 20270122, 20270123, 20270124, 20270125, 20270126.

### Trạng thái cuối lượt (rà soát 5B lần cuối và đối chiếu nhóm 6 lớp 1)

- Đính chính: số liệu "447/0" và "Kraft 14/14" ở các mục trên được ghi trước khi sửa dưới đây. Số liệu hiện tại: `test:content-opportunities` 449/0 (gồm Kraft 15 kiểm tra, trong đó 14 bước B01–B14 PASS); `tsc --noEmit` 0 lỗi.
- Sửa phân loại thay đổi tri thức (5B):
  - Quyền công khai (`section_usage` của bản đã duyệt trong chuỗi danh mục) quyết định C. Phần đã dùng mà quyền bị tắt → C (`usage_revoked`), chặn duyệt và AI Writer ở server.
  - Phần đã dùng mất nội dung nhưng quyền vẫn công khai → B (`knowledge_changed`), chặn duyệt và AI Writer đến khi nghiên cứu lại. Trước đây mọi phần biến mất bị coi là C; đã sửa.
  - Mất bằng chứng bắt buộc, nguồn bắt buộc bị gỡ hoặc hết hạn → C.
  - Thuộc tính, tiêu chí so sánh và trường catalog không thuộc nhóm `section_usage` (suy ra từ trường sản phẩm), nên không tính là thu hồi quyền.
  - Đổi số phiên bản hoặc ID mà nội dung hiệu lực giống nhau → A (không báo).
  - Kinh nghiệm công khai và thuộc tính catalog đã lọc được đưa vào snapshot (trước đây thiếu, nên đổi kinh nghiệm không kích hoạt B).
- Kiểm chứng sau sửa: `check:copy` đạt; `check:i18n` đạt; `check:brand` đạt; `check:content-studio` 31/31; Kraft 15/15.
- B10 (kinh nghiệm công khai đã duyệt vào đoạn AI): một lần chạy trước đó báo FAIL. Sau các sửa trên, B10 PASS ở 4 lần chạy liên tiếp. Chưa xác định được nguyên nhân gốc của lần FAIL trước đó; ghi nhận để theo dõi, không coi là đã giải quyết dứt điểm.
- Giới hạn không đổi: chưa kiểm trên trình duyệt (lớp 3); chưa kiểm Supabase thật (lớp 2 chỉ PGlite); migration 20270122–20270126 chưa áp dụng production.

### Trạng thái triển khai (PR #469)

- PR: #469 (`arena/a01cb06e-vexim-trade` → `main`). Chưa merge. Chưa deploy production. Chưa chạy migration nào trên production.
- Vercel Preview cho commit mới nhất: SUCCESS. Preview được bảo vệ bằng đăng nhập Vercel, nên chưa kiểm được bằng trình duyệt từ sandbox.
- CI "Kiểm tra": 21/23 đạt. Hai check đỏ đã đỏ sẵn ở `main` (commit 24e12f9): "Luồng RFQ" (cron `rfq-sla` và `board-queue` chưa được mock trong harness) và "Tìm kiếm sản phẩm và nhà cung cấp" (chuỗi "xác minh" trong `lib/i18n/portal/documents.ts`). Hai lỗi này không do nhánh gây ra và chưa sửa.
- Đã sửa trong nhánh: hai check do nhánh gây ra ("Tài khoản và yêu cầu người mua", "Gói đẩy sản phẩm") — `lib/db/local.ts` và `lib/db/supabase.ts` không còn import runtime từ `lib/db/types` và `settings-core`; harness local khai báo mock tương ứng (không đổi assertion).
- Production hiện tại: `24e12f9` (deploy 21/12/2026), là mốc rollback. Production schema: `category_knowledge_*` chưa có; `posts.ai_operation_key` chưa có.
- Supabase staging `vqyekpritfobxkrlisan`: INACTIVE. Chưa khôi phục vì chưa xác định được chi phí.
- Chưa kiểm được: sao lưu production; Vercel project settings (connector Vercel đang disconnected); Preview có dùng database production hay không.
