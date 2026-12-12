-- Nguồn truy cập (Google, công cụ tìm kiếm khác, AI, mạng xã hội, email, trong sàn, trực tiếp, khác) cho
-- trang công khai. Chỉ lưu nhóm nguồn, cộng số theo ngày; không lưu referrer đầy đủ, IP hay danh tính.
begin;

create table if not exists public.supplier_traffic_source_daily (
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  day date not null,
  source text not null check (source in ('google','search','ai','social','email','internal','direct','other')),
  views bigint not null default 0 check (views >= 0),
  primary key (supplier_id, day, source)
);
create index if not exists supplier_traffic_source_daily_day_idx on public.supplier_traffic_source_daily (day);
alter table public.supplier_traffic_source_daily enable row level security;
revoke all on public.supplier_traffic_source_daily from public, anon, authenticated;
grant select, insert, update, delete on public.supplier_traffic_source_daily to service_role;

create table if not exists public.vexim_site_traffic_source_daily (
  day date not null,
  source text not null check (source in ('google','search','ai','social','email','internal','direct','other')),
  views bigint not null default 0 check (views >= 0),
  primary key (day, source)
);
alter table public.vexim_site_traffic_source_daily enable row level security;
revoke all on public.vexim_site_traffic_source_daily from public, anon, authenticated;
grant select, insert, update, delete on public.vexim_site_traffic_source_daily to service_role;

-- p_supplier_id null = lượt xem trang chung của sàn; có giá trị = trang hồ sơ / sản phẩm của nhà cung cấp
-- (cộng vào cả bảng của nhà cung cấp lẫn bảng toàn sàn).
create or replace function public.record_traffic_source_view(p_supplier_id uuid, p_source text)
returns void language plpgsql security invoker set search_path = public as $$
declare d date := (now() at time zone 'UTC')::date;
begin
  if p_source is null or p_source not in ('google','search','ai','social','email','internal','direct','other') then
    raise exception 'Invalid traffic source';
  end if;
  insert into public.vexim_site_traffic_source_daily (day, source, views) values (d, p_source, 1)
  on conflict (day, source) do update set views = public.vexim_site_traffic_source_daily.views + 1;
  if p_supplier_id is not null then
    insert into public.supplier_traffic_source_daily (supplier_id, day, source, views) values (p_supplier_id, d, p_source, 1)
    on conflict (supplier_id, day, source) do update set views = public.supplier_traffic_source_daily.views + 1;
  end if;
end;
$$;
revoke all on function public.record_traffic_source_view(uuid, text) from public, anon, authenticated;
grant execute on function public.record_traffic_source_view(uuid, text) to service_role;

commit;
notify pgrst, 'reload schema';
