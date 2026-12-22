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
