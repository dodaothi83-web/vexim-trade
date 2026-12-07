import type { VerificationLevel } from "./types";
import type { PublicFactoryReview, PublicL2Scope } from "./verification-status";

/**
 * Xác thực theo thuộc tính (chủ dự án duyệt 12/2026, thay nhãn cấp L1/L2/L3 ở trang công khai).
 *
 * Dữ liệu và quy trình duyệt không đổi: `target_level` 1 = giấy tờ doanh nghiệp, 2 = nhà máy
 * (hoặc hợp đồng nhà máy đối tác với NCC thương mại), 3 = lịch sử xuất khẩu. Chứng nhận là
 * chứng nhận đã qua cổng công khai (đúng chủ thể, còn hạn, phạm vi đã duyệt).
 *
 * Nguyên tắc: "Equal visibility. Transparent verification. Competitive capability."
 * Thuộc tính chỉ cho người mua biết Vexim đã kiểm gì; không cộng điểm xếp hạng.
 * Kiểm nhà máy tại chỗ (On-site) chưa là dịch vụ: chỉ hiện khi thật sự có báo cáo on-site.
 */
export type VerificationAttributeKey = "business" | "export_history" | "factory" | "partner_factory" | "certificate";

export interface VerificationAttribute {
  key: VerificationAttributeKey;
  /** "Business Verified", "Factory Video Verified"… */
  label: string;
  verified: boolean;
  /** Một dòng ngắn cho bảng nổi trên thẻ và bảng chi tiết. */
  detail: string;
}

export const ATTRIBUTE_LABELS: Record<VerificationAttributeKey, string> = {
  business: "Business Verified",
  export_history: "Export History Verified",
  factory: "Factory Video Verified",
  partner_factory: "Partner Factory Verified",
  certificate: "Certificate Verified",
};

/** Nhãn "Verified" chỉ có khi giấy tờ doanh nghiệp đã duyệt. */
export function isBusinessVerified(levels: readonly VerificationLevel[]): boolean {
  return levels.includes(1);
}

export interface VerificationAttributeInput {
  levels: readonly VerificationLevel[];
  l2Scope?: PublicL2Scope;
  /** Loại NCC để biết hàng "chưa xác thực" nên là nhà máy hay nhà máy đối tác. */
  supplierType?: string | null;
  factoryReviews?: readonly PublicFactoryReview[];
  /** Tên ngắn chứng nhận đã công khai ("HACCP", "ISO 22000"). */
  certificates?: readonly string[];
}

function factoryLabel(reviews: readonly PublicFactoryReview[] | undefined): string {
  const own = (reviews ?? []).filter((review) => !review.partner);
  return own.length > 0 && own.every((review) => review.method === "on_site") ? "On-site Factory Verified" : ATTRIBUTE_LABELS.factory;
}

/**
 * Mọi thuộc tính của một NCC theo thứ tự hiển thị, kể cả chưa xác thực (cho bảng chi tiết).
 * Hàng nhà máy: NCC thương mại có hàng "Partner Factory", còn lại "Factory Video"; đã duyệt cả hai
 * phạm vi thì có cả hai hàng.
 */
