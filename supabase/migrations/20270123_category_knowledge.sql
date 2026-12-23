-- Phase 4B.2A: Kiến thức ngành hàng theo phiên bản.
-- Additive: chỉ thêm bảng mới. Không sửa categories, products, suppliers hay bất kỳ dữ liệu nào đang có.
-- KHÔNG chạy trên production khi chưa có duyệt riêng. Kiểm thử trên PostgreSQL cục bộ hoặc staging.
-- Danh mục bị xóa khi còn tri thức sẽ bị chặn (on delete restrict); phải lưu trữ thay vì xóa.

-- 1. Phiên bản tri thức. Mỗi dòng là một revision có thể duyệt riêng.
CREATE TABLE IF NOT EXISTS public.category_knowledge_versions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id     UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  version         INTEGER NOT NULL CHECK (version >= 1),
  -- Khóa lạc quan: mọi cập nhật phải gửi đúng revision hiện tại.
  revision        INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  state           TEXT NOT NULL CHECK (state IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'SUPERSEDED', 'ARCHIVED')),
  origin          TEXT NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual', 'ai_proposal')),
  -- Nội dung có cấu trúc đã kiểm tra ở tầng ứng dụng. Không chứa HTML, mã, hay chỉ dẫn.
  payload         JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  content_hash    TEXT NOT NULL,
  change_reason   TEXT,
  created_by      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by      TEXT,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submitted_by    TEXT,
  submitted_at    TIMESTAMPTZ,
  approved_by     TEXT,
  approved_at     TIMESTAMPTZ,
  approved_hash   TEXT,
  approval_scope  TEXT CHECK (approval_scope IN ('general', 'specialist')),
  CONSTRAINT category_knowledge_versions_category_version_key UNIQUE (category_id, version),
  -- Duyệt phải gắn với đúng nội dung đã duyệt và có người duyệt.
  CONSTRAINT category_knowledge_versions_approved_complete CHECK (
    state <> 'APPROVED' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL AND approved_hash IS NOT NULL AND approval_scope IS NOT NULL)
  )
);

-- Tối đa một bản đã duyệt đang hiệu lực cho mỗi danh mục.
CREATE UNIQUE INDEX IF NOT EXISTS uq_category_knowledge_one_approved
  ON public.category_knowledge_versions (category_id) WHERE state = 'APPROVED';
-- Tối đa một bản đang soạn hoặc chờ duyệt cho mỗi danh mục (chống hai người cùng sửa một bản nháp).
CREATE UNIQUE INDEX IF NOT EXISTS uq_category_knowledge_one_open
  ON public.category_knowledge_versions (category_id) WHERE state IN ('DRAFT', 'PENDING_REVIEW');
CREATE INDEX IF NOT EXISTS idx_category_knowledge_versions_state ON public.category_knowledge_versions (state);

-- 2. Nhật ký thao tác: ai làm gì, lúc nào, với bản nào.
CREATE TABLE IF NOT EXISTS public.category_knowledge_events (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id   UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  version_id    UUID REFERENCES public.category_knowledge_versions(id) ON DELETE SET NULL,
  action        TEXT NOT NULL CHECK (action IN ('created', 'edited', 'submitted', 'approved', 'rejected', 'superseded', 'archived', 'restored', 'ai_proposed')),
  actor         TEXT,
  detail        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_category_knowledge_events_category ON public.category_knowledge_events (category_id, created_at DESC);

DROP TRIGGER IF EXISTS category_knowledge_versions_touch ON public.category_knowledge_versions;
CREATE TRIGGER category_knowledge_versions_touch BEFORE UPDATE ON public.category_knowledge_versions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- 3. Bảo mật: chỉ máy chủ (service role) đọc và ghi. Trình duyệt không truy cập trực tiếp.
ALTER TABLE public.category_knowledge_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.category_knowledge_events ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.category_knowledge_versions, public.category_knowledge_events FROM anon, authenticated;
  END IF;
END $$;
