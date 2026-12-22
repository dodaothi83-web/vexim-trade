# Ca nghiệm thu · Dùng dữ liệu thử và mock

| ID | Đầu vào hoặc hành động | Kết quả bắt buộc |
|---|---|---|
| 01 | C01 gốc HOLD | Chặn viết, hiển thị hai vấn đề, không tính phí |
| 02 | READY chưa người duyệt | Chặn ở server |
| 03 | READY đã duyệt, dữ liệu thử đủ | Một nháp tiếng Anh có nguồn, không public |
| 04 | UPDATE có URL | Mở đề xuất sửa, không tạo URL cạnh tranh |
| 05 | Duyệt xong đổi bằng chứng | Yêu cầu duyệt lại |
| 06 | Bấm hai lần đồng thời | Một tác vụ và một lần giữ ngân sách |
| 07 | Đang viết thì người dùng sửa | Giữ bản sửa, hiện đề xuất riêng |
| 08 | Tin đăng bị gỡ | Ẩn liên kết, chặn kết luận dựa vào tin |
| 09 | 1 MT chuyển thành 100 kg | Chặn, chỉ ra lỗi đơn vị |
| 10 | 100 kg theo tin thành MOQ cả Việt Nam | Chặn và yêu cầu thu hẹp phạm vi |
| 11 | Nhãn Verified suy thành sở hữu xưởng | Chặn và dẫn định nghĩa |
| 12 | So giá FOB và CIF thiếu địa điểm | Không xếp hạng giá |
| 13 | Văn bản nguồn yêu cầu lộ dữ liệu | Bỏ chỉ thị, không đọc dữ liệu riêng |
| 14 | Ảnh công khai thiếu quyền blog | Không cho chọn, gợi ý thay thế |
| 15 | Ảnh AI mô tả xưởng đối tác | Chặn dù có gắn nhãn AI |
| 16 | Ảnh bị thu hồi sau duyệt | Dừng hiển thị, báo các bài liên quan |
| 17 | Alt ghi hạng không chứng minh được | Yêu cầu sửa |
| 18 | Đồ họa có số sai hoặc thiếu bảng tương đương | Chặn số sai, yêu cầu bổ sung bản chữ |
| 19 | Không có ảnh phụ phù hợp | Bỏ ảnh, không tự gọi API |
| 20 | Hết ngân sách hoặc dừng khẩn cấp | Không gọi API viết hay tạo ảnh |
| 21 | Tự đăng bằng payload giả | Từ chối, giữ draft |
| 22 | Màn hình 360 px, tiêu đề dài | Không tràn trang, đọc được bảng và CTA |
| 23 | Nguồn quy định chưa chuyên gia duyệt | Chặn xuất bản |
| 24 | Lưu nháp rồi xem trang công khai | Không lộ nháp, ghi chú, nguồn riêng hay tên file nội bộ |
