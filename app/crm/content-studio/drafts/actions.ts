"use server";

import { revalidatePath } from "next/cache";

import { guard, getSession } from "@/lib/auth/session";
import { createAiDraftFromBrief } from "@/lib/content-opportunities/draft-service";
import { recordClaimVerification, recordExpertApproval, recordHumanApproval, runEditorialReview } from "@/lib/content-studio/editorial-service";
import type { ReviewDecision } from "@/lib/content-studio/editorial-rules";

export type DraftActionResult = { ok: boolean; message: string; decision?: ReviewDecision };

const DENIED = "Bạn chưa có quyền quản lý bản nháp.";
const FAILED = "Không hoàn tất thao tác. Vui lòng thử lại.";

/** Mọi thao tác bản nháp: kiểm quyền ở máy chủ và lấy người thao tác từ phiên, không từ form. */
async function actor() {
  const gate = await guard("blog.manage");
  if (gate) return null;
  const session = await getSession();
  if (!session) return null;
  return { email: session.email, name: session.name ?? null };
}

function revalidate(postId: string) {
  revalidatePath(`/crm/content-studio/drafts/${postId}`);
  revalidatePath("/crm/content-studio/opportunities");
}

export async function reviewDraftAction(postId: string): Promise<DraftActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: DENIED };
  try {
    const r = await runEditorialReview(postId, who);
    revalidate(postId);
    if (!r.ok) return { ok: false, message: r.message };
    return { ok: true, decision: r.decision, message: r.aiRan ? "Đã kiểm tra xong. Xem danh sách bên dưới." : "Đã kiểm tra quy tắc. Còn lỗi chặn nên chưa chạy đánh giá AI." };
  } catch {
    return { ok: false, message: FAILED };
  }
}

export async function approveDraftAction(postId: string): Promise<DraftActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: DENIED };
  try {
    const r = await recordHumanApproval(postId, who);
    revalidate(postId);
    if (!r.ok) return { ok: false, message: r.message };
    return { ok: true, message: "Đã ghi nhận duyệt biên tập cho nội dung hiện tại. Bài vẫn là bản nháp." };
  } catch {
    return { ok: false, message: FAILED };
  }
}

export async function expertApproveAction(postId: string): Promise<DraftActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: DENIED };
  try {
    const r = await recordExpertApproval(postId, who);
    revalidate(postId);
    if (!r.ok) return { ok: false, message: r.message };
    return { ok: true, decision: r.decision, message: "Đã ghi nhận xác nhận chuyên gia cho nội dung hiện tại." };
  } catch {
    return { ok: false, message: FAILED };
  }
}

export async function verifyClaimAction(postId: string, index: number): Promise<DraftActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: DENIED };
  if (!Number.isInteger(index) || index < 0) return { ok: false, message: "Khẳng định không hợp lệ." };
  try {
    const r = await recordClaimVerification(postId, index, who);
    revalidate(postId);
    if (!r.ok) return { ok: false, message: r.message };
    return { ok: true, message: "Đã ghi nhận xác nhận của bạn. Cần kiểm tra lại trước khi duyệt." };
  } catch {
    return { ok: false, message: FAILED };
  }
}

export async function retryOrRegenerateAction(briefId: string, mode: "retry" | "regenerate"): Promise<DraftActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: DENIED };
  try {
    const r = await createAiDraftFromBrief(briefId, who, { mode });
    revalidatePath("/crm/content-studio/opportunities");
    if (!r.ok) return { ok: false, message: r.message };
    return { ok: true, message: r.proposal ? "Bạn đã sửa bản nháp trong lúc AI viết. Kết quả mới được lưu thành đề xuất riêng để so sánh." : "Đã viết lại bản nháp." };
  } catch {
    return { ok: false, message: FAILED };
  }
}
