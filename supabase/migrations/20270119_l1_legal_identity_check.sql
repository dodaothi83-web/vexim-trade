-- Xác minh thông tin pháp nhân (L1) thay cho bắt buộc tải Giấy chứng nhận đăng ký kinh doanh.
--
-- Chủ sàn quyết định 20/12/2026: nhân viên Vexim tra cứu mã số thuế, đối chiếu tên, địa chỉ và
-- tình trạng hoạt động, rồi ghi căn cứ. Giấy ĐKKD thành tùy chọn (bản scan chỉ bắt buộc khi đó
-- là căn cứ đã chọn). Không có hàng cũ nào bị đổi: cột mới để null, hồ sơ đã duyệt giữ nguyên.
--
-- Nguyên tắc: duyệt L1 phải có căn cứ được ghi lại. Mã số thuế một mình không đủ.
begin;

alter table public.verifications
  add column if not exists identity_check jsonb;

alter table public.verifications drop constraint if exists verifications_identity_check_ck;
alter table public.verifications add constraint verifications_identity_check_ck check (
  identity_check is null or (
    jsonb_typeof(identity_check) = 'object'
    and identity_check->>'method' in ('registry_lookup', 'document_copy', 'other_basis')
    and length(btrim(coalesce(identity_check->>'source', ''))) between 1 and 200
    and length(btrim(coalesce(identity_check->>'result', ''))) between 1 and 1000
    and nullif(identity_check->>'checked_at', '') is not null
  )
);

-- Chặn ở tầng DB: không thể chuyển đợt L1 sang đã duyệt khi chưa đánh dấu Đạt và chưa có căn cứ.
create or replace function public.guard_l1_identity_before_approval()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.target_level = 1 and new.status = 'approved' and old.status is distinct from 'approved' then
    if coalesce(new.checklist->>'legal_identity', '') <> 'true' or new.identity_check is null then
      raise exception 'L1 approval requires a recorded legal identity check'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists guard_l1_identity_before_approval on public.verifications;
create trigger guard_l1_identity_before_approval before update of status on public.verifications
  for each row execute function public.guard_l1_identity_before_approval();

commit;

notify pgrst, 'reload schema';
