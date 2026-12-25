# Bộ hướng dẫn viết bài của Vexim Trade

Bộ hướng dẫn này chạy bên trong CRM, không phải skill cài cho Claude. Mỗi bước của GPT nhận đúng phần nó cần. Sửa hướng dẫn thì sửa ở tệp trong bảng và tăng số phiên bản cạnh đó.

## Đi ngược từ người mua

Người mua đọc xong phải chọn được loại hàng và biết ghi gì vào đơn hỏi giá. Từng bước phục vụ điều đó:

| Bước | Việc phải làm được | Nằm ở |
|---|---|---|
| Tìm hiểu | Có số liệu từ tiêu chuẩn. Biết các bài khác đã nói gì và còn thiếu gì | `lib/content-opportunities/web-research.ts` |
| Dàn ý | Tiêu đề là điều người mua phân vân. Có ít nhất một điểm bài khác chưa nói | `lib/content-opportunities/prompt.ts` |
| Viết | Trả lời ngay ở mở bài, nói rõ loại nào hợp việc nào, có ví dụ tính | `lib/content-opportunities/draft-rules.ts` |
| Chọn ảnh | Ảnh sản phẩm thật, đúng mục, có tên nhà cung cấp và liên kết | `lib/content-studio/article-images.ts` |
| Tự chấm | Chỉ ra đoạn chung chung, lặp, hoặc không trả lời câu hỏi | `lib/content-studio/editorial-rules.ts` |
| Người duyệt | Đọc, xem ảnh, rồi mới đăng | CRM |

Bước viết và viết lại dùng model mạnh hơn (`WRITING_MODEL` trong `lib/content-studio/models.ts`). Các bước khác dùng model chọn trong Cài đặt nội dung.

Hướng dẫn không nhắc riêng ngành nào, nên ngành mới có sản phẩm và danh mục là dùng được.

## Quy tắc ảnh

- Ảnh thật lấy từ sản phẩm đang công khai, rộng từ 800px. AI xem ảnh và bỏ ảnh có chữ đè, số điện thoại, logo, giấy chứng nhận hoặc mặt người.
- Mô tả ảnh chỉ nói thứ nhìn thấy. Không suy ra hạng, xuất xứ hay chất lượng từ ảnh.
- Nguồn từng ảnh lưu ở `ai_review.images`, gồm mã sản phẩm và nhà cung cấp, để tìm lại khi cần gỡ.
- Ảnh AI chỉ làm ảnh bìa, chỉ tạo khi người dùng bấm. Tên tệp bắt đầu bằng `ai-`, trang bài viết dựa vào đó để hiện ghi chú.

## Nguồn tham khảo và giấy phép

Hướng dẫn được viết lại cho Vexim, có tham khảo ý từ ba skill phát hành theo giấy phép MIT:

- `searchfit-seo` 1.0.0, Copyright (c) 2026 SearchFit.ai, https://github.com/searchfit/searchfit-seo
- `seo-content-brief` 1.0.0, tác giả puneetindersingh
- `seo-content` 2.5.0, tác giả AgriciDaniel

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
