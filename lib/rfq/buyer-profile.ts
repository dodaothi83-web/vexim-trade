import type { Rfq } from "@/lib/types";

/** Thông tin liên hệ người mua đã tự nhập ở RFQ gần nhất, để điền sẵn RFQ sau. Không có email:
 * email luôn lấy từ phiên. */
export type RfqContactProfile = {
  company: string;
  contact_name: string | null;
  country: string | null;
  phone: string | null;
  website: string | null;
  business_type: string | null;
};

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) || null : null);

/**
 * Chỉ lấy bản liên hệ người mua tự gõ trong form (consent_source "rfq_form") với đúng email của
 * phiên; bỏ qua RFQ nhân viên nhập thay và bản ghi CRM. `rfqs` đã xếp mới nhất trước.
 */
export function latestRfqContact(rfqs: Array<Pick<Rfq, "specs" | "created_at">>, email: string): RfqContactProfile | null {
  const me = email.trim().toLowerCase();
  for (const rfq of [...rfqs].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))) {
    const specs = (rfq.specs ?? {}) as Record<string, unknown>;
    if (specs.buyer_contact_consent_source !== "rfq_form") continue;
    const raw = specs.buyer_contact;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const contact = raw as Record<string, unknown>;
    const company = text(contact.company, 200);
    if (!company || text(contact.email, 320)?.toLowerCase() !== me) continue;
    return {
      company,
      contact_name: text(contact.contact_name, 160),
      country: text(contact.country, 120),
      phone: text(contact.phone, 80),
      website: text(contact.website, 500),
      business_type: text(contact.business_type, 120),
    };
  }
  return null;
}
