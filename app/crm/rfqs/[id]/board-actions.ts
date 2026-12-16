"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getSession, guard } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { canonicalCountryName } from "@/lib/countries";
import { revalidatePublicBoard } from "@/lib/public/revalidate-board";
import { assertStaffMayProcessRfq } from "@/lib/rfq/staff-access";
import { BOARD_POST_DAYS, boardTextLeaks, rfqBoardEligible, rfqBuyerIdentity } from "@/lib/rfq/board";
import { boardDisplayChoice, boardDisplaySpec, buyerCompanyCheck, parseBoardDisplay } from "@/lib/rfq/board-display";
import { canInviteSupplier } from "@/lib/supplier-portal/onboarding";
import type { RfqBoardPost } from "@/lib/types";

async function enforce() {
  const g = await guard("rfq.manage");
  if (g) redirect("/crm/dashboard");
}

const field = (fd: FormData, name: string, max: number) => String(fd.get(name) ?? "").trim().slice(0, max);
const optional = (fd: FormData, name: string, max: number) => field(fd, name, max) || null;

/** Lưu nháp / Duyệt và đăng / Không đăng / Đóng bài cho bản đăng ẩn danh của một RFQ chung. */
export async function saveBoardPostAction(fd: FormData) {
  await enforce();
  const rfqId = String(fd.get("rfq_id") ?? "");
  const intent = String(fd.get("intent") ?? "save");
  const store = getStore();
  const rfq = await assertStaffMayProcessRfq(store, rfqId);
  const back = (notice: string) => redirect(`/crm/rfqs/${rfqId}?board=${notice}#board`);
  const existing = await store.getRfqBoardPostByRfq(rfqId);
  const session = await getSession();

  if (intent === "close" || intent === "reject") {
    if (!existing) back("missing");
    await store.saveRfqBoardPost(rfqId, { status: intent === "close" ? "closed" : "rejected", reviewed_by: session?.uid ?? null });
    await store.addAuditLog({ actor_id: session?.uid ?? null, actor_email: session?.email ?? null, entity: "rfq", entity_id: rfqId,
      action: intent === "close" ? "board_post_closed" : "board_post_rejected", before: { status: existing?.status ?? null } });
    revalidatePath(`/crm/rfqs/${rfqId}`);
    revalidatePath("/supplier/portal/board");
    revalidatePublicBoard();
    back(intent === "close" ? "closed" : "rejected");
  }

  // Đồng ý của người mua và loại RFQ là điều kiện của chính sách, không chỉ của giao diện.
  if (!rfqBoardEligible(rfq)) back("not_eligible");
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
    clarification: optional(fd, "clarification", 1000),
  };
  if (!patch.title || !patch.buyer_label) back("missing_title");
  if (field(fd, "destination_country", 80) && !patch.destination_country) back("bad_country");
  const identity = rfqBuyerIdentity(rfq);
  if (boardTextLeaks([patch.buyer_label, patch.title, patch.description, patch.clarification, patch.certifications], identity)) back("leak");

  const publish = intent === "publish";
  // Bài không có ngành hàng thì không lọc được và không vào email theo ngành.
  if (publish && !patch.category_slug) back("missing_category");
  const now = new Date();
  const alreadyLive = existing?.status === "published";
  await store.saveRfqBoardPost(rfqId, {
    ...patch,
    ...(publish ? {
      status: "published" as const,
      reviewed_by: session?.uid ?? null,
      // Đăng lại sau khi đóng/từ chối thì tính lại hạn; sửa bài đang mở thì giữ mốc cũ.
      published_at: alreadyLive ? existing!.published_at : now.toISOString(),
      expires_at: alreadyLive ? existing!.expires_at : new Date(now.getTime() + BOARD_POST_DAYS * 86_400_000).toISOString(),
    } : existing ? {} : { status: "draft" as const }),
  });
  await store.addAuditLog({ actor_id: session?.uid ?? null, actor_email: session?.email ?? null, entity: "rfq", entity_id: rfqId,
    action: publish ? (alreadyLive ? "board_post_updated" : "board_post_published") : "board_post_saved",
    before: { status: existing?.status ?? null }, after: { status: publish ? "published" : existing?.status ?? "draft" } });
  revalidatePath(`/crm/rfqs/${rfqId}`);
  revalidatePath("/supplier/portal/board");
  if (publish) revalidatePublicBoard();
  back(publish ? (alreadyLive ? "updated" : "published") : "saved");
}

