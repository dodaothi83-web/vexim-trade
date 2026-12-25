"use server";

import { revalidatePath } from "next/cache";

import { guard, getSession } from "@/lib/auth/session";
import { checkArticle, prepareOutline, writeArticle, type OutlineResult, type SelfCheckResult } from "@/lib/content-opportunities/article-flow";
import { createAiDraftFromBrief } from "@/lib/content-opportunities/draft-service";
import { suggestTopics } from "@/lib/content-opportunities/topic-suggestions";
import {
  adjustTopicPriority,
  approveBrief,
  createManualTopic,
  discoverOpportunities,
  editBrief,
  importSelectedTopics,
  rejectBrief,
  researchBrief,
  researchBriefAgain,
  setTopicStatus,
  type ServiceResult,
} from "@/lib/content-opportunities/service";

export type OpportunityActionResult = { ok: boolean; message: string };

const DENIED = "Bạn chưa có quyền quản lý Cơ hội nội dung.";
const FAILED = "Không hoàn tất thao tác. Vui lòng thử lại.";

function text(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

/** Bọc mọi hành động: kiểm quyền seo.manage ở máy chủ, lấy người thao tác từ phiên, không tin dữ liệu từ form. */
async function run<T>(fn: (actor: { email: string; name: string | null }) => Promise<ServiceResult<T>>, success: string): Promise<OpportunityActionResult> {
  const gate = await guard("seo.manage");
  if (gate) return { ok: false, message: DENIED };
  const session = await getSession();
  if (!session) return { ok: false, message: DENIED };
  try {
    const result = await fn({ email: session.email, name: session.name ?? null });
    if (!result.ok) return { ok: false, message: result.message };
    revalidatePath("/crm/content-studio/opportunities");
    return { ok: true, message: success };
  } catch {
    return { ok: false, message: FAILED };
  }
}

/** Người chạy luồng viết bài: cần cả quyền chọn chủ đề và quyền quản lý bài viết. */
async function writer(): Promise<{ email: string; name: string | null } | null> {
  if ((await guard("seo.manage")) || (await guard("blog.manage"))) return null;
  const session = await getSession();
  return session ? { email: session.email, name: session.name ?? null } : null;
}

async function flow<T extends { ok: boolean }>(fn: (actor: { email: string; name: string | null }) => Promise<T>): Promise<T | { ok: false; message: string }> {
  const who = await writer();
  if (!who) return { ok: false, message: DENIED };
  try {
    return await fn(who);
  } catch {
    console.error("[content-opportunities] luồng viết bài gặp lỗi");
    return { ok: false, message: FAILED };
  } finally {
    revalidatePath("/crm/content-studio/opportunities");
  }
}

/** Ba chặng của nút "Viết bài". Không chặng nào đăng bài. */
export async function outlineStepAction(topicId: string, confirmDistinct: boolean): Promise<OutlineResult> {
  return flow((who) => prepareOutline(topicId, who, { confirmDistinct }));
}

export async function writeStepAction(briefId: string): Promise<{ ok: true; postId: string } | { ok: false; message: string }> {
  return flow((who) => writeArticle(briefId, who));
}

export async function checkStepAction(postId: string): Promise<SelfCheckResult> {
  return flow((who) => checkArticle(postId, who));
}

export async function suggestTopicsAction(_prev: OpportunityActionResult, formData: FormData): Promise<OpportunityActionResult> {
  const r = await flow((who) => suggestTopics(text(formData, "categorySlug"), who));
  if (!r.ok) return { ok: false, message: r.message };
  if (r.created === 0) return { ok: true, message: "Chưa có chủ đề mới nào khác với bài đã có." };
  return { ok: true, message: `Đã thêm ${r.created} chủ đề.${r.skipped > 0 ? ` Bỏ qua ${r.skipped} chủ đề trùng.` : ""}` };
}

export async function createTopicAction(_prev: OpportunityActionResult, formData: FormData): Promise<OpportunityActionResult> {
  return run((actor) => createManualTopic({
    query: text(formData, "query"),
    categorySlug: text(formData, "categorySlug"),
    intent: text(formData, "intent"),
    format: text(formData, "format"),
    buyerQuestion: text(formData, "buyerQuestion"),
    requiredEvidence: text(formData, "requiredEvidence"),
    ctaLabel: text(formData, "ctaLabel"),
  }, actor), "Đã thêm chủ đề vào danh sách cơ hội.");
}

export async function discoverAction(): Promise<OpportunityActionResult> {
  return run(async (actor) => {
    const r = await discoverOpportunities(actor);
    if (!r.ok) return r;
    return { ok: true, value: r.value } as ServiceResult<unknown>;
  }, "Đã tìm cơ hội nội dung mới.");
}

export async function importCsvAction(_prev: OpportunityActionResult, formData: FormData): Promise<OpportunityActionResult> {
  const lines = formData.getAll("line").map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0 && n < 10000);
  return run((actor) => importSelectedTopics(text(formData, "csv"), lines, actor), "Đã nhập các dòng đã chọn.");
}

