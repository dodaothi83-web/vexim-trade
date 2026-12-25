import type { Rfq } from "@/lib/types";

/** Per-RFQ consent, not the CRM's global hide flag or a supplier suggested in a shortlist. */
export const RFQ_CONTACT_POLICY_VERSION = "rfq_contact_v2";
/**
 * RFQ chung từ 12/2026 (lib/rfq/slots.ts): tối đa 8 nhà cung cấp giữ chỗ báo giá và nhắn trực tiếp
 * với người mua trong cổng. Liên hệ chỉ tới từng nhà cung cấp người mua tự chọn chia sẻ
 * (specs.buyer_contact_shares). Vexim không chia sẻ thay người mua.
 */
export const RFQ_OPEN_POLICY_VERSION = "rfq_open_v1";
/**
 * Đồng ý mới trên form RFQ chung (17/12/2026): nhà cung cấp mở RFQ (tối đa 8) thấy công ty, tên,
 * email, điện thoại của người mua. Dấu này ghi nhận người mua đã đọc câu đồng ý mới.
 */
export const RFQ_OPEN_REVEAL_VERSION = "rfq_open_reveal_v1";
/**
 * Nhờ Vexim tìm nguồn: chỉ Vexim thấy liên hệ. Phiên bản riêng nên mọi cửa cho nhà cung cấp
 * (authorizedBuyerContact, isOpenPolicyRfq, hàm SQL claim_rfq_quote_slot) đều từ chối.
 */
export const RFQ_MANAGED_POLICY_VERSION = "rfq_managed_v1";
export type RfqContactShare = {
  supplier_id: string;
  at: string;
  /** Chỉ người mua tự bấm chia sẻ. */
  by: "buyer";
  actor_email: string | null;
  note: string | null;
};
export const RFQ_CONTACT_SHARE_NOTE_MAX = 300;
/** Cùng giá trị ô "Business type" mà form RFQ cũ lưu, để CRM và nhà cung cấp đọc như trước. */
export const BUYER_BUSINESS_TYPES = ["Importer / Distributor", "Brand / Manufacturer", "Wholesaler", "Retailer", "Trading company", "Other"];
/** Tần suất mua hỏi sau khi gửi yêu cầu; cùng giá trị với form nhập RFQ trong CRM. */
export const BUYER_FREQUENCIES = ["One-time", "Monthly", "Quarterly"] as const;
export function isBuyerFrequency(value: unknown): value is (typeof BUYER_FREQUENCIES)[number] {
  return typeof value === "string" && (BUYER_FREQUENCIES as readonly string[]).includes(value);
}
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
 * `open`: RFQ chung (lên bảng). `staff_entry`: nhân viên nhập RFQ cho người mua liên hệ ngoài website,
 * luôn là RFQ chung; người mua tự thao tác trong tài khoản.
 */
export function buyerContactConsentSpec(contact: RfqBuyerContact, consentAt: string, source: "rfq_form" | "staff_entry", open: boolean) {
  if (source === "staff_entry" && !open) throw new Error("staff_entry is open-board only");
  return {
    buyer_contact: snapshotBuyerContact(contact),
    buyer_contact_policy_version: open ? RFQ_OPEN_POLICY_VERSION : RFQ_CONTACT_POLICY_VERSION,
    buyer_contact_consent_at: consentAt,
    buyer_contact_consent_source: source,
    ...(open && source === "rfq_form" ? { buyer_contact_reveal_on_open: RFQ_OPEN_REVEAL_VERSION } : {}),
  };
}

/**
 * Nhà cung cấp đã mở RFQ chung có thấy liên hệ người mua không. Chủ sàn chốt 17/12/2026 áp dụng cho
 * mọi RFQ chung, kể cả RFQ gửi trước khi đổi câu đồng ý (dấu buyer_contact_reveal_on_open chỉ để
 * ghi nhận người mua nào đã đọc câu mới).
 */
export function openRevealConsented(rfq: Pick<Rfq, "specs">): boolean {
  return isOpenPolicyRfq(rfq) && !awaitingBuyerConfirm(rfq);
}

/**
 * RFQ Vexim nhập mà người mua chưa tự xác nhận (tin sưu tầm từ sàn khác, hoặc nhân viên chưa có đồng ý
 * chia sẻ liên hệ). Khi còn chờ: bài lên bảng như RFQ thường, nhà cung cấp chưa mở được, liên hệ không hiện
 * ở đâu, không gửi email mời báo giá. Hết chờ khi người mua tự xác nhận (đăng nhập đúng email) hoặc
 * nhân viên đã liên hệ và ghi nhận người mua đồng ý.
 */
export function awaitingBuyerConfirm(rfq: { specs?: unknown }): boolean {
  const specs = (rfq.specs ?? {}) as Record<string, unknown>;
  return typeof specs.buyer_confirm_required_at === "string" && typeof specs.buyer_confirmed_at !== "string";
}

