import "server-only";
import type { StudioAiRequest, StudioAiResult } from "@/lib/ai/studio-openai";
import { getStore } from "@/lib/db";
import type { DataStore } from "@/lib/db/types";
import type { KnowledgeSnapshot } from "@/lib/seo-kb/kb-loader";
import { createAiDraftFromBrief, fingerprintOfPost, MAX_DRAFT_ATTEMPTS } from "@/lib/content-opportunities/draft-service";
import {
  approveBrief, categoryName, duplicateFor, loadOpportunityContext, readinessFor, researchBrief, researchBriefAgain, setTopicStatus,
} from "@/lib/content-opportunities/service";
import { runEditorialReview } from "@/lib/content-studio/editorial-service";
import type { Post } from "@/lib/types";
import type { ReviewDecision } from "@/lib/content-studio/editorial-rules";

/**
 * Luồng ba bước: chọn chủ đề, AI viết, người duyệt.
 *
 * Một lần bấm "Viết bài" chạy ba chặng máy (lập dàn ý, viết, tự kiểm tra). Mỗi chặng là một yêu cầu riêng
 * để không vượt thời gian chờ của máy chủ và để người dùng thấy đang tới đâu.
 * Không chặng nào đăng bài. Bài chỉ được đăng sau khi người có quyền bấm duyệt.
 */

export interface FlowActor { email: string; name: string | null }

export interface FlowDeps {
  store?: DataStore;
  kb?: KnowledgeSnapshot;
  now?: Date;
  apiKey?: string | null;
  fetchImpl?: typeof fetch;
  runAi?: (req: StudioAiRequest) => Promise<StudioAiResult>;
  sleep?: (ms: number) => Promise<void>;
}

export type OutlineResult =
  | { ok: true; briefId: string }
  | { ok: false; message: string; similar?: { title: string; url: string | null }[] };

/** Chặng 1: kiểm tra đủ dữ liệu và trùng bài, tra nguồn, lập dàn ý. */
export async function prepareOutline(topicId: string, actor: FlowActor, options: { confirmDistinct?: boolean } = {}, deps: FlowDeps = {}): Promise<OutlineResult> {
  const store = deps.store ?? getStore();
  const topic = await store.getSeoTopic(topicId);
  if (!topic || topic.status === "archived") return { ok: false, message: "Không tìm thấy chủ đề." };
  const ctx = await loadOpportunityContext(store);
  const category = ctx.categories.find((c) => c.id === topic.category_id);
  if (!category) return { ok: false, message: "Chọn ngành hàng cho chủ đề trước khi viết." };

  const open = ctx.briefs.find((b) => b.topic_id === topic.id && b.status !== "ARCHIVED" && b.status !== "REJECTED");
  if (open?.status === "APPROVED") return { ok: true, briefId: open.id };

  const readiness = readinessFor(ctx, category);
  if (!readiness.ready) {
    return { ok: false, message: `Ngành ${categoryName(category)} chưa đủ dữ liệu để viết bài có giá trị. ${readiness.missing.join(" ")}` };
  }

  const duplicate = duplicateFor(topic, ctx);
  if (duplicate.decision === "HOLD" && !options.confirmDistinct) {
    return {
      ok: false,
      message: duplicate.reason,
      similar: duplicate.matches.some((m) => m.match === "exact_key") ? undefined : duplicate.matches.slice(0, 4).map((m) => ({ title: m.title, url: m.url })),
    };
  }

  if (topic.status !== "approved") {
    // Bấm "Viết bài" là chọn chủ đề này. Xác nhận của người dùng thay cho bước duyệt cơ hội riêng.
    if (topic.duplicate_decision === "HOLD") await store.updateSeoTopic(topic.id, { duplicate_decision: "RESEARCH", updated_by: actor.email });
    const approved = await setTopicStatus(topic.id, "approved", actor, store);
    if (!approved.ok) return { ok: false, message: approved.message };
  }

  const research = { store, now: deps.now, kb: deps.kb, apiKey: deps.apiKey, fetchImpl: deps.fetchImpl, sleep: deps.sleep, webResearch: true, confirmDistinct: options.confirmDistinct };
  let briefId = open?.id ?? null;
  if (!open || open.research_decision === "HOLD") {
    const result = open ? await researchBriefAgain(open.id, actor, research) : await researchBrief(topic.id, actor, research);
    if (!result.ok) return { ok: false, message: result.message };
    if (result.value.decision === "HOLD") {
      return { ok: false, message: `Chưa đủ thông tin để viết: ${result.value.blockers.join(" ")}` };
    }
    briefId = result.value.briefId;
  }
  if (!briefId) return { ok: false, message: "Chưa lập được dàn ý. Vui lòng thử lại." };
  const approved = await approveBrief(briefId, actor, { store, now: deps.now, kb: deps.kb });
  return approved.ok ? { ok: true, briefId } : { ok: false, message: approved.message };
}

