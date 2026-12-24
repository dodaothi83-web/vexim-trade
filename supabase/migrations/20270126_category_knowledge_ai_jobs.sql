-- Phase 4B.2C nhóm 4: đề xuất kiến thức ngành hàng bằng AI.
-- Additive: thêm bảng job và mở rộng danh sách tính năng AI. Không đổi dữ liệu hiện có.
-- Thứ tự áp dụng: sau 20270125.

CREATE TABLE IF NOT EXISTS public.category_knowledge_ai_jobs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at          TIMESTAMPTZ,
  finished_at         TIMESTAMPTZ,
  created_by          TEXT,
  category_id         UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  scope               TEXT NOT NULL CHECK (scope IN ('overall', 'missing', 'group')),
  group_key           TEXT,
  status              TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'blocked')),
  -- Khóa chống gọi trùng: cùng một lần xác nhận (retry, bấm đúp) luôn ra cùng một khóa.
  idempotency_key     TEXT NOT NULL,
  input_fingerprint   TEXT NOT NULL,
  -- Ảnh chụp trạng thái lúc yêu cầu: nếu bản đang dùng đổi, kết quả phải được xem lại trước khi áp dụng.
  base_version_id     UUID,
  base_hash           TEXT,
  attempts            INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  error_code          TEXT,
  usage_id            UUID,
  model               TEXT,
  result              JSONB,
  applied             JSONB,
  CONSTRAINT uq_ck_ai_jobs_idem UNIQUE (idempotency_key),
  CONSTRAINT ck_ai_jobs_group CHECK ((scope = 'group') = (group_key IS NOT NULL))
);

-- Một ngành chỉ có một yêu cầu đang chạy hoặc đang chờ tại một thời điểm.
CREATE UNIQUE INDEX IF NOT EXISTS uq_ck_ai_jobs_active ON public.category_knowledge_ai_jobs(category_id)
  WHERE status IN ('queued', 'running');

CREATE INDEX IF NOT EXISTS idx_ck_ai_jobs_category ON public.category_knowledge_ai_jobs(category_id, created_at DESC);

ALTER TABLE public.category_knowledge_ai_jobs ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.category_knowledge_ai_jobs FROM anon, authenticated;
  END IF;
END $$;

-- Cho phép nhật ký chi phí ghi nhận tính năng đề xuất kiến thức (không lưu nội dung nhạy cảm).
ALTER TABLE public.ai_usage_log DROP CONSTRAINT IF EXISTS ai_usage_log_feature_check;
ALTER TABLE public.ai_usage_log ADD CONSTRAINT ai_usage_log_feature_check
  CHECK (feature IN ('research', 'writing', 'review', 'test', 'knowledge'));
