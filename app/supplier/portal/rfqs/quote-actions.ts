"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { supplierPortalAccess } from "@/lib/supplier-portal/access";
import { portalApproved } from "@/lib/supplier-portal/onboarding";
import { QUOTE_ERROR_FIELD, parseSupplierQuote, recordSupplierPortalQuote } from "@/lib/supplier-portal/quote";
import { getPortalMessages } from "@/lib/i18n/server";
import { runRfqPortalAlerts } from "@/lib/rfq/portal-alerts";
import { notifyBuyerDirectMatch } from "@/lib/rfq/direct-followup";
import { isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { canSupplierChatAboutRfq } from "@/lib/rfq/portal-core";
import { postMessage } from "@/lib/chat/service";

/** Khi lỗi, trả lại giá trị đã nhập vì React đặt lại form sau mỗi lần gửi. */
/** `field`: tên ô bị lỗi, để giao diện hiện lỗi ngay dưới ô đó. */
export type SupplierQuoteState = { error: string | null; field?: string | null; values?: Record<string, string> };

const FIELDS = ["price", "currency", "unit", "incoterm", "lead_time_days", "valid_until", "buyer_note", "note",
  "delivery_place", "quantity_mode", "quantity_value", "spec_match", "spec_note",
  ...[0, 1, 2, 3, 4].flatMap((i) => [`price_option_label_${i}`, `price_option_price_${i}`])];
const keep = (fd: FormData) => Object.fromEntries(FIELDS.map((k) => [k, String(fd.get(k) ?? "").slice(0, 1000)]));

/** Nhà cung cấp gửi báo giá hoặc từ chối một lời mời của chính mình. */
export async function submitSupplierQuoteAction(_prev: SupplierQuoteState, fd: FormData): Promise<SupplierQuoteState> {
  const access = await supplierPortalAccess();
  if (!access || !portalApproved(access.supplier)) redirect("/supplier/portal");
  const errors = (await getPortalMessages()).m.rfqs.quote.errors;

  const parsed = parseSupplierQuote(fd);
  if (!parsed.ok) return { error: errors[parsed.error], field: QUOTE_ERROR_FIELD[parsed.error] ?? null, values: keep(fd) };

  let result: Awaited<ReturnType<typeof recordSupplierPortalQuote>>;
  try {
    result = await recordSupplierPortalQuote({
      store: access.store,
      supplier: access.supplier,
      actorEmail: access.user.email,
      matchId: String(fd.get("match_id") ?? ""),
      quote: parsed.value,
    });
  } catch (error) {
    const key = error instanceof Error ? error.message : "";
    const known = key === "notFound" || key === "closed" || key === "expired";
    if (!known) console.error("[supplier-portal] quote not saved", error);
    return { error: known ? errors[key] : errors.unknown, values: keep(fd) };
  }
  // Direct RFQs publish the supplier's own snapshot immediately. Email is an independent
  // alert queued in the same publication transaction: an email failure cannot hide it.
  let published = false;
  if (result.intent === "quote" && result.direct) {
    try {
      published = (await access.store.publishRfqQuotes(result.rfqId, [result.matchId],
        { [result.matchId]: result.updatedAt })).length > 0;
      if (published) await runRfqPortalAlerts(access.store, { matchIds: [result.matchId] })
        .catch((error) => console.error("[supplier-portal] quote published; email alert will retry", error));
    } catch (error) {
      console.error(`[supplier-portal] quote saved but buyer publication failed for ${result.code}`, error);
    }
  }
  // RFQ chung: tệp kèm báo giá đi thành một tin của nhà cung cấp trong cuộc riêng của RFQ; người mua
  // thấy tệp ngay dưới báo giá. Lỗi gửi tệp không làm mất báo giá đã lưu.
  const fileIds = String(fd.get("attachment_ids") ?? "").split(",").map((id) => id.trim()).filter(Boolean).slice(0, 5);
  let filesFailed = false;
  if (result.intent === "quote" && fileIds.length) {
    try {
      const [rfq, match] = await Promise.all([access.store.getRfq(result.rfqId), access.store.getRfqMatch(result.matchId)]);
      const conversationId = String(fd.get("conversation_id") ?? "");
      const conversation = conversationId ? await access.store.getChatConversation(conversationId) : null;
      if (!rfq || !match || !isOpenPolicyRfq(rfq) || !canSupplierChatAboutRfq(rfq, match) || !conversation
        || conversation.supplier_id !== access.supplier.id || conversation.rfq_id !== rfq.id) throw new Error("quote files: conversation mismatch");
      await postMessage({ store: access.store, conversation, sender: "supplier", senderEmail: access.user.email, body: "",
        attachmentIds: fileIds, uploaderKey: `supplier:${access.supplier.id}` });
    } catch (error) {
      filesFailed = true;
      console.error(`[supplier-portal] quote saved; attachments not sent for ${result.code}`, error);
    }
  }
  // Nobody at Vexim watches a direct RFQ: tell the buyer now that this supplier declined.
  // Best effort; the daily follow-up sweep retries a notice that could not be sent.
  if (result.intent === "decline" && result.direct) {
    try {
      const [rfq, match] = await Promise.all([access.store.getRfq(result.rfqId), access.store.getRfqMatch(result.matchId)]);
      if (rfq && match) await notifyBuyerDirectMatch(access.store, rfq, match, "declined");
    } catch (error) {
      console.error(`[supplier-portal] decline saved; buyer notice will retry for ${result.code}`, error);
    }
  }
  revalidatePath("/supplier/portal/rfqs");
  revalidatePath("/supplier/portal");
  revalidatePath(`/crm/rfqs/${result.rfqId}`);
  revalidatePath(`/buyer/account/requests/${result.rfqId}`);
  revalidatePath("/buyer/account");
  const outcome = result.intent === "decline" ? "declined" : published ? "delivered" : result.direct ? "publish_pending" : "sent";
  redirect(`/supplier/portal/rfqs?quote=${outcome}&code=${encodeURIComponent(result.code)}${filesFailed ? "&files=failed" : ""}`);
}
