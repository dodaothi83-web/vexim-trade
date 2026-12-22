-- Phase 4B.2C: duyệt tri thức ngành nguyên tử.
-- Additive: chỉ thêm hàm. Không sửa dữ liệu, không đổi bảng. KHÔNG chạy trên production khi chưa có duyệt riêng.
-- Hàm chạy trong một transaction: thay bản đang hoạt động (SUPERSEDED) và duyệt bản mới, hoặc không thay đổi gì.
-- Quyền (blog.expert_review) và băm nội dung được kiểm ở tầng ứng dụng; hàm kiểm lại revision, trạng thái, băm và bản hiện hành.

create or replace function public.approve_category_knowledge_version(
  p_id uuid,
  p_expected_revision integer,
  p_expected_active_id uuid,
  p_expected_hash text,
  p_scope text,
  p_actor text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.category_knowledge_versions%rowtype;
  a public.category_knowledge_versions%rowtype;
  v_now timestamptz := now();
  v_active_id uuid;
begin
  if p_scope not in ('general', 'specialist') then
    return jsonb_build_object('ok', false, 'reason', 'bad_state');
  end if;

  select * into t from public.category_knowledge_versions where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  -- Khóa danh mục: hai lần duyệt cùng danh mục xếp hàng, không chạy song song.
  perform 1 from public.categories where id = t.category_id for update;

  if t.revision <> p_expected_revision then
    return jsonb_build_object('ok', false, 'reason', 'stale');
  end if;
  if t.state <> 'PENDING_REVIEW' then
    return jsonb_build_object('ok', false, 'reason', 'bad_state');
  end if;
  if t.content_hash <> p_expected_hash then
    return jsonb_build_object('ok', false, 'reason', 'hash_mismatch');
  end if;

  select * into a from public.category_knowledge_versions
    where category_id = t.category_id and state = 'APPROVED' for update;
  v_active_id := a.id;
  if v_active_id is distinct from p_expected_active_id then
    return jsonb_build_object('ok', false, 'reason', 'active_changed');
  end if;

  if v_active_id is not null then
    update public.category_knowledge_versions
      set state = 'SUPERSEDED', revision = revision + 1, updated_by = p_actor
      where id = v_active_id;
    insert into public.category_knowledge_events (category_id, version_id, action, actor, detail)
      values (t.category_id, v_active_id, 'superseded', p_actor, jsonb_build_object('by_version_id', p_id));
  end if;

  update public.category_knowledge_versions
    set state = 'APPROVED', revision = revision + 1, approved_by = p_actor, approved_at = v_now,
        approved_hash = t.content_hash, approval_scope = p_scope, updated_by = p_actor
    where id = p_id
    returning * into t;

  insert into public.category_knowledge_events (category_id, version_id, action, actor, detail)
    values (t.category_id, p_id, 'approved', p_actor, jsonb_build_object('scope', p_scope, 'content_hash', t.content_hash));

  return jsonb_build_object('ok', true, 'superseded_id', v_active_id, 'row', to_jsonb(t));
end;
$$;

revoke all on function public.approve_category_knowledge_version(uuid, integer, uuid, text, text, text) from public;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.approve_category_knowledge_version(uuid, integer, uuid, text, text, text) TO service_role;
  END IF;
END $$;
