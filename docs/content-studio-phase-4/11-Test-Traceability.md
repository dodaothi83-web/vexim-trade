# Bảng đối chiếu kiểm thử — Phase 4B

Kết quả: `npm run test:content-opportunities` = **222/222 đạt** (không skip) sau lượt 4B.1. Trước đó 192/192. Các ca ghi "Đạt (mức luật)" được kiểm ở tầng quy tắc thuần; chưa có kiểm thử trình duyệt.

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
| 20 | Hết ngân sách hoặc dừng khẩn cấp: không gọi API | Có | editorial-service.test.ts; block-edit.test.ts; review-ai-wiring.test.ts | Dừng khẩn cấp: không gọi AI; Ngân sách hết: không lưu đề xuất và thông báo rõ; đường kiểm duyệt thật: không gọi API khi hết ngân sách hoặc dừng khẩn cấp (4B.1) | Đạt | Ảnh (4C) chưa có |
| 21 | Tự đăng bằng payload giả: từ chối, giữ nháp | Có | action-permissions.test.ts; editorial-service.test.ts | Client không đổi origin, ai_review hay trạng thái qua payload; vai trò không có blog.manage/blog.publish không đăng được; bài chưa duyệt không đăng được (4B.1) | Đạt | |
| 22 | Màn hình 360 px không tràn | Chưa | — | — | Chưa kiểm | Cần kiểm thử trình duyệt; sandbox không có trình duyệt trong lượt này |
| 23 | Nguồn quy định chưa chuyên gia duyệt: chặn xuất bản | Có | editorial-service.test.ts; permissions.test.ts | Biên tập viên soạn và đăng bài nhưng không xác nhận chuyên môn | Đạt | |
| 24 | Lưu nháp rồi xem trang công khai: không lộ nháp/ghi chú/nguồn riêng | Chưa | — | — | Chưa kiểm | Cần kiểm thử trang công khai thật; chưa có trong lượt này |

## C. Migration 20270122 trên PostgreSQL (PGlite)

| Kiểm tra | Covered | Test | Result | Ghi chú |
|---|---|---|---|---|
| Chạy được và lặp lại an toàn | Có | migration-20270122.test.ts | Đạt | Chạy sau 20270120 và 20270121 |
| Unique ai_operation_key | Có | migration-20270122.test.ts | Đạt | NULL vẫn được lặp |
| Budget reservation (trần, vượt trần, nhật ký blocked) | Có | migration-20270122.test.ts | Đạt | Tuần tự |
| Bài thủ công có sẵn trước migration | Có | migration-20270122.test.ts | Đạt | Giữ origin manual, không có khóa AI, nhiều NULL không bị chặn (4B.1) |
| Quyền thực thi RPC (authenticated/anon bị từ chối) | Có | migration-20270122.test.ts | Đạt | |
| Concurrent jobs thật | Một phần | — | Chưa | PGlite là một kết nối; advisory lock chưa được kiểm dưới tranh chấp thật |
| Publication guard ở DB | Không có | migration-20270122.test.ts (ghi nhận khoảng trống) | Khoảng trống | Không có trigger DB; chặn ở tầng ứng dụng (blog-actions) |

Môi trường: PGlite là PostgreSQL biên dịch WASM, đã là dependency của dự án. Không phải PostgreSQL server; chưa chạy trên staging.

## D. Phase 4B.1 — bổ sung trong lượt này

