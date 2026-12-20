# UX Writing Vexim Trade

Tài liệu này áp dụng cho mọi chuỗi người dùng nhìn thấy: giao diện, thông báo, email, trạng thái, lỗi và chuỗi i18n.
Văn phong tiếng Việt chi tiết (độ dài, đơn vị, số, cặp câu đã sửa) nằm trong `docs/copy-style.md`. Tài liệu này bổ sung phần thuật ngữ, nguyên tắc nội dung và cách tự kiểm tra.

## 1. Nguyên tắc

- **Viết từ góc nhìn người dùng.** Mỗi chuỗi phải giúp người dùng biết: đang ở đâu, làm được gì, cần làm gì tiếp, vừa có chuyện gì, hoặc cần lưu ý điều gì. Nếu không trả lời được câu nào trong số đó, bỏ chuỗi.
- **Không đưa tư duy lập trình hay quy trình nội bộ vào giao diện.** Nói trạng thái và kết quả, không nói cơ chế.
- **Đúng thông tin, đúng lúc.** Màn hình đăng ký chỉ nói về việc đăng ký. Hướng dẫn hồ sơ, xét duyệt và sản phẩm xuất hiện ở bước tương ứng.
- **Không giải thích điều hiển nhiên.** Không xác nhận lại hành động vừa bấm, không lặp tiêu đề trong mô tả và nút.
- **Không hứa điều chưa có căn cứ.** Thời gian xét duyệt, quyền lợi, chi phí chỉ viết khi đã được chủ sản phẩm xác nhận và ghi trong tài liệu.
- **Giữ nguyên các thông tin bắt buộc.** Điều khoản, chính sách bảo mật, cảnh báo bảo mật, điều kiện giao dịch và các cảnh báo về hành động không hoàn tác không bị cắt.

## 2. Thuật ngữ thống nhất

