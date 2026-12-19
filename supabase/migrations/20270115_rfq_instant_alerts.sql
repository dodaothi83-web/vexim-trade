-- Thông báo RFQ chung ngay khi Vexim duyệt đăng (tắt mặc định, admin bật trong CRM).
-- Chỉ thêm bảng mới; không đổi dữ liệu hiện có. Áp dụng thủ công trên Supabase trước khi bật.
begin;

-- Một dòng duy nhất. Mặc định tắt: chưa bật thì không có email nào mới.
create table if not exists public.rfq_alert_settings (
  singleton boolean primary key default true check (singleton),
  instant_enabled boolean not null default false,
  max_per_supplier_per_day integer not null default 3 check (max_per_supplier_per_day between 1 and 10),
  updated_at timestamptz not null default now()
);
insert into public.rfq_alert_settings (singleton) values (true) on conflict (singleton) do nothing;

-- Mỗi (nhà cung cấp, bài) chỉ gửi một lần; khoá chính cũng chặn gửi trùng khi hai lượt chạy đua nhau.
-- Dòng bị xoá nếu gửi thất bại, để không chiếm hạn mức trong ngày.
create table if not exists public.rfq_instant_alerts (
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  post_id uuid not null references public.rfq_board_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (supplier_id, post_id)
);
create index if not exists rfq_instant_alerts_supplier_day_idx on public.rfq_instant_alerts (supplier_id, created_at);

alter table public.rfq_alert_settings enable row level security;
alter table public.rfq_instant_alerts enable row level security;
revoke all on public.rfq_alert_settings, public.rfq_instant_alerts from public, anon, authenticated;
grant select, insert, update, delete on public.rfq_alert_settings, public.rfq_instant_alerts to service_role;

commit;
