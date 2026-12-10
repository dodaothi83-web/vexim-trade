-- Ghi chú cuộc gọi khi nhân viên đánh dấu "Đã liên hệ" một yêu cầu xác thực (CRM > Việc cần làm).
alter table public.supplier_verification_requests
  add column if not exists contact_note text check (contact_note is null or char_length(contact_note) <= 500);
