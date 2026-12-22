# Tiến độ Phase 4B bổ sung (trước Phase 4C)

Ghi lại yêu cầu để không mất khi context thu gọn. Cập nhật trạng thái sau mỗi nhóm commit.

Trạng thái: [ ] chưa làm · [~] một phần · [x] xong và có test

## 1. Related content blocks (Related Products, Related Suppliers, Product Comparison, Request a Quote)
- [ ] Block editor: chèn, đổi, xóa, xem trước
- [ ] Tìm sản phẩm, chọn theo ngành hàng, chọn nhà cung cấp
- [ ] Stable entity references (id), không lưu cứng giá/MOQ/trạng thái xác minh
- [ ] Kiểm tra public visibility khi render (ẩn, gỡ, chưa công khai, hồ sơ demo)
- [ ] Sản phẩm không còn khả dụng: giao diện xử lý an toàn
- [ ] Không thay đổi bài viết cũ

## 2. Internal linking
- [~] Gợi ý: bài đã đăng, danh mục đã công khai (đã có)
- [ ] Liên kết sản phẩm, nhà cung cấp, mùa vụ, trang xác minh, RFQ
- [ ] Nút "Thay liên kết" trên giao diện (hiện chỉ có service)
- [ ] URL lấy từ dữ liệu thật; không tạo URL giả
- [ ] Giao diện: Chèn / Thay / Bỏ qua; không tự đổi bài công khai

## 3. Tri thức đa ngành (knowledge resolver)
- [ ] Phân cấp: L1 chính sách biên tập/thương hiệu; L2 B2B chung; L3 ngành/danh mục; L4 dữ liệu công khai hiện tại
- [ ] Category hierarchy và kế thừa từ danh mục cha
- [ ] Thuộc tính kỹ thuật động, đơn vị động, thuật ngữ theo danh mục
- [ ] Câu hỏi người mua và tiêu chí so sánh theo danh mục; yêu cầu hình ảnh theo danh mục
- [ ] Fallback khi thiếu kiến thức: không suy diễn, không dùng kiến thức ngành khác, hiển thị thông tin cần bổ sung
- [ ] Version tracking
- [ ] Fixture độc lập: cashew, black pepper, seafood, furniture, textiles, unknown
- [ ] Không hardcode 8 ngành vào logic chung; không tạo danh mục giả trên production

## 4. Chiều sâu nội dung B2B
- [ ] Tiêu chí: buyer decision, procurement context, specification, commercial implications, supplier comparison, purchasing risks, practical calculations, supplier questions, next action
- [ ] Với W320 MOQ: MOQ theo đơn/SKU/bao bì, private label, in ấn, trial order, tồn kho, duyệt mẫu, báo giá so sánh (chỉ khi có căn cứ hoặc ghi rõ là giả định)
- [ ] Phát hiện nội dung chung chung và chỉ diễn giải định nghĩa
- [ ] Không cấp 2/2 chiều sâu nếu thiếu hỗ trợ quyết định
- [ ] Không áp đặt số từ cố định
- [ ] Giữ demo W320 làm regression test

## 5. Kiểm thử quyền và database
- [ ] blog.publish tại server action (test trực tiếp)
- [ ] blog.expert_review
- [ ] Người không có quyền xuất bản; biên tập viên không có quyền chuyên gia
- [ ] Phê duyệt mất hiệu lực khi sửa bài
- [ ] Hai yêu cầu tạo bài đồng thời
- [ ] Giữ chỗ ngân sách đồng thời
- [ ] Migration 20270122 trên PGlite (đã có một phần)
- [ ] 19 lỗi check-permissions: phân loại Content Studio / ngoài phạm vi; chỉ sửa lỗi Content Studio

## 6. Giao diện
- [ ] Không thêm menu chính
- [ ] Tích hợp vào trình soạn và panel Kiểm tra bài viết
- [ ] Không có browser: ghi URL preview và route cần nghiệm thu

## 7. Tài liệu và quy trình
- [ ] docs/AI_SEO_MASTER_PLAN.md
- [ ] docs/content-studio-phase-4.md
- [ ] docs/content-studio-knowledge-architecture.md
- [ ] docs/content-studio-phase-4/11-Test-Traceability.md
- [ ] Commit và push từng nhóm đã kiểm thử; regression test; không merge, không deploy, không migration production, không API trả phí, không xuất bản, không Media Library, không AI Image

## Ràng buộc
Không merge; không deploy production; không chạy migration production; không gọi API trả phí; không xuất bản bài; không làm Media Library hoặc AI Image; dừng trước Phase 4C.
