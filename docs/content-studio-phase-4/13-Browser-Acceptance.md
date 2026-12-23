# Nghiệm thu trình duyệt (lớp 3) — Kraft Paper Bags và đề cương

Trạng thái: CHƯA CHẠY. Môi trường nghiệm thu này không có trình duyệt. Không báo PASS cho các mục dưới đây cho tới khi có kết quả chạy thật.

## Chuẩn bị
- Môi trường: Preview hoặc máy có trình duyệt, dữ liệu thử (không dùng production).
- Tài khoản: quản trị (seo.manage và blog.expert_review), người duyệt (blog.expert_review, không có seo.manage), biên tập (không có quyền tri thức).
- Ngành: Packaging > Paper Packaging > Kraft Paper Bags, thông số động: định lượng giấy, loại quai.

## Kịch bản (theo 14 bước đã chạy ở lớp 1)
1. Tạo ba ngành theo cây; kiểm sidebar và breadcrumb.
2. Thêm thông số động ở Kraft; kiểm nhóm thu gọn, mặc định thu gọn.
3. Tạo kiến thức ngành cha, gửi duyệt, người duyệt khác duyệt.
4. Mở Kraft: kiểm nguồn "Kế thừa từ Packaging" trong khu vực kiến thức.
5. Bấm "Đề xuất bằng AI": hộp xác nhận hiện ngành, phạm vi, chi phí tối đa; Hủy không gọi AI.
6. Tạo đề xuất (mock hoặc môi trường có khóa thử): kết quả nhóm theo nội dung; chọn một mục; sửa; áp dụng.
7. Kiểm bản nháp mới trong khu vực kiến thức, chưa duyệt, không tự công khai.
8. Gửi duyệt; người gửi không thấy nút duyệt.
9. Tạo cơ hội nội dung Kraft Paper Bags, duyệt chủ đề, nghiên cứu đề cương.
10. Mở đề cương: khối "Kiến thức được sử dụng" thu gọn; không hiện mã hash, ID hay JSON.
11. Sửa tri thức cha và duyệt: đề cương hiện thông báo "Kiến thức ngành hàng đã thay đổi. Vui lòng kiểm tra lại đề cương."; nút duyệt bị chặn với thông báo tiếng Việt.
12. Nghiên cứu lại: bản cũ lưu trữ, bản mới khớp tri thức.

## Kiểm tra giao diện
- Desktop và mobile: không tràn ngang; nút chính duy nhất theo trạng thái.
- Form không mất nội dung khi AI trả muộn, đổi mục hoặc lỗi; cảnh báo khi rời trang; chống gửi hai lần.
- Không lộ dữ liệu nội bộ trong HTML (ghi chú nội bộ, kinh nghiệm nội bộ).
- Các trang Content Studio khác vẫn mở được.

Ghi kết quả vào mục này theo PASS/FAIL/BLOCKED kèm ảnh chụp khi có.
