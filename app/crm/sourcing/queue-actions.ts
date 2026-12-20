"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getSession, guard } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { assertStaffMayProcessRfq } from "@/lib/rfq/staff-access";
import { draftBoardPost, rfqBoardEligible } from "@/lib/rfq/board";
import { boardInQueue } from "@/lib/rfq/board-queue";

/**
 * Xếp nhiều RFQ chung vào hàng chờ đăng cùng lúc. Mỗi RFQ thành một bản nháp chưa tính thời gian.
 * Không đăng gì: vẫn phải vào từng RFQ, lưu nháp hoặc duyệt đăng để bắt đầu xét duyệt.
 */
export async function queueBoardDraftsAction(fd: FormData) {
  const g = await guard("rfq.manage");
  if (g) redirect("/crm/dashboard");
  const store = getStore();
  const session = await getSession();
  const categories = await store.listCategories().catch(() => []);
  const ids = [...new Set(fd.getAll("rfq_id").map(String).filter(Boolean))].slice(0, 200);
  let queued = 0;
  let skipped = 0;

  for (const rfqId of ids) {
    const rfq = await assertStaffMayProcessRfq(store, rfqId);
    const existing = await store.getRfqBoardPostByRfq(rfqId);
    // Đã có bài (nháp, đã đăng hoặc đã từ chối) thì giữ nguyên, không xếp lại.
    if (existing || !rfqBoardEligible(rfq) || boardInQueue(rfq)) { skipped += 1; continue; }
    const category = categories.find((c) => c.id === rfq.category_id);
    await store.saveRfqBoardPost(rfqId, { ...draftBoardPost(rfq, category?.slug ?? null), status: "draft" });
    await store.updateRfq(rfqId, { specs: { ...((rfq.specs ?? {}) as Record<string, unknown>), board_queued_at: new Date().toISOString() } });
    await store.addAuditLog({ actor_id: session?.uid ?? null, actor_email: session?.email ?? null, entity: "rfq", entity_id: rfqId,
      action: "board_queued", before: null });
    queued += 1;
  }

  revalidatePath("/crm/sourcing");
  redirect(`/crm/sourcing?queued=${queued}&skipped=${skipped}`);
}
