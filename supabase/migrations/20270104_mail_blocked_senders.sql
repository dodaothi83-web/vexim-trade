-- Hộp thư CRM: người gửi bị đánh dấu rác (theo tên miền, hoặc địa chỉ đầy đủ với hộp thư miễn phí).
-- Thư từ người gửi này vẫn được lưu, chỉ không hiện ở hộp chính và không gửi thông báo cho nhân viên.
create table if not exists public.mail_blocked_senders (
  pattern text primary key check (char_length(pattern) between 3 and 254 and pattern = lower(pattern)),
  sample_from text,
  blocked_by uuid references public.app_users(id) on delete set null,
  blocked_at timestamptz not null default now()
);
alter table public.mail_blocked_senders enable row level security;
revoke all on public.mail_blocked_senders from anon, authenticated;
