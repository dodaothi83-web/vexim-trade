import "server-only";

import type { DataStore } from "@/lib/db/types";
import type { ChatConversation, ChatMessage, Rfq, RfqMatch } from "@/lib/types";
import { canDirectPublishRfqQuote } from "@/lib/rfq/portal-core";
import { runRfqPortalAlerts } from "@/lib/rfq/portal-alerts";
import { QUOTABLE_MATCH_STATUSES, parseSupplierQuote, recordSupplierPortalQuote, type QuoteErrorKey } from "@/lib/supplier-portal/quote";
import { vnDatePlus } from "@/lib/supplier-portal/dashboard";
import { SITE_URL } from "@/lib/site";
import { ChatError, postMessage } from "./service";

/**
 * Báo giá ngay trong ô chat (17/12/2026): trong cuộc chat của một RFQ chung, nhà cung cấp đã mở RFQ
 * bấm "Báo giá", điền form nhỏ rồi gửi. Báo giá được lưu và công bố như một báo giá thật (người mua
 * nhận một email, thấy trong danh sách để so sánh), rồi hiện thành một tin trong chat.
 */

const CLOSED_RFQ = ["won", "lost", "spam"];

/** Giá trị điền sẵn của form báo giá trong chat (báo giá đầu lấy theo RFQ, báo giá sau lấy bản trước). */
export interface ChatQuoteTarget {
  matchId: string;
  code: string;
  revise: boolean;
  defaults: { price: string; currency: string; unit: string; incoterm: string; leadTimeDays: string; validUntil: string; moq: string; note: string };
}

async function quotableMatch(store: DataStore, c: ChatConversation, supplierId: string): Promise<{ rfq: Rfq; match: RfqMatch } | null> {
  if (!c.rfq_id || c.supplier_id !== supplierId) return null;
  const [rfq, matches] = await Promise.all([store.getRfq(c.rfq_id).catch(() => null), store.listRfqMatches(c.rfq_id).catch(() => [] as RfqMatch[])]);
  const match = matches.find((m) => m.supplier_id === supplierId);
  if (!rfq || !match || CLOSED_RFQ.includes(rfq.status) || !QUOTABLE_MATCH_STATUSES.includes(match.status)) return null;
  // Chỉ báo giá được công bố thẳng cho người mua (RFQ chung đã mở, hoặc RFQ trực tiếp đã đồng ý liên hệ).
  return canDirectPublishRfqQuote(rfq, match) ? { rfq, match } : null;
}

/** Nút "Báo giá" chỉ hiện với nhà cung cấp, trong cuộc chat của RFQ họ được báo giá. */
export async function chatQuoteTarget(store: DataStore, c: ChatConversation, supplierId: string, now = new Date()): Promise<ChatQuoteTarget | null> {
  const found = await quotableMatch(store, c, supplierId).catch(() => null);
  if (!found) return null;
  const { rfq, match } = found;
  return {
    matchId: match.id, code: rfq.code, revise: match.quote_price != null,
    defaults: {
      price: match.quote_price != null ? String(match.quote_price) : "",
      currency: match.quote_currency || "USD",
      unit: (match.quote_unit || rfq.unit || "").slice(0, 20),
      incoterm: (match.quote_incoterm || rfq.incoterm || "FOB").toUpperCase(),
      leadTimeDays: match.quote_lead_time_days != null ? String(match.quote_lead_time_days) : "",
      validUntil: match.quote_valid_until ? match.quote_valid_until.slice(0, 10) : vnDatePlus(now, 30),
      moq: match.quote_terms?.moq ?? "",
      note: match.quote_buyer_note ?? "",
    },
  };
}

/** Cuộc chat RFQ mà nhà cung cấp đã mở: nút "Nhận tin nhắn từ người mua" ở đầu khung chat. */
async function followableMatch(store: DataStore, c: ChatConversation, supplierId: string): Promise<RfqMatch | null> {
  if (!c.rfq_id || c.supplier_id !== supplierId) return null;
  const [rfq, matches] = await Promise.all([store.getRfq(c.rfq_id).catch(() => null), store.listRfqMatches(c.rfq_id).catch(() => [] as RfqMatch[])]);
  const match = matches.find((m) => m.supplier_id === supplierId);
  if (!rfq || !match || rfq.status === "spam") return null;
  return canDirectPublishRfqQuote(rfq, match) ? match : null;
}

/**
 * "Nhận tin nhắn từ người mua": bật thì mỗi tin người mua gửi trong cuộc chat này báo ngay cho nhà cung cấp qua email
 * và chuông trong cổng. Báo giá đầu tự bật; nhà cung cấp bật tắt lúc nào cũng được ở đầu khung chat.
 */
export async function chatFollowState(store: DataStore, c: ChatConversation, supplierId: string): Promise<{ on: boolean } | null> {
  const match = await followableMatch(store, c, supplierId).catch(() => null);
  return match ? { on: !!match.supplier_follows_buyer_at } : null;
}

