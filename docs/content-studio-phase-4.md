# Content Studio · Phase 4 · Bước 4A (viết bản nháp thủ công)

Ngày: 18/12/2026. Phạm vi: chỉ 4A. Dừng sau 4A; chưa làm 4B trở đi.

## Đã làm

- `lib/content-opportunities/draft-rules.ts`: luật thuần. Điều kiện viết (APPROVED + READY, đúng revision, đúng vân tay, đúng phiên bản KB, không còn blocker). Schema đầu ra, kiểm tra ngoài schema, chuyển đoạn văn thành khối CMS qua `sanitizeContent`, danh sách chặn xuất bản do hệ thống xác định.
- `lib/content-opportunities/draft-service.ts`: tạo bản nháp `origin=ai`, `status=draft`, `published_at=null`. Dùng `runStudioAi` (ngân sách, timeout, quyết toán có sẵn). Không đi qua `savePostAction`, nên không làm mới trang, không IndexNow, không email.
- Giới hạn: một bản nháp AI mỗi ngày (giờ Việt Nam), tối đa `weekly_post_target` trong 7 ngày.
- Chống gọi lặp: cùng đề cương + revision + vân tay + phiên bản prompt thì trả bản nháp đã có, không gọi AI.
- Claim do AI soạn luôn ở trạng thái `unverified`. `ai_review` lưu `brief_id`, `revision`, `fingerprint`, `kb_version`, `prompt_version`, `prompt_hash`, `model`, `usage_id`, `source_ids`, `blockers`, `publish_blocked`, `requires_human_review`.
- Action `createDraftAction` (cần `seo.manage` và `blog.manage`) và nút "Viết bản nháp" trên trang đề cương, chỉ hiện khi đề cương APPROVED + READY. Nút có hộp xác nhận vì tốn ngân sách.
- Test: `tests/content-opportunities/draft.test.ts` (12 ca). Dùng `fetch` giả, không gọi OpenAI thật.

## Kết quả kiểm thử (trên nhánh này)

| Kiểm tra | Kết quả |
|---|---|
| `tsc --noEmit` | Đạt |
| `test:content-opportunities` | 110/110 |
| `check:content-studio` | 31/31 |
| `check:copy` | 6727 chuỗi |
| `kb-manifest --check` | KB 1.0 khớp 10 tệp |

## Chưa làm (để bước sau)

- Lưu đề xuất riêng khi người dùng đang sửa lúc AI chạy. Hiện chưa có khóa chỉnh sửa, nên chưa xử lý xung đột.
- Viết lại có chủ đích (khác với retry). Hiện chỉ có tái sử dụng bản đã có.
- Chống đua đồng thời: hai yêu cầu cùng lúc có thể tạo hai bản nháp. Chưa kiểm chứng trên Supabase thật; posts không có khóa duy nhất theo operation.
- UPDATE (cập nhật trang cũ): bị chặn, chưa có đề xuất sửa riêng.
- Đánh giá của người duyệt chuyên môn, xem trước, thư viện ảnh, Reviewer AI: thuộc 4B–4D.
- Migration: không thêm migration nào trong 4A. Không chạy migration production.

## Ghi chú về phiên bản

- Bộ Phase 4 nằm ở `docs/content-studio-phase-4/`. KB 1.0 (`docs/seo-knowledge-base/`) không thay đổi.
- Bản C01 chuẩn cho Phase 4 là `03-C01.md`. `07-C01-Editorial.md` là bản biên tập khác, không đưa vào thư mục này.
- Phiên bản prompt viết: `writer-4a-1.0`.
