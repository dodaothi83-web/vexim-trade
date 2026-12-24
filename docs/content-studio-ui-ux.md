# Quản lý nội dung (Content Studio) – Đặc tả UI/UX và ngôn ngữ B2B

Tài liệu này là đặc tả thường trực cho mọi giai đoạn của dự án AI SEO trong CRM Vexim Trade. Mọi giai đoạn triển khai phải tuân theo tài liệu này, `docs/brand-identity.md`, `docs/ux-writing.md`, `docs/copy-style.md` và hệ thống thiết kế hiện có của CRM.

Trạng thái: **tiêu chuẩn chính thức** của dự án Content Studio, đã được chủ dự án duyệt. Các điểm chưa thống nhất của bản đặc tả đầu tiên đã được chốt tại mục 16. Khi một tính năng được triển khai, cập nhật mục "Trạng thái triển khai" ở cuối.

Tiến độ và quyết định kỹ thuật theo giai đoạn: `docs/AI_SEO_MASTER_PLAN.md`. Phiên sau đọc file đó trước khi triển khai tiếp.

## 1. Nguyên tắc thiết kế

- Giao diện là một ứng dụng nghiệp vụ B2B: gọn, rõ, nhất quán. Không có minh họa AI trang trí.
- Người dùng không cần biết AI hay SEO. Thuật ngữ kỹ thuật không xuất hiện ở điều hướng chính.
- Mỗi màn hình chỉ có **một hành động chính**. Ưu tiên việc cần làm hôm nay trước số liệu kỹ thuật.
- Giảm số bước. Nâng cao được thu gọn mặc định (progressive disclosure).
- Đối tượng: chủ doanh nghiệp, biên tập viên, chuyên viên thương mại quốc tế, marketing, quản trị viên nền tảng.

## 2. Tên module và điều hướng

- Tên công khai trong CRM: **Content Studio**.
- Nhãn điều hướng tiếng Việt: **Quản lý nội dung**.
- Chỉ năm mục điều hướng chính:

| # | Mục | Vai trò |
|---|---|---|
| 1 | Tổng quan | Việc cần làm hôm nay, bài chờ duyệt, tình trạng hệ thống |
| 2 | Bài viết | Danh sách bài, trình soạn, kiểm tra nội dung, lịch đăng, lịch sử |
| 3 | Cơ hội nội dung | Bảng chủ đề, từ khóa (ẩn sau nhãn nghiệp vụ), nhóm chủ đề, đề cương |
| | | *Giai đoạn 2 chưa hiển thị mục này và mục Thư viện hình ảnh (chưa có chức năng).* |
| 4 | Thư viện hình ảnh | Lưới ảnh, tìm kiếm, gắn sản phẩm/NCC, quyền sử dụng |
| 5 | Cài đặt | Chung, chi phí AI, nâng cao (trong thanh bên: "Cài đặt nội dung") |

Ánh xạ tính năng kỹ thuật vào mục:

- Quản lý từ khóa → Cơ hội nội dung
- Nhóm chủ đề → Cơ hội nội dung
- Đề cương nội dung → chi tiết chủ đề (Bước 2 của quy trình)
- Viết bằng AI → trình soạn bài viết hiện có
- Kiểm tra nội dung (audit) → Bài viết
- Lịch đăng → Bài viết
- Chi phí và ngân sách → Cài đặt
- Nhật ký kỹ thuật → Cài đặt › Nâng cao

**Quy tắc điều hướng:** chỉ hiển thị tính năng đã triển khai trong giai đoạn hiện tại. Không tạo liên kết không hoạt động. Không tạo mục "sắp có".

**Nhãn trong thanh bên (đã chốt):** nhóm "QUẢN LÝ NỘI DUNG" gồm "Tổng quan", "Bài viết" và "Cài đặt nội dung". Nhãn "Cài đặt nội dung" tránh trùng với mục "Cài đặt" của toàn CRM.

**Tái sử dụng:** dùng lại CMS và quản lý ảnh có sẵn (`app/crm/posts/`, `app/crm/guides/`, `app/blog-actions.ts`, `lib/blog/`, quản lý media hiện có). Không tạo hệ thống quản lý bài viết thứ hai.

## 3. Hệ thống thị giác

