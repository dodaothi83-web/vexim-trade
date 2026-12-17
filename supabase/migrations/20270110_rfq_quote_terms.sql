-- Báo giá có thêm điều kiện thương mại (17/12/2026): nơi giao, số lượng cung cấp được,
-- mức đáp ứng quy cách. Lưu chung một cột jsonb vì các trường đều tùy chọn và còn thay đổi.
-- Bản báo giá đã công bố chép nguyên cột này, nên lịch sử phiên bản vẫn không sửa được.
-- Dữ liệu cũ nhận '{}' và hiện như trước.

alter table public.rfq_matches
  add column if not exists quote_terms jsonb not null default '{}'::jsonb;
alter table public.rfq_quote_versions
  add column if not exists quote_terms jsonb not null default '{}'::jsonb;

alter table public.rfq_matches drop constraint if exists rfq_matches_quote_terms_shape;
alter table public.rfq_matches add constraint rfq_matches_quote_terms_shape
  check (jsonb_typeof(quote_terms) = 'object' and octet_length(quote_terms::text) <= 4000);
alter table public.rfq_quote_versions drop constraint if exists rfq_quote_versions_quote_terms_shape;
alter table public.rfq_quote_versions add constraint rfq_quote_versions_quote_terms_shape
  check (jsonb_typeof(quote_terms) = 'object' and octet_length(quote_terms::text) <= 4000);

-- Giống bản 20261116, chỉ thêm quote_terms vào bản công bố.
create or replace function public.publish_rfq_quotes(p_rfq_id uuid, p_match_ids uuid[], p_expected jsonb)
returns setof public.rfq_quote_versions
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  request public.rfqs%rowtype;
  match_row public.rfq_matches%rowtype;
  published public.rfq_quote_versions%rowtype;
  published_count integer := 0;
  stamp timestamptz;
begin
  if coalesce(cardinality(p_match_ids), 0) > 100 then raise exception 'Too many RFQ matches'; end if;
  if p_expected is null or jsonb_typeof(p_expected) <> 'object' then raise exception 'Expected RFQ quote versions required'; end if;
  select * into request from public.rfqs where id = p_rfq_id for update;
  if not found or request.status in ('won', 'lost', 'spam') or
     request.source_page = '/rfq?intent=question' or
     request.specs->>'inquiry_kind' = 'supplier_question' then
    raise exception 'RFQ not open for publication';
  end if;
  for match_row in
    select * from public.rfq_matches
    where rfq_id = p_rfq_id and id = any(p_match_ids) and status = 'quoted'
      and sent_to_supplier_at is not null and quote_price > 0
      and updated_at = (p_expected->>id::text)::timestamptz
    order by id for update
  loop
    stamp := clock_timestamp();
    insert into public.rfq_quote_versions
      (match_id, version, quote_price, quote_currency, quote_unit, quote_incoterm,
       quote_lead_time_days, quote_valid_until, buyer_note, quote_terms, published_at)
    values (
      match_row.id,
      (select coalesce(max(version), 0) + 1 from public.rfq_quote_versions where match_id = match_row.id),
      match_row.quote_price, coalesce(match_row.quote_currency, 'USD'), coalesce(match_row.quote_unit, 'unit'),
      match_row.quote_incoterm, match_row.quote_lead_time_days, match_row.quote_valid_until,
      match_row.quote_buyer_note, coalesce(match_row.quote_terms, '{}'::jsonb), stamp
    ) returning * into published;
    -- This timestamp now means "available to the buyer in the portal", NOT "email delivered".
    update public.rfq_matches set status = 'presented_to_buyer', sent_to_buyer_at = stamp
    where id = match_row.id;
    insert into public.rfq_portal_alerts(match_id, version_id, recipient, event_at)
    values(match_row.id, published.id, 'buyer', stamp);
    published_count := published_count + 1;
    return next published;
  end loop;
  if published_count > 0 then
    update public.rfqs set status = 'quoted', first_response_at = coalesce(first_response_at, clock_timestamp())
    where id = p_rfq_id;
  end if;
end;
$$;
