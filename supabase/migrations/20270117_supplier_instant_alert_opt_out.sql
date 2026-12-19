-- Nhà cung cấp tự tắt email RFQ chung ngay (mục "Nhận email ngay" trong cổng). Bản tổng hợp hằng ngày không đổi.
-- Mặc định false = đang nhận (với điều kiện gói có hạn mức > 0 và Vexim bật công tắc chung).
begin;
alter table public.suppliers add column if not exists rfq_instant_alerts_off boolean not null default false;
commit;
