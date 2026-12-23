-- Hạn mức email RFQ chung ngay mỗi ngày theo gói (chủ sàn chỉnh ở CRM /crm/plans/catalog).
-- Basic 0 (không nhận ngay, chỉ có bản tổng hợp); Premium 3; Pro 10. Chỉ thêm cột; bỏ cột hạn mức
-- chung trong rfq_alert_settings vì nay hạn mức nằm ở từng gói.
begin;

alter table public.supplier_plan_catalog add column if not exists instant_alerts_per_day integer not null default 0;
do $$ begin
  alter table public.supplier_plan_catalog add constraint supplier_plan_catalog_instant_alerts_check
    check (instant_alerts_per_day between 0 and 50);
exception when duplicate_object then null; end $$;

update public.supplier_plan_catalog set instant_alerts_per_day = 3 where plan = 'premium';
update public.supplier_plan_catalog set instant_alerts_per_day = 10 where plan = 'pro';

alter table public.rfq_alert_settings drop column if exists max_per_supplier_per_day;

commit;
