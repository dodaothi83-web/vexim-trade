# SEO Knowledge Base (nội bộ)

Thư mục này **không** được phục vụ công khai. Mỗi phiên bản nằm trong thư mục riêng (`v1.0/`) và giữ nguyên để khôi phục.

- `manifest.json`: phiên bản đang dùng, loại từng file (policy / example / fixture / schema / candidates / meta), mục nào dùng cho tác vụ nào, và ghi chú theo ngành (C hạt điều, P tiêu, K quế cassia, S hồi).
- `scripts/build-seo-kb.mjs` tách KB thành từng mục và sinh `lib/seo-kb/generated/kb.ts` (server-only). Chạy lại sau mỗi lần sửa; `npm run check:ai-seo` báo lỗi nếu file sinh ra đã cũ.
- Ví dụ (06, 07) và tình huống kiểm thử (08) **không bao giờ** được đưa vào prompt; chỉ dùng làm fixture.
- Đổi chính sách: tạo `v1.1/`, cập nhật `manifest.json` (người duyệt, ngày, lý do), chạy script, chạy kiểm thử.

Xem thêm `docs/ai-seo-agent.md`.