export async function setChatFollow(store: DataStore, c: ChatConversation, supplierId: string, on: boolean, now = new Date()): Promise<{ on: boolean } | null> {
  const match = await followableMatch(store, c, supplierId);
  if (!match) return null;
  if (on === !!match.supplier_follows_buyer_at) return { on };
  const saved = await store.updateRfqMatch(match.id, { supplier_follows_buyer_at: on ? now.toISOString() : null });
  return { on: !!saved.supplier_follows_buyer_at };
}

/** Tin báo giá trong chat: đủ điều kiện chính và đường dẫn tới báo giá trong tài khoản người mua. */
export function chatQuoteBody(input: { code: string; price: number; currency: string; unit: string; incoterm: string; moq?: string | null;
  leadTimeDays: number; validUntil: string; note?: string | null; offerUrl: string; revise: boolean }): string {
  const lines = [
    `${input.revise ? "Updated quotation" : "Quotation"} · ${input.code}`,
    `Price: ${input.price} ${input.currency} / ${input.unit}, ${input.incoterm}`,
    input.moq ? `MOQ: ${input.moq}` : null,
    `Ready to ship in: ${input.leadTimeDays} days`,
    `Valid until: ${input.validUntil}`,
    input.note ? `\n${input.note}` : null,
    `\nView the full quote: ${input.offerUrl}`,
  ];
  return lines.filter((l): l is string => l !== null).join("\n").slice(0, 3900);
}

/** `message` null: báo giá đã công bố nhưng tin trong chat chưa gửi được (người mua vẫn có email và danh sách). */
export type ChatQuoteResult = { ok: true; message: ChatMessage | null } | { ok: false; error: QuoteErrorKey | "unavailable" };

/**
 * Lưu, công bố và gửi báo giá trong chat. Lỗi nhập trả mã để form hiện đúng ô; email báo người mua
 * lỗi thì báo giá vẫn hiện (bộ quét gửi lại). Tin trong chat lỗi thì báo giá vẫn đã lưu.
 */
export async function submitChatQuote(input: { store: DataStore; conversation: ChatConversation; supplierId: string; actorEmail: string;
  fields: Record<string, unknown> }): Promise<ChatQuoteResult> {
  const { store, conversation, supplierId } = input;
  const found = await quotableMatch(store, conversation, supplierId);
  const supplier = found ? await store.getSupplier(supplierId).catch(() => null) : null;
  if (!found || !supplier) return { ok: false, error: "unavailable" };
  const fd = new FormData();
  for (const key of ["price", "currency", "unit", "incoterm", "lead_time_days", "valid_until", "moq", "buyer_note"]) {
    const value = input.fields[key];
    if (typeof value === "string") fd.set(key, value.slice(0, 1200));
  }
  fd.set("intent", "quote");
  const parsed = parseSupplierQuote(fd);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  if (parsed.value.intent !== "quote") return { ok: false, error: "unavailable" };
  const quote = parsed.value;
  let result: Awaited<ReturnType<typeof recordSupplierPortalQuote>>;
  try {
    result = await recordSupplierPortalQuote({ store, supplier, actorEmail: input.actorEmail, matchId: found.match.id, quote });
  } catch (error) {
    const key = error instanceof Error ? error.message : "";
    if (key === "notFound" || key === "closed" || key === "expired") return { ok: false, error: key };
    throw error;
  }
  if (!result.direct) return { ok: false, error: "unavailable" };
  const published = (await store.publishRfqQuotes(result.rfqId, [result.matchId], { [result.matchId]: result.updatedAt })).length > 0;
  if (!published) return { ok: false, error: "closed" };
  // Một email cho mỗi báo giá: hàng chờ email ghi cùng lúc công bố; gửi lỗi thì bộ quét thử lại.
  await runRfqPortalAlerts(store, { matchIds: [result.matchId] })
    .catch((error) => console.error("[chat-quote] quote published; email alert will retry", error));
  const offerUrl = `${SITE_URL}/buyer/account/requests/${encodeURIComponent(result.rfqId)}/offers/${encodeURIComponent(result.matchId)}`;
  try {
    const message = await postMessage({ store, conversation, sender: "supplier", senderEmail: input.actorEmail,
      body: chatQuoteBody({ code: result.code, price: quote.price, currency: quote.currency, unit: quote.unit, incoterm: quote.incoterm,
        moq: quote.terms.moq ?? null, leadTimeDays: quote.leadTimeDays, validUntil: quote.validUntil, note: quote.buyerNote || null,
        offerUrl, revise: found.match.quote_price != null }) });
    // Người mua đã có email báo giá riêng: không gửi thêm email báo tin chat cho chính tin này.
    await store.claimChatNotification("chat_conversations", conversation.id, "buyer_notified_at", conversation.buyer_notified_at ?? null, message.created_at)
      .catch(() => false);
    return { ok: true, message };
  } catch (error) {
    if (error instanceof ChatError) console.error("[chat-quote] quote published; chat message not posted", error.code);
    else console.error("[chat-quote] quote published; chat message not posted", error);
    return { ok: true, message: null };
  }
}
