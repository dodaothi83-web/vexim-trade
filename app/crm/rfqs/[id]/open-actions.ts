"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getSession, guard } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { revalidatePublicBoard } from "@/lib/public/revalidate-board";
import { rejectOpenRfqQuote, removeOpenRfqSlot, selectOpenRfqQuote, shareOpenRfqContact } from "@/lib/rfq/open-buyer";
import { staffEnteredOpenRfq } from "@/lib/rfq/open-rules";
import { assertStaffMayProcessRfq } from "@/lib/rfq/staff-access";

/**
 * RFQ chung trong CRM (kế hoạch 15/12/2026): Vexim không duyệt báo giá trước, chỉ gỡ nhà cung cấp vi phạm.
 * Với RFQ nhân viên nhập thay người mua, nhân viên làm thay người mua: chia sẻ liên hệ (chỉ khi người mua đã
 * đồng ý ngoài hệ thống, ghi rõ kênh), chọn báo giá, đánh dấu không phù hợp.
 */
async function enforce() {
  const g = await guard("rfq.manage");
  if (g) redirect("/crm/dashboard");
}

function finish(rfqId: string, notice: string): never {
  revalidatePath(`/crm/rfqs/${rfqId}`);
  revalidatePath("/crm/rfqs");
  revalidatePath("/supplier/portal/rfqs");
  revalidatePath("/supplier/portal/board");
  revalidatePublicBoard();
  redirect(`/crm/rfqs/${encodeURIComponent(rfqId)}?open=${notice}#suppliers`);
}

export async function removeOpenSlotAction(fd: FormData): Promise<void> {
  await enforce();
  const rfqId = String(fd.get("rfq_id") ?? "");
  const matchId = String(fd.get("match_id") ?? "");
  const store = getStore();
  await assertStaffMayProcessRfq(store, rfqId);
  const session = await getSession();
  const result = await removeOpenRfqSlot(store, rfqId, matchId, { email: session?.email ?? "staff", reason: String(fd.get("reason") ?? "") });
  finish(rfqId, result.ok ? "removed" : result.error);
}

export async function staffOpenBuyerAction(fd: FormData): Promise<void> {
  await enforce();
  const rfqId = String(fd.get("rfq_id") ?? "");
  const matchId = String(fd.get("match_id") ?? "");
  const op = String(fd.get("op") ?? "");
  const store = getStore();
  const rfq = await assertStaffMayProcessRfq(store, rfqId);
  if (!staffEnteredOpenRfq(rfq)) finish(rfqId, "not_allowed");
  const session = await getSession();
  const actor = { by: "staff" as const, email: session?.email ?? "staff", note: String(fd.get("note") ?? "").trim().slice(0, 500) || null };
  if ((op === "share" || op === "select") && !actor.note) finish(rfqId, "note_required");
  const run = op === "share" ? shareOpenRfqContact : op === "select" ? selectOpenRfqQuote : op === "reject" ? rejectOpenRfqQuote : null;
  if (!run) finish(rfqId, "not_allowed");
  const result = await run(store, rfqId, matchId, actor);
  finish(rfqId, result.ok ? (op === "share" ? "shared" : op === "select" ? "selected" : "rejected") : result.error);
}
