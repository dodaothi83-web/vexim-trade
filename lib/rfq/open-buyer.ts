import "server-only";

import type { DataStore } from "@/lib/db/types";
import { escapeHtml, wrapPlainEmail } from "@/lib/email/templates";
import { SITE_URL } from "@/lib/site";
import type { Rfq, RfqMatch } from "@/lib/types";
import { addContactShare, contactSharedWith, isOpenPolicyRfq } from "./buyer-contact";
import { sendRfqNoticeOnce } from "./direct-followup";
import { openBuyerActions, type OpenBuyerAction } from "./open-rules";
import { slotReleasePatch } from "./slots";

/**
 * Thao tác phía người mua trên RFQ chung theo chính sách mở (kế hoạch 15/12/2026): chia sẻ liên hệ,
 * chọn báo giá (đóng RFQ, báo các nhà cung cấp còn lại), "Không phù hợp" (trả chỗ, không hoàn lượt).
 * Người mua tự bấm trong tài khoản; nhân viên làm thay cho RFQ nhân viên nhập (`by: "staff"`, ghi chú
 * bắt buộc khi chia sẻ liên hệ). Quyền sở hữu RFQ kiểm ở nơi gọi. Email cho nhà cung cấp chỉ báo tin
 * kèm link cổng, gửi một lần cho mỗi sự kiện, lỗi email không làm hỏng thao tác.
 */
export type OpenBuyerActor = { by: "buyer" | "staff"; email: string; note?: string | null };
export type OpenBuyerError = "not_allowed" | "note_required" | "changed";

type Mail = { subject: string; html: string; text: string };

function supplierMail(rfq: Pick<Rfq, "code">, matchId: string, subject: string, lead: string): Mail {
  const link = `${SITE_URL}/supplier/portal/rfqs/${encodeURIComponent(matchId)}`;
  const body = `<p>${escapeHtml(lead)}</p><p><a href="${escapeHtml(link)}">Đăng nhập cổng nhà cung cấp để xem</a></p>
    <p>Email này chỉ để thông báo, không nhận trả lời.</p>`;
  return { subject, html: wrapPlainEmail({ title: escapeHtml(subject), body }), text: `${subject}\n${lead}\n${link}` };
}

export const openSupplierNotice = {
  shared: (rfq: Pick<Rfq, "code">, matchId: string) => supplierMail(rfq, matchId, `[${rfq.code}] Người mua đã chia sẻ liên hệ với bạn`,
    `Người mua của yêu cầu ${rfq.code} đã chia sẻ liên hệ với bạn. Liên hệ hiện trong trang yêu cầu trên cổng.`),
  selected: (rfq: Pick<Rfq, "code">, matchId: string) => supplierMail(rfq, matchId, `[${rfq.code}] Người mua đã chọn báo giá của bạn`,
    `Người mua đã chọn báo giá của bạn cho yêu cầu ${rfq.code}. Liên hệ người mua hiện trong trang yêu cầu trên cổng.`),
  closed: (rfq: Pick<Rfq, "code">, matchId: string) => supplierMail(rfq, matchId, `[${rfq.code}] Người mua đã chọn báo giá khác`,
    `Yêu cầu ${rfq.code} đã đóng vì người mua đã chọn báo giá khác. Cảm ơn bạn đã tham gia.`),
  rejected: (rfq: Pick<Rfq, "code">, matchId: string) => supplierMail(rfq, matchId, `[${rfq.code}] Người mua chưa chọn báo giá của bạn`,
    `Người mua đánh dấu báo giá của bạn cho yêu cầu ${rfq.code} là chưa phù hợp. Suất báo giá đã mở lại cho nhà cung cấp khác.`),
  removed: (rfq: Pick<Rfq, "code">, matchId: string) => supplierMail(rfq, matchId, `[${rfq.code}] Vexim đã gỡ suất báo giá của bạn`,
    `Vexim đã gỡ suất báo giá của bạn ở yêu cầu ${rfq.code} và hoàn lại lượt báo giá. Liên hệ Vexim nếu bạn cần trao đổi thêm.`),
  cancelled: (rfq: Pick<Rfq, "code">, matchId: string) => supplierMail(rfq, matchId, `[${rfq.code}] Yêu cầu đã đóng`,
    `Yêu cầu ${rfq.code} đã đóng, người mua không tiếp tục. Nếu bạn chưa gửi báo giá, lượt báo giá đã được hoàn lại.`),
};

