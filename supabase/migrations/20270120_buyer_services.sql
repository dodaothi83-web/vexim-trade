-- Dịch vụ làm thêm cho người mua (tham quan nhà máy, đại diện đàm phán…), quản trị sửa ở /crm/buyer-services.
-- Trang "Thông tin chi tiết" của luồng Yêu cầu Vexim tìm nhà cung cấp chỉ hiện dòng is_visible = true.
-- Bảng tạo ra rỗng: dịch vụ nào nhận làm do quản trị quyết định, không nạp sẵn.
-- Đọc/ghi qua server bằng service role. Chạy lại an toàn.
begin;

create table if not exists public.buyer_services (
  id uuid primary key default gen_random_uuid(),
  name_en text not null check (length(btrim(name_en)) between 1 and 80),
  name_vi text not null check (length(btrim(name_vi)) between 1 and 80),
  description_en text not null default '' check (length(description_en) <= 300),
  description_vi text not null default '' check (length(description_vi) <= 300),
  -- Rỗng thì trang hiện "Báo giá riêng".
  price_en text not null default '' check (length(price_en) <= 80),
  price_vi text not null default '' check (length(price_vi) <= 80),
  sort_order integer not null default 0 check (sort_order between 0 and 999),
  is_visible boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.buyer_services enable row level security;
revoke all on table public.buyer_services from public, anon, authenticated;
grant all on table public.buyer_services to service_role;

commit;
notify pgrst, 'reload schema';
