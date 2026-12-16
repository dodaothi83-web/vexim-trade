-- Dọn luồng RFQ cũ (16/12/2026, chủ sàn duyệt). Dữ liệu đã sao lưu vào audit_log
-- (action 'cleanup.delete_old_flow') rồi mới xoá; các bảng dưới đây đã trống và code không còn dùng.
-- - rfq_mediated_*: luồng Vexim điều phối RFQ tìm nguồn, thay bằng RFQ chung trên bảng yêu cầu.
-- - rfq_board_responses: nút "Muốn báo giá / Hỏi Vexim" trên bảng, thay bằng nhận chỗ báo giá.
-- - sourcing_requests: yêu cầu tìm nguồn viết tự do, thay bằng form RFQ.
-- Bucket 'sourcing-files' giữ lại: tệp đính kèm RFQ mới vẫn lưu ở đó.
begin;

drop trigger if exists rfq_thread_mediation_guard on public.rfq_thread_messages;
drop function if exists public.block_sourcing_direct_rfq_thread();
drop function if exists public.post_rfq_mediated_message(uuid, uuid, text, text, text);
drop function if exists public.mark_rfq_mediated_read(uuid, text, timestamptz);

drop table if exists public.rfq_mediated_alerts;
drop table if exists public.rfq_mediated_messages;
drop table if exists public.rfq_mediated_threads;
drop table if exists public.rfq_board_responses;
drop table if exists public.sourcing_requests;

commit;
notify pgrst, 'reload schema';
