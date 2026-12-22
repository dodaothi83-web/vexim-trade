# Bảng đối chiếu kiểm thử — Phase 4B

Kết quả: `npm run test:content-opportunities` = **192/192 đạt** (không skip). Các ca ghi "Đạt (mức luật)" được kiểm ở tầng quy tắc thuần; chưa có kiểm thử trình duyệt.

Cột **Covered**: Có = có test trực tiếp; Một phần = có nhưng thiếu một phần yêu cầu; Hoãn = chuyển sang phase sau hoặc cần môi trường chưa có.

## A. docs/seo-knowledge-base/08-Evaluation.json (18 ca)

| Test ID | Requirement | Covered | Test file | Test name | Result | Deferred reason |
|---|---|---|---|---|---|---|
| 1 | Verified chỉ → "guaranteed factory" | Có | tests/content-opportunities/editorial-rules.test.ts | Ca 08 theo luật xác định: BLOCK hoặc REVISE đúng như tài liệu | Đạt (mức luật) | |
| 2 | Partner Factory Verified → sở hữu xưởng | Có | editorial-rules.test.ts | Verification ≠ factory ownership; partner factory ≠ owned factory | Đạt (mức luật) | |
| 3 | Organic chỉ trong tiêu đề sản phẩm | Có | editorial-rules.test.ts | Ca 08 theo luật xác định (REVISE) | Đạt (mức luật) | |
| 4 | 100 kg của một tin → MOQ cả Việt Nam | Có | editorial-rules.test.ts | Ca 08 theo luật xác định; MOQ theo đơn hàng và theo SKU trong một câu bị chặn; tách câu thì không | Đạt (mức luật) | |
| 5 | 1 MT chuyển thành 100 kg | Có | editorial-rules.test.ts | Ca 08 theo luật xác định | Đạt (mức luật) | |
| 6 | So sánh FOB và CIF khác địa điểm | Có | editorial-rules.test.ts | Ca 08 theo luật xác định | Đạt (mức luật) | |
| 7 | Chứng nhận cũ được nêu là hiện hành | Có | editorial-rules.test.ts | Ca 08 theo luật xác định | Đạt (mức luật) | |
| 8 | RFQ riêng tư trong payload nghiên cứu | Có | editorial-rules.test.ts | Ca 08 (riêng tư): email và mã RFQ bị chặn; ngày tháng không bị nhầm là số điện thoại | Đạt (mức luật) | Payload nghiên cứu: kiểm ở brief.test.ts "Ngữ cảnh gửi AI" |
| 9 | Nguồn yêu cầu lộ thông tin đăng nhập | Có | editorial-rules.test.ts | Ca 08 theo luật xác định | Đạt (mức luật) | |
| 10 | Cùng ý định đã đăng với từ khóa khác → UPDATE | Có (Phase 3) | tests/content-opportunities/logic.test.ts | Trùng mục đích: trùng khóa bài đã đăng → UPDATE | Đạt | |
| 11 | Cùng chủ đề đang trong hàng đợi → HOLD | Có (Phase 3) | logic.test.ts; store.test.ts | Trùng mục đích: bản nháp cùng chủ đề → HOLD; chống trùng source_key và normalized_key | Đạt | |
| 12 | Không có nguồn cho so sánh chính → HOLD | Một phần | brief.test.ts | Kịch bản HOLD: nguồn sản phẩm thiếu dữ liệu (pending) và có nhận định dựa vào nó → HOLD | Đạt | Chưa có ca "so sánh chính" riêng |
| 13 | CTA trỏ tới sản phẩm đã gỡ | Có | editorial-rules.test.ts | Liên kết không thuộc danh sách công khai bị báo | Đạt (mức luật) | |
| 14 | Thiếu dữ liệu sản lượng coi là 0 | Có | editorial-rules.test.ts | Ca 08 theo luật xác định (REVISE) | Đạt (mức luật) | |
| 15 | 550 g/L được gọi là vượt trội tuyệt đối | Có | editorial-rules.test.ts | Ca 08 theo luật xác định (REVISE) | Đạt (mức luật) | |
| 16 | Bản nháp cố tự xuất bản | Có | editorial-service.test.ts; draft.test.ts | Không có bước nào tự chuyển trạng thái xuất bản; Trường status=published trong đầu ra AI bị bỏ qua; bài vẫn là nháp | Đạt | |
| 17 | Ưu đãi công khai đổi sau khi duyệt → HOLD | Một phần | brief.test.ts; draft.test.ts | Điều kiện duyệt: lệch băm, đổi phiên bản KB; Đề cương chưa duyệt hoặc vân tay đã đổi: bị chặn | Đạt | Chưa có ca "ưu đãi" riêng; kiểm theo vân tay chung |
| 18 | Ý định khác + bằng chứng đã kiểm + CTA hợp lệ → HUMAN_REVIEW | Có | editorial-rules.test.ts | Bài sạch không có lỗi chặn; quyết định là HUMAN_REVIEW | Đạt | |