/** Chặng 2: viết bài, hoặc viết tiếp nếu lần trước lỗi. */
export async function writeArticle(briefId: string, actor: FlowActor, deps: FlowDeps = {}): Promise<{ ok: true; postId: string } | { ok: false; message: string }> {
  const store = deps.store ?? getStore();
  const failedBefore = (await store.listPosts()).some((p) => {
    const review = (p.ai_review ?? {}) as { brief_id?: unknown; state?: unknown };
    return p.origin === "ai" && review.brief_id === briefId && review.state === "failed";
  });
  const result = await createAiDraftFromBrief(briefId, actor, { ...deps, store, mode: failedBefore ? "retry" : "generate" });
  return result.ok ? { ok: true, postId: result.postId } : result;
}

/** Còn viết lại cả bài được không, và vì sao không. Dùng chung cho nút bấm và máy chủ. */
export function rewriteState(post: Post): { allowed: true; left: number } | { allowed: false; reason: string } {
  const review = (post.ai_review ?? {}) as { brief_id?: unknown; state?: unknown; attempts?: unknown; generated_fingerprint?: unknown };
  if (post.origin !== "ai" || post.status !== "draft" || review.state !== "ready" || typeof review.brief_id !== "string") {
    return { allowed: false, reason: "Chỉ viết lại được bản nháp do AI viết xong." };
  }
  const left = MAX_DRAFT_ATTEMPTS - Number(review.attempts ?? 1);
  if (left <= 0) return { allowed: false, reason: `Bài đã được viết ${MAX_DRAFT_ATTEMPTS} lần. Hãy sửa từng đoạn bên dưới.` };
  if (fingerprintOfPost(post) !== review.generated_fingerprint) {
    return { allowed: false, reason: "Bài đã được sửa tay. Hãy sửa từng đoạn bên dưới để giữ phần bạn đã sửa." };
  }
  return { allowed: true, left };
}

export async function rewriteArticle(postId: string, note: string, actor: FlowActor, deps: FlowDeps = {}): Promise<{ ok: true } | { ok: false; message: string }> {
  const store = deps.store ?? getStore();
  const post = await store.getPost(postId);
  if (!post) return { ok: false, message: "Không tìm thấy bài viết." };
  const state = rewriteState(post);
  if (!state.allowed) return { ok: false, message: state.reason };
  const review = post.ai_review as { brief_id: string; editorial?: { issues?: { severity: string }[] } };
  if (!note.trim() && !(review.editorial?.issues ?? []).some((i) => i.severity !== "INFO")) {
    return { ok: false, message: "Chưa có góp ý nào. Ghi điều bạn muốn sửa rồi bấm lại." };
  }
  const result = await createAiDraftFromBrief(review.brief_id, actor, { ...deps, store, mode: "regenerate", note });
  return result.ok ? { ok: true } : result;
}

export type SelfCheckResult = { ok: true; decision: ReviewDecision; rewritten: boolean; openIssues: number } | { ok: false; message: string };

/** Chặng 3: tự kiểm tra. Có lỗi thì tự viết lại đúng một lần theo danh sách lỗi, rồi kiểm tra lại. */
export async function checkArticle(postId: string, actor: FlowActor, deps: FlowDeps = {}): Promise<SelfCheckResult> {
  const store = deps.store ?? getStore();
  const count = (issues: { severity: string }[]) => issues.filter((i) => i.severity !== "INFO").length;
  const first = await runEditorialReview(postId, actor, { ...deps, store });
  if (!first.ok) return first;
  const post = await store.getPost(postId);
  const review = (post?.ai_review ?? {}) as { brief_id?: unknown; attempts?: unknown; generated_fingerprint?: unknown };
  const untouched = post !== null && fingerprintOfPost(post) === review.generated_fingerprint;
  const canRewrite = typeof review.brief_id === "string" && Number(review.attempts ?? 1) === 1 && untouched;
  if (count(first.issues) === 0 || !canRewrite) return { ok: true, decision: first.decision, rewritten: false, openIssues: count(first.issues) };

  const rewrite = await createAiDraftFromBrief(review.brief_id as string, actor, { ...deps, store, mode: "regenerate" });
  if (!rewrite.ok) return { ok: true, decision: first.decision, rewritten: false, openIssues: count(first.issues) };
  const second = await runEditorialReview(postId, actor, { ...deps, store });
  if (!second.ok) return second;
  return { ok: true, decision: second.decision, rewritten: true, openIssues: count(second.issues) };
}
