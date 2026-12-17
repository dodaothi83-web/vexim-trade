-- Báo giá ngay trong chat (17/12/2026, chủ sàn chốt). Nhà cung cấp gửi báo giá trong cuộc chat của
-- một RFQ, kèm nút gạt "Nhận tin từ người mua này": bật thì mỗi tin người mua gửi trong cuộc đó được
-- báo ngay qua email và chuông trong cổng (lib/chat/notify.ts notifyFollowingSupplier).
-- Chỉ thêm một cột có thể để trống; không đổi dữ liệu cũ. MOQ nằm trong quote_terms (jsonb có sẵn).
alter table public.rfq_matches add column if not exists supplier_follows_buyer_at timestamptz;
