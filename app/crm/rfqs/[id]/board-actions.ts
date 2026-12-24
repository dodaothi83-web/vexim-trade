"use server";

import { revalidatePath } from "next/cache";
import { markRfqBuyerContacted } from "@/lib/crm/buyer-contacted";
import { redirect } from "next/navigation";

import { getSession, guard } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { canonicalCountryName } from "@/lib/countries";
import { revalidatePublicBoard } from "@/lib/public/revalidate-board";
import { assertStaffMayProcessRfq } from "@/lib/rfq/staff-access";
import { boardInQueue } from "@/lib/rfq/board-queue";
import { BOARD_POST_DAYS, boardTextLeaks, draftBoardPost, rfqBoardEligible, rfqBuyerIdentity } from "@/lib/rfq/board";
import { isBoardRejectReason } from "@/lib/rfq/board-reject";
import { notifyBuyerRfqStatus } from "@/lib/rfq/buyer-notify";
import { buyerCompanyCheck } from "@/lib/rfq/board-display";
import { afterResponse } from "@/lib/rfq/background";
import { sendInstantBoardAlerts } from "@/lib/rfq/instant-alert";
import { translateBoardPost } from "@/lib/rfq/board-translate";
import { saveBoardTranslation } from "@/lib/rfq/board-translate-backfill";
import type { RfqBoardPost } from "@/lib/types";

async function enforce() {
  const g = await guard("rfq.manage");
  if (g) redirect("/crm/dashboard");
}

const field = (fd: FormData, name: string, max: number) => String(fd.get(name) ?? "").trim().slice(0, max);
const optional = (fd: FormData, name: string, max: number) => field(fd, name, max) || null;

/**
 * Lưu nháp / Duyệt và đăng / Không đăng cho bài của một RFQ chung. Đây là việc duy nhất của Vexim:
 * sau khi đăng, bài không sửa hay đóng từ CRM, trừ cảng đến và tần suất trong board-extra-action.ts (hết hạn sau BOARD_POST_DAYS ngày hoặc khi người mua chọn).
 */
export async function saveBoardPostAction(fd: FormData) {
  await enforce();
  const rfqId = String(fd.get("rfq_id") ?? "");
  const intent = String(fd.get("intent") ?? "save");
  const store = getStore();
  const rfq = await assertStaffMayProcessRfq(store, rfqId);
  const back = (notice: string) => redirect(`/crm/rfqs/${rfqId}?board=${notice}#board`);
  const existing = await store.getRfqBoardPostByRfq(rfqId);
  const session = await getSession();

  // Đã đăng hoặc đã quyết định không đăng: Vexim không sửa nữa.
  if (existing && existing.status !== "draft") back("locked");
  if (!rfqBoardEligible(rfq)) back("not_eligible");
  const reason = String(fd.get("reject_reason") ?? "");
  // Người mua đọc lý do này trong email và tài khoản, nên không đăng thì phải chọn.
  if (intent === "reject" && !isBoardRejectReason(reason)) back("missing_reason");
  // RFQ từ hàng chờ: lúc nhân viên vào xét duyệt là lúc bắt đầu tính thời gian.
  if (boardInQueue(rfq)) {
    await store.updateRfq(rfqId, { specs: { ...((rfq.specs ?? {}) as Record<string, unknown>), board_review_started_at: new Date().toISOString() } });
  }

  if (intent === "reject") {
    await store.saveRfqBoardPost(rfqId, { ...(existing ? {} : draftFields(rfq)), status: "rejected", reviewed_by: session?.uid ?? null });
    await store.addAuditLog({ actor_id: session?.uid ?? null, actor_email: session?.email ?? null, entity: "rfq", entity_id: rfqId,
      action: "board_post_rejected", before: { status: existing?.status ?? null }, after: { reason } });
    // Không đăng thì RFQ kết thúc: không ai báo giá được, người mua thấy yêu cầu đã đóng.
    const specs = { ...(((await store.getRfq(rfqId)) ?? rfq).specs ?? {}) as Record<string, unknown>, board_reject_reason: reason };
    await store.updateRfq(rfqId, { status: "lost", lost_reason: "not_posted", specs });
    await afterResponse("buyer board rejection", () => notifyBuyerRfqStatus({ ...rfq, specs }, "board_rejected"));
    revalidatePath(`/crm/rfqs/${rfqId}`);
    revalidatePath("/crm/sourcing");
    revalidatePath("/crm", "layout");
    back("rejected");
  }

  const month = field(fd, "shipment_month", 7);
  const patch: Partial<RfqBoardPost> = {
    buyer_label: field(fd, "buyer_label", 120),
    title: field(fd, "title", 200),
    description: field(fd, "description", 2000),
    category_slug: optional(fd, "category_slug", 120),
    quantity_label: optional(fd, "quantity_label", 80),
    // Lưu tên chuẩn trong danh sách nước để thẻ có cờ; tên lạ bị chặn bên dưới.
    destination_country: canonicalCountryName(field(fd, "destination_country", 80)),
    incoterm: optional(fd, "incoterm", 20),
    shipment_month: /^\d{4}-\d{2}$/.test(month) ? month : null,
    target_price_label: optional(fd, "target_price_label", 80),
    certifications: optional(fd, "certifications", 300),
    frequency: optional(fd, "frequency", 40),
    destination_port: optional(fd, "destination_port", 120),
    clarification: optional(fd, "clarification", 1000),
  };
  if (!patch.title || !patch.buyer_label) back("missing_title");
  if (field(fd, "destination_country", 80) && !patch.destination_country) back("bad_country");
  const identity = rfqBuyerIdentity(rfq);
  if (boardTextLeaks([patch.buyer_label, patch.title, patch.description, patch.clarification, patch.certifications, patch.destination_port, patch.frequency], identity)) back("leak");

  const publish = intent === "publish";
  // Bài không có ngành hàng thì không lọc được và không vào email theo ngành.
  if (publish && !patch.category_slug) back("missing_category");
  const now = new Date();
  const saved = await store.saveRfqBoardPost(rfqId, {
    ...patch,
    ...(publish ? {
      status: "published" as const,
      reviewed_by: session?.uid ?? null,
      published_at: now.toISOString(),
      expires_at: new Date(now.getTime() + BOARD_POST_DAYS * 86_400_000).toISOString(),
    } : existing ? {} : { status: "draft" as const }),
  });
  // Trạng thái RFQ theo đúng tiến độ: đã lên bảng là đang nhận báo giá.
  if (publish && ["new", "needs_review", "in_progress"].includes(rfq.status)) await store.updateRfq(rfqId, { status: "matching" });
  // Bài lên bảng là RFQ đã tới nhà cung cấp: hồ sơ người mua rời "Khách mới".
  if (publish) await markRfqBuyerContacted(store, rfq.buyer_id);
  // Bản dịch tự động cho nhà cung cấp đọc bằng ngôn ngữ kia. Chạy sau khi trả kết quả; lỗi thì bài vẫn hiện bằng bản gốc.
  if (publish || existing?.status === "published") await afterResponse("board translation", async () => {
    const translated = await translateBoardPost(saved, rfqBuyerIdentity(rfq));
    if (translated) await saveBoardTranslation(store, rfqId, translated);
  });
  // Thông báo ngay cho nhà cung cấp theo ngành (chỉ khi Vexim bật trong CRM). Chạy sau khi trả kết quả.
  if (publish) await afterResponse("instant board alert", () => sendInstantBoardAlerts(store, rfqId));
  // Báo người mua yêu cầu đã lên bảng, một thư cho mỗi RFQ.
  if (publish) await afterResponse("buyer board notice", () => notifyBuyerRfqStatus(rfq, "board_published"));
  await store.addAuditLog({ actor_id: session?.uid ?? null, actor_email: session?.email ?? null, entity: "rfq", entity_id: rfqId,
    action: publish ? "board_post_published" : "board_post_saved",
    before: { status: existing?.status ?? null }, after: { status: publish ? "published" : existing?.status ?? "draft" } });
  revalidatePath(`/crm/rfqs/${rfqId}`);
  revalidatePath("/crm/sourcing");
  revalidatePath("/crm", "layout");
  revalidatePath("/supplier/portal/board");
  if (publish) revalidatePublicBoard();
  back(publish ? "published" : "saved");
}

