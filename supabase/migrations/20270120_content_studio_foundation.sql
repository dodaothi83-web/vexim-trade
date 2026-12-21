-- Content Studio – giai đoạn 2: nền tảng dữ liệu.
-- CHẠY MỘT LẦN trên Supabase TRƯỚC khi đưa mã giai đoạn 2 lên production.
-- Mọi bảng bật RLS và KHÔNG có chính sách công khai; chỉ máy chủ (service role) đọc/ghi.
-- Bài viết cũ giữ nguyên: cột mới có giá trị mặc định và không đổi dữ liệu hiện có.

-- 1. Mở rộng bài viết: nguồn, người tạo/sửa/đăng, kết quả kiểm tra AI.
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual', 'ai')),
  ADD COLUMN IF NOT EXISTS created_by TEXT,
  ADD COLUMN IF NOT EXISTS updated_by TEXT,
  ADD COLUMN IF NOT EXISTS published_by TEXT,
  ADD COLUMN IF NOT EXISTS ai_review JSONB;

-- 2. Cấu hình Content Studio (một dòng).
-- Ràng buộc cứng: AI không được tự xuất bản và luôn cần người duyệt.
CREATE TABLE IF NOT EXISTS public.seo_agent_settings (
  id TEXT PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  automation_paused BOOLEAN NOT NULL DEFAULT FALSE,
  emergency_stopped BOOLEAN NOT NULL DEFAULT FALSE,
  emergency_stopped_at TIMESTAMPTZ,
  emergency_stopped_by TEXT,
  auto_generate_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  auto_publish_enabled BOOLEAN NOT NULL DEFAULT FALSE CHECK (auto_publish_enabled = FALSE),
  review_required BOOLEAN NOT NULL DEFAULT TRUE CHECK (review_required = TRUE),
  weekly_post_target INTEGER NOT NULL DEFAULT 3 CHECK (weekly_post_target BETWEEN 1 AND 7),
  publish_weekdays INTEGER[] NOT NULL DEFAULT ARRAY[1, 3, 5],
  run_hour INTEGER NOT NULL DEFAULT 7 CHECK (run_hour BETWEEN 0 AND 23),
  timezone TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh' CHECK (timezone = 'Asia/Ho_Chi_Minh'),
  content_language TEXT NOT NULL DEFAULT 'en' CHECK (content_language = 'en'),
  monthly_budget_usd NUMERIC(10, 2) NOT NULL DEFAULT 20 CHECK (monthly_budget_usd >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT,
  -- Mỗi bài một ngày khác nhau, số ngày đúng bằng số bài mỗi tuần.
  CHECK (publish_weekdays <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::INTEGER[]),
  CHECK (cardinality(publish_weekdays) = weekly_post_target)
);

INSERT INTO public.seo_agent_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;

-- 3. Nhật ký chi phí AI: mỗi lần gọi một dòng (kể cả lần bị chặn).
CREATE TABLE IF NOT EXISTS public.ai_usage_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  feature TEXT NOT NULL CHECK (feature IN ('research', 'writing', 'review', 'test')),
  model TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('reserved', 'ok', 'error', 'blocked')),
  error_code TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  reserved_usd NUMERIC(10, 6),
  cost_usd NUMERIC(10, 6),
  price_version TEXT,
  prompt_version TEXT,
  duration_ms INTEGER,
  post_id UUID REFERENCES public.posts(id) ON DELETE SET NULL,
  actor_name TEXT
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_log_created ON public.ai_usage_log(created_at DESC);

-- 4. Lịch sử chỉnh sửa bài viết: ảnh chụp sau mỗi lần lưu.
CREATE TABLE IF NOT EXISTS public.post_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by TEXT,
  reason TEXT NOT NULL CHECK (reason IN ('create', 'update', 'publish')),
  status TEXT NOT NULL CHECK (status IN ('draft', 'published')),
  title TEXT NOT NULL,
  excerpt TEXT,
  content TEXT NOT NULL DEFAULT '[]',
  category TEXT
);

CREATE INDEX IF NOT EXISTS idx_post_revisions_post ON public.post_revisions(post_id, created_at DESC);

-- 5. Bảo vệ dữ liệu: RLS bật, không có chính sách, thu quyền của anon/authenticated.
ALTER TABLE public.seo_agent_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.seo_agent_settings, public.ai_usage_log, public.post_revisions FROM anon, authenticated;

-- 6. Giữ ngân sách AI đúng khi có nhiều yêu cầu chạy cùng lúc.
-- Khóa tư vấn theo transaction: hai yêu cầu không thể cùng đọc tổng chi tiêu rồi cùng qua ngưỡng.
-- Chi phí tạm giữ (reserved) được tính như đã chi cho tới khi được quyết toán.
CREATE OR REPLACE FUNCTION public.ai_budget_reserve(
  p_feature TEXT,
  p_model TEXT,
  p_estimate NUMERIC,
  p_limit NUMERIC,
  p_month_start TIMESTAMPTZ,
  p_post_id UUID,
  p_actor TEXT,
  p_price_version TEXT,
  p_prompt_version TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_spent NUMERIC;
  v_id UUID;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('ai_usage_budget'));

  SELECT COALESCE(SUM(CASE WHEN status = 'reserved' THEN COALESCE(reserved_usd, 0) ELSE COALESCE(cost_usd, 0) END), 0)
    INTO v_spent
    FROM public.ai_usage_log
   WHERE created_at >= p_month_start
     AND status IN ('reserved', 'ok', 'error');

  IF v_spent + p_estimate > p_limit THEN
    INSERT INTO public.ai_usage_log (feature, model, status, error_code, post_id, actor_name, price_version, prompt_version)
    VALUES (p_feature, p_model, 'blocked', 'budget_exhausted', p_post_id, p_actor, p_price_version, p_prompt_version);
    RETURN jsonb_build_object('ok', FALSE, 'spent', v_spent);
  END IF;

  INSERT INTO public.ai_usage_log (feature, model, status, reserved_usd, post_id, actor_name, price_version, prompt_version)
  VALUES (p_feature, p_model, 'reserved', p_estimate, p_post_id, p_actor, p_price_version, p_prompt_version)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', TRUE, 'id', v_id, 'spent', v_spent);
END;
$$;

REVOKE ALL ON FUNCTION public.ai_budget_reserve(TEXT, TEXT, NUMERIC, NUMERIC, TIMESTAMPTZ, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_budget_reserve(TEXT, TEXT, NUMERIC, NUMERIC, TIMESTAMPTZ, UUID, TEXT, TEXT, TEXT) TO service_role;
