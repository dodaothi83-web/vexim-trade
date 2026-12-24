/**
 * Dịch vụ làm thêm cho người mua, quản trị thêm và sửa ở /crm/buyer-services.
 * Tệp chỉ import kiểu để script kiểm tra nạp thẳng bằng Node.
 */
import type { BuyerService, BuyerServiceInput } from "@/lib/types";

export const BUYER_SERVICE_NAME_MAX = 80;
export const BUYER_SERVICE_DESCRIPTION_MAX = 300;
export const BUYER_SERVICE_PRICE_MAX = 80;

/** Đọc form CRM. Thiếu tên một ngôn ngữ thì không lưu, vì trang người mua có cả hai bản. */
export function parseBuyerService(form: FormData): { ok: true; input: BuyerServiceInput } | { ok: false; message: string } {
  const text = (key: string) => String(form.get(key) ?? "").replace(/\s+/g, " ").trim();
  const input: BuyerServiceInput = {
    name_en: text("name_en"), name_vi: text("name_vi"),
    description_en: text("description_en"), description_vi: text("description_vi"),
    price_en: text("price_en"), price_vi: text("price_vi"),
    sort_order: Number(text("sort_order") || "0"),
    is_visible: form.get("is_visible") === "yes",
  };
  if (!input.name_en || !input.name_vi) return { ok: false, message: "Nhập tên dịch vụ bằng cả tiếng Việt và tiếng Anh." };
  if (input.name_en.length > BUYER_SERVICE_NAME_MAX || input.name_vi.length > BUYER_SERVICE_NAME_MAX)
    return { ok: false, message: `Tên dịch vụ tối đa ${BUYER_SERVICE_NAME_MAX} ký tự.` };
  if (!input.description_en !== !input.description_vi) return { ok: false, message: "Mô tả cần đủ cả hai ngôn ngữ, hoặc để trống cả hai." };
  if (input.description_en.length > BUYER_SERVICE_DESCRIPTION_MAX || input.description_vi.length > BUYER_SERVICE_DESCRIPTION_MAX)
    return { ok: false, message: `Mô tả tối đa ${BUYER_SERVICE_DESCRIPTION_MAX} ký tự.` };
  if (!input.price_en !== !input.price_vi) return { ok: false, message: "Giá cần đủ cả hai ngôn ngữ, hoặc để trống cả hai." };
  if (input.price_en.length > BUYER_SERVICE_PRICE_MAX || input.price_vi.length > BUYER_SERVICE_PRICE_MAX)
    return { ok: false, message: `Giá tối đa ${BUYER_SERVICE_PRICE_MAX} ký tự.` };
  if (!Number.isInteger(input.sort_order) || input.sort_order < 0 || input.sort_order > 999)
    return { ok: false, message: "Thứ tự là số từ 0 đến 999." };
  return { ok: true, input };
}

/** Nội dung một dịch vụ theo ngôn ngữ trang người mua. */
export function buyerServiceText(service: BuyerService, lang: "en" | "vi") {
  return lang === "vi"
    ? { name: service.name_vi, description: service.description_vi, price: service.price_vi || "Báo giá riêng" }
    : { name: service.name_en, description: service.description_en, price: service.price_en || "Quoted separately" };
}
