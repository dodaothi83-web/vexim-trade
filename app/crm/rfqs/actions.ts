"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getStore } from "@/lib/db";
import { guard, getSession } from "@/lib/auth/session";
import { assertStaffMayProcessRfq } from "@/lib/rfq/staff-access";

/**
 * Cách ly spam / bỏ cách ly một RFQ chung. Chỉ trước khi bài lên bảng: sau khi đăng, Vexim không can thiệp
 * giữa người mua và nhà cung cấp. Bỏ cách ly đưa RFQ về hàng chờ duyệt đăng.
 */
export async function quarantineRfqAction(fd: FormData) {
  const denied = await guard("rfq.manage");
  if (denied) redirect("/crm/dashboard");
  const id = String(fd.get("id") ?? "");
  const op = String(fd.get("op") ?? "");
  const store = getStore();
  const rfq = await assertStaffMayProcessRfq(store, id);
  const back = (notice: string): never => redirect(`/crm/rfqs/${encodeURIComponent(id)}?quarantine=${notice}`);
  const post = await store.getRfqBoardPostByRfq(id).catch(() => null);
  if (post && post.status !== "draft") back("posted");
  const status = op === "spam" ? "spam" : op === "restore" && rfq.status === "spam" ? "needs_review" : null;
  if (!status || ["won", "lost"].includes(rfq.status)) back("posted");
  if (rfq.status !== status) {
    await store.updateRfq(id, { status: status! });
    const actor = await getSession();
    await store.addAuditLog({
      actor_id: actor?.uid ?? null, actor_email: actor?.email ?? null,
      entity: "rfq", entity_id: id, action: status === "spam" ? "rfq.quarantined" : "rfq.restored",
      before: { status: rfq.status }, after: { status },
    }).catch((err) => console.error("[rfq] quarantine audit failed:", err));
  }
  revalidatePath("/crm/sourcing");
  revalidatePath(`/crm/rfqs/${id}`);
  revalidatePath("/crm", "layout");
  back(status === "spam" ? "spam" : "restored");
}
