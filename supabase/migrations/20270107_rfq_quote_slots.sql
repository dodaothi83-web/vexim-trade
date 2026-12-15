-- Chỗ báo giá cho RFQ chung (chủ sàn chốt 15/12/2026). Quy tắc thuần ở lib/rfq/slots.ts; hàm SQL
-- này là lớp chặn cuối khi nhiều nhà cung cấp bấm cùng lúc:
--   - tối đa 8 chỗ đang giữ hoặc đã báo giá trên một RFQ, ai giữ trước được trước;
--   - giữ chỗ là được mời ngay (sent_to_supplier), hạn gửi báo giá 48 giờ;
--   - mỗi nhà cung cấp một chỗ trên một RFQ (unique rfq_id + supplier_id đã có);
--   - mỗi lần giữ chỗ trừ một lượt của tháng (giờ Việt Nam) theo gói; null là không giới hạn.
-- Chỉ áp dụng cho RFQ theo chính sách mở (specs.buyer_contact_policy_version = 'rfq_open_v1')
-- có bài trên bảng Yêu cầu mua hàng đang đăng và chưa hết hạn. Gói dịch vụ và xác thực không
-- ảnh hưởng thứ tự. Chỉ thêm cột, không đổi dữ liệu cũ.
begin;

alter table public.rfq_matches add column if not exists slot_claimed_at timestamptz;
alter table public.rfq_matches add column if not exists slot_released_at timestamptz;
alter table public.rfq_matches add column if not exists slot_release_reason text;
alter table public.rfq_matches add column if not exists slot_refunded_at timestamptz;
do $$ begin
  alter table public.rfq_matches add constraint rfq_matches_slot_release_reason_check
    check (slot_release_reason is null or slot_release_reason in ('expired', 'rejected', 'removed', 'rfq_closed'));
exception when duplicate_object then null; end $$;
create index if not exists rfq_matches_slot_claims_idx on public.rfq_matches (supplier_id, slot_claimed_at)
  where slot_claimed_at is not null;
create index if not exists rfq_matches_slot_due_idx on public.rfq_matches (response_due_at)
  where slot_claimed_at is not null and slot_released_at is null and status = 'sent_to_supplier';

-- Lượt báo giá mỗi tháng theo gói; chủ sàn nhập sau ở CRM. null là không giới hạn.
alter table public.supplier_plan_catalog add column if not exists max_quote_slots_month integer;
do $$ begin
  alter table public.supplier_plan_catalog add constraint supplier_plan_catalog_quote_slots_check
    check (max_quote_slots_month is null or max_quote_slots_month >= 0);
exception when duplicate_object then null; end $$;

create or replace function public.claim_rfq_quote_slot(p_rfq_id uuid, p_supplier_id uuid, p_monthly_limit integer)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  request public.rfqs%rowtype;
  post public.rfq_board_posts%rowtype;
  taken integer;
  used integer;
  month_start timestamptz;
  stamp timestamptz := now();
  created public.rfq_matches%rowtype;
begin
  select * into request from public.rfqs where id = p_rfq_id for update;
  if not found or request.specs->>'buyer_contact_policy_version' is distinct from 'rfq_open_v1' then
    return jsonb_build_object('status', 'not_open');
  end if;
  select * into post from public.rfq_board_posts where rfq_id = p_rfq_id;
  if not found or post.status <> 'published' or post.expires_at is null or post.expires_at <= stamp then
    return jsonb_build_object('status', 'not_open');
  end if;
  if request.status in ('won', 'lost', 'spam') then
    return jsonb_build_object('status', 'closed');
  end if;
  -- Khoá nhà cung cấp để hai lần giữ chỗ song song trên hai RFQ không vượt hạn mức tháng.
  perform 1 from public.suppliers where id = p_supplier_id for update;
  if not found then return jsonb_build_object('status', 'not_open'); end if;
  if exists (select 1 from public.rfq_matches where rfq_id = p_rfq_id and supplier_id = p_supplier_id) then
    return jsonb_build_object('status', 'already');
  end if;
  select count(*) into taken from public.rfq_matches
  where rfq_id = p_rfq_id and slot_released_at is null and (
    status in ('quoted', 'presented_to_buyer', 'selected') or
    (status = 'sent_to_supplier' and slot_claimed_at is not null and response_due_at > stamp));
  if taken >= 8 then return jsonb_build_object('status', 'full'); end if;
  if p_monthly_limit is not null then
    month_start := (date_trunc('month', stamp at time zone 'Asia/Ho_Chi_Minh')) at time zone 'Asia/Ho_Chi_Minh';
    select count(*) into used from public.rfq_matches
    where supplier_id = p_supplier_id and slot_claimed_at >= month_start and slot_refunded_at is null;
    if used >= p_monthly_limit then return jsonb_build_object('status', 'quota'); end if;
  end if;
  insert into public.rfq_matches (rfq_id, supplier_id, status, sent_to_supplier_at, slot_claimed_at, response_due_at)
  values (p_rfq_id, p_supplier_id, 'sent_to_supplier', stamp, stamp, stamp + interval '48 hours')
  returning * into created;
  return jsonb_build_object('status', 'ok', 'match_id', created.id);
end $$;

revoke all on function public.claim_rfq_quote_slot(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_rfq_quote_slot(uuid, uuid, integer) to service_role;

commit;