/** Người mua đã xác nhận: từ đây RFQ có cùng dấu đồng ý như RFQ họ tự gửi qua form. */
export function buyerConfirmedSpecs(specs: Record<string, unknown> | null | undefined, at: string): Record<string, unknown> {
  return { ...(specs ?? {}), buyer_confirmed_at: at, buyer_contact_consent_at: at,
    buyer_contact_consent_source: "rfq_form", buyer_contact_reveal_on_open: RFQ_OPEN_REVEAL_VERSION };
}

/** Nhân viên đã liên hệ người mua: họ xác nhận yêu cầu và đồng ý chia sẻ liên hệ. Hiện badge "đã được kiểm tra". */
export function staffVerifiedSpecs(specs: Record<string, unknown> | null | undefined, by: string | null, at: string): Record<string, unknown> {
  return { ...(specs ?? {}), buyer_confirmed_at: at, buyer_confirmed_by: by, buyer_contact_consent_at: at,
    buyer_company_checked: { by, at } };
}

export function managedContactConsentSpec(contact: RfqBuyerContact, consentAt: string) {
  return {
    buyer_contact: snapshotBuyerContact(contact),
    buyer_contact_policy_version: RFQ_MANAGED_POLICY_VERSION,
    buyer_contact_consent_at: consentAt,
    buyer_contact_consent_source: "rfq_form" as const,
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
    // Chính sách mở: chỉ nhà cung cấp người mua đã tự chọn chia sẻ.
    if (!contactSharedWith(fields, supplierId)) return null;
    return authorizedBuyerContact({ ...fields, buyer_contact_policy_version: RFQ_CONTACT_POLICY_VERSION,
      buyer_contact_consent_source: "rfq_form", buyer_contact_supplier_ids: null }, supplierId);
  }
  if (!fields || !supplierId || fields.buyer_contact_policy_version !== RFQ_CONTACT_POLICY_VERSION ||
      typeof fields.buyer_contact_consent_at !== "string" ||
      !Number.isFinite(Date.parse(fields.buyer_contact_consent_at))) return null;
  const source = fields.buyer_contact_consent_source;
  if (!["rfq_form", "confirmed_by_buyer"].includes(String(source))) return null;
  if (source === "confirmed_by_buyer") {
    if (!Array.isArray(fields.buyer_contact_supplier_ids) || !fields.buyer_contact_supplier_ids.includes(supplierId)) return null;
  } else if (fields.buyer_contact_supplier_ids != null) {
    // New-form consent applies only to suppliers actually sent the RFQ, not an arbitrary allowlist.
    return null;
  }
  const raw = fields.buyer_contact;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  // Thư hỏi hàng (12/2026) gửi được trước khi người mua nhập công ty: email đã xác minh là đủ,
  // công ty có thể còn trống cho tới khi họ bổ sung trên trang yêu cầu.
  if (typeof obj.company !== "string" || typeof obj.email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(obj.email.trim())) return null;
  return snapshotBuyerContact({
    company: obj.company, contact_name: clean(obj.contact_name, 160), email: obj.email,
    phone: clean(obj.phone, 80), country: clean(obj.country, 120),
    website: clean(obj.website, 500), business_type: clean(obj.business_type, 120),
  });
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
        !Number.isFinite(Date.parse(row.at)) || row.by !== "buyer") return [];
    return [{ supplier_id: row.supplier_id, at: row.at, by: "buyer" as const, actor_email: typeof row.actor_email === "string" ? row.actor_email : null,
      note: typeof row.note === "string" ? row.note.trim().slice(0, RFQ_CONTACT_SHARE_NOTE_MAX) : null }];
  });
}

export function contactSharedWith(fields: Record<string, unknown> | null | undefined, supplierId: string): boolean {
  return contactShares(fields).some((share) => share.supplier_id === supplierId);
}

/**
 * Thêm một lần chia sẻ liên hệ (người mua tự bấm, ghi chú tuỳ chọn) vào specs của RFQ chính sách mở.
 * Đã chia sẻ thì giữ nguyên bản ghi đầu tiên.
 */
export function addContactShare(
  specs: Record<string, unknown> | null | undefined,
  share: Omit<RfqContactShare, "note"> & { note?: string | null },
): { ok: true; specs: Record<string, unknown> } | { ok: false; error: "not_open" } {
  const fields = specs ?? {};
  // Chỉ chính người mua chia sẻ; Vexim không chia sẻ thay dù người mua nhờ ngoài website.
  if (fields.buyer_contact_policy_version !== RFQ_OPEN_POLICY_VERSION || (share.by as string) !== "buyer") return { ok: false, error: "not_open" };
  const note = share.note?.trim().slice(0, RFQ_CONTACT_SHARE_NOTE_MAX) || null;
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
