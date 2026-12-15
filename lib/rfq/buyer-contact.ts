import type { Rfq } from "@/lib/types";

/** Per-RFQ consent, not the CRM's global hide flag or a supplier suggested in a shortlist. */
export const RFQ_CONTACT_POLICY_VERSION = "rfq_contact_v2";
/** Sourcing contact stays with Vexim; the invitation never grants the supplier direct contact. */
export const RFQ_MEDIATED_POLICY_VERSION = "rfq_mediated_v1";
/**
 * RFQ chung từ 12/2026 (lib/rfq/slots.ts): tối đa 8 nhà cung cấp giữ chỗ báo giá và nhắn trực tiếp
 * với người mua trong cổng. Liên hệ chỉ tới từng nhà cung cấp người mua chọn chia sẻ
 * (specs.buyer_contact_shares); nhân viên chia sẻ thay chỉ khi người mua đã đồng ý ngoài website.
 */
export const RFQ_OPEN_POLICY_VERSION = "rfq_open_v1";
export type RfqContactShare = {
  supplier_id: string;
  at: string;
  /** buyer: người mua tự bấm; staff: nhân viên đánh dấu người mua đã đồng ý (kèm ghi chú kênh). */
  by: "buyer" | "staff";
  actor_email: string | null;
  note: string | null;
};
export const RFQ_CONTACT_SHARE_NOTE_MAX = 300;
export type RfqBuyerContact = {
  company: string;
  contact_name: string | null;
  email: string;
  phone: string | null;
  country: string | null;
  website: string | null;
  business_type: string | null;
};

const clean = (value: unknown, max: number): string | null =>
  typeof value === "string" ? value.trim().slice(0, max) || null : null;

/** Only buyer-provided transaction contact fields. Never spread a Buyer/CRM row into an RFQ. */
export function snapshotBuyerContact(input: RfqBuyerContact): RfqBuyerContact {
  return {
    company: clean(input.company, 200) ?? "",
    contact_name: clean(input.contact_name, 160),
    email: clean(input.email, 320)?.toLowerCase() ?? "",
    phone: clean(input.phone, 80),
    country: clean(input.country, 120),
    website: clean(input.website, 500),
    business_type: clean(input.business_type, 120),
  };
}

/**
 * `staff_entry`: nhân viên Vexim nhập RFQ thay người mua liên hệ ngoài website. Chỉ dùng với chính sách
 * điều phối (mediated): cho phép Vexim mời nhà cung cấp, không bao giờ cho phép chia sẻ liên hệ.
 */
export function buyerContactConsentSpec(contact: RfqBuyerContact, consentAt: string, source: "rfq_form" | "sourcing_form" | "staff_entry", mediated: boolean | "open" = false) {
  if (source === "staff_entry" && !mediated) throw new Error("staff_entry is mediated-only");
  return {
    buyer_contact: snapshotBuyerContact(contact),
    buyer_contact_policy_version: mediated === "open" ? RFQ_OPEN_POLICY_VERSION : mediated ? RFQ_MEDIATED_POLICY_VERSION : RFQ_CONTACT_POLICY_VERSION,
    buyer_contact_consent_at: consentAt,
    buyer_contact_consent_source: source,
  };
}

/**
 * Explicit grant for this RFQ and recipient. The source & version prevent old checkbox/CRM
 * settings being misread as permission; a one-off historical consent must name its supplier.
 * Also accepts the projected fields of a supplier invitation (no full specs or CRM row).
 */
export function authorizedBuyerContact(
  fields: Record<string, unknown> | null | undefined,
  supplierId: string,
): RfqBuyerContact | null {
  if (fields && supplierId && fields.buyer_contact_policy_version === RFQ_OPEN_POLICY_VERSION) {
    // Chính sách mở: chỉ nhà cung cấp có trong danh sách người mua (hoặc nhân viên thay người mua) đã chia sẻ.
    if (!contactSharedWith(fields, supplierId)) return null;
    return authorizedBuyerContact({ ...fields, buyer_contact_policy_version: RFQ_CONTACT_POLICY_VERSION,
      buyer_contact_consent_source: "rfq_form", buyer_contact_supplier_ids: null }, supplierId);
  }
  if (!fields || !supplierId || fields.buyer_contact_policy_version !== RFQ_CONTACT_POLICY_VERSION ||
      typeof fields.buyer_contact_consent_at !== "string" ||
      !Number.isFinite(Date.parse(fields.buyer_contact_consent_at))) return null;
  const source = fields.buyer_contact_consent_source;
  if (!["rfq_form", "sourcing_form", "confirmed_by_buyer"].includes(String(source))) return null;
  if (source === "confirmed_by_buyer") {
    if (!Array.isArray(fields.buyer_contact_supplier_ids) || !fields.buyer_contact_supplier_ids.includes(supplierId)) return null;
  } else if (fields.buyer_contact_supplier_ids != null) {
    // New-form consent applies only to suppliers actually sent the RFQ, not an arbitrary allowlist.
    return null;
  }
  const raw = fields.buyer_contact;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.company !== "string" || !obj.company.trim() || typeof obj.email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(obj.email.trim())) return null;
  return snapshotBuyerContact({
    company: obj.company, contact_name: clean(obj.contact_name, 160), email: obj.email,
    phone: clean(obj.phone, 80), country: clean(obj.country, 120),
    website: clean(obj.website, 500), business_type: clean(obj.business_type, 120),
  });
}

