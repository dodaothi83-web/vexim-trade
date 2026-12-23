-- AI SEO Manager – giai đoạn 3: keyword, topic cluster, nguồn nghiên cứu, tác vụ và brief.
--
-- Yêu cầu chạy SAU 20270115_ai_seo_foundation.sql. Chỉ BỔ SUNG, chạy lại an toàn.
-- Mọi bảng mới: RLS bật, không policy, chỉ service_role. Thao tác của nhân viên được ghi
-- audit_log ở server actions. Không có cột search volume / độ khó / CPC: dữ liệu chưa có
-- thì để trống, không đoán.

-- ---------------------------------------------------------------------------
-- 0. Hàm cập nhật updated_at dùng chung cho các bảng SEO
-- ---------------------------------------------------------------------------
create or replace function public.seo_touch_updated_at()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Topic cluster: một trang trụ cột (danh mục hoặc bài) và các chủ đề hỗ trợ
-- ---------------------------------------------------------------------------
create table if not exists public.seo_clusters (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  name            text not null check (length(name) between 1 and 160),
  category_id     uuid references public.categories(id) on delete set null,
  pillar_url      text check (pillar_url is null or (pillar_url ~ '^https://' and length(pillar_url) <= 500)),
  pillar_post_id  uuid references public.posts(id) on delete set null,
  notes           text check (notes is null or length(notes) <= 2000),
  created_by      text,
  updated_by      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists seo_clusters_category_idx on public.seo_clusters (category_id);
drop trigger if exists seo_clusters_touch on public.seo_clusters;
create trigger seo_clusters_touch before update on public.seo_clusters for each row execute function public.seo_touch_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Keyword / chủ đề ứng viên
-- ---------------------------------------------------------------------------
create table if not exists public.seo_keywords (
  id                uuid primary key default gen_random_uuid(),
  project           text not null default 'vexim' check (project ~ '^[a-z0-9-]{1,40}$'),
  -- Mã chủ đề trong KB (C01, P02…); null với keyword nhập tay.
  topic_id          text check (topic_id is null or topic_id ~ '^[A-Z][0-9]{2,3}$'),
  query             text not null check (length(query) between 1 and 200),
  query_normalized  text not null check (length(query_normalized) between 1 and 200),
  format            text not null default 'guide' check (format in ('guide', 'compare', 'update', 'other')),
  intent            text not null default 'unknown'
                      check (intent in ('informational', 'commercial', 'transactional', 'navigational', 'unknown')),
  language          text not null default 'en' check (language ~ '^[a-z]{2}$'),
  -- ISO 3166-1 alpha-2; null = không nhắm quốc gia cụ thể.
  target_country    text check (target_country is null or target_country ~ '^[A-Z]{2}$'),
  buyer_question    text check (buyer_question is null or length(buyer_question) <= 400),
  required_evidence text check (required_evidence is null or length(required_evidence) <= 600),
  cta_label         text check (cta_label is null or length(cta_label) <= 120),
  reference_url     text check (reference_url is null or (reference_url ~ '^https://' and length(reference_url) <= 500)),
  category_id       uuid references public.categories(id) on delete set null,
  cluster_id        uuid references public.seo_clusters(id) on delete set null,
  cluster_role      text check (cluster_role is null or cluster_role in ('pillar', 'supporting')),
  -- 1 = cao nhất. null = chưa xếp.
  priority          smallint check (priority is null or priority between 1 and 3),
  editorial_status  text not null default 'candidate'
                      check (editorial_status in ('candidate', 'approved', 'hold', 'rejected', 'briefed', 'done')),
  -- Trang đích có sẵn (bắt buộc với format update khi duyệt). Chỉ URL công khai của Vexim.
  assigned_url      text check (assigned_url is null or (assigned_url ~ '^https://www\.veximtrade\.com/' and length(assigned_url) <= 500)),
  assigned_post_id  uuid references public.posts(id) on delete set null,
  source            text not null default 'manual' check (source in ('manual', 'csv', 'kb')),
  import_batch      text check (import_batch is null or length(import_batch) <= 80),
  kb_version        text check (kb_version is null or length(kb_version) <= 20),
  notes             text check (notes is null or length(notes) <= 2000),
  created_by        text,
  updated_by        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- Chống nhập lặp: một mã chủ đề / một truy vấn chuẩn hoá cho mỗi ngôn ngữ + quốc gia trong dự án.
create unique index if not exists seo_keywords_topic_uq on public.seo_keywords (project, topic_id) where topic_id is not null;
create unique index if not exists seo_keywords_query_uq on public.seo_keywords (project, query_normalized, language, coalesce(target_country, ''));
create index if not exists seo_keywords_status_idx on public.seo_keywords (editorial_status, priority);
create index if not exists seo_keywords_category_idx on public.seo_keywords (category_id);
create index if not exists seo_keywords_cluster_idx on public.seo_keywords (cluster_id);
drop trigger if exists seo_keywords_touch on public.seo_keywords;
create trigger seo_keywords_touch before update on public.seo_keywords for each row execute function public.seo_touch_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Nguồn nghiên cứu: trang đã được MÁY CHỦ tải lại và đối chiếu (model không tự đặt trạng thái)
-- ---------------------------------------------------------------------------
create table if not exists public.seo_sources (
  id                uuid primary key default gen_random_uuid(),
  url               text not null check (url ~ '^https://' and length(url) <= 1000),
  url_hash          text not null unique check (length(url_hash) = 64),
  domain            text not null check (length(domain) <= 255),
  kind              text not null check (kind in ('vexim_public', 'external')),
  title             text check (title is null or length(title) <= 300),
  state             text not null default 'pending' check (state in ('observed', 'pending', 'checked', 'conflict', 'expired')),
  http_status       integer,
  content_hash      text check (content_hash is null or length(content_hash) = 64),
  fetched_at        timestamptz,
  -- Ngày nguồn tự ghi là cập nhật (nếu đọc được); khác ngày máy chủ truy cập.
  source_updated_at timestamptz,
  last_error        text check (last_error is null or length(last_error) <= 300),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists seo_sources_domain_idx on public.seo_sources (domain);
drop trigger if exists seo_sources_touch on public.seo_sources;
create trigger seo_sources_touch before update on public.seo_sources for each row execute function public.seo_touch_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Tác vụ AI: chống chạy trùng cho cùng một keyword
-- ---------------------------------------------------------------------------
create table if not exists public.seo_jobs (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('brief')),
  keyword_id       uuid not null references public.seo_keywords(id) on delete cascade,
  status           text not null default 'running' check (status in ('running', 'succeeded', 'failed', 'blocked', 'cancelled')),
  idempotency_key  text not null unique check (length(idempotency_key) <= 200),
  request_id       uuid,
  error_code       text check (error_code is null or length(error_code) <= 60),
  error_detail     jsonb,
  created_by       text,
  started_at       timestamptz not null default now(),
  finished_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
-- Chỉ một tác vụ đang chạy cho mỗi keyword + loại: lần bấm thứ hai bị từ chối ở database.
create unique index if not exists seo_jobs_one_running_uq on public.seo_jobs (kind, keyword_id) where status = 'running';
create index if not exists seo_jobs_keyword_idx on public.seo_jobs (keyword_id, created_at desc);
drop trigger if exists seo_jobs_touch on public.seo_jobs;
create trigger seo_jobs_touch before update on public.seo_jobs for each row execute function public.seo_touch_updated_at();

-- Tác vụ "running" quá 15 phút (máy chủ dừng giữa chừng) được đánh dấu failed để không khoá keyword mãi.
create or replace function public.seo_expire_stale_jobs(p_older_than interval default interval '15 minutes')
returns integer language plpgsql security invoker set search_path = public as $$
declare v integer;
begin
  update public.seo_jobs set status = 'failed', error_code = 'stale_job', finished_at = now()
   where status = 'running' and started_at < now() - p_older_than;
  get diagnostics v = row_count;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Brief: tách khỏi bài viết. READY chỉ nghĩa là sẵn sàng cho người duyệt.
-- ---------------------------------------------------------------------------
create table if not exists public.seo_briefs (
  id                   uuid primary key default gen_random_uuid(),
  keyword_id           uuid not null references public.seo_keywords(id) on delete restrict,
  topic_id             text,
  revision             integer not null check (revision > 0),
  status               text not null check (status in ('HOLD', 'UPDATE', 'READY')),
  -- Đúng hợp đồng 05-Brief.schema.json (đã kiểm phía máy chủ).
  payload              jsonb not null,
  -- Dữ liệu máy chủ gắn kèm: gói bằng chứng nội bộ, URL liên quan, đánh giá trùng ý định, gợi ý liên kết.
  context              jsonb not null default '{}'::jsonb,
  -- Kết quả kiểm tra phía máy chủ: issues, review_outcome (BLOCK/REVISE/HUMAN_REVIEW). Không phải status.
  validation           jsonb not null default '{}'::jsonb,
  evidence_hash        text check (evidence_hash is null or length(evidence_hash) = 64),
  kb_version           text not null,
  prompt_version       text not null,
  prompt_hash          text not null check (length(prompt_hash) = 64),
  model                text,
  request_id           uuid,
  job_id               uuid references public.seo_jobs(id) on delete set null,
  review_state         text not null default 'draft' check (review_state in ('draft', 'submitted', 'approved', 'rejected')),
  submitted_by         text,
  submitted_at         timestamptz,
  reviewed_by          text,
  reviewed_at          timestamptz,
  review_note          text check (review_note is null or length(review_note) <= 2000),
  -- Bằng chứng tại thời điểm duyệt; khác evidence_hash hiện tại → phải duyệt lại.
  approved_evidence_hash text check (approved_evidence_hash is null or length(approved_evidence_hash) = 64),
  created_by           text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (keyword_id, revision),
  constraint seo_briefs_hold_blockers_ck check (status <> 'HOLD' or jsonb_array_length(coalesce(payload->'blockers', '[]'::jsonb)) > 0),
  constraint seo_briefs_update_url_ck check (status <> 'UPDATE' or coalesce(payload->>'existing_url', '') ~ '^https://'),
  constraint seo_briefs_review_ck check (review_state <> 'approved' or (status in ('READY', 'UPDATE') and reviewed_by is not null))
);
create index if not exists seo_briefs_keyword_idx on public.seo_briefs (keyword_id, revision desc);
create index if not exists seo_briefs_review_idx on public.seo_briefs (review_state, created_at desc);
drop trigger if exists seo_briefs_touch on public.seo_briefs;
create trigger seo_briefs_touch before update on public.seo_briefs for each row execute function public.seo_touch_updated_at();

-- Nội dung brief đã lưu không được sửa; muốn đổi thì tạo revision mới.
create or replace function public.seo_briefs_immutable()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if new.payload is distinct from old.payload or new.status is distinct from old.status
     or new.keyword_id is distinct from old.keyword_id or new.revision is distinct from old.revision
     or new.prompt_hash is distinct from old.prompt_hash or new.evidence_hash is distinct from old.evidence_hash then
    raise exception 'seo_briefs content is immutable; create a new revision';
  end if;
  return new;
end;
$$;
drop trigger if exists seo_briefs_immutable on public.seo_briefs;
create trigger seo_briefs_immutable before update on public.seo_briefs for each row execute function public.seo_briefs_immutable();

-- Cấp số revision tiếp theo dưới khoá theo keyword.
create or replace function public.seo_add_brief(
  p_keyword_id uuid, p_topic_id text, p_status text, p_payload jsonb, p_context jsonb, p_validation jsonb,
  p_evidence_hash text, p_kb_version text, p_prompt_version text, p_prompt_hash text, p_model text,
  p_request_id uuid, p_job_id uuid, p_created_by text
) returns table (id uuid, revision integer)
language plpgsql security invoker set search_path = public as $$
declare v_next integer; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('seo_briefs:' || p_keyword_id::text, 0));
  select coalesce(max(b.revision), 0) + 1 into v_next from public.seo_briefs b where b.keyword_id = p_keyword_id;
  insert into public.seo_briefs (keyword_id, topic_id, revision, status, payload, context, validation, evidence_hash,
    kb_version, prompt_version, prompt_hash, model, request_id, job_id, created_by)
  values (p_keyword_id, p_topic_id, v_next, p_status, p_payload, coalesce(p_context, '{}'::jsonb), coalesce(p_validation, '{}'::jsonb),
    p_evidence_hash, p_kb_version, p_prompt_version, p_prompt_hash, p_model, p_request_id, p_job_id, p_created_by)
  returning seo_briefs.id into v_id;
  return query select v_id, v_next;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Giữ chỗ ngân sách bị treo (bổ sung cho giai đoạn 2)
--
-- Không bao giờ tự nhả phần chi phí chưa chắc chắn: dòng "reserved" quá hạn được đánh dấu
-- failed / stale_reservation nhưng estimated_cost_usd = reserved_cost_usd (vẫn tính đủ).
-- Nếu kết quả thật về muộn, ai_usage_settle vẫn ghi đè bằng số thật.
-- Admin có thể đối soát tay (ai_usage_reconcile) sau khi đối chiếu trang Usage của OpenAI.
-- ---------------------------------------------------------------------------
alter table public.ai_usage_log add column if not exists reconciled_by text;
alter table public.ai_usage_log add column if not exists reconciled_at timestamptz;
alter table public.ai_usage_log add column if not exists reconcile_note text check (reconcile_note is null or length(reconcile_note) <= 500);

create or replace function public.ai_usage_mark_stale(p_older_than interval default interval '30 minutes')
returns integer language plpgsql security invoker set search_path = public as $$
declare v integer;
begin
  update public.ai_usage_log
     set status = 'failed', error_code = 'stale_reservation', estimated_cost_usd = reserved_cost_usd, settled_at = now()
   where status = 'reserved' and created_at < now() - p_older_than;
  get diagnostics v = row_count;
  return v;
end;
$$;

-- Đối soát muộn: nhận cả dòng đã bị đánh dấu treo (số thật thay cho mức trần).
create or replace function public.ai_usage_settle(
  p_request_id uuid, p_status text, p_error_code text, p_input_tokens integer, p_cached_input_tokens integer,
  p_output_tokens integer, p_web_search_calls integer, p_estimated_cost_usd numeric, p_duration_ms integer,
  p_openai_request_id text, p_attempts integer
) returns boolean
language plpgsql security invoker set search_path = public as $$
declare v_rows integer;
begin
  if p_status not in ('succeeded', 'failed') then
    raise exception 'invalid settle status %', p_status;
  end if;
  update public.ai_usage_log
     set status = p_status,
         error_code = left(p_error_code, 60),
         input_tokens = greatest(coalesce(p_input_tokens, 0), 0),
         cached_input_tokens = greatest(coalesce(p_cached_input_tokens, 0), 0),
         output_tokens = greatest(coalesce(p_output_tokens, 0), 0),
         web_search_calls = greatest(coalesce(p_web_search_calls, 0), 0),
         estimated_cost_usd = greatest(coalesce(p_estimated_cost_usd, reserved_cost_usd), 0),
         duration_ms = greatest(coalesce(p_duration_ms, 0), 0),
         openai_request_id = left(p_openai_request_id, 200),
         attempts = greatest(coalesce(p_attempts, 0), 0),
         settled_at = now()
   where request_id = p_request_id
     and (status = 'reserved' or (status = 'failed' and error_code = 'stale_reservation' and reconciled_at is null));
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

-- Đối soát tay một dòng bị treo, có người chịu trách nhiệm và ghi chú. Chỉ dòng stale_reservation.
create or replace function public.ai_usage_reconcile(p_request_id uuid, p_cost_usd numeric, p_actor text, p_note text)
returns boolean language plpgsql security invoker set search_path = public as $$
declare v_rows integer;
begin
  if p_cost_usd is null or p_cost_usd < 0 then raise exception 'cost must be >= 0'; end if;
  if coalesce(trim(p_actor), '') = '' or coalesce(trim(p_note), '') = '' then raise exception 'actor and note are required'; end if;
  update public.ai_usage_log
     set estimated_cost_usd = p_cost_usd, reconciled_by = p_actor, reconciled_at = now(), reconcile_note = left(p_note, 500)
   where request_id = p_request_id and status = 'failed' and error_code = 'stale_reservation' and reconciled_at is null;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Quyền
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['seo_clusters', 'seo_keywords', 'seo_sources', 'seo_jobs', 'seo_briefs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to service_role', t);
  end loop;
end $$;
grant delete on public.seo_clusters to service_role;

revoke all on function public.seo_touch_updated_at() from public, anon, authenticated;
revoke all on function public.seo_expire_stale_jobs(interval) from public, anon, authenticated;
grant execute on function public.seo_expire_stale_jobs(interval) to service_role;
revoke all on function public.seo_briefs_immutable() from public, anon, authenticated;
revoke all on function public.seo_add_brief(uuid, text, text, jsonb, jsonb, jsonb, text, text, text, text, text, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.seo_add_brief(uuid, text, text, jsonb, jsonb, jsonb, text, text, text, text, text, uuid, uuid, text) to service_role;
revoke all on function public.ai_usage_mark_stale(interval) from public, anon, authenticated;
grant execute on function public.ai_usage_mark_stale(interval) to service_role;
revoke all on function public.ai_usage_settle(uuid, text, text, integer, integer, integer, integer, numeric, integer, text, integer) from public, anon, authenticated;
grant execute on function public.ai_usage_settle(uuid, text, text, integer, integer, integer, integer, numeric, integer, text, integer) to service_role;
revoke all on function public.ai_usage_reconcile(uuid, numeric, text, text) from public, anon, authenticated;
grant execute on function public.ai_usage_reconcile(uuid, numeric, text, text) to service_role;