- Dùng token màu, typography và khoảng cách hiện có (`lib/brand/colors.json`, `app/brand-colors.css`). Màu chính là Navy 700 `#1F3E74`.
- Font Inter theo `docs/brand-identity.md`. Tiêu đề và nút ở khoảng 600.
- Nền trắng hoặc nền trung tính có sẵn. Viền mảnh. Bóng đổ tiết chế.
- Bảng và trạng thái rõ ràng. Trạng thái dùng màu ngữ nghĩa có sẵn kèm chữ, không chỉ dựa vào màu.
- Responsive cho desktop, tablet và mobile.
- Focus nhìn thấy được. Điều hướng đầy đủ bằng bàn phím. Tương phản đạt chuẩn.

**Không dùng:**
- Gradient đậm.
- Minh họa AI trang trí.
- Quá nhiều thẻ số liệu trên tổng quan.
- Hiệu ứng chuyển động không cần thiết.
- Bo góc quá mức.
- Emoji làm icon giao diện. Dùng icon hiện có (Lucide cho thao tác thông thường, icon thương hiệu cho khái niệm nghiệp vụ theo `docs/brand-identity.md`).
- Thuật ngữ kỹ thuật.
- Đoạn giải thích dài.
- Nhiều nút chính cạnh tranh nhau.

## 4. Trang Tổng quan

Trang trả lời năm câu hỏi theo thứ tự:

1. Hôm nay tôi cần làm gì?
2. Bài nào đang chờ duyệt?
3. Có cơ hội nội dung nào?
4. Hệ thống có hoạt động bình thường không?
5. Nội dung có tạo được quan tâm từ người mua đủ điều kiện không?

**Thứ tự hiển thị:** việc cần làm → bài chờ duyệt → cơ hội nội dung → trạng thái bài đã đăng → RFQ gắn với nội dung → tình trạng hệ thống và thống kê kỹ thuật.

**Số 0 và chưa đo được khác nhau:** số 0 là kết quả đo thật (ví dụ: 0 bài chờ duyệt). Khi không đọc được dữ liệu, hiện "Chưa có dữ liệu", không hiện 0.

**Chờ duyệt** = bản nháp do AI soạn đang đợi người duyệt. Bài viết tay đang soạn nằm ở mục Bản nháp.

**Số liệu:** chỉ hiển thị khi có dữ liệu thật:
- Bài đã đăng.
- Bài chờ duyệt.
- Cơ hội nội dung.
- RFQ gắn với nội dung.

**Khi chưa có dữ liệu:** hiện "Chưa có dữ liệu". Không hiện số giả hoặc ước tính không có nguồn.

**Khi thiếu cấu hình:** nêu rõ thiếu gì và việc cần làm, ví dụ "Chưa kết nối dịch vụ AI. Vào Cài đặt › Nâng cao để kiểm tra cấu hình."

## 5. Quy trình tạo nội dung (ba bước)

| Bước | Tên | Nội dung |
|---|---|---|
| 1 | Chọn chủ đề | Chọn từ danh sách cơ hội nội dung hoặc nhập chủ đề. Chọn ngành hàng và mục đích tìm kiếm. |
| 2 | Xem đề cương | Xem và sửa đề cương do AI gợi ý. Có thể đổi tiêu đề mục, thứ tự, nguồn. |
| 3 | Duyệt bài viết | Đọc, sửa bài trong trình soạn có sẵn, kiểm tra, rồi lưu nháp, xem trước, yêu cầu chỉnh sửa hoặc đăng. |

- Thao tác thường gặp cần ít cú nhấp nhất.
- Mọi gợi ý AI đều sửa được.
- Phê duyệt của con người luôn được giữ. AI không đăng bài độc lập.
- Tùy chọn nâng cao thu gọn mặc định.

## 6. Cơ hội nội dung

Bảng có bộ lọc đơn giản. Cột:

| Cột | Nội dung |
|---|---|
| Chủ đề | Tên chủ đề bằng tiếng Anh cho người mua quốc tế |
| Ngành hàng | Danh mục sản phẩm |
| Mục đích tìm kiếm | Nhãn nghiệp vụ (bên dưới) |
| Mức độ ưu tiên | Cao / Trung bình / Thấp, kèm lý do ngắn |
| Trạng thái | Chưa viết, Đang viết, Chờ duyệt, Đã đăng |
| Thao tác | Một hành động chính theo trạng thái (ví dụ "Tạo đề cương") |

**Nhãn mục đích tìm kiếm:**
- Tìm nhà cung cấp
- So sánh sản phẩm
- Tìm hiểu quy cách
- Khảo sát giá
- Tìm hiểu thị trường
- Chuẩn bị mua hàng

Không hiển thị thuật ngữ SEO (ví dụ "search intent", "keyword difficulty") trừ khi có giải thích rõ ràng bên cạnh.