| Kiểm tra | Covered | Test file | Result | Ghi chú |
|---|---|---|---|---|
| Chiều sâu theo mục đích: ngưỡng riêng, fallback, không tăng điểm, không hạ điểm 0 | Có | depth.test.ts | Đạt (7 ca) | Tín hiệu bằng mẫu từ khóa (heuristic) |
| Depth nối vào pipeline: bài nông bị hạ điểm, quyết định đổi, điểm AI gốc lưu | Có | editorial-service.test.ts | Đạt | Integration, dùng store cục bộ và AI mock |
| Intent của chủ đề được truyền vào chiều sâu (PURCHASE_PREPARATION) | Có | editorial-service.test.ts | Đạt | |
| Xác nhận chuyên gia không làm mất lỗi chiều sâu | Có | editorial-service.test.ts | Đạt | |
| Panel CRM đọc chiều sâu, không lộ khóa nội bộ hay vân tay | Có | editorial-service.test.ts | Đạt | Kiểm dữ liệu panel, chưa kiểm trình duyệt |
| Đường AI thật: giữ chỗ, gọi một lần, quyết toán, nhật ký review | Có | review-ai-wiring.test.ts | Đạt | fetch giả lập, không gọi mạng |
| Hết ngân sách / dừng khẩn cấp / đầu ra sai cấu trúc | Có | review-ai-wiring.test.ts | Đạt | |
| Kiểm quyền server action (11 ca) | Có | action-permissions.test.ts | Đạt | Phiên giả lập qua mock.module; logic action thật |
| W320 bản A: BLOCK bằng luật, không gọi AI | Có | w320-demo.test.ts | Đạt | Engine thật |
| W320 bản B: REVISE do chiều sâu 3/4 | Có | w320-demo.test.ts | Đạt | Điểm AI giả lập 2/2 |
| W320 bản C: H1 không có "Buying"; CTA /rfq ra CTA_NOT_ELIGIBLE ở mức REVISE | Có | w320-demo.test.ts | Đạt | Engine thật (ca bổ sung) |
| Thông báo tiếng Việt theo trạng thái (BLOCK, chiều sâu, HUMAN_REVIEW) | Có | w320-demo.test.ts | Đạt | guidanceVi, mẫu có sẵn |
| W320 bản C: HUMAN_REVIEW, chiều sâu 5/4, claim SUPPORTED cần người đối chiếu | Có | w320-demo.test.ts | Đạt | Điểm AI giả lập; không phải chất lượng AI thật |
| Migration: bài thủ công có sẵn không bị ảnh hưởng | Có | migration-20270122.test.ts | Đạt | PGlite cục bộ |
| Chạy test cần cờ `--experimental-test-module-mocks` | — | package.json | — | Đã thêm vào script test:content-opportunities |
| Kiểm trên trình duyệt (360 px, trang công khai) | Chưa | — | Chưa kiểm | Sandbox không có trình duyệt |
| Đánh giá AI thật trên bản W320 | Chưa | — | Chưa kiểm | Không gọi API trong lượt này |

## Phase 4B.2 — truy vết test (cập nhật 4B.2C)

| Yêu cầu | Test | Lệnh |
|---|---|---|
| Duyệt nguyên tử: thay bản cũ và duyệt bản mới trong một transaction; lỗi giữ nguyên bản cũ; không hai bản APPROVED; chống đua | `tests/content-knowledge/atomic-approval.sql.test.ts` (hàm SQL thật trên PGlite) | `npm run test:content-opportunities` |
| Kiểm quyền, người gửi không tự duyệt, CAS, bản hiện hành đổi giữa chừng, đua duyệt, nhật ký | `tests/content-knowledge/workflow.test.ts` | như trên |
| Biên tập bài (blog.manage) và sale không quản lý được tri thức | `workflow.test.ts` | như trên |
| Dịch vụ thật gọi resolver theo categoryId; bản nháp không vào prompt | `tests/content-knowledge/integration.test.ts` | như trên |
| Manifest KB 1.0 không đổi | `npx tsx scripts/kb-manifest.ts` | khớp 10 tệp |

Chưa có test: giao diện (không có trình duyệt trong phiên này), đề xuất AI thủ công, demo Kraft Paper Bags end-to-end, theo dõi phiên bản đã dùng.

## D. Phase 4B.2C (Part 2) — kiểm thử quyền, form, lọc AI, đa ngành