export function verificationAttributes(input: VerificationAttributeInput): VerificationAttribute[] {
  const { levels, l2Scope = null, supplierType, factoryReviews, certificates = [] } = input;
  const l2 = levels.includes(2);
  const factoryOn = l2 && (l2Scope === "factory" || l2Scope === "both" || l2Scope === null);
  const partnerOn = l2 && (l2Scope === "partner_contract" || l2Scope === "both");
  const trader = supplierType === "trading";
  const certs = [...new Set(certificates.map((name) => name.trim()).filter(Boolean))];

  const rows: VerificationAttribute[] = [
    { key: "business", label: ATTRIBUTE_LABELS.business, verified: levels.includes(1),
      detail: levels.includes(1) ? "Business licence and registration checked by Vexim." : "Vexim has not checked business registration documents yet." },
    { key: "export_history", label: ATTRIBUTE_LABELS.export_history, verified: levels.includes(3),
      detail: levels.includes(3) ? "Export shipment documents checked for a stated scope." : "Vexim has not checked export shipment documents yet." },
  ];
  if (factoryOn || (!partnerOn && !trader)) rows.push({ key: "factory", label: factoryOn ? factoryLabel(factoryReviews) : ATTRIBUTE_LABELS.factory, verified: factoryOn,
    detail: factoryOn ? (l2Scope === null ? "A facility review was approved. Ask the supplier for its scope." : "A specific facility was reviewed by Vexim.") : "Vexim has not reviewed a factory for this supplier yet." });
  if (partnerOn || (!factoryOn && trader)) rows.push({ key: "partner_factory", label: ATTRIBUTE_LABELS.partner_factory, verified: partnerOn,
    detail: partnerOn ? "Contract with a partner factory reviewed. Not an ownership check." : "Vexim has not reviewed a partner factory contract yet." });
  rows.push({ key: "certificate", label: ATTRIBUTE_LABELS.certificate, verified: certs.length > 0,
    detail: certs.length > 0 ? `${certs.join(", ")} · valid, scope checked` : "No certificate checked by Vexim is published yet." });
  return rows;
}

/** Chỉ các thuộc tính đã xác thực (bảng nổi trên thẻ, chip ở đầu trang). */
export function verifiedAttributes(input: VerificationAttributeInput): VerificationAttribute[] {
  return verificationAttributes(input).filter((row) => row.verified);
}

/* ---------- Bộ lọc "Verified by Vexim" (?verified=export,factory,partner) ---------- */

export const VERIFIED_FILTER_PARAM = "verified";
export type VerifiedFilterCode = "export" | "factory" | "partner";
export const VERIFIED_FILTERS: ReadonlyArray<{ code: VerifiedFilterCode; label: string }> = [
  { code: "export", label: ATTRIBUTE_LABELS.export_history },
  { code: "factory", label: ATTRIBUTE_LABELS.factory },
  { code: "partner", label: ATTRIBUTE_LABELS.partner_factory },
];

export function parseVerifiedFilterQuery(raw: string | string[] | null | undefined): VerifiedFilterCode[] {
  const text = Array.isArray(raw) ? raw.join(",") : raw ?? "";
  const wanted = new Set(text.split(",").map((value) => value.trim().toLowerCase()));
  return VERIFIED_FILTERS.map((item) => item.code).filter((code) => wanted.has(code));
}

export function matchesVerifiedFilter(levels: readonly VerificationLevel[], scope: PublicL2Scope | undefined, code: VerifiedFilterCode): boolean {
  if (code === "export") return levels.includes(3);
  if (code === "factory") return levels.includes(2) && (scope === "factory" || scope === "both");
  return levels.includes(2) && (scope === "partner_contract" || scope === "both");
}

/** Sản phẩm phải có MỌI thuộc tính đã chọn (rỗng = không lọc). */
export function matchesVerifiedFilters(levels: readonly VerificationLevel[], scope: PublicL2Scope | undefined, selected: readonly VerifiedFilterCode[]): boolean {
  return selected.every((code) => matchesVerifiedFilter(levels, scope, code));
}

export function toggleVerifiedFilter(selected: readonly VerifiedFilterCode[], code: VerifiedFilterCode): VerifiedFilterCode[] {
  const next = new Set(selected);
  if (next.has(code)) next.delete(code); else next.add(code);
  return VERIFIED_FILTERS.map((item) => item.code).filter((item) => next.has(item));
}

export interface VerifiedFacet { code: VerifiedFilterCode; label: string; count: number }

/** Chỉ hiện lựa chọn có ít nhất một sản phẩm trong danh sách đang xem. */
export function buildVerifiedFacets(products: ReadonlyArray<{ verificationSteps: readonly VerificationLevel[]; l2Scope?: PublicL2Scope }>): VerifiedFacet[] {
  return VERIFIED_FILTERS.map(({ code, label }) => ({
    code, label, count: products.filter((product) => matchesVerifiedFilter(product.verificationSteps, product.l2Scope, code)).length,
  })).filter((facet) => facet.count > 0);
}
