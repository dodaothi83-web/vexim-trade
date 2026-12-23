# Content Studio — Kiến trúc tri thức

Tài liệu này mô tả nơi lưu tri thức dùng cho viết và kiểm duyệt bài. Phiên bản hiện tại: KB **1.0** (khớp manifest, 10 tệp).

## Các lớp
1. **Tri thức nền** — `docs/seo-knowledge-base/`: quy tắc viết, schema đề cương, tiêu chí đánh giá (`08-Evaluation.json`), bảng claim. Có manifest kiểm tra bằng `scripts/kb-manifest.ts --check`. Không sửa khi chưa cập nhật manifest.
2. **Đề cương đã duyệt** — `seo_briefs`: mỗi đề cương ghi `fingerprint`, `kb_version` và revision đã duyệt. Bản nháp chỉ được viết từ đề cương APPROVED/READY đúng revision.
3. **Bản nháp** — bảng `posts` với `origin = 'ai'`, khóa `ai_operation_key` duy nhất, metadata trong `ai_review`. Trạng thái claim lưu tại `ai_review.claims` (mặc định `UNVERIFIED`).
4. **Kết quả kiểm duyệt** — `ai_review.editorial`: quyết định, điểm, vấn đề, vân tay nội dung. `ai_review.human_approval` và `ai_review.expert_fingerprint` ghi xác nhận của người.

## Quy tắc truy cập
- AI không được đặt `HUMAN_VERIFIED`, không được đặt `PUBLISHED`.
- Xác nhận của người gắn với vân tay nội dung; đổi nội dung là mất hiệu lực.
- Dữ liệu riêng tư (RFQ, email, số điện thoại) không đưa vào payload gửi AI.

## Không làm trong phase này
Media Library và ảnh AI thuộc phase khác. Không thêm nguồn tri thức ngoài manifest KB mà không cập nhật version.

## Duyệt tri thức ngành (cập nhật 4B.2C)

- Vòng đời: nháp → chờ duyệt → đã duyệt (thay bản duyệt cũ, bản cũ thành SUPERSEDED) → từ chối (cần lý do) → lưu trữ. Không ghi đè bản đã duyệt.
- Duyệt là một thao tác nguyên tử ở cả Local và Supabase (hàm `approve_category_knowledge_version`, migration 20270124). Hàm kiểm revision, trạng thái, băm nội dung và bản hiện hành, rồi ghi nhật ký. Người gửi không tự duyệt được.
- Quyền dùng lại có sẵn: quản lý tri thức = `seo.manage`; duyệt = `blog.expert_review`. Chưa tách được duyệt biên tập khỏi xác nhận chuyên môn.
- Bản duyệt chỉ được đưa vào prompt đề cương. Bản nháp và bản bị từ chối không bao giờ được dùng.

## Kiểm kê quyền dữ liệu trước khi gửi AI (Phase 4B.2C, A1)

Nguyên tắc: lọc bằng allowlist trên máy chủ (`lib/content-knowledge/ai-sections.ts`), không dựng prompt rồi xóa. Bốn khía cạnh độc lập: trạng thái duyệt (bản `APPROVED`), quyền sử dụng (`section_usage`), tình trạng bằng chứng (`verification`, `confirmation`), phạm vi áp dụng (`scope`, `scope_note`). Đã duyệt không mặc nhiên là công khai.

Danh mục được coi là công khai khi `status = published` và `is_published !== false`, hoặc (dữ liệu cũ không có `status`) `is_published === true`. `archived` luôn không công khai (`isCategoryPublicForAi`). Bản nháp, chờ duyệt, bị thay thế, bị từ chối không bao giờ vào AI.

