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
