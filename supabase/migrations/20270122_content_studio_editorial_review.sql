-- Phase 4B: khóa thao tác viết bản nháp AI chống trùng ở tầng cơ sở dữ liệu.
-- Bổ sung thuần túy (additive): không đổi dữ liệu bài cũ, cột NULL với mọi bài thủ công.
-- Chưa chạy trên production. Chạy sau 20270120 và 20270121, sau khi sao lưu.

ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS ai_operation_key TEXT;

-- Một bản nháp AI cho mỗi (đề cương, revision, vân tay, phiên bản prompt). Bài không có khóa không bị ảnh hưởng.
CREATE UNIQUE INDEX IF NOT EXISTS uq_posts_ai_operation_key
  ON public.posts(ai_operation_key)
  WHERE ai_operation_key IS NOT NULL;