/** Bản nháp tối thiểu khi "Không đăng" mà chưa từng lưu nháp (bảng cần tiêu đề và tên hiển thị). */
function draftFields(rfq: Parameters<typeof draftBoardPost>[0]): Partial<RfqBoardPost> {
  const draft = draftBoardPost(rfq, null);
  return { buyer_label: draft.buyer_label, title: draft.title };
}

/**
 * Người mua trên bảng: dấu "Đã kiểm tra công ty" (điều kiện để hiện tên công ty, và là tín hiệu
 * "Vexim đã kiểm tra người mua" cho nhà cung cấp). RFQ nhân viên nhập: nhân viên chọn cách hiện theo
 * đồng ý của người mua; RFQ người mua tự gửi thì chỉ người mua đổi được trong tài khoản. Chỉ trước khi đăng.
 */
export async function boardBuyerSettingsAction(fd: FormData) {
  await enforce();
  const rfqId = String(fd.get("rfq_id") ?? "");
  const store = getStore();
  const rfq = await assertStaffMayProcessRfq(store, rfqId);
  const post = await store.getRfqBoardPostByRfq(rfqId).catch(() => null);
  if (post && post.status !== "draft") redirect(`/crm/rfqs/${rfqId}?board=locked#board`);
  const session = await getSession();
  const specs = { ...((rfq.specs ?? {}) as Record<string, unknown>) };
  const before = { checked: !!buyerCompanyCheck(rfq) };
  const checked = fd.get("company_checked") === "on";
  if (checked && !before.checked) specs.buyer_company_checked = { by: session?.email ?? null, at: new Date().toISOString() };
  if (!checked) delete specs.buyer_company_checked;
  await store.updateRfq(rfqId, { specs });
  await store.addAuditLog({ actor_id: session?.uid ?? null, actor_email: session?.email ?? null, entity: "rfq", entity_id: rfqId,
    action: "board_buyer_settings", before, after: { checked } });
  revalidatePath(`/crm/rfqs/${rfqId}`);
  revalidatePath("/supplier/portal/board");
  redirect(`/crm/rfqs/${rfqId}?board=buyer_saved#board`);
}