/** Lượt "Muốn báo giá" → thêm nhà cung cấp vào danh sách ghép (trạng thái đề xuất, chưa gửi). */
export async function boardInterestToMatchAction(fd: FormData) {
  await enforce();
  const rfqId = String(fd.get("rfq_id") ?? "");
  const responseId = String(fd.get("response_id") ?? "");
  const store = getStore();
  await assertStaffMayProcessRfq(store, rfqId);
  const post = await store.getRfqBoardPostByRfq(rfqId);
  const response = post ? (await store.listRfqBoardResponses({ postId: post.id })).find((r) => r.id === responseId) : null;
  if (!post || !response || response.kind !== "interest") redirect(`/crm/rfqs/${rfqId}?board=missing#board`);
  const supplier = await store.getSupplier(response.supplier_id);
  if (!supplier || !(await canInviteSupplier(supplier, store))) redirect(`/crm/rfqs/${rfqId}?board=cannot_invite#board`);
  const matches = await store.listRfqMatches(rfqId);
  let match = matches.find((m) => m.supplier_id === response.supplier_id);
  if (!match) match = await store.createRfqMatch({ id: randomUUID(), rfq_id: rfqId, supplier_id: response.supplier_id, status: "proposed" });
  await store.updateRfqBoardResponse(response.id, { match_id: match.id, handled_at: new Date().toISOString() });
  revalidatePath(`/crm/rfqs/${rfqId}`);
  redirect(`/crm/rfqs/${rfqId}?board=matched#suppliers`);
}

/** Câu hỏi của nhà cung cấp đã được trả lời (thường bằng mục "Vexim đã làm rõ"). */
export async function boardQuestionHandledAction(fd: FormData) {
  await enforce();
  const rfqId = String(fd.get("rfq_id") ?? "");
  const responseId = String(fd.get("response_id") ?? "");
  const store = getStore();
  await assertStaffMayProcessRfq(store, rfqId);
  const post = await store.getRfqBoardPostByRfq(rfqId);
  const response = post ? (await store.listRfqBoardResponses({ postId: post.id })).find((r) => r.id === responseId) : null;
  if (response?.kind === "question" && !response.handled_at) await store.updateRfqBoardResponse(response.id, { handled_at: new Date().toISOString() });
  revalidatePath(`/crm/rfqs/${rfqId}`);
  redirect(`/crm/rfqs/${rfqId}#board`);
}

/**
 * Người mua trên bảng: dấu "Đã kiểm tra công ty" (điều kiện để hiện tên công ty, và là tín hiệu
 * "Vexim đã kiểm tra người mua" cho nhà cung cấp). RFQ nhân viên nhập: nhân viên chọn cách hiện theo
 * đồng ý của người mua; RFQ người mua tự gửi thì chỉ người mua đổi được trong tài khoản.
 */
export async function boardBuyerSettingsAction(fd: FormData) {
  await enforce();
  const rfqId = String(fd.get("rfq_id") ?? "");
  const store = getStore();
  const rfq = await assertStaffMayProcessRfq(store, rfqId);
  const session = await getSession();
  const specs = { ...((rfq.specs ?? {}) as Record<string, unknown>) };
  const before = { checked: !!buyerCompanyCheck(rfq), board_display: boardDisplayChoice(rfq) };
  const checked = fd.get("company_checked") === "on";
  if (checked && !before.checked) specs.buyer_company_checked = { by: session?.email ?? null, at: new Date().toISOString() };
  if (!checked) delete specs.buyer_company_checked;
  const staffEntry = !!specs.staff_intake;
  const display = parseBoardDisplay(fd.get("board_display"));
  if (staffEntry && fd.has("board_display") && display !== before.board_display) Object.assign(specs, boardDisplaySpec(display, "staff_entry"));
  await store.updateRfq(rfqId, { specs });
  await store.addAuditLog({ actor_id: session?.uid ?? null, actor_email: session?.email ?? null, entity: "rfq", entity_id: rfqId,
    action: "board_buyer_settings", before, after: { checked, board_display: staffEntry ? display : before.board_display } });
  revalidatePath(`/crm/rfqs/${rfqId}`);
  revalidatePath("/supplier/portal/board");
  redirect(`/crm/rfqs/${rfqId}?board=buyer_saved#board`);
}
