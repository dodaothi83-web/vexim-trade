import type { DataStore } from "@/lib/db/types";
import type { Rfq } from "@/lib/types";
import { buyerProductTitle } from "@/lib/buyer/request-summary";
import { openRevealConsented } from "@/lib/rfq/buyer-contact";

/**
 * "Mở RFQ" trên bảng yêu cầu mua hàng (17/12/2026, chủ sàn chốt). Nhà cung cấp mở RFQ (tối đa 8)
 * thì thấy liên hệ người mua để tự liên hệ bên ngoài, và chat với người mua trong Vexim.
 * Áp dụng cho mọi RFQ chung (chủ sàn chốt 17/12/2026, openRevealConsented). Quyền "đã mở" kiểm ở
 * nơi gọi (openSlotActive).
 */
export type OpenedBuyerContact = { company: string | null; contactName: string | null; email: string | null; phone: string | null };

const str = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) || null : null);

export async function openedBuyerContact(store: DataStore, rfq: Rfq): Promise<OpenedBuyerContact | null> {
  if (!openRevealConsented(rfq)) return null;
  const contact = ((rfq.specs ?? {}) as Record<string, unknown>).buyer_contact as Record<string, unknown> | undefined ?? {};
  const buyer = rfq.buyer_id ? await store.getBuyer(rfq.buyer_id).catch(() => null) : null;
  const out = {
    company: str(contact.company, 200),
    contactName: str(contact.contact_name, 160),
    email: str(contact.email, 320)?.toLowerCase() ?? str(buyer?.email, 320)?.toLowerCase() ?? null,
    phone: str(contact.phone, 80),
  };
  return Object.values(out).some(Boolean) ? out : null;
}

/** Email dùng làm khoá cuộc chat của RFQ này (không hiện ở đâu thêm). */
export async function rfqBuyerChatEmail(store: DataStore, rfq: Rfq): Promise<string> {
  const buyer = rfq.buyer_id ? await store.getBuyer(rfq.buyer_id).catch(() => null) : null;
  const snapshot = ((rfq.specs ?? {}) as Record<string, unknown>).buyer_contact as { email?: unknown } | undefined;
  return (buyer?.email?.trim() || (typeof snapshot?.email === "string" ? snapshot.email.trim() : "")).toLowerCase();
}

/** Tên hàng ngắn của RFQ (câu đầu, một dòng) cho tên cuộc chat và ô chọn RFQ khi báo giá. */
export function rfqShortTitle(rfq: Pick<Rfq, "product_text">): string {
  return buyerProductTitle(rfq.product_text).split("\n")[0].split(/\.\s/)[0].slice(0, 120).trim();
}

/**
 * Tin đầu của cuộc chat mở từ RFQ: nội dung yêu cầu của người mua (thư hỏi hàng và các thông số),
 * để hai bên trao đổi ngay trên đúng yêu cầu. Không có email, điện thoại hay link.
 */
export function rfqRequestChatBody(rfq: Rfq, title: string, clean: (text: string) => string): string {
  const specs = (rfq.specs ?? {}) as Record<string, unknown>;
  const qty = rfq.quantity ? `${rfq.quantity} ${rfq.unit ?? ""}`.trim() : null;
  const price = specs.share_target_price === true && rfq.target_price
    ? `${rfq.target_price} ${rfq.target_price_currency ?? "USD"}/${str(specs.target_price_unit, 20) ?? "kg"}` : null;
  const lines = [
    `${rfq.code} · ${title}`.trim(),
    "",
    clean(rfq.product_text ?? "").trim(),
    "",
    qty && `Quantity: ${qty}`,
    rfq.destination_country && `Destination: ${rfq.destination_country}`,
    rfq.incoterm && `Incoterm: ${rfq.incoterm}`,
    typeof specs.shipment_month === "string" && specs.shipment_month && `Shipment: ${specs.shipment_month}`,
    price && `Target price: ${price}`,
    rfq.wants_samples && "Samples: yes",
  ];
  return lines.filter((line): line is string => line !== null && line !== false && line !== undefined)
    .join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 3900);
}
