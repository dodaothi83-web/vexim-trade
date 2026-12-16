"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { openBuyerRfqConversation } from "@/lib/chat/service";
import { rejectOpenRfqQuote, selectOpenRfqQuote, shareOpenRfqContact } from "@/lib/rfq/open-buyer";
import { openBuyerActions } from "@/lib/rfq/open-rules";
import { requireOwnedBuyerEnquiry } from "@/lib/buyer/enquiry-access";
import { getStore } from "@/lib/db";
import { revalidatePublicBoard } from "@/lib/public/revalidate-board";
import { rfqBoardOptIn } from "@/lib/rfq/board";
import { boardDisplaySpec, parseBoardDisplay } from "@/lib/rfq/board-display";
import { canReadMediatedDesk, markMediatedRfqRead, sendMediatedRfqMessage, type MediatedError } from "@/lib/rfq/mediated";

export type BuyerDeskState = { error: MediatedError | "unknown" | null; body: string; sent: boolean; seq: number };

export async function buyerVeximMessageAction(previous: BuyerDeskState, fd: FormData): Promise<BuyerDeskState> {
  const rfqId = String(fd.get("rfq_id") ?? "");
  const { rfq, buyer } = await requireOwnedBuyerEnquiry({ id: rfqId,
    next: `/buyer/account/requests/${encodeURIComponent(rfqId)}` });
  const body = String(fd.get("body") ?? "").slice(0, 4001);
  try {
    const result = await sendMediatedRfqMessage({ store: getStore(), rfq, match: null,
      sender: "buyer", email: buyer.email!, body });
    if (!result.ok) return { error: result.error, body, sent: false, seq: previous.seq };
  } catch (error) {
    console.error("[rfq-mediated] buyer message not saved", error);
    return { error: "unknown", body, sent: false, seq: previous.seq };
  }
  revalidatePath(`/buyer/account/requests/${rfqId}`);
  revalidatePath("/buyer/account");
  revalidatePath(`/crm/rfqs/${rfqId}`);
  return { error: null, body: "", sent: true, seq: previous.seq + 1 };
}

export async function buyerVeximReadAction(rfqId: string, visibleAt: string): Promise<void> {
  const { rfq } = await requireOwnedBuyerEnquiry({ id: rfqId,
    next: `/buyer/account/requests/${encodeURIComponent(rfqId)}` });
  if (!canReadMediatedDesk(rfq, null)) return;
  await markMediatedRfqRead({ store: getStore(), threadId: rfq.id, side: "party", visibleAt });
  revalidatePath("/buyer/account");
}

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
  if (!rfqBoardOptIn(rfq)) redirect(back);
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
