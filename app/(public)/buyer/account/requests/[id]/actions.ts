"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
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