async function notifySupplier(store: DataStore, rfq: Rfq, match: RfqMatch, kind: keyof typeof openSupplierNotice) {
  try {
    const account = await store.getUserBySupplierId(match.supplier_id);
    if (!account?.is_active || account.role !== "supplier" || account.supplier_id !== match.supplier_id) return;
    await sendRfqNoticeOnce(store, { rfq, match, kind: "rfq_followup", stage: `open_${kind}:${match.id}`,
      direction: "supplier", to: account.email.trim(), mail: openSupplierNotice[kind](rfq, match.id) });
  } catch (error) {
    console.error(`[rfq-open] ${kind} saved; supplier email failed`, match.id, error);
  }
}

async function fresh(store: DataStore, rfqId: string, matchId: string) {
  const [rfq, match] = await Promise.all([store.getRfq(rfqId), store.getRfqMatch(matchId)]);
  return rfq && match && match.rfq_id === rfq.id && isOpenPolicyRfq(rfq) ? { rfq, match } : null;
}

const allowed = (rfq: Rfq, match: RfqMatch, action: OpenBuyerAction) => openBuyerActions(rfq, match).includes(action);

async function audit(store: DataStore, actor: OpenBuyerActor, match: RfqMatch, action: string, after: Record<string, unknown>) {
  await store.addAuditLog({ actor_id: null, actor_email: actor.email, entity: "rfq_match", entity_id: match.id,
    action: `rfq_open.${action}`, before: { status: match.status }, after: { ...after, by: actor.by } })
    .catch((error) => console.error("[rfq-open] audit failed", error));
}

/** Chia sẻ liên hệ người mua với đúng nhà cung cấp của báo giá này. */
export async function shareOpenRfqContact(store: DataStore, rfqId: string, matchId: string, actor: OpenBuyerActor):
  Promise<{ ok: true } | { ok: false; error: OpenBuyerError }> {
  const current = await fresh(store, rfqId, matchId);
  if (!current || !allowed(current.rfq, current.match, "share")) return { ok: false, error: "not_allowed" };
  const { rfq, match } = current;
  const next = addContactShare(rfq.specs, { supplier_id: match.supplier_id, at: new Date().toISOString(), by: actor.by,
    actor_email: actor.email, note: actor.note ?? null });
  if (!next.ok) return { ok: false, error: next.error === "note_required" ? "note_required" : "not_allowed" };
  const saved = await store.updateRfq(rfq.id, { specs: next.specs });
  await audit(store, actor, match, "contact_shared", { supplier_id: match.supplier_id, note: actor.note ?? null });
  await notifySupplier(store, saved, match, "shared");
  return { ok: true };
}

/**
 * "Chọn báo giá này": chia sẻ liên hệ với nhà cung cấp được chọn, đóng RFQ và bài trên bảng, trả chỗ
 * của các nhà cung cấp còn lại (lượt chỉ hoàn cho chỗ đang giữ mà chưa kịp báo giá), báo cho từng bên.
 */
export async function selectOpenRfqQuote(store: DataStore, rfqId: string, matchId: string, actor: OpenBuyerActor):
  Promise<{ ok: true } | { ok: false; error: OpenBuyerError }> {
  const current = await fresh(store, rfqId, matchId);
  if (!current || !allowed(current.rfq, current.match, "select")) return { ok: false, error: "not_allowed" };
  const { rfq, match } = current;
  const now = new Date();
  const chosen = await store.updateRfqMatchIfState(match.id, match.supplier_id, match.status, match.updated_at,
    { status: "selected", sent_to_buyer_at: match.sent_to_buyer_at });
  if (!chosen) return { ok: false, error: "changed" };
  const shared = contactSharedWith(rfq.specs, match.supplier_id) ? { ok: true as const, specs: rfq.specs }
    : addContactShare(rfq.specs, { supplier_id: match.supplier_id, at: now.toISOString(), by: actor.by, actor_email: actor.email,
      note: actor.note ?? null });
  const specs = shared.ok ? shared.specs : rfq.specs;
  // Trả chỗ các nhà cung cấp còn lại TRƯỚC khi đóng RFQ: kho không cho sửa lượt mời của RFQ đã đóng.
  const released: RfqMatch[] = [];
  for (const other of await store.listRfqMatches(rfq.id)) {
    if (other.id === match.id || !other.slot_claimed_at || other.slot_released_at) continue;
    const hadQuote = ["quoted", "presented_to_buyer"].includes(other.status);
    const patch = { ...slotReleasePatch(other, "rfq_closed", now), ...(hadQuote ? { status: "not_selected" as const } : {}) };
    const saved = await store.updateRfqMatchIfState(other.id, other.supplier_id, other.status, other.updated_at, patch)
      .catch((error) => { console.error("[rfq-open] other slot not released", other.id, error); return null; });
    if (saved) released.push(saved);
  }
  const closedRfq = await store.updateRfq(rfq.id, { specs, status: "won", closed_reason: "buyer_selected_quote" });
  const post = await store.getRfqBoardPostByRfq(rfq.id).catch(() => null);
  if (post && post.status === "published") await store.saveRfqBoardPost(rfq.id, { status: "closed" })
    .catch((error) => console.error("[rfq-open] board post not closed", error));
  await audit(store, actor, match, "selected", { supplier_id: match.supplier_id, contact_shared: shared.ok });
  await notifySupplier(store, closedRfq, chosen, "selected");
  for (const saved of released) await notifySupplier(store, closedRfq, saved, "closed");
  return { ok: true };
}

