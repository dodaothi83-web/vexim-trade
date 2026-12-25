-- Content Studio – giai đoạn 3: cơ hội nội dung, đề cương, nhật ký tác vụ nghiên cứu.
-- CHẠY MỘT LẦN trên Supabase, SAU 20270120_content_studio_foundation.sql. Chưa chạy trên production.
-- Mọi bảng bật RLS và KHÔNG có chính sách công khai; chỉ máy chủ (service role) đọc/ghi.
-- Không đổi bảng cũ. Chỉ phụ thuộc bảng categories (đã có).

-- 0. Mô hình AI của Content Studio (Cài đặt nâng cao). Chỉ giá trị đã xác minh trong lib/content-studio/models.ts.
-- Khi xác minh thêm model: thêm vào CHECK bằng migration mới, không sửa file này.
ALTER TABLE public.seo_agent_settings ADD COLUMN IF NOT EXISTS ai_model TEXT NOT NULL DEFAULT 'gpt-6-luna';
ALTER TABLE public.seo_agent_settings DROP CONSTRAINT IF EXISTS seo_agent_settings_ai_model_check;
ALTER TABLE public.seo_agent_settings ADD CONSTRAINT seo_agent_settings_ai_model_check CHECK (ai_model IN ('gpt-6-luna'));

-- 1. Chủ đề (từ khóa, nhóm chủ đề, nguồn nhập CSV, gợi ý tự động).
CREATE TABLE IF NOT EXISTS public.seo_topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by TEXT,
  updated_by TEXT,
  origin TEXT NOT NULL CHECK (origin IN ('kb', 'manual', 'discovery')),
  -- Khóa ổn định chống nhập lặp: "kb:<mã dòng>" hoặc "auto:<ngành>:<luật>". Không phụ thuộc phiên bản KB.
  source_key TEXT,
  kb_version TEXT,
  query TEXT NOT NULL CHECK (length(btrim(query)) > 0),
  -- Khóa ý định đã chuẩn hóa (từ đồng nghĩa, bỏ từ nối). Hai chủ đề đang hoạt động không được trùng khóa này.
  normalized_key TEXT NOT NULL,
  related_queries TEXT[] NOT NULL DEFAULT '{}',
  buyer_question TEXT,
  required_evidence TEXT,
  cta_label TEXT,
  reference_url TEXT,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  intent TEXT CHECK (intent IN (
    'SUPPLIER_DISCOVERY', 'PRODUCT_COMPARISON', 'PRODUCT_SPECIFICATION', 'PRICE_RESEARCH',
    'MARKET_RESEARCH', 'PURCHASE_PREPARATION', 'SUPPLIER_VERIFICATION', 'IMPORT_GUIDANCE'
  )),
  format TEXT CHECK (format IN ('guide', 'compare', 'update')),
  target_country TEXT,
  language TEXT NOT NULL DEFAULT 'en' CHECK (language = 'en'),
  status TEXT NOT NULL DEFAULT 'candidate' CHECK (status IN ('candidate', 'approved', 'archived')),
  priority_score INTEGER CHECK (priority_score BETWEEN 0 AND 8),
  priority TEXT NOT NULL DEFAULT 'low' CHECK (priority IN ('high', 'medium', 'low')),
  priority_reason TEXT,
  priority_adjusted BOOLEAN NOT NULL DEFAULT FALSE,
  reasons JSONB NOT NULL DEFAULT '[]'::JSONB,
  parent_topic_id UUID REFERENCES public.seo_topics(id) ON DELETE SET NULL,
  existing_url TEXT,
  duplicate_decision TEXT CHECK (duplicate_decision IN ('RESEARCH', 'UPDATE', 'HOLD')),
  CHECK (parent_topic_id IS NULL OR parent_topic_id <> id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_seo_topics_source_key ON public.seo_topics(source_key) WHERE source_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_seo_topics_active_key ON public.seo_topics(normalized_key) WHERE status <> 'archived';
CREATE INDEX IF NOT EXISTS idx_seo_topics_category ON public.seo_topics(category_id);

-- 2. Đề cương. Một đề cương đang sống cho mỗi chủ đề (DRAFT, PENDING_REVIEW hoặc APPROVED).
CREATE TABLE IF NOT EXISTS public.seo_briefs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by TEXT,
  updated_by TEXT,
  topic_id UUID NOT NULL REFERENCES public.seo_topics(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  status TEXT NOT NULL CHECK (status IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED')),
  research_decision TEXT CHECK (research_decision IN ('READY', 'UPDATE', 'HOLD')),
  existing_url TEXT,
  -- Đối tượng đề cương theo 05-Brief.schema.json (không đổi hợp đồng).
  payload JSONB NOT NULL,
  -- Thông tin vận hành ngoài đối tượng đề cương: phiên bản KB, prompt, chi phí, kiểm tra trùng, ghi chú biên tập.
  meta JSONB NOT NULL DEFAULT '{}'::JSONB,
  blockers JSONB NOT NULL DEFAULT '[]'::JSONB,
  fingerprint TEXT,
  kb_version TEXT,
  prompt_version TEXT,
  prompt_hash TEXT,
  model TEXT,
  usage_id UUID,
  reject_reason TEXT,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  approved_revision INTEGER,
  approved_kb_version TEXT,
  approved_fingerprint TEXT,
  CHECK (status <> 'APPROVED' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL AND approved_revision IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_seo_briefs_live_topic ON public.seo_briefs(topic_id)
  WHERE status IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED');
CREATE INDEX IF NOT EXISTS idx_seo_briefs_status ON public.seo_briefs(status);

-- 3. Lịch sử đề cương: ảnh chụp sau mỗi lần sinh, sửa, nghiên cứu lại, duyệt.
CREATE TABLE IF NOT EXISTS public.seo_brief_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_id UUID NOT NULL REFERENCES public.seo_briefs(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by TEXT,
  reason TEXT NOT NULL CHECK (reason IN ('generated', 'researched_again', 'edited', 'approved', 'rejected', 'archived')),
  status TEXT NOT NULL,
  research_decision TEXT,
  payload JSONB NOT NULL,
  UNIQUE (brief_id, revision)
);

-- 4. Tác vụ nghiên cứu (mỗi lần gọi AI có trả phí là một dòng).
-- Khóa idempotency: cùng một yêu cầu không tạo hai lần gọi trả phí.
-- Chỉ mục duy nhất theo chủ đề: không có hai tác vụ đang chạy cho cùng một chủ đề.
CREATE TABLE IF NOT EXISTS public.seo_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  created_by TEXT,
  topic_id UUID NOT NULL REFERENCES public.seo_topics(id) ON DELETE CASCADE,
  brief_id UUID REFERENCES public.seo_briefs(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('research_brief')),
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  idempotency_key TEXT NOT NULL UNIQUE,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  error_code TEXT,
  usage_id UUID
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_seo_jobs_active_topic ON public.seo_jobs(topic_id)
  WHERE status IN ('queued', 'running');

-- 5. Bảo vệ dữ liệu: RLS bật, không có chính sách, thu quyền của anon/authenticated.
ALTER TABLE public.seo_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seo_briefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seo_brief_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seo_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.seo_topics, public.seo_briefs, public.seo_brief_revisions, public.seo_jobs FROM anon, authenticated;