export function sourcingInviteConsent(rfq: Pick<Rfq, "specs">, supplierId: string): boolean {
  // Old sourcing forms explicitly granted contact sharing; preserve their permission
  // to invite, but no longer disclose the contact to suppliers in the mediated UI.
  // New forms grant Vexim coordination only. Both must have a valid RFQ-scoped
  // snapshot, never infer permission from the mutable Buyer CRM row.
  const fields = rfq.specs;
  const policy = fields?.buyer_contact_policy_version;
  if (policy !== RFQ_CONTACT_POLICY_VERSION && policy !== RFQ_MEDIATED_POLICY_VERSION && policy !== RFQ_OPEN_POLICY_VERSION) return false;
  // RFQ nhân viên nhập chỉ có quyền điều phối: được mời, không bao giờ được chia sẻ liên hệ.
  const staffEntry = fields?.buyer_contact_consent_source === "staff_entry";
  if (staffEntry && policy === RFQ_CONTACT_POLICY_VERSION) return false;
  return !!authorizedBuyerContact({ ...fields, buyer_contact_policy_version: RFQ_CONTACT_POLICY_VERSION,
    ...(staffEntry || policy === RFQ_OPEN_POLICY_VERSION ? { buyer_contact_consent_source: "rfq_form", buyer_contact_supplier_ids: null } : {}) }, supplierId);
}

/** RFQ chung theo chính sách mở (giữ chỗ, nhắn trực tiếp). */
export function isOpenPolicyRfq(rfq: Pick<Rfq, "specs">): boolean {
  return rfq.specs?.buyer_contact_policy_version === RFQ_OPEN_POLICY_VERSION;
}

export function contactShares(fields: Record<string, unknown> | null | undefined): RfqContactShare[] {
  const raw = fields?.buyer_contact_shares;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const row = item as Record<string, unknown>;
    if (!row || typeof row.supplier_id !== "string" || !row.supplier_id || typeof row.at !== "string" ||
        !Number.isFinite(Date.parse(row.at)) || (row.by !== "buyer" && row.by !== "staff")) return [];
    // Nhân viên chia sẻ thay phải ghi lại người mua đồng ý qua kênh nào.
    if (row.by === "staff" && (typeof row.note !== "string" || !row.note.trim())) return [];
    return [{ supplier_id: row.supplier_id, at: row.at, by: row.by, actor_email: typeof row.actor_email === "string" ? row.actor_email : null,
      note: typeof row.note === "string" ? row.note.trim().slice(0, RFQ_CONTACT_SHARE_NOTE_MAX) : null }];
  });
}

export function contactSharedWith(fields: Record<string, unknown> | null | undefined, supplierId: string): boolean {
  return contactShares(fields).some((share) => share.supplier_id === supplierId);
}

/**
 * Thêm một lần chia sẻ liên hệ vào specs của RFQ chính sách mở. Người mua tự bấm: ghi chú tuỳ chọn.
 * Nhân viên thay người mua (RFQ nhân viên nhập): bắt buộc ghi chú người mua đồng ý qua kênh nào.
 * Đã chia sẻ thì giữ nguyên bản ghi đầu tiên.
 */
export function addContactShare(
  specs: Record<string, unknown> | null | undefined,
  share: Omit<RfqContactShare, "note"> & { note?: string | null },
): { ok: true; specs: Record<string, unknown> } | { ok: false; error: "not_open" | "note_required" } {
  const fields = specs ?? {};
  if (fields.buyer_contact_policy_version !== RFQ_OPEN_POLICY_VERSION) return { ok: false, error: "not_open" };
  const note = share.note?.trim().slice(0, RFQ_CONTACT_SHARE_NOTE_MAX) || null;
  if (share.by === "staff" && !note) return { ok: false, error: "note_required" };
  const current = contactShares(fields);
  if (current.some((row) => row.supplier_id === share.supplier_id)) return { ok: true, specs: { ...fields } };
  return { ok: true, specs: { ...fields, buyer_contact_shares: [...current, { ...share, note }] } };
}

export function rfqBuyerContact(
  rfq: Pick<Rfq, "specs"> & Partial<Pick<Rfq, "source_page" | "source_product_id" | "preferred_supplier_ids">>,
  supplierId: string,
): RfqBuyerContact | null {
  // On a supplier/product-addressed request the initial form was for the named
  // supplier(s), not a blanket permission to disclose to staff-suggested matches.
  // A separately recorded historical confirmation can explicitly add another
  // recipient. Treat a product-addressed RFQ with no stored supplier ID as unsafe.
  const preferred = rfq.preferred_supplier_ids ?? [];
  const direct = preferred.length > 0 || !!rfq.source_product_id;
  if (direct && !preferred.includes(supplierId) &&
      rfq.specs?.buyer_contact_consent_source !== "confirmed_by_buyer") return null;
  return authorizedBuyerContact(rfq.specs, supplierId);
}