| Requirement | Test file | Test name | Kết quả | Ghi chú |
|---|---|---|---|---|
| Server action kiểm quyền tại thời điểm thao tác; không tin role/user từ client | tests/content-knowledge/server-actions.test.ts | Chưa đăng nhập; sale/editor/viewer; quyền do client gửi bị bỏ qua | 20/20 | Gọi trực tiếp handlers.ts, không qua giao diện |
| Người gửi không tự duyệt | server-actions.test.ts | Admin có cả hai quyền: tự duyệt bị chặn | Đạt | |
| Người duyệt chỉ duyệt, không sửa nội dung | server-actions.test.ts | Người duyệt không sửa được nội dung | Đạt | |
| ID danh mục/phiên bản phải khớp | server-actions.test.ts | categoryId không tồn tại hoặc không khớp | Đạt | Không ghi khi không khớp |
| Revision cũ, payload lỗi, không sửa bản đã duyệt | server-actions.test.ts | Revision cũ; HTML/mẫu biến; sửa APPROVED | Đạt | |
| Băm không khớp không đổi bản đang dùng | server-actions.test.ts | Duyệt lỗi giữ nguyên bản đang dùng | Đạt | |
| Khôi phục thành bản nháp, không ghi đè | server-actions.test.ts | Khôi phục tạo bản nháp; bản nháp mở bị giữ | Đạt | |
| Thu hồi EXECUTE của anon/authenticated | tests/content-knowledge/rpc-grants.sql.test.ts | chỉ service_role được EXECUTE | 1/1 | PGlite; chưa kiểm trên DB thật |
| Quy tắc xác nhận chuyên môn và nguồn xác minh ở máy chủ | server-actions.test.ts | Chỉ người duyệt đặt xác nhận; nguồn không tự thành đã xác minh | Đạt | |
| Dữ liệu hàng nhập, mã trùng, khóa lạ | tests/content-knowledge/form-rows.test.ts | parseRows; giữ nguyên nhóm khi form thiếu | 5/5 | |
| Lọc AI: chỉ kinh nghiệm công khai, đã xác nhận, không mẫu, danh mục công khai | tests/content-knowledge/ai-filter.test.ts | 8 ca gồm lưu trữ, status/is_published không nhất quán, cha lưu trữ | 8/8 | Allowlist ở máy chủ |
| Request AI gửi đi không chứa dữ liệu không đủ điều kiện | tests/content-knowledge/integration.test.ts | Request gửi đi thật (fetch giả) | 4/4 | Chạy với --conditions=react-server |
| Ngành mới hoàn toàn và kế thừa không lẫn | tests/content-knowledge/multi-industry-acceptance.test.ts | 4 ca, fixture cô lập | 4/4 | Không có tên ngành cố định trong mã engine |
| Giao diện trên trình duyệt thật | — | — | Chưa kiểm | Sandbox không tải được trình duyệt |
| A1: mọi nhóm tri thức có marker; nhóm không công khai, bản nháp, danh mục không công khai không đi ra prompt | tests/content-knowledge/field-visibility.test.ts | 14 ca (payload đã chiếu, prompt thật, catalog, hash) | 14/14 | Fixture hợp lệ theo schema có kiểm riêng |
| A1: request HTTP gửi OpenAI (fetch giả) không chứa marker của nhóm chưa công khai, bản nháp, danh mục archived | tests/content-knowledge/outgoing-request.test.ts | 3 ca đi qua researchBrief | 3/3 | Nhóm công khai chưa render: xem ghi chú B4 |
| A2: ma trận truy cập hàng đợi duyệt theo vai trò; người không duyệt không ghi được | tests/content-knowledge/review-access.test.ts | editor, sale, viewer, sourcing, supplier, anon bị từ chối | 7/7 (gồm luồng) | Chưa kiểm trên trình duyệt |
| A2: gửi → hàng đợi đếm đúng → duyệt → lịch sử; người gửi không tự duyệt; từ chối bắt buộc lý do | tests/content-knowledge/review-access.test.ts | Store thật, handler, đếm ghi DB | 7/7 | |
| A3: liên kết thông số bằng khóa ổn định; đổi tên, xóa, NCC thêm, giữ kiến thức, lưu lại từ form không mất liên kết | tests/content-knowledge/spec-links.test.ts | 7 ca | 7/7 | Đơn vị không kiểm được (catalog không có đơn vị) |
| A4: 8 ngành độc lập đi qua resolver → prompt; không lẫn; nháp/nội bộ bị loại; kế thừa; ngành thiếu báo thiếu | tests/content-knowledge/industry-matrix.test.ts | 8 ngành + 3 ca | 11/11 | Fixture, không phải dữ liệu thật |

## E. Phase 4B.2C nhóm 4 — đề xuất tri thức bằng AI (B1–B9)

