-- Cho phép chọn thêm mô hình viết hay hơn trong Cài đặt nội dung. Không đổi mô hình đang dùng.
ALTER TABLE public.seo_agent_settings DROP CONSTRAINT IF EXISTS seo_agent_settings_ai_model_check;
ALTER TABLE public.seo_agent_settings ADD CONSTRAINT seo_agent_settings_ai_model_check CHECK (ai_model IN ('gpt-6-luna', 'gpt-6.1-terra'));
