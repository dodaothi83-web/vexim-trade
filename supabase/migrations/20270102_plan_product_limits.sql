-- Số sản phẩm theo đúng nội dung gói chủ dự án sửa ngày 03/12/2026:
-- Basic tối đa 10, Premium tối đa 50, Pro không giới hạn (giữ null).
-- Trigger enforce_supplier_product_limit đọc max_products từ bảng này nên áp dụng ngay.
-- Chỉ nâng giới hạn: không nhà cung cấp nào bị chặn hay mất sản phẩm.
update public.supplier_plan_catalog set max_products = 10, updated_at = now() where plan = 'basic' and max_products is distinct from 10;
update public.supplier_plan_catalog set max_products = 50, updated_at = now() where plan = 'premium' and max_products is distinct from 50;
