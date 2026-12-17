"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { openBuyerRfqConversation } from "@/lib/chat/service";
import { rejectOpenRfqQuote, selectOpenRfqQuote, shareOpenRfqContact } from "@/lib/rfq/open-buyer";
import { openBuyerActions } from "@/lib/rfq/open-rules";
import { requireOwnedBuyerEnquiry } from "@/lib/buyer/enquiry-access";
import { getStore } from "@/lib/db";
import { revalidatePublicBoard } from "@/lib/public/revalidate-board";
import { rfqBoardEligible } from "@/lib/rfq/board";
import { boardDisplaySpec, parseBoardDisplay } from "@/lib/rfq/board-display";
import { BUYER_BUSINESS_TYPES, snapshotBuyerContact } from "@/lib/rfq/buyer-contact";
import { RFQ_FIELD_LIMITS } from "@/lib/rfq/input-limits";
import { normalizeCompanyWebsite } from "@/lib/rfq";
import { canonicalCountryName } from "@/lib/countries";

/**
 * RFQ chung theo chính sách mở, trên trang một báo giá: nhắn tin, chia sẻ liên hệ, chọn báo giá
 * (đóng RFQ), hoặc "Không phù hợp". Chỉ người mua sở hữu RFQ; quy tắc nằm ở lib/rfq/open-rules.ts.
 */
export async function buyerOpenRfqAction(fd: FormData): Promise<void> {
  const rfqId = String(fd.get("rfq_id") ?? "");
  const matchId = String(fd.get("match_id") ?? "");
  const op = String(fd.get("op") ?? "");
  const back = `/buyer/account/requests/${encodeURIComponent(rfqId)}/offers/${encodeURIComponent(matchId)}`;
  const { rfq, buyer } = await requireOwnedBuyerEnquiry({ id: rfqId, next: back });
  const store = getStore();
  const actor = { by: "buyer" as const, email: buyer.email!.trim().toLowerCase() };
  let target = `${back}?error=1`;
  try {
    const match = await store.getRfqMatch(matchId);
    if (match && match.rfq_id === rfq.id) {
      if (op === "message") {
        if (openBuyerActions(rfq, match).includes("message")) {
          const conversation = await openBuyerRfqConversation({ store, buyerEmail: actor.email, supplierId: match.supplier_id, rfqId: rfq.id,
            label: [rfq.code, rfq.product_text?.trim()].filter(Boolean).join(" · ").slice(0, 120) });
          target = `/buyer/account/messages?c=${encodeURIComponent(conversation.id)}`;
        }
      } else if (op === "share" || op === "select" || op === "reject") {
        const run = op === "share" ? shareOpenRfqContact : op === "select" ? selectOpenRfqQuote : rejectOpenRfqQuote;
        const result = await run(store, rfq.id, match.id, actor);
        if (result.ok) {
          target = `${back}?done=${op === "share" ? "shared" : op === "select" ? "selected" : "rejected"}`;
          revalidatePath(`/buyer/account/requests/${rfqId}`);
          revalidatePath("/buyer/account");
          revalidatePath(`/crm/rfqs/${rfqId}`);
          revalidatePath("/supplier/portal/rfqs");
          // Chọn báo giá đóng bài; "Không phù hợp" mở lại suất: bảng công khai đổi theo.
          if (op !== "share") revalidatePublicBoard();
        }
      }
    }
  } catch (error) {
    console.error("[rfq-open] buyer action failed", op, error);
  }
  redirect(target);
}

/** Người mua đổi cách hiện bài trên bảng yêu cầu mua hàng: ẩn danh hoặc tên công ty. */
export async function buyerBoardDisplayAction(fd: FormData): Promise<void> {
  const rfqId = String(fd.get("rfq_id") ?? "");
  const back = `/buyer/account/requests/${encodeURIComponent(rfqId)}`;
  const { rfq, buyer } = await requireOwnedBuyerEnquiry({ id: rfqId, next: back });
  if (!rfqBoardEligible(rfq)) redirect(back);
  const store = getStore();
  const choice = parseBoardDisplay(fd.get("board_display"));
  const before = rfq.specs?.board_display ?? "anonymous";
  if (choice !== before) {
    await store.updateRfq(rfq.id, { specs: { ...(rfq.specs ?? {}), ...boardDisplaySpec(choice, "buyer_account") } });
    await store.addAuditLog({ actor_id: null, actor_email: buyer.email ?? null, entity: "rfq", entity_id: rfq.id,
      action: "board_display_changed", before: { board_display: before }, after: { board_display: choice } }).catch(() => undefined);
    revalidatePath("/supplier/portal/board");
    revalidatePath(`/crm/rfqs/${rfq.id}`);
  }
  revalidatePath(back);
  redirect(`${back}?board=saved#board-display`);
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
