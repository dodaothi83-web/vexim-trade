-- AI SEO Manager – giai đoạn 2: nền móng & quản trị (docs/ai-seo-agent.md).
--
-- Chỉ BỔ SUNG: không xoá hay đổi kiểu cột đang có. Bài viết cũ giữ nguyên, được coi là
-- do người viết (origin = 'human'). Chạy lại nhiều lần vẫn an toàn (if not exists / or replace).
--
-- Mọi bảng mới: bật RLS, không có policy công khai, chỉ service role (máy chủ) đọc/ghi,
-- giống bảng posts. Quyền thật được kiểm ở server actions (seo.manage / blog.manage).

-- ---------------------------------------------------------------------------
-- 1. Nhật ký sử dụng AI (chỉ số đếm, KHÔNG lưu prompt, nội dung trả lời hay dữ liệu khách hàng)
-- ---------------------------------------------------------------------------
create table if not exists public.ai_usage_log (
  id                  uuid primary key default gen_random_uuid(),
  feature             text not null check (feature ~ '^[a-z][a-z0-9_-]*(\.[a-z0-9_-]+){0,3}$'),
  job_id              text check (job_id is null or length(job_id) <= 120),
  request_id          uuid not null unique,
  openai_request_id   text check (openai_request_id is null or length(openai_request_id) <= 200),
  model               text not null check (length(model) <= 80),
  input_tokens        integer not null default 0 check (input_tokens >= 0),
  cached_input_tokens integer not null default 0 check (cached_input_tokens >= 0),
  output_tokens       integer not null default 0 check (output_tokens >= 0),
  web_search_calls    integer not null default 0 check (web_search_calls >= 0),
  -- Mức trần đã giữ chỗ trước khi gọi; được tính vào ngân sách khi còn ở trạng thái reserved.
  reserved_cost_usd   numeric(12,6) not null default 0 check (reserved_cost_usd >= 0),
  -- Chi phí ước tính sau khi gọi xong (theo bảng giá pricing_version), không phải hoá đơn.
  estimated_cost_usd  numeric(12,6) check (estimated_cost_usd is null or estimated_cost_usd >= 0),
  pricing_version     text not null check (length(pricing_version) <= 60),
  status              text not null default 'reserved'
                        check (status in ('reserved', 'succeeded', 'failed', 'refused')),
  error_code          text check (error_code is null or length(error_code) <= 60),
  attempts            integer not null default 0 check (attempts >= 0),
  duration_ms         integer check (duration_ms is null or duration_ms >= 0),
  created_at          timestamptz not null default now(),
  settled_at          timestamptz
);

create index if not exists ai_usage_log_feature_created_idx on public.ai_usage_log (feature, created_at desc);
create index if not exists ai_usage_log_created_idx on public.ai_usage_log (created_at desc);
create index if not exists ai_usage_log_status_idx on public.ai_usage_log (status, created_at desc) where status <> 'succeeded';

alter table public.ai_usage_log enable row level security;
revoke all on public.ai_usage_log from public, anon, authenticated;
grant select, insert, update on public.ai_usage_log to service_role;

-- ---------------------------------------------------------------------------
-- 2. Cấu hình AI SEO Manager: đúng một dòng (id = true). Mọi cờ tự động mặc định TẮT.
-- ---------------------------------------------------------------------------
create table if not exists public.seo_agent_settings (
  id                         boolean primary key default true check (id),
  enabled                    boolean not null default false,
  auto_research              boolean not null default false,
  auto_generation            boolean not null default false,
  auto_publish               boolean not null default false check (auto_publish = false),
  daily_article_limit        integer not null default 1 check (daily_article_limit between 0 and 1),
  weekly_article_limit       integer not null default 3 check (weekly_article_limit between 0 and 3),
  monthly_budget_usd         numeric(10,2) not null default 20 check (monthly_budget_usd between 0 and 100),
  timezone                   text not null default 'Asia/Ho_Chi_Minh' check (length(timezone) between 1 and 64),
  emergency_stop             boolean not null default false,
  require_separate_publisher boolean not null default false,
  research_model             text not null default 'gpt-4.1-mini' check (length(research_model) <= 80),
  writer_model               text not null default 'gpt-4.1-mini' check (length(writer_model) <= 80),
  reviewer_model             text not null default 'gpt-4.1-mini' check (length(reviewer_model) <= 80),
  updated_by                 text,
  updated_at                 timestamptz not null default now(),
  constraint seo_agent_settings_limits_ck check (daily_article_limit <= weekly_article_limit)
);

