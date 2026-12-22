# Kiểm kê Phase 4B — đã làm gì, mức độ nào

Quy ước trạng thái:
- **Đã lập trình và kiểm thử**: có mã, có test chạy được.
- **Đã lập trình, chưa kiểm thử đầy đủ**: có mã, thiếu test hoặc thiếu kiểm thử trình duyệt.
- **Mới có tài liệu**: chỉ có mô tả.
- **Chưa triển khai**.

| Mục | Trạng thái | Chi tiết |
|---|---|---|
| 2. Chỉnh sửa từng đoạn bằng AI | Đã lập trình và kiểm thử (mock AI). Giao diện có nhưng chưa kiểm trên trình duyệt | 6 thao tác; chỉ gửi đoạn đang sửa + tiêu đề; Áp dụng / Giữ nguyên; số liệu thương mại phải còn; khẳng định mới → UNVERIFIED; đề xuất gây lỗi chặn mới bị từ chối; ngân sách và dừng khẩn cấp qua runStudioAi. Chưa kiểm: chất lượng văn bản thật của AI |
| 3. Liên kết nội bộ | Một phần | Ứng viên thật: bài đã đăng, danh mục đã công khai. Chèn có giao diện; Thay liên kết chỉ có service, chưa có giao diện. Chưa có: sản phẩm, nhà cung cấp, lịch mùa vụ, trang xác minh, trang RFQ làm ứng viên |
| 4. Related Products / Suppliers / Comparison / RFQ block | Chưa triển khai | Trình soạn chưa có các loại khối này; chưa nối dữ liệu công khai động; chưa kiểm trạng thái ẩn/ngừng |
| 5. CTA theo mục đích | Đã lập trình và kiểm thử (mức module). Chưa gắn vào giao diện | 3 CTA; mỗi mục đích một CTA chính; đường dẫn /compare, /rfq, /buying-requests đã kiểm là có trang thật |
| 6. Quyền xác nhận chuyên môn | Đã lập trình và kiểm thử | Thêm blog.expert_review (admin, reviewer) và blog.publish (admin, sale, editor). Biên tập viên không xác nhận được chuyên môn. Kiểm tại máy chủ. Chưa kiểm được qua trình duyệt |
| 7. Đa ngành | Một phần | Kiểm thử quy tắc chung với fixture cashew, pepper, seafood, furniture, textile. Chưa có: tri thức kế thừa theo ngành, thông số động, đơn vị động theo danh mục |
| 8. Kiểm thử | Đã làm, có khoảng trống | 192 ca đạt; migration chạy trên PGlite; bảng đối chiếu 08 và 06 (xem 11-Test-Traceability.md) |
| 9. Demo W320 | Đã lập trình (mock), 4B.1 | 09-W320-demo.md: bản A BLOCK, bản B REVISE (chiều sâu), bản C HUMAN_REVIEW |
| 10. Giao diện | Một phần | Panel "Kiểm tra bài viết" ở dưới trình soạn; khu vực chỉnh sửa từng đoạn và gợi ý liên kết gập lại. Chưa kiểm 360 px |
| Phân quyền server-side | Đã lập trình và kiểm thử | Mọi action mới gọi guard hoặc kiểm hasPermission |

## Khoảng trống cần ghi nhớ
- `scripts/check-permissions.mjs` báo 19 lỗi ở các module ngoài Phase 4 (mail, settings, tasks, supplier portal). Commit 4e1b9aa cũng có đúng 19 lỗi, nên không phát sinh do lượt này.
- Migration chưa chạy ở môi trường nào ngoài PGlite.
- Chưa kiểm trình duyệt, chưa kiểm build có mạng thật.
