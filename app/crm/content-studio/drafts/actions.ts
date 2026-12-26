"use server";

import { revalidatePath } from "next/cache";

import { guard, getSession } from "@/lib/auth/session";
import { rewriteArticle } from "@/lib/content-opportunities/article-flow";
import { createAiDraftFromBrief } from "@/lib/content-opportunities/draft-service";
import { recordClaimVerification, recordExpertApproval, recordHumanApproval, runEditorialReview } from "@/lib/content-studio/editorial-service";
import { heldByScoreOnly, totalScore, HUMAN_REVIEW_MIN_SCORE, type GateStep, type ReviewDecision } from "@/lib/content-studio/editorial-rules";
import { hasPermission, type Permission } from "@/lib/auth/permissions";
import { applyBlockEdit, keepBlockEdit, proposeBlockEdit } from "@/lib/content-studio/block-edit-service";
import { addProductPhotos, createAiCover } from "@/lib/content-studio/article-image-service";
import { insertInternalLink } from "@/lib/content-studio/internal-link-service";

export type DraftActionResult = { ok: boolean; message: string; decision?: ReviewDecision; next?: GateStep };

const DENIED = "Bạn chưa có quyền quản lý bản nháp.";
const FAILED = "Không hoàn tất thao tác. Vui lòng thử lại.";

/** Mọi thao tác bản nháp: kiểm quyền ở máy chủ và lấy người thao tác từ phiên, không từ form. */
async function actor(perm: Permission = "blog.manage") {
  const gate = await guard(perm);
  if (gate) return null;
  const session = await getSession();
  if (!session || !hasPermission(session.role, perm)) return null;
  return { email: session.email, name: session.name ?? null };
}

function revalidate(postId: string) {
  revalidatePath(`/crm/content-studio/drafts/${postId}`);
  revalidatePath(`/crm/posts/${postId}`);
  revalidatePath("/crm/content-studio/opportunities");
}

export async function reviewDraftAction(postId: string): Promise<DraftActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: DENIED };
  try {
    const r = await runEditorialReview(postId, who);
    revalidate(postId);
    if (!r.ok) return { ok: false, message: r.message };
    if (!r.aiRan) return { ok: true, decision: r.decision, next: "fix", message: "Bài còn lỗi phải sửa. Xem danh sách bên dưới." };
    if (r.decision === "HUMAN_REVIEW") return { ok: true, decision: r.decision, next: "approve", message: "Bài đạt kiểm tra. Đọc lại một lần rồi duyệt." };
    if (heldByScoreOnly(r.issues) && r.scores) {
      return { ok: true, decision: r.decision, next: "approve", message: `AI chấm ${totalScore(r.scores)}/10, dưới mức nên đạt là ${HUMAN_REVIEW_MIN_SCORE}. Xem góp ý bên dưới, rồi bạn quyết định sửa hay duyệt.` };
    }
    return { ok: true, decision: r.decision, next: "fix", message: "Bài còn lỗi phải sửa. Xem danh sách bên dưới." };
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
  // Xác nhận chuyên môn cần quyền riêng; biên tập viên không có quyền này.
  const who = await actor("blog.expert_review");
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

/** Viết lại cả bài theo lỗi của lần kiểm tra và góp ý của người duyệt. Kiểm tra lại là một yêu cầu riêng. */
export async function rewriteDraftAction(postId: string, note: string): Promise<DraftActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: DENIED };
  try {
    const r = await rewriteArticle(postId, String(note ?? ""), who);
    revalidate(postId);
    if (!r.ok) return { ok: false, message: r.message };
    return { ok: true, message: "Đã viết lại bài." };
  } catch {
    return { ok: false, message: FAILED };
  }
}

// ---- Chỉnh sửa từng đoạn bằng AI (Phase 4B) ----

export async function proposeBlockEditAction(postId: string, blockId: string, op: string): Promise<DraftActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: DENIED };
  try {
    const r = await proposeBlockEdit(postId, blockId, op, who);
    revalidate(postId);
    if (!r.ok) return { ok: false, message: r.message };
    return { ok: true, message: "Đã có đề xuất. Bạn chọn Áp dụng hoặc Giữ nguyên. Nội dung chưa thay đổi." };
  } catch {
    return { ok: false, message: FAILED };
  }
}

export async function applyBlockEditAction(postId: string, proposalId: string): Promise<DraftActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: DENIED };
  try {
    const r = await applyBlockEdit(postId, proposalId);
    revalidate(postId);
    if (!r.ok) return { ok: false, message: r.message };
    return { ok: true, message: "Đã áp dụng. Các khẳng định mới cần kiểm tra lại trước khi duyệt." };
  } catch {
    return { ok: false, message: FAILED };
  }
}

export async function keepBlockEditAction(postId: string, proposalId: string): Promise<DraftActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: DENIED };
  try {
    const r = await keepBlockEdit(postId, proposalId);
    revalidate(postId);
    if (!r.ok) return { ok: false, message: r.message };
    return { ok: true, message: "Đã giữ nguyên nội dung hiện tại." };
  } catch {
    return { ok: false, message: FAILED };
  }
}

export async function insertInternalLinkAction(postId: string, blockId: string, anchor: string, url: string): Promise<DraftActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: DENIED };
  try {
    const r = await insertInternalLink(postId, blockId, anchor, url);
    revalidate(postId);
    if (!r.ok) return { ok: false, message: r.message };
    return { ok: true, message: "Đã chèn liên kết. Nội dung thay đổi nên cần kiểm tra lại trước khi duyệt." };
  } catch {
    return { ok: false, message: FAILED };
  }
}

// ---- Hình ảnh ----

async function imageAction(postId: string, fn: typeof addProductPhotos): Promise<DraftActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: DENIED };
  try {
    const r = await fn(postId, who);
    revalidate(postId);
    return { ok: r.ok, message: r.message };
  } catch {
    return { ok: false, message: FAILED };
  }
}

export async function addProductPhotosAction(postId: string): Promise<DraftActionResult> {
  return imageAction(postId, addProductPhotos);
}

export async function createAiCoverAction(postId: string): Promise<DraftActionResult> {
  return imageAction(postId, createAiCover);
}
