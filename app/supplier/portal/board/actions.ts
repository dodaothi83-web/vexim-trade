"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { supplierPortalAccess } from "@/lib/supplier-portal/access";
import { revalidatePublicBoard } from "@/lib/public/revalidate-board";
import { boardAccess, portalApproved } from "@/lib/supplier-portal/onboarding";
import { boardPostOpen } from "@/lib/rfq/board";
import { demoRfqIds, showDemoEverywhere } from "@/lib/rfq/demo";
import { awaitingBuyerConfirm, isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { openSlotActive } from "@/lib/rfq/portal-core";
import { openRfqBuyerChat } from "@/lib/rfq/open-chat";
import { instantAlertsPerDayFor, monthlyQuoteSlotLimit } from "@/lib/supplier-plans";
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
  // Bài demo chỉ dành cho nhà cung cấp demo của Vexim: NCC thật không mở được dù biết id bài.
  if (!access.supplier.is_demo && !showDemoEverywhere() && (await demoRfqIds(access.store, [{ post, rfq }])).size)
    redirect(`${BASE}?notice=closed`);
  return { ...access, post, rfq };
}

/**
 * RFQ chung: "Mở RFQ". Ai bấm trước được trước, tối đa 8 lượt, không có hạn, trừ một lượt của
 * tháng theo gói. Hàm SQL khoá dòng nên hai người bấm cùng lúc không vượt 8. Mở xong quay lại đúng
 * bài: liên hệ người mua và nút chat hiện ngay trên thẻ.
 */
export async function claimQuoteSlotAction(fd: FormData) {
  const { store, supplier, user, post, rfq } = await openPostFor(fd);
  if (!isOpenPolicyRfq(rfq)) redirect(`${BASE}?notice=closed#post-${post.id}`);
  // Người mua chưa xác nhận: chưa mở được và không trừ lượt.
  if (awaitingBuyerConfirm(rfq)) redirect(`${BASE}?notice=awaitingBuyer#post-${post.id}`);
  const catalog = await readPlanCatalog().catch(() => null);
  const result = await store.claimRfqQuoteSlot(rfq.id, supplier.id, monthlyQuoteSlotLimit(supplier, catalog));
  if (result.status !== "ok") {
    // Đã mở (bấm hai lần, hai tab): về lại bài, thẻ đã hiện liên hệ.
    if (result.status === "already") redirect(`${BASE}#post-${post.id}`);
    const notice = result.status === "full" ? "slotsFull" : result.status === "quota" ? "slotQuota" : "closed";
    redirect(`${BASE}?notice=${notice}#post-${post.id}`);
  }
  await store.addAuditLog({ actor_id: null, actor_email: user.email, entity: "rfq_match", entity_id: result.matchId,
    action: "supplier_portal.rfq_opened", before: null, after: { rfq_id: rfq.id, post_id: post.id } })
    .catch((error) => console.error("[board] rfq opened; audit failed", error));
  revalidatePath(BASE);
  revalidatePath("/supplier/portal/rfqs");
  revalidatePublicBoard();
  redirect(`${BASE}#post-${post.id}`);
}

/**
 * "Chat với người mua": chỉ khi nhà cung cấp đã mở RFQ này. Mở cuộc riêng của RFQ (chưa có thì tạo);
 * cuộc mới nhận tin đầu là nội dung yêu cầu của người mua, để hai bên trao đổi trên đúng yêu cầu.
 */
export async function boardChatAction(fd: FormData) {
  const access = await supplierPortalAccess();
  if (!access) redirect("/login");
  if (!portalApproved(access.supplier)) redirect("/supplier/portal");
  const postId = String(fd.get("post_id") ?? "");
  const post = postId ? await access.store.getRfqBoardPost(postId).catch(() => null) : null;
  const rfq = post ? await access.store.getRfq(post.rfq_id).catch(() => null) : null;
  if (!post || !rfq) redirect(`${BASE}?notice=closed`);
  const mine = (await access.store.listRfqMatches(rfq.id)).find((m) => m.supplier_id === access.supplier.id);
  if (!mine || !openSlotActive(rfq, mine)) redirect(`${BASE}#post-${post.id}`);
  let conversationId: string | null = null;
  try {
    conversationId = await openRfqBuyerChat(access.store, access.supplier.id, rfq, post.title);
  } catch (error) {
    console.error("[board] chat not opened", error);
  }
  if (!conversationId) redirect(`${BASE}?notice=chatUnavailable#post-${post.id}`);
  redirect(`/supplier/portal/messages?c=${encodeURIComponent(conversationId)}`);
}

/** Nhà cung cấp tự bật/tắt email RFQ chung ngay. Gói có hạn mức 0 thì không đổi được (chỉ hiện "nâng cấp"). */
export async function saveInstantAlertOptAction(fd: FormData) {
  const access = await supplierPortalAccess();
  if (!access) redirect("/login");
  if (!portalApproved(access.supplier)) redirect("/supplier/portal");
  if (!boardAccess(access.supplier)) redirect(BASE);
  const catalog = await readPlanCatalog().catch(() => null);
  if (instantAlertsPerDayFor(access.supplier, catalog, new Date()) <= 0) redirect(`${BASE}?notice=instantLocked#instant`);
  const on = fd.get("instant") === "on";
  await access.store.setSupplierRfqInstantAlertsOff(access.supplier.id, !on);
  revalidatePath(BASE);
  redirect(`${BASE}?notice=instantSaved#instant`);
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