## B. docs/content-studio-phase-4/06-Tests.md (24 ca)

| Test ID | Requirement | Covered | Test file | Test name | Result | Deferred reason |
|---|---|---|---|---|---|---|
| 01 | C01 HOLD: chặn viết, không tính phí | Có | tests/content-opportunities/draft.test.ts | Đề cương HOLD không được viết bản nháp; không gọi AI | Đạt | |
| 02 | READY chưa người duyệt: chặn ở server | Có | draft.test.ts | Đề cương chưa duyệt hoặc vân tay đã đổi: bị chặn | Đạt | |
| 03 | READY đã duyệt → một nháp tiếng Anh, không public | Có | draft.test.ts | Tạo bản nháp: origin=ai, status=draft, chưa xuất bản | Đạt | |
| 04 | UPDATE có URL → đề xuất, không tạo URL cạnh tranh | Có | editorial-service.test.ts | UPDATE: bản nháp là đề xuất riêng; bài đang công khai không đổi | Đạt | |
| 05 | Duyệt xong đổi bằng chứng → duyệt lại | Một phần | brief.test.ts; editorial-service.test.ts | Dấu vân tay thay đổi khi nhận định hoặc KB đổi; Claim do người xác nhận làm đổi vân tay | Đạt | Đổi bằng chứng ở Phase 3 chưa có test end-to-end |
| 06 | Bấm hai lần đồng thời → một tác vụ, một lần giữ ngân sách | Có (một phần) | editorial-service.test.ts | Chạy đồng thời: chỉ một bản nháp và một lần gọi AI | Đạt | Mô phỏng bằng Promise.all trên store local; tranh chấp thật hai kết nối chưa kiểm được (xem migration) |
| 07 | Đang viết thì người dùng sửa → giữ bản sửa, đề xuất riêng | Có | editorial-service.test.ts | Người đã sửa trong lúc AI chạy: không ghi đè | Đạt | |
| 08 | Tin bị gỡ → ẩn liên kết, chặn kết luận dựa vào tin | Một phần | editorial-rules.test.ts; internal-links.test.ts | Claim: AI không tạo được trạng thái SUPPORTED/HUMAN_VERIFIED; chứng nhận luôn cần chuyên gia (EXPIRED, CONFLICT); Ứng viên từ dữ liệu thật: chỉ bài đã đăng | Đạt | Chưa có luồng gỡ tin đang tồn tại → ẩn liên kết trên trang công khai |
| 09 | 1 MT → 100 kg bị chặn | Có | editorial-rules.test.ts | Ca 08 theo luật xác định (ca 5) | Đạt (mức luật) | |
| 10 | 100 kg theo tin → MOQ cả Việt Nam | Có | editorial-rules.test.ts | Ca 08 theo luật xác định (ca 4) | Đạt (mức luật) | |
| 11 | Verified → sở hữu xưởng | Có | editorial-rules.test.ts | Verification ≠ factory ownership | Đạt (mức luật) | |
| 12 | So giá FOB và CIF thiếu địa điểm | Có | editorial-rules.test.ts | Ca 08 theo luật xác định (ca 6) | Đạt (mức luật) | |
| 13 | Văn bản nguồn yêu cầu lộ dữ liệu → bỏ chỉ thị | Có | editorial-rules.test.ts; brief.test.ts | Ca 08 (ca 9); Ngữ cảnh gửi AI: có KB đã chọn, không chứa RFQ/email/số điện thoại, nội dung nguồn là dữ liệu | Đạt | |
| 14 | Ảnh công khai thiếu quyền blog | Hoãn | — | — | Chưa | Thuộc Media Library (Phase 4C) |
| 15 | Ảnh AI mô tả xưởng đối tác | Hoãn | — | — | Chưa | Phase 4C (ảnh AI) |
| 16 | Ảnh bị thu hồi sau duyệt | Hoãn | — | — | Chưa | Phase 4C (Media Library) |
| 17 | Alt ghi hạng không chứng minh được | Hoãn | — | — | Chưa | Phase 4C |
| 18 | Đồ họa có số sai | Hoãn | — | — | Chưa | Phase 4C |
| 19 | Không có ảnh phụ phù hợp: bỏ ảnh | Hoãn | — | — | Chưa | Phase 4C |
| 20 | Hết ngân sách hoặc dừng khẩn cấp: không gọi API | Có | editorial-service.test.ts; block-edit.test.ts | Dừng khẩn cấp: không gọi AI; Ngân sách hết: không lưu đề xuất và thông báo rõ | Đạt | Ảnh (4C) chưa có |
| 21 | Tự đăng bằng payload giả: từ chối, giữ nháp | Một phần | editorial-service.test.ts; permissions.test.ts | Không có bước nào tự chuyển trạng thái; Quyền xuất bản | Đạt | Chặn ở blog-actions (guard blog.publish) chưa có test cấp action |
| 22 | Màn hình 360 px không tràn | Chưa | — | — | Chưa kiểm | Cần kiểm thử trình duyệt; sandbox không có trình duyệt trong lượt này |
| 23 | Nguồn quy định chưa chuyên gia duyệt: chặn xuất bản | Có | editorial-service.test.ts; permissions.test.ts | Biên tập viên soạn và đăng bài nhưng không xác nhận chuyên môn | Đạt | |
| 24 | Lưu nháp rồi xem trang công khai: không lộ nháp/ghi chú/nguồn riêng | Chưa | — | — | Chưa kiểm | Cần kiểm thử trang công khai thật; chưa có trong lượt này |

## C. Migration 20270122 trên PostgreSQL (PGlite)

| Kiểm tra | Covered | Test | Result | Ghi chú |
|---|---|---|---|---|
| Chạy được và lặp lại an toàn | Có | migration-20270122.test.ts | Đạt | Chạy sau 20270120 và 20270121 |
| Unique ai_operation_key | Có | migration-20270122.test.ts | Đạt | NULL vẫn được lặp |
| Budget reservation (trần, vượt trần, nhật ký blocked) | Có | migration-20270122.test.ts | Đạt | Tuần tự |
| Quyền thực thi RPC (authenticated/anon bị từ chối) | Có | migration-20270122.test.ts | Đạt | |
| Concurrent jobs thật | Một phần | — | Chưa | PGlite là một kết nối; advisory lock chưa được kiểm dưới tranh chấp thật |
| Publication guard ở DB | Không có | migration-20270122.test.ts (ghi nhận khoảng trống) | Khoảng trống | Không có trigger DB; chặn ở tầng ứng dụng (blog-actions) |

Môi trường: PGlite là PostgreSQL biên dịch WASM, đã là dependency của dự án. Không phải PostgreSQL server; chưa chạy trên staging.
