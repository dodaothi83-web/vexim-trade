"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getSession, guard } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { revalidatePublicBoard } from "@/lib/public/revalidate-board";
import { assertStaffMayProcessRfq } from "@/lib/rfq/staff-access";
import { isSameQuantityText, nextBoardQuantityLabel, parseRfqQuantity, rfqQuantityLock } from "@/lib/rfq/quantity-edit";

/** Sửa số lượng RFQ nhân viên nhập, kèm khoảng số lượng trên bài đăng và số lượng ở hồ sơ người mua. */
export async function saveRfqQuantityAction(fd: FormData) {
  if (await guard("rfq.manage")) redirect("/crm/dashboard");
  const store = getStore();
  const rfq = await assertStaffMayProcessRfq(store, String(fd.get("rfq_id") ?? ""));
  const back = (state: string): never => redirect(`/crm/rfqs/${encodeURIComponent(rfq.id)}?quantity=${state}#quantity`);
  if (rfqQuantityLock(rfq, await store.listRfqMatches(rfq.id))) return back("locked");
  const next = parseRfqQuantity(rfq, String(fd.get("quantity") ?? ""), String(fd.get("unit") ?? ""));
  if ("error" in next) return back(next.error);

  const [post, buyer, session] = await Promise.all([
    store.getRfqBoardPostByRfq(rfq.id), rfq.buyer_id ? store.getBuyer(rfq.buyer_id) : null, getSession(),
  ]);
  const label = nextBoardQuantityLabel(rfq, post, next);
  // Hồ sơ người mua đang ghi số của RFQ khác thì giữ nguyên.
  const syncBuyer = buyer && isSameQuantityText(buyer.quantity, rfq);
  // Chụp trước khi ghi: kho local trả về chính đối tượng đang lưu.
  const before = { quantity: rfq.quantity, unit: rfq.unit, board: post?.quantity_label ?? null };
  await store.updateRfq(rfq.id, next);
  if (label) await store.saveRfqBoardPost(rfq.id, { quantity_label: label });
  if (syncBuyer) await store.updateBuyer(buyer.id, { quantity: `${next.quantity} ${next.unit}` });
  await store.addAuditLog({ actor_id: session?.uid ?? null, actor_email: session?.email ?? null, entity: "rfq", entity_id: rfq.id,
    action: "quantity_corrected",
    before,
    after: { ...next, board: label ?? before.board, buyer_updated: !!syncBuyer } });

  revalidatePath(`/crm/rfqs/${rfq.id}`);
  revalidatePath("/crm/sourcing");
  revalidatePath("/crm/buyers", "layout");
  revalidatePath("/supplier/portal/board");
  revalidatePublicBoard();
  back(label || !post ? "saved" : "saved_label_kept");
}
