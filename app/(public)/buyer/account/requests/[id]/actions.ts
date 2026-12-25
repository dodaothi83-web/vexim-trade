"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { awaitingBuyerConfirm, buyerConfirmedSpecs, isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { BOARD_POST_DAYS } from "@/lib/rfq/board";
import { revalidatePublicBoard } from "@/lib/public/revalidate-board";
import { afterResponse } from "@/lib/rfq/background";
import { sendInstantBoardAlerts } from "@/lib/rfq/instant-alert";
import { notifyBuyerRfqStatus } from "@/lib/rfq/buyer-notify";
import { openSlotActive } from "@/lib/rfq/portal-core";
import { openRfqBuyerChat } from "@/lib/rfq/open-chat";
import { requireOwnedBuyerEnquiry } from "@/lib/buyer/enquiry-access";
import { getStore } from "@/lib/db";
import { BUYER_BUSINESS_TYPES, snapshotBuyerContact } from "@/lib/rfq/buyer-contact";
import { RFQ_FIELD_LIMITS } from "@/lib/rfq/input-limits";
import { normalizeCompanyWebsite } from "@/lib/rfq";
import { canonicalCountryName } from "@/lib/countries";

/**
 * RFQ chung: người mua bấm "Chat với nhà cung cấp" trong một báo giá. Mở cuộc riêng của RFQ này
 * (cùng cuộc chứa tệp kèm báo giá); cuộc mới nhận tin đầu là nội dung yêu cầu.
 */
export async function buyerOpenedChatAction(fd: FormData): Promise<void> {
  const rfqId = String(fd.get("rfq_id") ?? "");
  const matchId = String(fd.get("match_id") ?? "");
  const request = `/buyer/account/requests/${encodeURIComponent(rfqId)}`;
  // Bấm từ trang một báo giá thì lỗi quay lại đúng báo giá đó.
  const back = fd.get("back") === "offer" ? `${request}/offers/${encodeURIComponent(matchId)}` : request;
  const { rfq } = await requireOwnedBuyerEnquiry({ id: rfqId, next: back });
  const store = getStore();
  let target = `${back}?chat=unavailable`;
  try {
    const match = await store.getRfqMatch(matchId);
    if (match && match.rfq_id === rfq.id && isOpenPolicyRfq(rfq) && openSlotActive(rfq, match)) {
      const post = await store.getRfqBoardPostByRfq(rfq.id).catch(() => null);
      const conversationId = await openRfqBuyerChat(store, match.supplier_id, rfq, post?.title ?? rfq.product_text.split("\n")[0].slice(0, 120));
      if (conversationId) target = `/buyer/account/messages?c=${encodeURIComponent(conversationId)}`;
    }
  } catch (error) {
    console.error("[rfq-open] buyer chat failed", error);
  }
  redirect(target);
}

/**
 * Thư hỏi hàng chỉ đòi email đã xác minh; ở đây người mua bổ sung công ty, tên, nước... cho đúng
 * RFQ này. Chỉ ghi vào bản liên hệ người mua tự nhập (consent_source "rfq_form"), giữ nguyên email
 * của phiên và mốc đồng ý; hồ sơ CRM chỉ nhận ô có chữ, không bị xoá ô đang có.
 */