export async function researchAction(topicId: string): Promise<OpportunityActionResult> {
  return run((actor) => researchBrief(topicId, actor), "Đã tạo đề cương. Mở để xem chi tiết.");
}

export async function researchAgainAction(briefId: string): Promise<OpportunityActionResult> {
  return run((actor) => researchBriefAgain(briefId, actor, { webResearch: true }), "Đã nghiên cứu lại. Đề cương mới đang chờ xem.");
}

export async function approveBriefAction(briefId: string): Promise<OpportunityActionResult> {
  return run((actor) => approveBrief(briefId, actor), "Đã duyệt đề cương.");
}

/** Viết bản nháp AI từ đề cương đã duyệt. mode: generate (lần đầu), retry (sau lỗi), regenerate (viết lại có chủ đích). */
export async function createDraftAction(briefId: string, mode: "generate" | "retry" | "regenerate" = "generate"): Promise<OpportunityActionResult> {
  const gate = await guard("blog.manage");
  if (gate) return { ok: false, message: DENIED };
  return run(async (actor) => {
    const r = await createAiDraftFromBrief(briefId, actor, { mode });
    if (!r.ok) return { ok: false, message: r.message } as ServiceResult;
    return { ok: true } as ServiceResult;
  }, "Đã cập nhật bản nháp AI. Bản nháp nằm trong Bài viết, chưa xuất bản.");
}

export async function editBriefAction(_prev: OpportunityActionResult, formData: FormData): Promise<OpportunityActionResult> {
  const briefId = text(formData, "briefId");
  const headings = formData.getAll("heading").map((v) => String(v));
  const related = text(formData, "relatedQueries").split("\n").map((s) => s.trim()).filter(Boolean);
  return run((actor) => editBrief(briefId, {
    h1: text(formData, "h1"),
    outlineHeadings: headings.length > 0 ? headings : undefined,
    relatedQueries: related,
  }, actor), "Đã lưu chỉnh sửa. Đề cương cần duyệt lại.");
}

export async function rejectBriefAction(_prev: OpportunityActionResult, formData: FormData): Promise<OpportunityActionResult> {
  return run((actor) => rejectBrief(text(formData, "briefId"), text(formData, "reason"), actor), "Đã từ chối đề cương.");
}

export async function setTopicStatusAction(topicId: string, status: "candidate" | "approved" | "archived"): Promise<OpportunityActionResult> {
  return run((actor) => setTopicStatus(topicId, status, actor), "Đã cập nhật cơ hội.");
}

export async function adjustPriorityAction(_prev: OpportunityActionResult, formData: FormData): Promise<OpportunityActionResult> {
  const level = text(formData, "level");
  if (level !== "high" && level !== "medium" && level !== "low") return { ok: false, message: "Mức ưu tiên không hợp lệ." };
  return run((actor) => adjustTopicPriority(text(formData, "topicId"), level, text(formData, "reason"), actor), "Đã cập nhật ưu tiên.");
}

/** Xem trước tệp CSV (không ghi dữ liệu). Trả về từng dòng để người dùng chọn. */
export async function previewCsvAction(text: string): Promise<{ ok: boolean; message: string; preview?: import("@/lib/content-opportunities/csv-import").CsvPreview }> {
  const gate = await guard("seo.manage");
  if (gate) return { ok: false, message: DENIED };
  if (typeof text !== "string" || text.length === 0 || text.length > 500_000) {
    return { ok: false, message: "Tệp rỗng hoặc quá lớn (tối đa 500 KB)." };
  }
  const { getStore } = await import("@/lib/db");
  const { loadOpportunityContext, previewTopicImport } = await import("@/lib/content-opportunities/service");
  const ctx = await loadOpportunityContext(getStore());
  const preview = previewTopicImport(text, ctx);
  if (preview.fatal) return { ok: false, message: preview.fatal };
  return { ok: true, message: "", preview };
}