## 7. Trình soạn bài viết

- Dùng lại trình soạn hiện có (`app/crm/posts/`). Không tạo trình soạn mới.
- Vùng viết chiếm phần lớn màn hình.
- Thêm một **panel rà soát biên tập** thu gọn được, gồm:
  - Nguồn thông tin
  - Kiểm tra nội dung
  - Sản phẩm liên quan
  - Nhà cung cấp liên quan
  - Hình ảnh
  - Liên kết nội bộ
  - Yêu cầu báo giá
  - Lịch sử chỉnh sửa
- **Tách cảnh báo biên tập khỏi lỗi chặn.** Cảnh báo cho phép lưu và tiếp tục. Lỗi chặn ngăn đăng bài và phải nêu rõ cách sửa.
- Hành động: **Lưu nháp**, **Xem trước**, **Viết lại**, **Yêu cầu chỉnh sửa**, **Đăng bài**.
- Chỉ "Đăng bài" là hành động công khai. Nút này phải do người có quyền bấm.
- AI không bao giờ tự đăng bài.

## 8. Thư viện hình ảnh

- Lưới ảnh, tìm kiếm, lọc theo danh mục.
- Gắn ảnh với sản phẩm và nhà cung cấp.
- Hiển thị nguồn ảnh và quyền sử dụng biên tập.
- Đánh dấu ảnh do AI tạo.
- Xem trước ảnh. Sửa alt text.
- Ưu tiên ảnh thật, đã được phép sử dụng của nhà cung cấp.
- **Không dùng ảnh AI tạo** để đại diện cho bằng chứng xác thực, cơ sở sản xuất thật của nhà cung cấp, hoặc tài liệu chứng nhận sản phẩm.

## 9. Cài đặt

**Chung** (giá trị mặc định xem mục 16):
- Trạng thái hoạt động (tạm dừng tự động hóa)
- Ngôn ngữ nội dung (tiếng Anh; cố định trong giai đoạn này)
- Số bài mỗi tuần (1–7) và ngày tạo bài (số ngày chọn phải khớp số bài; mỗi ngày tối đa một bài)
- Giờ tạo bài (theo Asia/Ho_Chi_Minh)
- Ngân sách tháng (USD)
- Chế độ kiểm duyệt (cố định: bắt buộc có người duyệt)

**Nâng cao** (thu gọn mặc định):
- Mô hình AI và trạng thái kết nối (chỉ "Đã cấu hình" hoặc "Chưa cấu hình", không hiện khóa)
- Quản lý chi phí (mục "Chi phí sử dụng AI")
- Giới hạn nghiên cứu (chỉ đọc)
- Nhật ký hoạt động
- Cấu hình kỹ thuật (thử lại, thời gian chờ, phiên bản prompt)

**Quy tắc:**
- Không bao giờ hiển thị API key, dù một phần.
- Có khối **Dừng khẩn cấp toàn bộ Content Studio** ở đầu trang Cài đặt. Mở lại phải tích xác nhận.
- Phân biệt hai hành động:
  - **Tạm dừng tự động hóa**: không chạy tác vụ theo lịch mới, các yêu cầu đang làm vẫn kết thúc, thao tác thủ công vẫn dùng được.
  - **Dừng khẩn cấp**: chặn mọi yêu cầu AI của Content Studio, kể cả thao tác thủ công.
- Không ảnh hưởng dịch thuật, tin nhắn và kiểm tra chứng nhận.

## 10. Ngôn ngữ và UX writing

Áp dụng `docs/ux-writing.md` và `docs/copy-style.md`. Tiếng Việt là ngôn ngữ mặc định của giao diện quản trị. Nội dung bài viết hướng người mua là tiếng Anh.

**Thuật ngữ thống nhất:**

| Tiếng Anh/kỹ thuật | Tiếng Việt trong giao diện |
|---|---|
| Generate Brief | Tạo đề cương |
| Generate Draft | Viết bản nháp |
| Pending Review | Chờ duyệt |
| Missing Evidence | Chưa đủ nguồn xác thực |
| Content Opportunities | Cơ hội nội dung |
| Topic Cluster | Nhóm chủ đề |
| Monthly Budget | Ngân sách tháng |
| AI Usage | Chi phí sử dụng AI |
| Retry | Thử lại |
| Automation | Tự động hóa |

Lưu ý: "Chưa đủ nguồn xác thực" là nhãn biên tập, không phải kết luận về chất lượng nhà cung cấp. Không dùng từ "xác minh" cho nội dung bài viết. Dùng "xác thực" theo `docs/brand-identity.md`.

