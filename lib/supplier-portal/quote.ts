import type { DataStore } from "@/lib/db/types";
import type { EmailMessage, QuoteTerms, RfqMatch, RfqMatchStatus, Supplier } from "@/lib/types";
import { withoutDirectContacts } from "@/lib/public/product-selection";
import { canDirectPublishRfqQuote, cleanQuoteBuyerNote, openSlotActive } from "@/lib/rfq/portal-core";
import { isOpenPolicyRfq, rfqBuyerContact } from "@/lib/rfq/buyer-contact";
import { rfqChannel } from "@/lib/rfq/channel";
import { isPaymentTerm, paymentTermLabel } from "@/lib/rfq/payment-terms";

/** Drafts remain private until publication. Direct RFQs and open RFQ slots publish after
 * saving. Published versions are immutable buyer snapshots. */

export const QUOTE_CURRENCIES = ["USD", "EUR", "VND"] as const;
export const QUOTE_INCOTERMS = ["EXW", "FCA", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DDP"] as const;
/** Published quotes can be revised; the old buyer-visible snapshot remains until the new one is published. */
export const QUOTABLE_MATCH_STATUSES: RfqMatchStatus[] = ["sent_to_supplier", "no_response", "quoted", "presented_to_buyer"];
const CLOSED_RFQ = ["won", "lost", "spam"];

export type QuoteErrorKey =
  | "notFound" | "closed" | "expired" | "price" | "currency" | "unit" | "incoterm" | "leadTime" | "validUntil" | "note" | "buyerNote"
  | "deliveryPlace" | "quantity" | "specMatch" | "specNote" | "priceOptions" | "moq" | "payment" | "paymentNote";

/** Ô trên form ứng với từng lỗi, để giao diện hiện lỗi ngay dưới ô đó. */
export const QUOTE_ERROR_FIELD: Partial<Record<QuoteErrorKey, string>> = {
  price: "price", currency: "currency", unit: "unit", incoterm: "incoterm", leadTime: "lead_time_days",
  validUntil: "valid_until", buyerNote: "buyer_note", deliveryPlace: "delivery_place", quantity: "quantity_value",
  specMatch: "spec_match", specNote: "spec_note", priceOptions: "price_options", moq: "moq",
  payment: "payment", paymentNote: "buyer_note",
};
export const QUOTE_SPEC_LEVELS = ["full", "partial", "alternative"] as const;
const DELIVERY_PLACE_MAX = 120;
const QUANTITY_MAX = 60;
const MOQ_MAX = 60;
const SPEC_NOTE_MAX = 500;
/** Mức giá khác kèm báo giá (ví dụ "CIF Hamburg", "Từ 40 MT"): cùng tiền tệ và đơn vị với giá chính. */
export const PRICE_OPTIONS_MAX = 5;
const PRICE_OPTION_LABEL_MAX = 60;
function parsePrice(value: FormDataEntryValue | null): number | null {
  const raw = String(value ?? "").trim().replace(",", ".");
  const price = Number(raw);
  return /^\d+(\.\d{1,4})?$/.test(raw) && price > 0 && price < 1e9 ? price : null;
}
/** Chữ tự do kèm báo giá: một dòng, không email, điện thoại hay đường dẫn. */
function cleanTermText(value: FormDataEntryValue | null, max: number): { ok: true; text: string } | { ok: false } {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (text.length > max || withoutDirectContacts(text) !== text) return { ok: false };
  return { ok: true, text };
}

export type SupplierQuoteInput =
  | { intent: "quote"; price: number; currency: string; unit: string; incoterm: string; leadTimeDays: number; validUntil: string; note: string; buyerNote: string; terms: QuoteTerms }
  | { intent: "decline"; note: string };

/** Đọc và kiểm tra form; trả mã lỗi để giao diện hiện đúng ngôn ngữ. */
export function parseSupplierQuote(fd: FormData, now = new Date()): { ok: true; value: SupplierQuoteInput } | { ok: false; error: QuoteErrorKey } {
  const note = String(fd.get("note") ?? "").trim();
  if (note.length > 1000) return { ok: false, error: "note" };
  if (String(fd.get("intent") ?? "") === "decline") return { ok: true, value: { intent: "decline", note } };
  const publicNote = cleanQuoteBuyerNote(fd.get("buyer_note"));
  if (!publicNote.ok) return { ok: false, error: publicNote.error };

  const price = parsePrice(fd.get("price"));
  if (price === null) return { ok: false, error: "price" };
  const currency = String(fd.get("currency") ?? "").trim().toUpperCase();
  if (!(QUOTE_CURRENCIES as readonly string[]).includes(currency)) return { ok: false, error: "currency" };
  const unit = String(fd.get("unit") ?? "").trim();
  if (!unit || unit.length > 20 || withoutDirectContacts(unit) !== unit) return { ok: false, error: "unit" };
  const incoterm = String(fd.get("incoterm") ?? "").trim().toUpperCase();
  if (!(QUOTE_INCOTERMS as readonly string[]).includes(incoterm)) return { ok: false, error: "incoterm" };
  const leadRaw = String(fd.get("lead_time_days") ?? "").trim();
  const leadTimeDays = Number(leadRaw);
  if (!/^\d+$/.test(leadRaw) || leadTimeDays < 1 || leadTimeDays > 365) return { ok: false, error: "leadTime" };
  // Nơi giao, số lượng và quy cách không bắt buộc; đã chọn thì phải ghi đủ.
  const place = cleanTermText(fd.get("delivery_place"), DELIVERY_PLACE_MAX);
  if (!place.ok) return { ok: false, error: "deliveryPlace" };
  const mode = String(fd.get("quantity_mode") ?? "");
  if (mode && mode !== "full" && mode !== "partial") return { ok: false, error: "quantity" };
  const qty = cleanTermText(fd.get("quantity_value"), QUANTITY_MAX);
  if (mode === "partial" && (!qty.ok || !qty.text)) return { ok: false, error: "quantity" };
  const moq = cleanTermText(fd.get("moq"), MOQ_MAX);
  if (!moq.ok) return { ok: false, error: "moq" };
  // Thanh toán không bắt buộc; "Điều kiện khác" thì phải ghi rõ trong lời nhắn để người mua so sánh được.
  const payment = String(fd.get("payment") ?? "").trim();
  if (payment && !isPaymentTerm(payment)) return { ok: false, error: "payment" };
  if (payment === "other" && !publicNote.note) return { ok: false, error: "paymentNote" };
  // Người mua đã hỏi giá: hiệu lực bắt buộc để người mua biết giá giữ tới khi nào.
  const validRaw = String(fd.get("valid_until") ?? "").trim();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(validRaw) ? Date.parse(`${validRaw}T23:59:59Z`) : NaN;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (!Number.isFinite(day) || day < today || day > today + 366 * 86400_000) return { ok: false, error: "validUntil" };
  const level = String(fd.get("spec_match") ?? "");
  if (level && !(QUOTE_SPEC_LEVELS as readonly string[]).includes(level)) return { ok: false, error: "specMatch" };
  const specNote = cleanTermText(fd.get("spec_note"), SPEC_NOTE_MAX);
  if (!specNote.ok || (level && level !== "full" && !specNote.text)) return { ok: false, error: "specNote" };
  const priceOptions: NonNullable<QuoteTerms["price_options"]> = [];
  for (let i = 0; i < PRICE_OPTIONS_MAX; i++) {
    const label = cleanTermText(fd.get(`price_option_label_${i}`), PRICE_OPTION_LABEL_MAX);
    const rawPrice = String(fd.get(`price_option_price_${i}`) ?? "").trim();
    if (label.ok && !label.text && !rawPrice) continue;
    const optionPrice = parsePrice(rawPrice);
    if (!label.ok || !label.text || optionPrice === null) return { ok: false, error: "priceOptions" };
    priceOptions.push({ label: label.text, price: optionPrice });
  }
  const terms: QuoteTerms = {};
  if (place.text) terms.delivery_place = place.text;
  if (mode === "full") terms.quantity = { mode: "full" };
  if (mode === "partial") terms.quantity = { mode: "partial", value: (qty as { text: string }).text };
  if (level === "full") terms.spec_match = { level: "full" };
  else if (level) terms.spec_match = { level: level as "partial" | "alternative", note: specNote.text };
  if (priceOptions.length) terms.price_options = priceOptions;
  if (moq.text) terms.moq = moq.text;
  if (payment) terms.payment = payment;
  return { ok: true, value: { intent: "quote", price, currency, unit, incoterm, leadTimeDays, validUntil: validRaw, note,
    buyerNote: publicNote.note, terms } };
}

/** Ghi báo giá / từ chối vào lời mời. Ném lỗi mã `notFound`, `closed` hoặc `expired` (chỗ báo giá RFQ chung đã mất) khi không được phép. */
export async function recordSupplierPortalQuote(input: {
  store: DataStore;
  supplier: Pick<Supplier, "id" | "email">;
  actorEmail: string;
  matchId: string;
  quote: SupplierQuoteInput;
}): Promise<{ code: string; rfqId: string; matchId: string; updatedAt: string; intent: SupplierQuoteInput["intent"]; direct: boolean }> {
  const { store, supplier, quote } = input;
  const match = await store.getRfqMatch(input.matchId);
  // Lời mời của nhà cung cấp khác hay chưa được gửi thì coi như không tồn tại.
  if (!match || match.supplier_id !== supplier.id || !match.sent_to_supplier_at) throw new Error("notFound");
  const rfq = await store.getRfq(match.rfq_id);
  if (!rfq || rfqChannel(rfq) === "question" ||
      !(rfqChannel(rfq) === "sourcing" ? isOpenPolicyRfq(rfq) : rfqBuyerContact(rfq, supplier.id))) {
    throw new Error("notFound");
  }
  if (CLOSED_RFQ.includes(rfq.status) || !QUOTABLE_MATCH_STATUSES.includes(match.status) ||
      (quote.intent === "decline" && !!match.sent_to_buyer_at)) throw new Error("closed");
  // RFQ chung theo chính sách mở: chỉ báo giá khi chỗ còn hiệu lực (chưa quá 48 giờ, chưa bị trả).
  if (isOpenPolicyRfq(rfq) && !openSlotActive(rfq, match)) throw new Error(match.slot_claimed_at ? "expired" : "notFound");

  const now = new Date().toISOString();
  const patch: Partial<RfqMatch> = quote.intent === "quote"
    ? {
        status: "quoted",
        quote_price: quote.price,
        quote_currency: quote.currency,
        quote_unit: quote.unit,
        quote_incoterm: quote.incoterm,
        quote_lead_time_days: quote.leadTimeDays,
        quote_valid_until: quote.validUntil,
        quote_buyer_note: quote.buyerNote || null,
        // "Đủ số lượng" chép lại số lượng người mua cần lúc gửi, để bản lưu vẫn đúng nếu RFQ đổi sau.
        quote_terms: quote.terms.quantity?.mode === "full" && rfq.quantity && rfq.unit
          ? { ...quote.terms, quantity: { mode: "full", requested: `${rfq.quantity} ${rfq.unit}`.slice(0, QUANTITY_MAX) } }
          : quote.terms,
        supplier_replied_at: match.supplier_replied_at ?? now,
        // "Báo ngay qua email" tự bật ở báo giá đầu; sau đó nhà cung cấp bật tắt ở đầu khung chat.
        // RFQ trực tiếp nhắn trong cuộc chung, nơi không có nút này, nên không bật.
        ...(isOpenPolicyRfq(rfq) && match.quote_price == null && !match.supplier_follows_buyer_at ? { supplier_follows_buyer_at: now } : {}),
      }
    : { status: "declined", supplier_replied_at: match.supplier_replied_at ?? now };
  const saved = await store.updateRfqMatchIfState(match.id, supplier.id, match.status, match.updated_at, patch);
  if (!saved) throw new Error("closed"); // Another tab/staff action published or closed it first.

  // Ghi vào timeline RFQ để nhân viên thấy ngay trong CRM, cùng mạch với thư của lời mời này.
  const summary = quote.intent === "quote"
    ? [
        `Giá: ${quote.price} ${quote.currency} / ${quote.unit}`,
        `Incoterm: ${quote.incoterm}`,
        `Lead time: ${quote.leadTimeDays} ngày`,
        quote.terms.moq ? `MOQ: ${quote.terms.moq}` : null,
        quote.terms.payment ? `Thanh toán: ${paymentTermLabel(quote.terms.payment, "vi")}` : null,
        `Hiệu lực đến: ${quote.validUntil}`,
        quote.terms.delivery_place ? `Cảng hoặc nơi giao hàng: ${quote.terms.delivery_place}` : null,
        quote.terms.quantity ? `Số lượng: ${quote.terms.quantity.mode === "full" ? "đủ theo yêu cầu" : quote.terms.quantity.value}` : null,
        quote.terms.spec_match ? `Quy cách: ${{ full: "đáp ứng đủ", partial: "đáp ứng một phần", alternative: "quy cách thay thế" }[quote.terms.spec_match.level]}${quote.terms.spec_match.note ? ` (${quote.terms.spec_match.note})` : ""}` : null,
        ...(quote.terms.price_options ?? []).map((o) => `Mức giá khác: ${o.label}: ${o.price} ${quote.currency} / ${quote.unit}`),
        quote.buyerNote ? `Điều kiện hiển thị cho người mua: ${quote.buyerNote}` : null,
      ].filter(Boolean).join("\n")
    : "Nhà cung cấp không tham gia chào giá lần này.";
  const body = quote.note ? `${summary}\n\nGhi chú của nhà cung cấp:\n${quote.note}` : summary;
  const subject = quote.intent === "quote"
    ? `Báo giá qua cổng nhà cung cấp - ${rfq.code}`
    : `Nhà cung cấp từ chối qua cổng - ${rfq.code}`;
  await store.addMessage({
    buyer_id: null,
    supplier_id: supplier.id,
    rfq_id: rfq.id,
    rfq_match_id: match.id,
    kind: "inbound",
    stage: null,
    direction: "supplier",
    thread_id: `rfq-${rfq.id}-match-${match.id}`,
    subject,
    to_emails: [],
    cc_emails: [],
    bcc_emails: [],
    body_html: "",
    body_text: body,
    attachments: [],
    rfc_message_id: null,
    read_at: null,
    status: "received",
    provider: "local",
    error: null,
    created_by: input.actorEmail,
    sent_at: now,
  } as unknown as Omit<EmailMessage, "id" | "created_at" | "sent_at"> & { sent_at?: string | null })
    .catch((err) => console.error("[supplier-portal] quote saved but timeline entry failed", err));

  await store.addAuditLog({
    actor_id: null,
    actor_email: input.actorEmail,
    entity: "rfq_match",
    entity_id: match.id,
    action: quote.intent === "quote" ? "supplier_portal.quote" : "supplier_portal.decline",
    before: { status: match.status, quote_price: match.quote_price },
    after: { status: patch.status, quote_price: patch.quote_price ?? null },
  }).catch((err) => console.error("[supplier-portal] quote audit failed", err));

  // Only this supplier's explicitly consented direct invitation can self-publish.
  return { code: rfq.code, rfqId: rfq.id, matchId: match.id, updatedAt: saved.updated_at, intent: quote.intent,
    direct: canDirectPublishRfqQuote(rfq, match) };
}