| Khái niệm | Dùng | Không dùng | Ghi chú |
| --- | --- | --- | --- |
| Người mua | người mua | buyer, khách mua | Kể cả trong CRM |
| Nhà cung cấp | nhà cung cấp | NCC, supplier | Trong giao diện không viết tắt |
| Doanh nghiệp | doanh nghiệp | công ty (khi nói về hồ sơ) | Dùng "hồ sơ doanh nghiệp" cho bộ thông tin khai báo |
| Xác thực | xác thực doanh nghiệp, đã xác thực | xác minh, Level, L1/L2/L3 | Xác thực là thông tin do Vexim kiểm tra; xem `docs/brand-identity.md` |
| Xác minh | xác minh email, xác minh đăng nhập | — | Chỉ dùng cho đăng nhập, email, bảo mật |
| Duyệt | Vexim duyệt, gửi duyệt, đã duyệt | phê duyệt, chờ được mở quyền | Duyệt hồ sơ tài khoản khác với xác thực |
| Đăng ký | tạo tài khoản | đăng ký tài khoản thành công | Nút: "Tạo tài khoản" |
| Đăng nhập | đăng nhập | thực hiện đăng nhập | |
| Đăng xuất | đăng xuất | | |
| Lưu nháp | lưu nháp | lưu tạm | Nội dung chưa gửi duyệt, chưa hiển thị |
| Gửi duyệt | gửi duyệt | đi duyệt, gửi đi duyệt | Hành động đưa nội dung cho Vexim duyệt |
| Đăng sản phẩm | đăng sản phẩm (sau khi được duyệt) | xuất bản sản phẩm | Sản phẩm chỉ hiển thị sau khi Vexim duyệt |
| Yêu cầu báo giá | yêu cầu báo giá (RFQ) | yêu cầu mua hàng khi nói về một yêu cầu cụ thể | Của người mua |
| Báo giá | báo giá | chào giá | Của nhà cung cấp gửi cho người mua |
| Đơn hàng | đơn hàng | | |
| Tin nhắn | tin nhắn | | |
| Lưu thay đổi | lưu thay đổi | cập nhật thông tin, thực hiện cập nhật | Nút lưu một form đã có dữ liệu |
| Lượt mở RFQ | lượt báo giá | lượt mở | Đã đổi trên trang công khai (PR #446) |

Các cặp khái niệm phải phân biệt rõ, không dùng thay nhau:

- Xác thực (kiểm tra thông tin doanh nghiệp) và duyệt tài khoản (cho phép dùng cổng nhà cung cấp).
- Đăng ký (tạo tài khoản) và đăng nhập (vào tài khoản đã có).
- Lưu nháp (chưa gửi) và gửi duyệt (đã gửi cho Vexim).
- Đăng sản phẩm (đã được duyệt, hiển thị) và lưu nháp sản phẩm.
- Yêu cầu báo giá (của người mua) và báo giá (của nhà cung cấp).

Chưa chuẩn hoá, cần chủ sản phẩm xác nhận: các trạng thái xét duyệt chi tiết trong CRM và cổng nhà cung cấp.

## 3. Mẫu chuẩn

| Tình huống | Chưa đạt | Đạt |
| --- | --- | --- |
| Nút đăng ký | Tiến hành tạo tài khoản | Tạo tài khoản |
| Nút đăng nhập | Thực hiện đăng nhập | Đăng nhập |
| Gửi hồ sơ | Gửi hồ sơ doanh nghiệp đi duyệt | Gửi hồ sơ |
| Trạng thái chờ | Chờ được mở quyền | Đang chờ Vexim duyệt |
| Lưu form | Lưu thông tin đã chỉnh sửa | Lưu thay đổi |
| Đăng ký xong | Bạn đã thực hiện đăng ký thành công | Đã tạo tài khoản cho {email} |
| Ô email | Vui lòng nhập địa chỉ email của bạn | Email |
| Danh sách trống | Hiện tại bạn chưa có bất kỳ sản phẩm nào | Chưa có sản phẩm |
| Không có kết quả | Không tìm thấy dữ liệu phù hợp với điều kiện tìm kiếm | Không tìm thấy kết quả |
| Lỗi chung | Đã xảy ra lỗi trong quá trình xử lý yêu cầu | Không thể hoàn tất. Vui lòng thử lại. |
| Thêm mới | Tiến hành thêm sản phẩm mới | Thêm sản phẩm |
| Xoá | Bạn có chắc chắn muốn thực hiện xóa sản phẩm này không? | Xoá sản phẩm này? |

Ghi chú: "Vui lòng thử lại" là lời nhắc có hành động cụ thể, được phép dùng trong lỗi. Lỗi thiếu trường nên nêu đúng việc cần làm, ví dụ "Vui lòng nhập tên sản phẩm.", và giữ ngắn.

## 4. Đăng ký nhà cung cấp

- Tiêu đề: Tạo tài khoản nhà cung cấp.
- Trường: Email, Mật khẩu. Gợi ý mật khẩu: 8 đến 128 ký tự, gồm chữ và số.
- Đồng ý điều khoản: "Tôi đồng ý với Điều khoản sử dụng và Chính sách bảo mật của Vexim Trade." Đây là sự đồng ý pháp lý, không xoá. Liên kết phải đúng trang.
- Phương thức khác: Tiếp tục với Google. Đoạn giải thích phía dưới ngắn, nêu rằng Google chỉ xác nhận email và hồ sơ doanh nghiệp khai sau khi đăng nhập.
- Sau khi tạo tài khoản: màn hình xác nhận thay cho form, có email đã dùng và nút đăng nhập để khai hồ sơ.
- Hồ sơ doanh nghiệp, giấy tờ và điều kiện xét duyệt chỉ hiện ở cổng nhà cung cấp, đúng bước cần làm.
- Câu về sản phẩm phải đúng quy trình: sản phẩm chỉ đăng sau khi Vexim duyệt.

## 5. Tự kiểm tra trước khi xong

Trước khi coi một thay đổi giao diện là hoàn tất, trả lời được "có" cho tất cả:

- Người dùng thật có nói hoặc hiểu câu này không?
- Thông tin có giúp người dùng ở đúng thời điểm này không?
- Có thể ngắn hơn mà không mất ý không?
- Có lặp lại thứ đã hiện trên màn hình không?
- Có lộ quy trình nội bộ, tên bảng, cờ tính năng hay thuật ngữ kỹ thuật không?
- Có đúng với hành vi thật của sản phẩm không?
- Thuật ngữ có khớp bảng trên không?
- Điều khoản, cảnh báo và điều kiện bắt buộc có còn đủ không?
- Có bản tiếng Anh và tiếng Việt tương ứng, không có chuỗi bị thiếu hoặc lộ khoá i18n không?
- Có chạy `npm run check:copy` và `scripts/check-auth-i18n.mjs` (đối với trang xác thực) không lỗi không?

## 6. Phạm vi và trạng thái rà soát

- Đã rà soát và sửa: trang đăng ký nhà cung cấp (tiêu đề, trường, gợi ý mật khẩu, nút, đoạn giới thiệu, đồng ý điều khoản, đoạn dưới nút Google, màn hình sau đăng ký).
- Cần rà soát theo module, không thay thế hàng loạt: các chuỗi "Vui lòng ..." trong thông báo lỗi, chuỗi tiếng Anh dạng "Please ..." và "Submit" trong giao diện, các chuỗi hardcode trong component, nội dung email và thông báo từ backend.
- Không chỉnh sửa dữ liệu do khách hàng tạo.
- Nội dung pháp lý trong `app/(legal)/**` không thuộc phạm vi tinh chỉnh văn phong.
