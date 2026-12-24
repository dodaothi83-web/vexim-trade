"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getSession, guard } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { revalidatePublicBoard } from "@/lib/public/revalidate-board";
import { boardPostOpen, boardTextLeaks, rfqBuyerIdentity } from "@/lib/rfq/board";
import { assertStaffMayProcessRfq } from "@/lib/rfq/staff-access";

/**
 * Bổ sung cảng đến và tần suất cho bài ĐANG ĐĂNG sau khi nhân viên hỏi người mua (24/12/2026).
 * Chỉ hai ô này; mọi nội dung khác của bài đã đăng vẫn không sửa được.
 */
export async function saveBoardExtraAction(fd: FormData) {
  if (await guard("rfq.manage")) redirect("/crm/dashboard");
  const rfqId = String(fd.get("rfq_id") ?? "");
  const store = getStore();
  const rfq = await assertStaffMayProcessRfq(store, rfqId);
  const back = (notice: string) => redirect(`/crm/rfqs/${rfqId}?board=${notice}#board`);
  const post = await store.getRfqBoardPostByRfq(rfqId);
  if (!post || !boardPostOpen(post, rfq.status)) return back("extra_closed");

  const text = (name: string, max: number) => String(fd.get(name) ?? "").trim().slice(0, max) || null;
  const after = { destination_port: text("destination_port", 120), frequency: text("frequency", 40) };
  if (boardTextLeaks([after.destination_port, after.frequency], rfqBuyerIdentity(rfq))) return back("extra_leak");

  await store.saveRfqBoardPost(rfqId, after);
  const session = await getSession();
  await store.addAuditLog({ actor_id: session?.uid ?? null, actor_email: session?.email ?? null, entity: "rfq", entity_id: rfqId,
    action: "board_post_extra_saved", before: { destination_port: post.destination_port ?? null, frequency: post.frequency }, after });
  revalidatePath(`/crm/rfqs/${rfqId}`);
  revalidatePath("/supplier/portal/board");
  revalidatePublicBoard();
  back("extra_saved");
}