insert into public.seo_agent_settings (id) values (true) on conflict (id) do nothing;

alter table public.seo_agent_settings enable row level security;
revoke all on public.seo_agent_settings from public, anon, authenticated;
grant select, insert, update on public.seo_agent_settings to service_role;

-- ---------------------------------------------------------------------------
-- 3. Giữ chỗ ngân sách SEO an toàn khi chạy song song.
--
-- Khoá dòng cấu hình (FOR UPDATE) nên mọi yêu cầu giữ chỗ chạy nối tiếp: hai yêu cầu cùng lúc
-- không thể cùng thấy "còn đủ tiền". Phần đã giữ chỗ mà chưa đối soát vẫn được tính đủ.
-- Chỉ áp dụng cho tính năng có tiền tố "seo."; nút dừng SEO không ảnh hưởng dịch/chứng nhận.
-- ---------------------------------------------------------------------------
create or replace function public.ai_seo_reserve(
  p_feature text,
  p_job_id text,
  p_request_id uuid,
  p_model text,
  p_reserved_cost_usd numeric,
  p_pricing_version text
) returns table (ok boolean, code text, spent_usd numeric, budget_usd numeric)
language plpgsql security invoker set search_path = public as $$
declare
  s public.seo_agent_settings%rowtype;
  v_month_start timestamptz;
  v_spent numeric;
begin
  if p_feature is null or p_feature not like 'seo.%' then
    raise exception 'ai_seo_reserve only handles seo.* features';
  end if;
  if p_reserved_cost_usd is null or p_reserved_cost_usd < 0 then
    raise exception 'reserved cost must be >= 0';
  end if;

  select * into s from public.seo_agent_settings where id = true for update;
  if not found then
    return query select false, 'agent_disabled'::text, 0::numeric, 0::numeric;
    return;
  end if;

  v_month_start := (date_trunc('month', now() at time zone s.timezone)) at time zone s.timezone;
  select coalesce(sum(case when l.status = 'reserved' then l.reserved_cost_usd else coalesce(l.estimated_cost_usd, 0) end), 0)
    into v_spent
    from public.ai_usage_log l
   where l.feature like 'seo.%' and l.created_at >= v_month_start and l.status <> 'refused';

  if s.emergency_stop or not s.enabled or v_spent + p_reserved_cost_usd > s.monthly_budget_usd then
    insert into public.ai_usage_log (feature, job_id, request_id, model, reserved_cost_usd, estimated_cost_usd, pricing_version, status, error_code, settled_at)
    values (p_feature, p_job_id, p_request_id, p_model, 0, 0, p_pricing_version, 'refused',
            case when s.emergency_stop then 'emergency_stop' when not s.enabled then 'agent_disabled' else 'budget_exceeded' end, now());
    return query select false,
      (case when s.emergency_stop then 'emergency_stop' when not s.enabled then 'agent_disabled' else 'budget_exceeded' end)::text,
      v_spent, s.monthly_budget_usd;
    return;
  end if;

  insert into public.ai_usage_log (feature, job_id, request_id, model, reserved_cost_usd, pricing_version, status)
  values (p_feature, p_job_id, p_request_id, p_model, p_reserved_cost_usd, p_pricing_version, 'reserved');
  return query select true, null::text, v_spent + p_reserved_cost_usd, s.monthly_budget_usd;
end;
$$;

-- Đối soát sau khi gọi: thay phần giữ chỗ bằng chi phí ước tính thật. Chỉ đối soát một lần.
create or replace function public.ai_usage_settle(
  p_request_id uuid,
  p_status text,
  p_error_code text,
  p_input_tokens integer,
  p_cached_input_tokens integer,
  p_output_tokens integer,
  p_web_search_calls integer,
  p_estimated_cost_usd numeric,
  p_duration_ms integer,
  p_openai_request_id text,
  p_attempts integer
) returns boolean
language plpgsql security invoker set search_path = public as $$
declare
  v_rows integer;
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
   where request_id = p_request_id and status = 'reserved';
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

