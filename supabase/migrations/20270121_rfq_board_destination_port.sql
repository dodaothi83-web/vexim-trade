-- Cảng đến trên bài của bảng RFQ chung: người mua cho biết thì nhân viên điền, trống thì thẻ ẩn ô này.
-- Chỉ thêm cột, không đổi dữ liệu có sẵn. Chạy lại an toàn.
begin;

alter table public.rfq_board_posts add column if not exists destination_port text
  check (char_length(destination_port) <= 120);

commit;
notify pgrst, 'reload schema';
