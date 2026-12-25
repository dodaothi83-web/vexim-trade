"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supplierOfferAccess } from "@/lib/rfq/portal-access";
import { canSupplierChatAboutRfq, openSlotActive } from "@/lib/rfq/portal-core";
import { openDirectRfqChat, openRfqBuyerChat } from "@/lib/rfq/open-chat";
import { isOpenPolicyRfq, rfqBuyerContact } from "@/lib/rfq/buyer-contact";
import { rfqChannel } from "@/lib/rfq/channel";
import { supplierMayQuote } from "@/lib/chat/rfq-quote";
import { ChatError, openBuyerRfqConversation, startSupplierRfqConversation } from "@/lib/chat/service";
import { canRateRfqLead, cleanLeadRating, type LeadRatingError } from "@/lib/rfq/lead-rating";
import { migrationHint } from "@/lib/db/migration-hints";

/** RFQ chung đã mở: "Chat với người mua" từ trang RFQ, cùng cuộc chat với nút trên bảng. */
export async function openRfqChatFromMatchAction(fd: FormData) {
  const matchId = String(fd.get("match_id") ?? "");
  const access = await supplierOfferAccess(matchId);
  const back = `/supplier/portal/rfqs/${encodeURIComponent(matchId)}`;
  if (!isOpenPolicyRfq(access.rfq) || !openSlotActive(access.rfq, access.match)) redirect(back);
  const post = await access.store.getRfqBoardPostByRfq(access.rfq.id).catch(() => null);
  let conversationId: string | null = null;
  try {
    conversationId = await openRfqBuyerChat(access.store, access.supplier.id, access.rfq, post?.title ?? access.rfq.product_text.split("\n")[0].slice(0, 120));
  } catch (error) {
    console.error("[rfq-chat] open rfq chat failed", error);
  }
  if (!conversationId) redirect(`${back}?chat=unavailable`);
  redirect(`/supplier/portal/messages?c=${encodeURIComponent(conversationId)}`);
}

/** RFQ trực tiếp: nút "Báo giá" ở trang RFQ mở cuộc chat với người mua, form báo giá của RFQ này mở sẵn. */
export async function openDirectQuoteAction(fd: FormData) {
  const matchId = String(fd.get("match_id") ?? "");
  const access = await supplierOfferAccess(matchId);
  const back = `/supplier/portal/rfqs/${encodeURIComponent(matchId)}`;
  if (rfqChannel(access.rfq) !== "direct" || !supplierMayQuote(access.rfq, access.match)) redirect(back);
  let conversationId: string | null = null;
  try {
    conversationId = await openDirectRfqChat(access.store, access.supplier.id, access.rfq);
  } catch (error) {
    console.error("[rfq-chat] open direct rfq quote failed", error);
  }
  if (!conversationId) redirect(`${back}?chat=unavailable`);
  redirect(`/supplier/portal/messages?c=${encodeURIComponent(conversationId)}&quote=${encodeURIComponent(access.match.id)}`);
}

export type RfqChatState = { error: "unavailable" | "empty" | "too_long" | "rate_limited" | "contact" | "unknown" | null; body: string };

/**
 * Nhà cung cấp hỏi lại người mua trước khi báo giá: tin đi vào Tin nhắn (chat chung), không còn
 * khung trao đổi riêng theo RFQ. Chỉ RFQ trực tiếp có tên nhà cung cấp này và người mua đã đồng ý
 * chia sẻ liên hệ với họ; gửi xong mở ngay cuộc trò chuyện.
 */
export async function supplierRfqChatAction(_previous: RfqChatState, fd: FormData): Promise<RfqChatState> {
  const matchId = String(fd.get("match_id") ?? "");
  const access = await supplierOfferAccess(matchId);
  const body = String(fd.get("body") ?? "").slice(0, 4001);
  if (!canSupplierChatAboutRfq(access.rfq, access.match)) return { error: "unavailable", body };
  let conversationId: string;
  try {
    const buyer = await access.store.getBuyer(access.rfq.buyer_id).catch(() => null);
    // RFQ chung theo chính sách mở: email chỉ dùng làm khoá cuộc trò chuyện phía máy chủ, không hiện
    // cho nhà cung cấp; cuộc gắn RFQ nên nhà cung cấp chỉ thấy nhãn ẩn danh cho tới khi người mua chia sẻ.
    const open = isOpenPolicyRfq(access.rfq);
    const snapshot = (access.rfq.specs as Record<string, unknown> | null)?.buyer_contact as { email?: unknown } | undefined;
    const buyerEmail = buyer?.email?.trim() || (open ? (typeof snapshot?.email === "string" ? snapshot.email.trim() : "")
      : rfqBuyerContact(access.rfq, access.supplier.id)?.email) || "";
    if (!buyerEmail) return { error: "unavailable", body };
    const conversation = await startSupplierRfqConversation({ store: access.store, supplierId: access.supplier.id,
      supplierEmail: access.user.email, buyerEmail, label: [access.rfq.code, access.rfq.product_text?.trim()].filter(Boolean).join(" · ").slice(0, 120), body,
      rfqId: open ? access.rfq.id : null });
    conversationId = conversation.id;
  } catch (error) {
    if (error instanceof ChatError && (error.code === "empty" || error.code === "too_long" || error.code === "rate_limited" || error.code === "contact")) return { error: error.code, body };
    console.error("[rfq-chat] supplier message not saved", error);
    return { error: "unknown", body };
  }
  redirect(`/supplier/portal/messages?c=${encodeURIComponent(conversationId)}`);
}

export type LeadRatingFormState = { error: LeadRatingError | "unknown" | null; saved: boolean; seq: number };

/** Optional and private. Saving it never touches a buyer-visible record or page: do not
 * add a buyer path to the revalidation list or notify the buyer from here. */
export async function supplierLeadRatingAction(previous: LeadRatingFormState, fd: FormData): Promise<LeadRatingFormState> {
  const matchId = String(fd.get("match_id") ?? "");
  const access = await supplierOfferAccess(matchId);
  if (!canRateRfqLead(access.rfq, access.match)) return { error: "unavailable", saved: false, seq: previous.seq };
  const clean = cleanLeadRating({ rating: fd.get("rating"), reasons: fd.getAll("reasons"), note: fd.get("note") });
  if (!clean.ok) return { error: clean.error, saved: false, seq: previous.seq };
  try {
    await access.store.saveRfqLeadRating({ match_id: access.match.id, rfq_id: access.rfq.id,
      supplier_id: access.supplier.id, buyer_id: access.rfq.buyer_id, rating: clean.rating,
      reasons: clean.reasons, note: clean.note, rated_by_email: access.user.email });
  } catch (error) {
    console.error("[rfq-lead-rating] not saved", migrationHint(error) ?? error);
    return { error: "unknown", saved: false, seq: previous.seq };
  }
  revalidatePath(`/supplier/portal/rfqs/${matchId}`);
  revalidatePath(`/crm/rfqs/${access.rfq.id}`);
  revalidatePath(`/crm/buyers/${access.rfq.buyer_id}`);
  return { error: null, saved: true, seq: previous.seq + 1 };
}
