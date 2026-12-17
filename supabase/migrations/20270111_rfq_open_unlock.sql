-- "Mở RFQ" thay cho "nhận suất báo giá" (17/12/2026, chủ sàn chốt). Quy tắc thuần ở lib/rfq/slots.ts.
--   - tối đa 8 nhà cung cấp mở một RFQ chung, ai mở trước được trước;
--   - mở RFQ không còn hạn 48 giờ (không còn báo giá): response_due_at để trống, lượt giữ mãi
--     cho tới khi Vexim gỡ hoặc RFQ đóng;
--   - lượt cũ còn hạn 48 giờ vẫn được tính như trước; mỗi lần mở vẫn trừ một lượt của tháng theo gói.
-- Chỉ thay hàm; không xoá bảng, không đổi dữ liệu cũ.
begin;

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
  perform 1 from public.suppliers where id = p_supplier_id for update;
  if not found then return jsonb_build_object('status', 'not_open'); end if;
  if exists (select 1 from public.rfq_matches where rfq_id = p_rfq_id and supplier_id = p_supplier_id) then
    return jsonb_build_object('status', 'already');
  end if;
  select count(*) into taken from public.rfq_matches
  where rfq_id = p_rfq_id and slot_released_at is null and (
    status in ('quoted', 'presented_to_buyer', 'selected') or
    (status = 'sent_to_supplier' and slot_claimed_at is not null and (response_due_at is null or response_due_at > stamp)));
  if taken >= 8 then return jsonb_build_object('status', 'full'); end if;
  if p_monthly_limit is not null then
    month_start := (date_trunc('month', stamp at time zone 'Asia/Ho_Chi_Minh')) at time zone 'Asia/Ho_Chi_Minh';
    select count(*) into used from public.rfq_matches
    where supplier_id = p_supplier_id and slot_claimed_at >= month_start and slot_refunded_at is null;
    if used >= p_monthly_limit then return jsonb_build_object('status', 'quota'); end if;
  end if;
  insert into public.rfq_matches (rfq_id, supplier_id, status, sent_to_supplier_at, slot_claimed_at, response_due_at)
  values (p_rfq_id, p_supplier_id, 'sent_to_supplier', stamp, stamp, null)
  returning * into created;
  return jsonb_build_object('status', 'ok', 'match_id', created.id);
end $$;

revoke all on function public.claim_rfq_quote_slot(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_rfq_quote_slot(uuid, uuid, integer) to service_role;

commit;