**Thông báo lỗi:** nói chuyện gì đã xảy ra và người dùng làm gì tiếp theo. Không hiển thị lỗi API thô hay stack trace. Ví dụ: "Không thể tạo đề cương lúc này. Vui lòng thử lại sau vài phút."

## 11. Ngôn ngữ B2B quốc tế (nội dung công khai)

Nội dung công khai cho người mua dùng thuật ngữ thương mại quốc tế:

- Source Products
- Find Suppliers
- Request a Quote
- Post a Buying Request
- Compare Suppliers
- Request a Sample
- Minimum Order Quantity
- Lead Time
- Packaging
- Product Specifications
- Delivery Terms
- Sourcing Guides
- Market Insights

**Không dùng** thuật ngữ bán lẻ không phù hợp: Buy Now, Add to Cart, Hot Deals, Flash Sale.

**Ranh giới pháp lý:** Vexim Trade là nền tảng kết nối tìm nguồn hàng và nhà cung cấp. Không viết rằng Vexim sở hữu hàng tồn kho của nhà cung cấp, bảo đảm giao dịch, hay trực tiếp giao hàng. Dùng đúng thuật ngữ xác thực trong logic xác thực công khai hiện có.

## 12. Bảo mật và quyền

- Mọi thao tác dùng `guard` hoặc `requirePermission` hiện có. Thêm quyền mới theo mẫu `lib/auth/permissions.ts`.
- Không đưa dữ liệu riêng tư (thông tin liên hệ người mua, tin nhắn, email, tài liệu chứng nhận) vào prompt AI.
- Nội dung lấy từ web là dữ liệu không tin cậy. Không để nội dung trang web điều khiển AI.
- Khóa API chỉ ở máy chủ.
- Kiểm thử quyền: người không có quyền không thấy mục và không gọi được hành động.

## 13. Kiểm thử giao diện (bắt buộc trước khi hoàn tất mỗi giai đoạn)

- Desktop, tablet và mobile.
- Trạng thái trống, đang tải, không có quyền, lỗi.
- Tiêu đề tiếng Anh dài.
- Typography tiếng Việt (dấu, xuống dòng).
- Điều hướng bàn phím.
- Nhất quán với CRM hiện có.
- Không có luồng bị trùng lặp.
- Ảnh chụp màn hình cho giao diện đã triển khai. Phân biệt rõ giao diện đã kiểm thử và giao diện đề xuất.

Lệnh tối thiểu: `npm run typecheck`, `npm run check:copy`, `npm run check:brand` (khi có thay đổi icon).

## 14. Phạm vi

- Đặc tả này không cho phép triển khai tính năng ngoài giai đoạn được duyệt.
- Không triển khai trước các giai đoạn tương lai.
- Mọi thay đổi giao diện phải tuân theo tài liệu này.

## 15. Trạng thái triển khai

| Mục | Trạng thái |
|---|---|
| Đặc tả này | Được duyệt là tiêu chuẩn chính thức |
| Điều hướng Quản lý nội dung (3 mục đang hoạt động) | Giai đoạn 2 đã triển khai |
| Trang Tổng quan | Giai đoạn 2 đã triển khai (số liệu thật, không có số giả) |
| Bài viết (tái sử dụng CMS, lịch sử chỉnh sửa) | Giai đoạn 2 đã triển khai |
| Cài đặt nội dung (chung, nâng cao, dừng khẩn cấp, nhật ký) | Giai đoạn 2 đã triển khai |
| Cơ hội nội dung (từ khóa, nhóm chủ đề, đề cương) | Chưa triển khai |
| Thư viện hình ảnh | Chưa triển khai |
| Quy trình ba bước (chọn chủ đề → đề cương → duyệt) | Chưa triển khai |
| Panel rà soát biên tập trong trình soạn | Chưa triển khai |
| AI viết bài, tạo đề cương, tự động tạo bài theo lịch | Chưa triển khai (cron chưa kích hoạt) |

## 16. Quyết định đã chốt (sau bản đặc tả đầu tiên)