| Kịch bản | Test | Cách kiểm | Kết quả | Ghi chú |
|---|---|---|---|---|
| S01 thành công: một lần gọi AI, nhãn căn cứ, nguồn hợp lệ, quyết toán | tests/content-knowledge/ai-proposal.test.ts | fetch giả, store Local thật | đạt | |
| S02 ít dữ liệu | ai-proposal.test.ts | ngành chưa có nội dung công khai, phạm vi tổng thể | đạt | |
| S03 chưa có sản phẩm công khai | ai-proposal.test.ts | catalog rỗng vẫn chạy | đạt | |
| S04 kế thừa nhiều cấp | ai-proposal.test.ts | ngữ cảnh gộp theo chuỗi cha; con không chép dữ liệu cha | đạt | |
| S05 sai schema | ai-proposal.test.ts | job thất bại, không ghi nội dung, vẫn quyết toán | đạt | |
| S06 nguồn không hợp lệ | ai-proposal.test.ts | nguồn chưa xác minh/bịa bị loại; bằng chứng không nguồn bị hạ cấp | đạt | |
| S07 AI tự nhận verified | ai-proposal.test.ts | mục bị loại (claims_verified) | đạt | |
| S08 AI gán kinh nghiệm Vexim | ai-proposal.test.ts | mục bị loại (vexim_experience) | đạt | |
| S09 timeout | ai-proposal.test.ts | 3 lần gọi (1 + 2 thử lại), job thất bại, nhật ký error | đạt | |
| S10 rate limit | ai-proposal.test.ts | 429 thử lại có giới hạn | đạt | |
| S11 thiếu ngân sách | ai-proposal.test.ts | từ chối trước khi tạo job; 0 lần gọi | đạt | |
| S12 dừng khẩn cấp | ai-proposal.test.ts | từ chối trước khi tạo job; 0 lần gọi | đạt | |
| S13 thiếu quyền | ai-proposal.test.ts | sale và phiên trống bị từ chối; 0 lần gọi | đạt | |
| S14 nhấn hai lần | ai-proposal.test.ts | cùng mã yêu cầu → 1 lần gọi | đạt | |
| S15 hai request cùng lúc | ai-proposal.test.ts | DB chỉ cho một job chạy; 1 lần gọi | đạt | |
| S16 refresh sau hoàn thành | ai-proposal.test.ts | đọc lịch sử, gửi lại mã cũ không gọi AI | đạt | |
| S17 sửa khi AI chạy | ai-proposal.test.ts | bản nháp mới xuất hiện giữa chừng → áp dụng bị chặn | đạt | |
| S18 bản nháp đổi revision | ai-proposal.test.ts | revision đổi → stale | đạt | |
| S19 áp dụng một phần | ai-proposal.test.ts | chỉ mục đã chọn vào bản nháp | đạt | |
| S20 bỏ qua toàn bộ | ai-proposal.test.ts | không tạo bản nháp, không gọi AI thêm | đạt | |
| S21 không đổi APPROVED | ai-proposal.test.ts | bản duyệt giữ hash, revision, payload | đạt | |
| S22 không tự duyệt | ai-proposal.test.ts | bản nháp DRAFT, không có người duyệt | đạt | |
| S23 không tự xuất bản | ai-proposal.test.ts | danh mục và bài viết không đổi | đạt | |
| S24 không lộ nội bộ | ai-proposal.test.ts | nhóm nội bộ, bản nháp, nguồn chưa xác minh, email không vào request | đạt | |
| S25 không lẫn ngành | ai-proposal.test.ts | ngành khác không vào request; nhắc tới ngành khác bị loại | đạt | |
| S26 danh mục lưu trữ | ai-proposal.test.ts | từ chối, 0 lần gọi | đạt | Bổ sung |
| S27 dữ liệu chưa phân loại | ai-proposal.test.ts | không vào request | đạt | Bổ sung |
| Kiểm đầu ra (2 ca) và áp dụng không ghi đè | ai-proposal.test.ts | thuần, không I/O | đạt | |
| Khóa idempotency, một job/ngành, ràng buộc phạm vi, feature knowledge, chạy migration hai lần | tests/content-knowledge/ai-jobs.sql.test.ts | PGlite nạp migration 20270123 và 20270126 | 1/1 | Không chạy production |

Giới hạn: chỉ mock OpenAI. Chưa kiểm hộp xác nhận và khu vực kết quả trên trình duyệt.

### Bổ sung nhóm 4 (sửa trước khi áp dụng, demo bốn ngành)

