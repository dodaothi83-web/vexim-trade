import type { Supplier } from "@/lib/types";
import { hasVietnameseLegalForm, withoutVietnameseMarks } from "@/lib/public/supplier-name";
import {
  publicExportPortDisplay,
  publicProductCapacityDisplay,
  publicProductMoqDisplay,
  publicProductPaymentTermsDisplay,
  publicProductPlaceDisplay,
} from "@/lib/public/product-detail-display";

/** Giới thiệu cho buyer: ưu tiên bản dịch, nhưng không bỏ trống khi NCC đã có nội dung gốc. */
export function supplierSummaryDisplay(supplier: Pick<Supplier, "summary_i18n" | "intro_source">): string {
  const english = supplier.summary_i18n?.en?.trim();
  if (english) return english;
  const existing = Object.values(supplier.summary_i18n ?? {}).map((value) => value?.trim()).find(Boolean);
  return existing || supplier.intro_source?.trim() || "";
}

/** Bản dịch đã lưu, bỏ dấu tiếng Việt còn sót ("Vĩnh Phú 41 Street" thành "Vinh Phu 41 Street"). */
const english = (value: string | null | undefined) => withoutVietnameseMarks(value?.trim() ?? "");

/** Địa danh quen viết liền trong tiếng Anh. Không dùng cho tên công ty. */
const englishPlaces = (value: string) => value.replace(/\bHa Noi\b/g, "Hanoi").replace(/\bViet Nam\b/g, "Vietnam");

/** Tên pháp lý gốc vẫn nằm trong supplier.name; chỉ ưu tiên bản hiển thị tiếng Anh đã lưu. */
export function supplierLegalNameDisplay(supplier: Pick<Supplier, "name" | "profile_translation_meta">): string {
  const translated = english(supplier.profile_translation_meta?.fields?.legal_name);
  return translated && !hasVietnameseLegalForm(translated) ? translated : supplier.name || "";
}

/** MOQ hiển thị cho buyer: ưu tiên bản tiếng Anh đã dịch, lùi về nội dung gốc khi chưa có bản dịch. */
export function supplierMoqDisplay(supplier: Pick<Supplier, "moq_text" | "moq_text_i18n">): string {
  return publicProductMoqDisplay(supplier.moq_text_i18n?.en?.trim() || supplier.moq_text);
}

/** Thị trường xuất khẩu hiển thị cho buyer: ưu tiên danh sách tiếng Anh đã dịch. */
export function supplierExportMarketsDisplay(supplier: Pick<Supplier, "export_markets" | "export_markets_i18n">): string[] {
  const translated = (supplier.export_markets_i18n?.en ?? []).map((m) => m?.trim()).filter(Boolean) as string[];
  return translated.length ? translated : supplier.export_markets ?? [];
}

export function supplierProvinceDisplay(supplier: Pick<Supplier, "province" | "profile_translation_meta">): string {
  return publicProductPlaceDisplay(english(supplier.profile_translation_meta?.fields?.province) || supplier.province);
}

export function supplierAddressDisplay(supplier: Pick<Supplier, "address" | "profile_translation_meta">): string {
  return englishPlaces(english(supplier.profile_translation_meta?.fields?.address)) || supplier.address || "";
}

export function supplierProductsDisplay(supplier: Pick<Supplier, "products" | "profile_translation_meta">): string {
  return english(supplier.profile_translation_meta?.fields?.products) || supplier.products || "";
}

export function supplierMarketsDisplay(supplier: Pick<Supplier, "markets" | "profile_translation_meta">): string {
  return englishPlaces(english(supplier.profile_translation_meta?.fields?.markets)) || supplier.markets || "";
}

export function supplierCapacityDisplay(supplier: Pick<Supplier, "capacity_per_month" | "profile_translation_meta">): string {
  return publicProductCapacityDisplay(english(supplier.profile_translation_meta?.fields?.capacity_per_month) || supplier.capacity_per_month);
}

export function supplierPaymentTermsDisplay(supplier: Pick<Supplier, "payment_terms" | "profile_translation_meta">): string {
  return publicProductPaymentTermsDisplay(english(supplier.profile_translation_meta?.fields?.payment_terms) || supplier.payment_terms);
}

function listDisplay(translated: string[] | undefined, source: string[] | undefined): string[] {
  const values = (translated ?? []).map((item) => item?.trim()).filter(Boolean) as string[];
  return values.length ? values : source ?? [];
}

export function supplierPortsDisplay(supplier: Pick<Supplier, "ports" | "profile_translation_meta">): string[] {
  return listDisplay(supplier.profile_translation_meta?.fields?.ports, supplier.ports).map(publicExportPortDisplay);
}

export function supplierIncotermsDisplay(supplier: Pick<Supplier, "incoterms" | "profile_translation_meta">): string[] {
  return listDisplay(supplier.profile_translation_meta?.fields?.incoterms, supplier.incoterms);
}

/** Annual output has its own source/cache; never reuse a monthly translation. */
/**
 * Nhãn cho trường `annual_output`. Form hiện hỏi "Doanh thu hàng năm" (ví dụ "US$10-50 million"),
 * nhưng hồ sơ cũ ghi sản lượng ("1,200 tons"). Giá trị có đơn vị khối lượng/số lượng mà không có
 * dấu hiệu tiền tệ thì là sản lượng: ghi "Annual output", không để "Annual revenue" cạnh "tons".
 */
export function supplierAnnualFigureLabel(value: string): "Annual revenue" | "Annual output" {
  const money = /(US\$|\$|\bUSD\b|\bVND\b|₫|\bEUR\b|€|\bmillion\b|\bbillion\b|\btỷ\b|\btriệu\b|\brevenue\b|doanh thu)/iu;
  const quantity = /(\d\s*(?:metric\s+)?(?:tons?|tonnes?|mt|kgs?|tấn|tan)\b|\b(?:containers?|cont|cartons?|pcs|pieces|sets)\b)/iu;
  return quantity.test(value) && !money.test(value) ? "Annual output" : "Annual revenue";
}

export function supplierAnnualOutputDisplay(supplier: Pick<Supplier, "annual_output" | "profile_translation_meta">): string {
  if (!supplier.annual_output?.trim()) return "";
  const source = supplier.annual_output.replace(/\s+/g, " ").trim();
  const meta = supplier.profile_translation_meta;
  const english = meta?.annual_output_source === source ? meta.fields?.annual_output?.trim() : "";
  return publicProductCapacityDisplay(english || source)
    .replace(/\s*\/\s*năm\b/gi, " per year")
    .replace(/\bmỗi\s+năm\b/gi, "per year");
}
