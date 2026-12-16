"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { supplierPortalAccess } from "@/lib/supplier-portal/access";
import { revalidatePublicBoard } from "@/lib/public/revalidate-board";
import { boardAccess, portalApproved } from "@/lib/supplier-portal/onboarding";
import { boardPostOpen } from "@/lib/rfq/board";
import { isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { monthlyQuoteSlotLimit } from "@/lib/supplier-plans";
import { readPlanCatalog } from "@/lib/supplier-plan-catalog";

const BASE = "/supplier/portal/board";

/** Chỉ nhà cung cấp đã được duyệt cổng, gian hàng không bị tạm ngưng, với bài đang mở. */
async function openPostFor(fd: FormData) {
  const access = await supplierPortalAccess();
  if (!access) redirect("/login");
  if (!portalApproved(access.supplier)) redirect("/supplier/portal");
  if (!boardAccess(access.supplier)) redirect(BASE);
  const postId = String(fd.get("post_id") ?? "");
  const post = postId ? await access.store.getRfqBoardPost(postId) : null;
  const rfq = post ? await access.store.getRfq(post.rfq_id) : null;
  if (!post || !rfq || !boardPostOpen(post, rfq.status)) redirect(`${BASE}?notice=closed`);
  return { ...access, post, rfq };
}

/**
 * RFQ chung: "Nhận suất báo giá". Ai bấm trước được trước, tối đa 8 chỗ, giữ 48 giờ,
 * trừ một lượt báo giá của tháng theo gói. Hàm SQL khoá dòng nên hai người bấm cùng lúc không vượt chỗ.
 */
export async function claimQuoteSlotAction(fd: FormData) {
  const { store, supplier, user, post, rfq } = await openPostFor(fd);
  if (!isOpenPolicyRfq(rfq)) redirect(`${BASE}?notice=closed#post-${post.id}`);
  const catalog = await readPlanCatalog().catch(() => null);
  const result = await store.claimRfqQuoteSlot(rfq.id, supplier.id, monthlyQuoteSlotLimit(supplier, catalog));
  if (result.status !== "ok") {
    // Đã có chỗ (bấm hai lần, hai tab): mở thẳng trang báo giá của chính mình.
    if (result.status === "already") {
      const mine = (await store.listRfqMatches(rfq.id)).find((m) => m.supplier_id === supplier.id);
      if (mine?.sent_to_supplier_at && mine.status !== "proposed") redirect(`/supplier/portal/rfqs/${encodeURIComponent(mine.id)}`);
    }
    const notice = result.status === "full" ? "slotsFull" : result.status === "quota" ? "slotQuota"
      : result.status === "already" ? "slotUsed" : "closed";
    redirect(`${BASE}?notice=${notice}#post-${post.id}`);
  }
  await store.addAuditLog({ actor_id: null, actor_email: user.email, entity: "rfq_match", entity_id: result.matchId,
    action: "supplier_portal.slot_claimed", before: null, after: { rfq_id: rfq.id, post_id: post.id } })
    .catch((error) => console.error("[board] slot claimed; audit failed", error));
  revalidatePath(BASE);
  revalidatePath("/supplier/portal/rfqs");
  revalidatePublicBoard();
  redirect(`/supplier/portal/rfqs/${encodeURIComponent(result.matchId)}?claimed=1`);
}

/** Bật/tắt email bài mới theo từng ngành hàng trong hồ sơ. */
export async function saveBoardFollowsAction(fd: FormData) {
  const access = await supplierPortalAccess();
  if (!access) redirect("/login");
  if (!portalApproved(access.supplier)) redirect("/supplier/portal");
  if (!boardAccess(access.supplier)) redirect(BASE);
  const profile = access.supplier.requested_category_slugs ?? [];
  const chosen = new Set(fd.getAll("follow").map(String));
  for (const slug of profile.slice(0, 50)) await access.store.setSupplierBoardFollow(access.supplier.id, slug, chosen.has(slug));
  revalidatePath(BASE);
  redirect(`${BASE}?notice=followSaved#follow`);
}