| Trường / nhóm | Nguồn | Quyền tối thiểu để gửi AI | Điều kiện khác | Cơ chế lọc | Kiểm thử |
|---|---|---|---|---|---|
| Tổng quan ngành hàng | biên tập viên | `overview` = công khai | bản APPROVED, danh mục công khai | allowlist | field-visibility, outgoing-request |
| Thuật ngữ | biên tập viên | `terminology` = công khai | | allowlist | field-visibility |
| Phân loại sản phẩm | biên tập viên | `classifications` = công khai | | allowlist | field-visibility |
| Thuộc tính và đơn vị | biên tập viên | `attributes` = công khai | | allowlist | field-visibility |
| Thông số bổ sung | biên tập viên | `specs` = công khai | `field_key` chỉ là khóa ổn định | allowlist; bỏ `source_ids`, `reviewed_on` | field-visibility |
| Câu hỏi người mua | biên tập viên | `buyer_questions` = công khai | | allowlist | field-visibility, outgoing-request |
| Tiêu chí NCC | biên tập viên | `supplier_criteria` = công khai | | allowlist | field-visibility |
| Điều kiện thương mại | biên tập viên | `commercial_terms` = công khai | | allowlist | field-visibility, outgoing-request |
| Tiêu chuẩn, chứng nhận, bằng chứng | biên tập viên | `standards` = công khai | chủ đề pháp lý luôn cần chuyên gia | allowlist | field-visibility |
| Rủi ro | biên tập viên | `risks` = công khai | | allowlist | field-visibility |
| Nguồn | biên tập viên | `sources` = công khai | chỉ loại `standard`, `regulation`, `association`, `public_document` và đã xác minh; bỏ `note` | allowlist | field-visibility |
| Ghi chú biên tập | biên tập viên | `notes` = công khai | | allowlist | field-visibility |
| Kinh nghiệm thương mại | người xác nhận | `experiences` = công khai | `usage=public`, `confirmation=confirmed`, không mẫu; bỏ `evidence_basis`, `confirmed_by`, `reviewed_on` | allowlist + `selectAiExperiences` | ai-filter, integration, field-visibility |
| Kế thừa | hệ thống | theo cha | cha phải công khai và đã duyệt | resolver trên payload đã chiếu | multi-industry-acceptance |
| Metadata (người tạo, duyệt, lý do, hash, `exclude_inherited`, `section_usage`) | hệ thống | không bao giờ | | không nằm trong allowlist | field-visibility |
| Thông số catalog (`product_fields`) | quản trị catalog | tên và lựa chọn, bỏ trường do NCC thêm | danh mục công khai | `catalogFieldsForAi` | field-visibility |
| Dữ liệu chưa phân loại | — | không gửi | | thiếu `section_usage` = chưa phân loại | field-visibility |

Ghi chú: renderer prompt hiện chỉ đưa vào prompt các nhóm tổng quan, thuật ngữ, câu hỏi người mua, điều kiện thương mại, rủi ro, kinh nghiệm và catalog. Các nhóm phân loại, thuộc tính, tiêu chí NCC, tiêu chuẩn, ghi chú, nguồn, thông số đã được chiếu qua allowlist nhưng chưa được render vào prompt; sẽ bổ sung trong nhóm B4 bằng cùng allowlist.

Quyền sử dụng được đặt trong trình biên tập, mục "Dùng cho trợ lý AI". Dữ liệu cũ không có quyền sẽ không đi ra AI cho đến khi được phân loại. Không có migration: `section_usage` là khóa tùy chọn trong payload, bỏ khỏi bản băm khi rỗng nên hash cũ không đổi (xem `contentHash` cơ sở `1076abfa…`).

## Thông số động gắn với product_field (A3)

Liên kết bằng khóa ổn định `field_key` (không bằng nhãn). Hàm `specLinks` (`lib/content-knowledge/spec-links.ts`) cho ba trạng thái: liên kết, không liên kết (thông số bổ sung), thiếu trường. Đổi tên trường giữ nguyên liên kết vì nhãn lấy từ catalog hiện tại. Xóa trường hoặc đổi mã: kiến thức vẫn được giữ, trình biên tập hiện cảnh báo và giữ một lựa chọn "Trường đã mất khỏi danh mục" để lưu không làm mất liên kết. Trường do nhà cung cấp thêm không liên kết được. Chỉ đọc catalog; không ghi `product_fields`.

Hạn chế đã biết: `ProductAttributeField` không có đơn vị, nên việc đổi đơn vị của trường không được phát hiện tự động; đơn vị của thông số là dữ liệu kiến thức riêng.

## Kiểm thử đa ngành bằng hành vi (A4)

`tests/content-knowledge/industry-matrix.test.ts`: 8 ngành fixture độc lập (không phải production), đi qua cùng đường resolver → prompt. Mỗi ngành có marker riêng cho nội dung công khai, bản nháp và nội bộ.