| Điểm | Quyết định |
|---|---|
| Tần suất Agent và số bài | Tách hai khái niệm. Agent có thể hoạt động hằng ngày khi được bật; số bài được tạo bị giới hạn bởi "số bài mỗi tuần". Mỗi ngày tối đa một bài. |
| Số bài mỗi tuần | Mặc định 3, cho phép 1–7. |
| Ngày tạo bài | Mặc định Thứ Hai, Thứ Tư, Thứ Sáu. Số ngày chọn phải bằng số bài mỗi tuần. |
| Giờ tạo bài | Mặc định 07:00, theo Asia/Ho_Chi_Minh. |
| Ngôn ngữ nội dung | Mặc định tiếng Anh (cố định trong giai đoạn này). |
| Ngân sách AI | Mặc định 20 USD/tháng. Tháng tính theo giờ Việt Nam. |
| Tự động tạo bài | Tắt. Chưa mở trong giai đoạn 2. |
| Tự động đăng | Tắt. Ràng buộc ở mức CSDL: AI không thể tự xuất bản. |
| Duyệt | Bắt buộc có người duyệt trước khi đăng. |
| Tên mục "Blog" | Đổi thành "Bài viết" trong module. |
| Dừng khẩn cấp | Chặn mọi yêu cầu AI của Content Studio. Không ảnh hưởng dịch thuật, tin nhắn, chứng nhận. |
| Trạng thái "sẵn sàng" | Ghi rõ "Chưa tự động chạy" vì giai đoạn 2 chưa có lịch chạy. Không giả lập trạng thái đang chạy. |


## Kiểm tra bài viết (Phase 4B)
- Khu vực "Kiểm tra bài viết" nằm dưới trình soạn, chỉ hiện với bài do AI soạn.
- Hiển thị bằng tiếng Việt: quyết định, điểm từng tiêu chí, vấn đề kèm gợi ý, danh sách khẳng định cần đối chiếu.
- Không hiển thị JSON, vân tay hay tên trường nội bộ.
- Nút "Kiểm tra bài viết" chạy lớp 1 và lớp 2. Nút "Ghi nhận duyệt biên tập" chỉ hiện khi quyết định là sẵn sàng cho người duyệt.
- "Chỉnh sửa từng đoạn bằng AI" nằm trong khối gập. Người dùng chọn đoạn và thao tác, xem nội dung hiện tại và đề xuất cạnh nhau, rồi chọn Áp dụng hoặc Giữ nguyên.
- "Gợi ý liên kết nội bộ" chỉ hiện trang đã công khai. Mỗi gợi ý có Chèn hoặc Bỏ qua.
- Chưa kiểm trên màn hình 360 px.

## Đề xuất AI trên trang chi tiết ngành (nhóm 4)

- Khu vực "Đề xuất nội dung bằng AI" chỉ hiện với người có quyền quản lý tri thức. Thiếu cơ sở dữ liệu thì hiện thông báo cấu hình, các phần khác của trang vẫn hoạt động.
- Hộp xác nhận: ngành, phạm vi (chỉ nhóm còn thiếu / tổng thể / một nhóm), số nhóm sẽ đề xuất, chi phí tối đa theo ngân sách thật, cảnh báo AI không xác nhận giá, MOQ, chứng nhận hay kinh nghiệm công ty. Nút chính: "Tạo đề xuất"; phụ: "Hủy".
- Kết quả: theo nhóm, mỗi mục có nhãn căn cứ (Có nguồn công khai / Cần kiểm chứng / Câu hỏi cho chuyên gia / Thiếu thông tin), nguồn nếu có, cảnh báo khả năng trùng. Chọn từng mục rồi "Đưa N mục vào bản nháp"; "Bỏ qua" ẩn mục khỏi màn hình.
- Không hiển thị mã kỹ thuật, khóa, hash hay tên bảng.
- Phạm vi mặc định: chưa có kiến thức → tổng thể; đã có kiến thức → bổ sung nhóm còn thiếu. Người dùng vẫn chọn lại trong hộp xác nhận.
- Mỗi mục có "Sửa" để chỉnh tiêu đề và nội dung trước khi đưa vào bản nháp; nội dung sửa được kiểm lại trên máy chủ.


## Trang chi tiết đề cương (nhóm 5B hoàn thiện)

- Thông báo đầu trang: amber khi kiến thức đã dùng thay đổi có ý nghĩa ("Kiến thức ngành hàng đã thay đổi. Vui lòng kiểm tra lại đề cương."); rose khi có điều kiện chặn, với lý do tiếng Việt theo cổng đang áp dụng (duyệt hoặc AI Writer).
- Đề cương cũ không có snapshot: ghi chú trung tính "được tạo trước khi ghi nhận kiến thức đã dùng".
- Khối "Kiến thức được sử dụng" thu gọn trong mục Dàn ý; không hiện hash, digest, ID hay tên bảng.
- Kiểm trên trình duyệt: CHƯA. Xem docs/content-studio-phase-4/13-Browser-Acceptance.md.
