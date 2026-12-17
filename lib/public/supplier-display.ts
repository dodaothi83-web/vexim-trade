import type { Supplier } from "@/lib/types";
import type { SupplierLang } from "@/lib/i18n/supplier-profile";
import {
  supplierAddressDisplay, supplierAnnualFigureLabel, supplierAnnualOutputDisplay, supplierCapacityDisplay, supplierExportMarketsDisplay,
  supplierIncotermsDisplay, supplierLegalNameDisplay, supplierMarketsDisplay, supplierMoqDisplay, supplierPaymentTermsDisplay,
  supplierPortsDisplay, supplierProductsDisplay, supplierProvinceDisplay, supplierSummaryDisplay,
} from "@/lib/public/supplier-english";

/**
 * Nội dung nhà cung cấp tự viết trên trang hồ sơ, theo ngôn ngữ trang.
 *
 * Tiếng Anh: bản dịch đã lưu (lib/public/supplier-english.ts, không đổi). Tiếng Việt: nội dung gốc
 * nhà cung cấp nhập (thường là tiếng Việt), lùi về bản tiếng Anh khi ô gốc trống. Không dịch máy
 * và không sửa chữ của nhà cung cấp.
 */
type Source = Supplier;

const trimmed = (value: string | null | undefined) => (value ?? "").replace(/\s+/g, " ").trim();
const list = (values: readonly (string | null | undefined)[] | null | undefined) =>
  (values ?? []).map((value) => trimmed(value)).filter(Boolean);

export function supplierText(s: Source, lang: SupplierLang) {
  if (lang !== "vi") {
    const annual = s.annual_output?.trim() ? supplierAnnualOutputDisplay(s) : "";
    return {
      summary: supplierSummaryDisplay(s),
      legalName: supplierLegalNameDisplay(s),
      province: supplierProvinceDisplay(s),
      address: supplierAddressDisplay(s),
      products: supplierProductsDisplay(s),
      markets: supplierMarketsDisplay(s),
      moq: supplierMoqDisplay(s),
      exportMarkets: supplierExportMarketsDisplay(s),
      ports: supplierPortsDisplay(s),
      incoterms: supplierIncotermsDisplay(s),
      paymentTerms: supplierPaymentTermsDisplay(s),
      capacity: supplierCapacityDisplay(s),
      annualOutput: annual,
      annualKind: annual ? (supplierAnnualFigureLabel(annual) === "Annual output" ? "output" : "revenue") as "output" | "revenue" : null,
    };
  }
  const summary = s.summary_i18n?.vi?.trim() || s.intro_source?.trim() || supplierSummaryDisplay(s);
  const annual = trimmed(s.annual_output);
  return {
    summary,
    legalName: trimmed(s.name) || supplierLegalNameDisplay(s),
    province: trimmed(s.province) || supplierProvinceDisplay(s),
    address: trimmed(s.address) || supplierAddressDisplay(s),
    products: s.products?.trim() || supplierProductsDisplay(s),
    markets: s.markets?.trim() || supplierMarketsDisplay(s),
    moq: trimmed(s.moq_text) || supplierMoqDisplay(s),
    exportMarkets: list(s.export_markets).length ? list(s.export_markets) : supplierExportMarketsDisplay(s),
    ports: list(s.ports).length ? list(s.ports) : supplierPortsDisplay(s),
    incoterms: list(s.incoterms).length ? list(s.incoterms) : supplierIncotermsDisplay(s),
    paymentTerms: trimmed(s.payment_terms) || supplierPaymentTermsDisplay(s),
    capacity: trimmed(s.capacity_per_month) || supplierCapacityDisplay(s),
    annualOutput: annual,
    annualKind: annual ? (supplierAnnualFigureLabel(annual) === "Annual output" ? "output" : "revenue") as "output" | "revenue" : null,
  };
}

export type SupplierText = ReturnType<typeof supplierText>;