export async function buyerContactAction(fd: FormData): Promise<void> {
  const rfqId = String(fd.get("rfq_id") ?? "");
  const back = `/buyer/account/requests/${encodeURIComponent(rfqId)}`;
  const { rfq, buyer } = await requireOwnedBuyerEnquiry({ id: rfqId, next: back });
  const specs = (rfq.specs ?? {}) as Record<string, unknown>;
  if (specs.buyer_contact_consent_source !== "rfq_form" || ["won", "lost", "spam"].includes(rfq.status)) redirect(back);
  const value = (key: string, max: number) => String(fd.get(key) ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const company = value("company", RFQ_FIELD_LIMITS.company);
  const contactName = value("contact_name", RFQ_FIELD_LIMITS.contact_name);
  if (company.length < 2 || !contactName) redirect(`${back}?contact=error#contact`);
  const country = canonicalCountryName(value("country", RFQ_FIELD_LIMITS.country)) ?? null;
  const phone = value("phone", RFQ_FIELD_LIMITS.phone) || null;
  const website = normalizeCompanyWebsite(value("website", RFQ_FIELD_LIMITS.website) || null);
  const typed = value("business_type", 120);
  const businessType = BUYER_BUSINESS_TYPES.includes(typed) ? typed : null;
  const email = buyer.email!.trim().toLowerCase();
  const store = getStore();
  const before = specs.buyer_contact ?? null;
  const contact = snapshotBuyerContact({ company, contact_name: contactName, email, phone, country, website, business_type: businessType });
  await store.updateRfq(rfq.id, { specs: { ...specs, buyer_contact: contact } });
  await store.updateBuyer(buyer.id, {
    company, contact_name: contactName,
    ...(phone ? { phone } : {}), ...(country ? { country } : {}),
    ...(website ? { website } : {}), ...(businessType ? { business_type: businessType } : {}),
  }).catch((error) => console.error("[rfq] buyer contact: CRM profile not updated", error));
  await store.addAuditLog({ actor_id: null, actor_email: email, entity: "rfq", entity_id: rfq.id,
    action: "buyer_contact_completed", before: { buyer_contact: before }, after: { buyer_contact: contact } }).catch(() => undefined);
  revalidatePath(back);
  revalidatePath("/supplier/portal/rfqs");
  revalidatePath(`/crm/rfqs/${rfq.id}`);
  redirect(`${back}?contact=saved#contact`);
}

/**
 * RFQ Vexim nhập (tin từ sàn khác hoặc chưa có đồng ý chia sẻ liên hệ): chính người mua, đăng nhập đúng
 * email, xác nhận hoặc gỡ. Xác nhận xong nhà cung cấp mới mở được và mới nhận email; bài tính lại ngày đăng.
 */
export async function buyerConfirmAction(fd: FormData): Promise<void> {
  const rfqId = String(fd.get("rfq_id") ?? "");
  const back = `/buyer/account/requests/${encodeURIComponent(rfqId)}`;
  const { rfq, buyer } = await requireOwnedBuyerEnquiry({ id: rfqId, next: back });
  if (!isOpenPolicyRfq(rfq) || !awaitingBuyerConfirm(rfq) || ["won", "lost", "spam"].includes(rfq.status)) redirect(back);
  const answer = String(fd.get("answer") ?? "");
  if (answer !== "confirm" && answer !== "remove") redirect(back);
  const store = getStore();
  const now = new Date();
  if (answer === "confirm") {
    const updated = await store.updateRfq(rfq.id, { specs: buyerConfirmedSpecs(rfq.specs as Record<string, unknown>, now.toISOString()) });
    const post = await store.getRfqBoardPostByRfq(rfq.id);
    if (post?.status === "published") {
      await store.saveRfqBoardPost(rfq.id, { published_at: now.toISOString(),
        expires_at: new Date(now.getTime() + BOARD_POST_DAYS * 86_400_000).toISOString() });
      await afterResponse("instant board alert", () => sendInstantBoardAlerts(store, rfq.id));
      await afterResponse("buyer board notice", () => notifyBuyerRfqStatus(updated, "board_published"));
    }
  } else {
    await store.updateRfq(rfq.id, { status: "lost", lost_reason: "buyer_declined" });
  }
  await store.addAuditLog({ actor_id: null, actor_email: buyer.email!.trim().toLowerCase(), entity: "rfq", entity_id: rfq.id,
    action: answer === "confirm" ? "buyer_confirmed_request" : "buyer_removed_request", before: { status: rfq.status }, after: null }).catch(() => undefined);
  revalidatePublicBoard();
  revalidatePath(back);
  revalidatePath("/supplier/portal/board");
  revalidatePath(`/crm/rfqs/${rfq.id}`);
  redirect(`${back}?confirm=${answer === "confirm" ? "done" : "removed"}`);
}
