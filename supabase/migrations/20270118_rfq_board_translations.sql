-- Bản dịch tự động của bài trên bảng RFQ chung (hiện cạnh bản gốc với nút "Xem bản gốc").
-- Lưu một bản dịch theo `lang` (ngôn ngữ người xem), kèm `source` là bản gốc lúc dịch để bỏ bản cũ khi bài đổi.
alter table public.rfq_board_posts add column if not exists translated jsonb;