| Ngành | Nội dung công khai | Sẵn sàng | Nháp/nội bộ bị loại | Lẫn sang ngành khác | Thông số catalog |
|---|---|---|---|---|---|
| Cashew Kernels | Có | APPROVED | Có | 0 | 1 (Cỡ hạt điều) |
| Black Pepper | Có | APPROVED | Có | 0 | 1 (Độ cay ASTA) |
| Kraft Paper Bags | Có | APPROVED | Có | 0 | 1 (Định lượng giấy) |
| Cotton T-shirts | Có | APPROVED | Có | 0 | 2 |
| Wooden Furniture | Có | APPROVED | Có | 0 | 1 (Loại gỗ) |
| Ceramic Tiles | Có | APPROVED | Có | 0 | 1 (Nhóm hút nước) |
| Industrial Fasteners | Chưa có, báo thiếu | INCOMPLETE | Có | 0 | 1 (Kích thước ren) |
| Bamboo Cutting Boards (ngành mới) | Có | APPROVED | Có | 0 | 1 (Loài tre) |

Kiểm kèm: ngành con chưa có nội dung riêng nhận nội dung đã duyệt của cha; ngành có nội dung riêng ghi đè cha; ngành khác nhóm không nhận; ngành mới không có kiến thức báo thiếu; mã engine không chứa tên ngành cố định. 11/11.

## Đề xuất tri thức bằng AI (Phase 4B.2C nhóm 4)

- Thủ công: chỉ chạy khi người quản lý bấm "Tạo đề xuất" trong hộp xác nhận. Mở trang, làm mới hay chuyển tab không gọi AI.
- Phạm vi: tổng thể, chỉ nhóm còn thiếu (theo nội dung công khai đã chiếu), hoặc một nhóm. Nhóm thông số, nguồn và kinh nghiệm không nằm trong đề xuất.
- Ngữ cảnh gửi đi: nội dung công khai đã chiếu qua allowlist A1 (gộp theo chuỗi tổ tiên, con đè cha ở trường có nội dung), nguồn đã xác minh và công khai, thuộc tính đã công khai, tên sản phẩm công khai. Không gửi bản nháp, nhóm nội bộ, nguồn chưa xác minh, email, giá mua, RFQ, kinh nghiệm.
- Đầu ra: Structured Outputs; server kiểm lại nhóm/trường, độ dài, nguồn, nhận diện tự xác nhận, kinh nghiệm công ty, URL, nhắc tới ngành khác. Mục bằng chứng không có nguồn hợp lệ, hoặc có số liệu/giá/chứng nhận/điều kiện pháp lý, bị hạ thành cần kiểm chứng.
- Áp dụng: chọn từng mục → bản nháp mới qua workflow (`origin: ai_proposal`). Không ghi đè trường đã có chữ; mục trùng không áp dụng; có bản mở thì không áp dụng; dữ liệu đổi sau khi AI chạy thì phải đề xuất lại. Không duyệt, không đổi bản đã duyệt.
- Chi phí: `runStudioAi` (feature `knowledge`), ngân sách chung Content Studio, dừng khẩn cấp và quyết toán như các tính năng AI khác.


## Đề cương: kiến thức đã dùng, ảnh hưởng và cổng (nhóm 5B hoàn thiện)

- Nguồn sự thật: đoạn tri thức thực sự gửi cho AI, sau lọc allowlist và giới hạn độ dài. Snapshot trong meta đề cương chỉ lưu SHA-256 của đoạn đó, tên danh mục, số phiên bản, nhãn thuộc tính công khai và thời điểm đối chiếu. Không lưu nội dung, không lưu hash phiên bản vào giao diện.
- Ba mức: A (digest giống) không ảnh hưởng; B (digest khác) cần rà soát và nghiên cứu lại trước khi duyệt hoặc viết bài; C (điều kiện bắt buộc không đạt) chặn tại server: thu hồi tri thức đã dùng, nguồn bắt buộc hết hạn, ngành không công khai, không xác minh được điều kiện.
- Đề cương cũ không có snapshot: không tạo snapshot giả; được duyệt để giữ lịch sử nhưng chặn AI Writer.
- Kiểm tại server: `approveBrief` và `createAiDraftFromBrief` gọi `knowledgeGateFor`. Giao diện chỉ hiển thị lý do.
- Giới hạn: đề cương đã duyệt bị lỗi thời không thể nghiên cứu lại trực tiếp (quy tắc hiện có); cần bỏ duyệt trước.

## Kraft Paper Bags (nghiệm thu lớp 1)

Chuỗi 14 bước trong tests/content-knowledge/kraft-acceptance.test.ts chạy trên store Local, resolver thật, workflow thật, dịch vụ đề xuất AI và researchBrief với OpenAI mock. Không có lỗi mã nguồn mới được phát hiện trong nghiệm thu này.
