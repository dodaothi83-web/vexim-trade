-- Duyệt xác thực doanh nghiệp: ngành hàng thay cho ô "Mặt hàng chính".
--
-- Ô "Mặt hàng chính" đã bỏ khỏi form đăng ký ngày 20/12/2026, nhưng hàm này vẫn đòi
-- suppliers.products nên hồ sơ mới nào cũng bị chặn. Giờ chỉ cần một trong ba: danh mục đã chọn,
-- ngành tự ghi (chưa có danh mục mở), hoặc mặt hàng của hồ sơ cũ. Các điều kiện khác giữ nguyên.
--
-- Lỗi thiếu thông tin kèm danh sách mục thiếu sau dấu hai chấm để CRM chỉ đúng chỗ cần bổ sung.
-- Không có hàng dữ liệu nào bị đổi. Chạy trước hay sau khi deploy mã nguồn đều được.
begin;

create or replace function public.publish_new_supplier_after_l1()
returns trigger language plpgsql security invoker set search_path = public as $$
declare s public.suppliers%rowtype; actor_email text; missing text[] := '{}';
begin
  if new.target_level <> 1 or new.status <> 'approved' or old.status = 'approved' then return new; end if;
  select * into s from public.suppliers where id = new.supplier_id for update;
  if not found then raise exception 'Supplier not found for L1 approval'; end if;
  if not s.auto_publish_after_l1 then return new; end if;
  if s.status not in ('draft', 'submitted', 'in_verification') then return new; end if;
  if s.onboarding_status <> 'approved' then
    raise exception 'L1_AUTO_PUBLICATION_PORTAL_NOT_APPROVED';
  end if;
  if coalesce(trim(s.name),'') = '' then missing := missing || 'name'::text; end if;
  if coalesce(trim(s.phone),'') = '' then missing := missing || 'phone'::text; end if;
  if coalesce(trim(s.tax_id),'') = '' then missing := missing || 'tax_id'::text; end if;
  if s.supplier_type is null then missing := missing || 'supplier_type'::text; end if;
  if coalesce(cardinality(s.requested_category_slugs), 0) = 0
     and coalesce(trim(s.requested_category_other),'') = '' and coalesce(trim(s.products),'') = '' then
    missing := missing || 'category'::text;
  end if;
  if not exists (select 1 from public.app_users u where u.supplier_id = s.id and u.role = 'supplier' and u.is_active) then
    missing := missing || 'account'::text;
  end if;
  if cardinality(missing) > 0 then
    raise exception 'L1_AUTO_PUBLICATION_PROFILE_INCOMPLETE:%', array_to_string(missing, ',');
  end if;
  -- A demo or test profile must not be published through this shortcut.
  if coalesce(s.is_demo, false) or coalesce(s.slug, '') ~* '(^|[-_])test([-_]|$)|do-not-contact'
     or (coalesce(s.name, '') || ' ' || coalesce(s.summary_i18n::text, '')) ~* 'test only|test supplier|do not contact' then
    raise exception 'L1_AUTO_PUBLICATION_TEST_PROFILE';
  end if;
  update public.suppliers set status = 'published', auto_publish_after_l1 = false where id = s.id;
  select email into actor_email from public.app_users where id = new.approved_by;
  insert into public.audit_log (actor_id, actor_email, entity, entity_id, action, before, after)
    values (new.approved_by, actor_email, 'supplier', s.id::text, 'supplier.auto_published_after_l1',
      jsonb_build_object('status', s.status), jsonb_build_object('status', 'published', 'verification_id', new.id));
  return new;
end;
$$;
revoke all on function public.publish_new_supplier_after_l1() from public, anon, authenticated;

commit;
