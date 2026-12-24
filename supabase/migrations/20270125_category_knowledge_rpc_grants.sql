-- 20270125: thu hồi quyền EXECUTE trực tiếp của anon/authenticated với hàm duyệt nguyên tử.
-- Lý do: 20270124 chỉ REVOKE FROM PUBLIC. Trên Supabase, anon/authenticated có quyền EXECUTE qua
-- default privileges của schema public, nên REVOKE FROM PUBLIC không đủ. Migration này bổ sung, không sửa file cũ.
-- Chỉ service_role được gọi hàm (từ máy chủ Content Studio). Additive, idempotent.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'approve_category_knowledge_version') THEN
    REVOKE ALL ON FUNCTION public.approve_category_knowledge_version(uuid, integer, uuid, text, text, text) FROM PUBLIC;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      REVOKE ALL ON FUNCTION public.approve_category_knowledge_version(uuid, integer, uuid, text, text, text) FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      REVOKE ALL ON FUNCTION public.approve_category_knowledge_version(uuid, integer, uuid, text, text, text) FROM authenticated;
    END IF;
  END IF;
END $$;