| Kiểm thử | Tệp | Kết quả | Ghi chú |
|---|---|---|---|
| Demo Cashew, Kraft, Bamboo, Industrial Fasteners: mỗi ngành một lần gọi AI, không lẫn dấu ngành, reserve/settle đúng | tests/content-knowledge/ai-demo.test.ts | 1/1 | Fixture kiểm thử, không phải dữ liệu thật |
| Ốc vít công nghiệp thiếu kiến thức: chỉ đề xuất nhóm còn thiếu, không ghi đè tổng quan đã duyệt | ai-demo.test.ts | 1/1 | |
| Sửa mục trước khi áp dụng: sửa hợp lệ được áp dụng; sửa tự xác nhận/kinh nghiệm Vexim bị chặn, không tạo bản nháp | ai-demo.test.ts | 1/1 | |


### Bổ sung nhóm 5B (kiến thức đã dùng trong đề cương)

| Kiểm thử | Tệp | Kết quả | Ghi chú |
|---|---|---|---|
| So sánh: không đổi thì không báo; đổi bản đang dùng là quan trọng; đổi thuộc tính, cấu trúc, nguồn hết hạn, chính sách là quan trọng; fingerprint đổi đơn thuần là nhỏ; đề cương cũ là chưa ghi nhận | tests/content-opportunities/knowledge-usage.test.ts | 6/6 | Thuần |
| Hiển thị không lộ hash, fingerprint, ID, tên trường nội bộ; nguồn ghi "Kế thừa từ …" | knowledge-usage.test.ts | 1/1 | |
| Store Local + resolver thật: snapshot bản cha (kế thừa); bản nháp chờ duyệt không báo; duyệt nguyên tử bản mới của cha thì báo quan trọng | knowledge-usage.test.ts | 1/1 | Chỉ kiểm đường đọc, không gọi AI |
| Đề cương đã lưu trữ không báo; đề cương cũ không snapshot không báo | knowledge-usage.test.ts | 1/1 | |

Giới hạn: chưa có kiểm thử đi qua luồng AI đầy đủ (ghi snapshot khi AI trả đề cương) và chưa kiểm trên trình duyệt.

### Nghiệm thu Phase 4B.2C (lớp 1 — service integration, và hoàn thiện 5B)

| Nhóm | Tệp | Kết quả | Ghi chú |
|---|---|---|---|
| 5B: ảnh hưởng có chọn lọc (cha đổi, con ghi đè, ngành khác, nội bộ, metadata, bản nháp) | tests/content-opportunities/knowledge-impact.test.ts | 7/7 | Resolver thật, store Local thật |
| 5B: researchBrief với OpenAI mock: snapshot khớp đoạn gửi AI, không lộ nội bộ, phát hiện đổi giữa lúc AI chạy | knowledge-impact.test.ts | 2/2 | Mock OpenAI, đếm lần gọi |
| 5B: cổng A/B/C, đề cương cũ không tạo snapshot giả | knowledge-impact.test.ts | 2/2 | Kiểm ở gateFor và briefKnowledgeChange |
| 5B: hàm thuần (so sánh, đọc snapshot, hiển thị không lộ mã) | tests/content-opportunities/knowledge-usage.test.ts | 3/3 | |
| Nhóm 6: Kraft Paper Bags B01–B14 | tests/content-knowledge/kraft-acceptance.test.ts | 14/14 | Bảng: data/kraft-acceptance-results.tsv |
| Hồi quy W320 (BLOCK, REVISE, HUMAN_REVIEW) | tests/content-opportunities/w320-demo.test.ts | 4/4 | |
| Tám ngành hàng (fixture) | tests/content-knowledge/multi-industry-acceptance.test.ts | 4/4 | |
| Chống gọi trùng, idempotency | tests/content-opportunities/idempotency.test.ts | nằm trong 447/0 | |
| Đề xuất tri thức AI (25 kịch bản) | tests/content-knowledge/ai-proposal.test.ts | nằm trong 447/0 | |

Tổng: `test:content-opportunities` 449/0 (sau sửa phân loại A/B/C theo quyền công khai; Kraft 15/15 gồm B01–B14).

Chưa có: lớp 2 (database trên Supabase thật); lớp 3 (trình duyệt). Xem docs/content-studio-phase-4/13-Browser-Acceptance.md.

| 5B: phần đã dùng bị thu hồi quyền → C; mất nội dung khi quyền còn → B; đổi version ID không đổi nội dung → A | tests/content-opportunities/knowledge-usage.test.ts, knowledge-impact.test.ts | 3/3 và Mức C | Sau sửa phân loại theo quyền công khai |