/** "Không phù hợp": trả chỗ để nhà cung cấp khác giữ (nếu RFQ còn mở), không hoàn lượt. */
export async function rejectOpenRfqQuote(store: DataStore, rfqId: string, matchId: string, actor: OpenBuyerActor):
  Promise<{ ok: true } | { ok: false; error: OpenBuyerError }> {
  const current = await fresh(store, rfqId, matchId);
  if (!current || !allowed(current.rfq, current.match, "reject")) return { ok: false, error: "not_allowed" };
  const { rfq, match } = current;
  const saved = await store.updateRfqMatchIfState(match.id, match.supplier_id, match.status, match.updated_at,
    slotReleasePatch(match, "rejected", new Date()));
  if (!saved) return { ok: false, error: "changed" };
  await audit(store, actor, match, "rejected", { supplier_id: match.supplier_id });
  await notifySupplier(store, rfq, saved, "rejected");
  return { ok: true };
}

/**
 * Vexim gỡ một nhà cung cấp khỏi RFQ chung (vi phạm, báo giá không nghiêm túc): trả chỗ, hoàn lượt,
 * báo nhà cung cấp. Lý do bắt buộc, chỉ lưu trong nhật ký CRM.
 */
export async function removeOpenRfqSlot(store: DataStore, rfqId: string, matchId: string, actor: { email: string; reason: string }):
  Promise<{ ok: true } | { ok: false; error: "not_allowed" | "note_required" | "changed" }> {
  const reason = actor.reason.trim().slice(0, 500);
  if (!reason) return { ok: false, error: "note_required" };
  const current = await fresh(store, rfqId, matchId);
  if (!current || !current.match.slot_claimed_at || current.match.slot_released_at || current.match.status === "selected") return { ok: false, error: "not_allowed" };
  const { rfq, match } = current;
  const saved = await store.updateRfqMatchIfState(match.id, match.supplier_id, match.status, match.updated_at,
    slotReleasePatch(match, "removed", new Date()));
  if (!saved) return { ok: false, error: "changed" };
  await audit(store, { by: "staff", email: actor.email }, match, "removed", { supplier_id: match.supplier_id, reason });
  await notifySupplier(store, rfq, saved, "removed");
  return { ok: true };
}

/**
 * RFQ chung bị đóng không chọn ai (người mua huỷ, đóng thất bại, spam): trả mọi chỗ còn giữ. Chỗ chưa
 * kịp báo giá và còn trong hạn được hoàn lượt (slotReleasePatch). Lỗi từng dòng không chặn việc đóng.
 * Gọi TRƯỚC khi đổi trạng thái RFQ: kho không cho sửa lượt mời của RFQ đã đóng.
 */
export async function releaseOpenRfqSlots(store: DataStore, rfq: Rfq): Promise<number> {
  if (!isOpenPolicyRfq(rfq)) return 0;
  const now = new Date();
  let released = 0;
  const post = await store.getRfqBoardPostByRfq(rfq.id).catch(() => null);
  if (post?.status === "published") await store.saveRfqBoardPost(rfq.id, { status: "closed" })
    .catch((error) => console.error("[rfq-open] board post not closed", error));
  for (const match of await store.listRfqMatches(rfq.id)) {
    if (!match.slot_claimed_at || match.slot_released_at || match.status === "selected") continue;
    const hadQuote = ["quoted", "presented_to_buyer"].includes(match.status);
    const saved = await store.updateRfqMatchIfState(match.id, match.supplier_id, match.status, match.updated_at,
      { ...slotReleasePatch(match, "rfq_closed", now), ...(hadQuote ? { status: "not_selected" as const } : {}) })
      .catch((error) => { console.error("[rfq-open] slot not released on close", match.id, error); return null; });
    if (!saved) continue;
    released += 1;
    await notifySupplier(store, rfq, saved, "cancelled");
  }
  return released;
}
