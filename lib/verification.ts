/**
 * Các tiện ích dùng cho quy trình xác minh (L1/L2/L3).
 * Tách riêng khỏi "use server" file vì Next.js chỉ cho phép export async server actions
 * từ những file có "use server" ở đầu.
 */

import { DELIVERY_ITEMS, L1_DOC_ITEMS, L2_CALL_ITEMS, L2_PARTNER_REVIEW_ITEMS, L2_VISIT_ITEMS, type AuditEvidenceKey, type IdentityCheck, type L2VerificationScope, type Verification, type VerificationLevel } from "./types";

export const AUDIT_STEPS = [
  { level: 1, path: "documents", title: "Kiểm tra giấy tờ", short: "Giấy tờ", description: "Xác minh pháp nhân qua mã số thuế và nguồn đối chiếu; bản scan ĐKKD nếu có. Chứng nhận chất lượng xét riêng." },
  // Thứ tự hiển thị 11/2026: lịch sử giao hàng là bước 2, nhà máy là bước 3 (mã level giữ nguyên).
  { level: 3, path: "deliveries", title: "Lịch sử giao hàng", short: "Giao hàng", description: "Đối chiếu chứng từ phù hợp của một lô hàng; chứng từ xuất khẩu không mặc nhiên xác nhận người mua cuối đã nhận." },
  { level: 2, path: "factory", title: "Xác thực nhà máy", short: "Nhà máy", description: "Gọi video trực tiếp hoặc đến thực địa; ghi checklist 12 mục, chụp màn hình và chọn ảnh cho báo cáo người mua." },
] as const;

export function auditStep(level: number) { return AUDIT_STEPS.find((s) => s.level === level); }
/**
 * Mục xác minh pháp nhân (L1). Nhân viên đánh dấu Đạt sau khi đối chiếu thông tin pháp nhân
 * bằng một căn cứ đã ghi (xem `identity_check`). Không tự suy ra từ mã số thuế.
 */
export const L1_IDENTITY_ITEM = { key: "legal_identity", label: "Đã xác minh thông tin pháp nhân", required: true, core: true } as const;

/** Active L1 business review: legal identity, optional registration copy, and manual identifiers. */
export const L1_BUSINESS_REVIEW_ITEMS = [
  L1_IDENTITY_ITEM,
  ...L1_DOC_ITEMS.filter((item) => ["business_license", "tax_certificate", "bank_letter"].includes(item.key)),
];

export const IDENTITY_METHODS = ["registry_lookup", "document_copy", "other_basis"] as const;

export const IDENTITY_METHOD_LABELS: Record<IdentityCheck["method"], string> = {
  registry_lookup: "Tra cứu cổng đăng ký doanh nghiệp quốc gia",
  document_copy: "Đối chiếu bản scan Giấy chứng nhận đăng ký doanh nghiệp",
  other_basis: "Căn cứ khác (ghi rõ ở ô nguồn)",
};

/** Căn cứ xác minh đủ thông tin: có cách, nguồn và kết quả. Không đủ thì không được đánh dấu Đạt. */
export function identityCheckComplete(check: Partial<IdentityCheck> | null | undefined): check is IdentityCheck {
  return !!check
    && (IDENTITY_METHODS as readonly string[]).includes(check.method ?? "")
    && !!check.source?.trim()
    && !!check.result?.trim()
    && !!check.checked_at;
}

/** Thông tin pháp nhân đã được nhân viên xác minh với căn cứ đầy đủ. */
export function identityVerified(v: Pick<Verification, "checklist" | "identity_check">): boolean {
  return v.checklist?.legal_identity === true && identityCheckComplete(v.identity_check);
}

export function auditItems(level: VerificationLevel, scope?: L2VerificationScope | null) {
  return level === 1 ? L1_BUSINESS_REVIEW_ITEMS : level === 2 ? scope === "partner_contract" ? L2_PARTNER_REVIEW_ITEMS : L2_VISIT_ITEMS : DELIVERY_ITEMS;
}

/** Mã số thuế là trường bắt buộc, nhập tự do; số tài khoản ngân hàng là tùy chọn. */
export function requiredAuditItems(level: VerificationLevel) {
  return level === 1 ? L1_BUSINESS_REVIEW_ITEMS.filter((item) => item.required) : [];
}

/** Chỉ giấy đăng ký kinh doanh là bằng chứng của bước xác thực doanh nghiệp L1. */
export function isL1BusinessLicense(key: string | null | undefined): boolean {
  return key === "business_license";
}


/** Which rows accept uploads; all other rows are notes/structured inputs. */
export function auditUploadKind(level: VerificationLevel, key: AuditEvidenceKey, scope?: L2VerificationScope | null): "image" | "file" | null {
  if (level === 1) return key === "business_license" ? "file" : null;
  if (level === 2) {
    // Ảnh chụp màn hình/ảnh thực địa của checklist cuộc gọi (luồng từ 11/2026).
    const callPhoto = L2_CALL_ITEMS.some((item) => item.key === key);
    if (scope === "partner_contract") return key === "partner_factory_contract" ? "file" : key === "partner_factory_photos" || callPhoto ? "image" : null;
    if (callPhoto) return "image";
    // Cả 9 dòng của danh mục mới đều là dòng ảnh (chuẩn chung với cổng NCC tự gửi).
    // Key cũ (photos_taken, documents_original…) không còn là dòng tải lên; dữ liệu cũ hiển thị read-only.
    return L2_VISIT_ITEMS.some((item) => item.key === key) ? "image" : null;
  }
  return ["shipping_proof", "delivery_proof"].includes(key) ? "file" : null;
}
export function auditHref(supplierId: string, level: number, reviewId?: string | null) {
  const step = auditStep(level);
  const base = step ? `/crm/suppliers/${encodeURIComponent(supplierId)}/audit/${step.path}` : `/crm/suppliers/${encodeURIComponent(supplierId)}`;
  return reviewId && step ? `${base}?review=${encodeURIComponent(reviewId)}` : base;
}

/** Ước chừng toạ độ Việt Nam để cảnh báo GPS sai khi xác thực nhà máy. */
export function inVnBounds(lat: number | null, lng: number | null): boolean | null {
  if (lat == null || lng == null) return null;
  return lat >= 8 && lat <= 24 && lng >= 102 && lng <= 110;
}