revoke all on function public.ai_seo_reserve(text, text, uuid, text, numeric, text) from public, anon, authenticated;
grant execute on function public.ai_seo_reserve(text, text, uuid, text, numeric, text) to service_role;
revoke all on function public.ai_usage_settle(uuid, text, text, integer, integer, integer, integer, numeric, integer, text, integer) from public, anon, authenticated;
grant execute on function public.ai_usage_settle(uuid, text, text, integer, integer, integer, integer, numeric, integer, text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Lịch sử phiên bản bài viết
-- ---------------------------------------------------------------------------
create table if not exists public.post_revisions (
  id              uuid primary key default gen_random_uuid(),
  post_id         uuid not null references public.posts(id) on delete cascade,
  revision_number integer not null check (revision_number > 0),
  snapshot        jsonb not null,
  actor_id        text,
  actor_type      text not null default 'human' check (actor_type in ('human', 'ai', 'system')),
  change_reason   text check (change_reason is null or length(change_reason) <= 300),
  created_at      timestamptz not null default now(),
  unique (post_id, revision_number)
);

create index if not exists post_revisions_post_idx on public.post_revisions (post_id, revision_number desc);

alter table public.post_revisions enable row level security;
revoke all on public.post_revisions from public, anon, authenticated;
grant select, insert on public.post_revisions to service_role;

-- Cấp số phiên bản tiếp theo dưới khoá theo từng bài: hai lần lưu đồng thời không trùng số.
create or replace function public.add_post_revision(
  p_post_id uuid,
  p_snapshot jsonb,
  p_actor_id text,
  p_actor_type text,
  p_change_reason text
) returns integer
language plpgsql security invoker set search_path = public as $$
declare
  v_next integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('post_revisions:' || p_post_id::text, 0));
  select coalesce(max(revision_number), 0) + 1 into v_next from public.post_revisions where post_id = p_post_id;
  insert into public.post_revisions (post_id, revision_number, snapshot, actor_id, actor_type, change_reason)
  values (p_post_id, v_next, p_snapshot, p_actor_id, coalesce(p_actor_type, 'human'), left(p_change_reason, 300));
  return v_next;
end;
$$;

revoke all on function public.add_post_revision(uuid, jsonb, text, text, text) from public, anon, authenticated;
grant execute on function public.add_post_revision(uuid, jsonb, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Cột bổ sung cho posts (tương thích ngược: bài cũ = human, các cột người dùng để trống)
-- ---------------------------------------------------------------------------
alter table public.posts add column if not exists origin text not null default 'human';
alter table public.posts add column if not exists created_by text;
alter table public.posts add column if not exists updated_by text;
alter table public.posts add column if not exists published_by text;
alter table public.posts add column if not exists ai_review jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'posts_origin_ck') then
    alter table public.posts add constraint posts_origin_ck check (origin in ('human', 'ai'));
  end if;
end $$;

-- Chốt chặn ở database: bài do AI tạo không tự xuất bản. Lần chuyển sang published phải
-- ghi rõ người xuất bản (published_by), và nguồn gốc 'ai' không được đổi ngược thành 'human'.
create or replace function public.posts_ai_publish_guard()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.origin = 'ai' and new.origin <> 'ai' then
    raise exception 'posts.origin cannot change from ai to human';
  end if;
  if new.origin = 'ai' and new.status = 'published'
     and (tg_op = 'INSERT' or old.status is distinct from 'published')
     and (new.published_by is null or new.published_by = '' or new.published_by like 'ai:%' or new.published_by like 'system:%') then
    raise exception 'AI-generated posts must be published by a human (published_by required)';
  end if;
  return new;
end;
$$;

drop trigger if exists posts_ai_publish_guard on public.posts;
create trigger posts_ai_publish_guard
  before insert or update on public.posts
  for each row execute function public.posts_ai_publish_guard();
