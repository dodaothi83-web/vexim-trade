"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { supplierPortalAccess } from "@/lib/supplier-portal/access";
import { revalidatePublicBoard } from "@/lib/public/revalidate-board";
import { boardAccess, portalApproved } from "@/lib/supplier-portal/onboarding";
import { boardPostOpen } from "@/lib/rfq/board";
import { notifyStaffBoardResponse } from "@/lib/rfq/board-mail";
import { isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { monthlyQuoteSlotLimit } from "@/lib/supplier-plans";
import { readPlanCatalog } from "@/lib/supplier-plan-catalog";

const BASE = "/supplier/portal/board";
const text = (fd: FormData, name: string, max: number) => String(fd.get(name) ?? "").trim().slice(0, max) || null;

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
 * RFQ chung theo chính sách mở: "Nhận chỗ báo giá". Ai bấm trước được trước, tối đa 8 chỗ, giữ 48 giờ,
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

/** "Muốn báo giá": riêng tư, mỗi nhà cung cấp một lần mỗi bài. Vexim duyệt rồi mời báo giá. */
export async function sendBoardInterestAction(fd: FormData) {
  const { store, supplier, post, rfq } = await openPostFor(fd);
  // RFQ chung mới không qua bước quan tâm: nhà cung cấp giữ chỗ và báo giá thẳng.
  if (isOpenPolicyRfq(rfq)) redirect(`${BASE}#post-${post.id}`);
  const productId = text(fd, "product_id", 64);
  // Chỉ nhận sản phẩm của chính nhà cung cấp này.
  const product = productId ? (await store.listProductsBySupplier(supplier.id)).find((p) => p.id === productId) : null;
  const saved = await store.createRfqBoardResponse({
    post_id: post.id, supplier_id: supplier.id, kind: "interest", product_id: product?.id ?? null,
    price_note: text(fd, "price_note", 200), capacity_note: text(fd, "capacity_note", 200), note: text(fd, "note", 1000),
  });
  if (saved) await notifyStaffBoardResponse(store, post, supplier, saved).catch((error) => console.error("[board] interest saved; staff email failed", error));
  revalidatePath(BASE);
  // Bài cũ (Vexim mời báo giá) hiện số lượt quan tâm trên trang công khai.
  if (saved) revalidatePublicBoard();
  redirect(`${BASE}?notice=${saved ? "interestSent" : "interestDuplicate"}#post-${post.id}`);
}

/** Câu hỏi gửi Vexim; câu trả lời được bổ sung vào bài cho mọi nhà cung cấp. */
export async function askBoardQuestionAction(fd: FormData) {
  const { store, supplier, post } = await openPostFor(fd);
  const question = text(fd, "question", 1000);
  if (!question || question.length < 5) redirect(`${BASE}?notice=invalid&form=ask:${post.id}#post-${post.id}`);
  const saved = await store.createRfqBoardResponse({
    post_id: post.id, supplier_id: supplier.id, kind: "question", product_id: null, price_note: null, capacity_note: null, note: question,
  });
  if (saved) await notifyStaffBoardResponse(store, post, supplier, saved).catch((error) => console.error("[board] question saved; staff email failed", error));
  redirect(`${BASE}?notice=questionSent#post-${post.id}`);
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
