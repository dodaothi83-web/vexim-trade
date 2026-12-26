import "server-only";
import { configuredModel, runStudioAi, type StudioAiRequest, type StudioAiResult } from "@/lib/ai/studio-openai";
import { getStore } from "@/lib/db";
import type { DataStore } from "@/lib/db/types";
import type { Post } from "@/lib/types";
import type { BriefContract } from "@/lib/content-opportunities/brief-rules";
import { PUBLIC_SITE_ORIGIN } from "@/lib/content-opportunities/normalize";
import {
  AI_REVIEW_SCHEMA,
  REVIEWER_INSTRUCTIONS,
  REVIEWER_PROMPT_VERSION,
  EDITORIAL_POLICY_VERSION,
  blocksFromContent,
  computeClaimStatus,
  decideReview,
  editorialFingerprint,
  gateNextStep,
  hasExpertTopic,
  heldByScoreOnly,
  parseAiReview,
  publishGate,
  runDeterministicChecks,
  type ClaimRecord,
  type ReviewDecision,
  type ReviewInput,
  type ReviewIssue,
  type Scores,
  type StoredEditorialReview,
} from "@/lib/content-studio/editorial-rules";
import { blogPostPath } from "@/lib/blog/blog-categories";
import { applyDepthCaps, type DepthApplied } from "@/lib/content-studio/depth";
import { SCORE_CRITERIA } from "@/lib/content-studio/editorial-rules";
import type { SearchIntent } from "@/lib/content-opportunities/intent";

export type ReviewResult =
  | { ok: true; decision: ReviewDecision; issues: ReviewIssue[]; scores: Scores | null; aiRan: boolean; fingerprint: string }
  | { ok: false; message: string };

export interface EditorialDeps {
  store?: DataStore;
  now?: Date;
  runAi?: (req: StudioAiRequest) => Promise<StudioAiResult>;
  fetchImpl?: typeof fetch;
  apiKey?: string | null;
}

const VISUAL_PENDING: ReviewIssue = {
  id: "VISUAL-PENDING", severity: "INFO", code: "VISUAL_PENDING", location: "Hình ảnh",
  original: "", explanation: "Kiểm tra hình ảnh chưa thực hiện. Thư viện ảnh và bước kiểm tra ảnh thuộc giai đoạn 4C.",
  correction: "Chờ giai đoạn 4C. Không suy ra kết quả kiểm tra ảnh.", source: "rules",
};

/** Mục đích tìm kiếm của bài: brief → chủ đề (Phase 3). Không có thì null, và chiều sâu dùng fallback B2B chung. */
export async function intentForPost(post: Post, store: DataStore): Promise<SearchIntent | null> {
  const review = reviewOf(post);
  if (typeof review.brief_id !== "string") return null;
  const brief = await store.getSeoBrief(review.brief_id);
  if (!brief) return null;
  const topic = await store.getSeoTopic(brief.topic_id);
  return topic?.intent ?? null;
}

/** Lỗi hiển thị khi nội dung dưới ngưỡng chiều sâu. Giải thích và gợi ý bằng tiếng Việt, không lộ tên trường nội bộ. */
function depthIssue(depth: DepthApplied): ReviewIssue {
  const criteria = depth.capped.map((k) => SCORE_CRITERIA.find((c) => c.key === k)?.label ?? k);
  const a = depth.assessment;
  const explanation = `Nội dung mới đạt ${a.present.length}/${a.minimum} tín hiệu chiều sâu cần có cho mục đích "${a.label}".`
    + (criteria.length ? ` Đã hạ điểm: ${criteria.join(", ")}.` : "");
  return {
    id: "DEPTH-SHALLOW", severity: "REVISE", code: "DEPTH_SHALLOW", location: "Toàn bài",
    original: "", explanation,
    correction: depth.hintsVi.length ? depth.hintsVi.join(" ") : "Bổ sung phân tích cho người mua.",
    source: "rules",
  };
}

function reviewOf(post: Post): Record<string, unknown> {
  return (post.ai_review ?? {}) as Record<string, unknown>;
}

/** Ghép đầu vào kiểm duyệt từ bài đã lưu, đề cương đã duyệt và danh sách trang công khai hiện tại. */
export async function buildReviewInput(post: Post, store: DataStore): Promise<{ input: ReviewInput; claims: ClaimRecord[]; fingerprint: string }> {
  const review = reviewOf(post);
  const brief = typeof review.brief_id === "string" ? await store.getSeoBrief(review.brief_id) : null;
  const payload = (brief?.payload ?? {}) as unknown as Partial<BriefContract>;
  const sources = (payload.sources ?? []).map((s) => ({ id: s.id, url: s.url, state: s.state }));
  const stored = (Array.isArray(review.claims) ? review.claims : []) as ClaimRecord[];
  // Trạng thái claim được tính lại từ nguồn hiện tại. Xác nhận của người được giữ nguyên.
  const claims: ClaimRecord[] = stored.map((c) => ({
    ...c,
    status: c.human_verified_by ? "HUMAN_VERIFIED" : computeClaimStatus({ source_id: c.source_id, scope: c.scope, type: c.type, unit: c.unit ?? null, human_verified_by: null }, sources),
  }));
  const published = await store.listPosts({ status: "published" });
  const publishedUrls = new Set(published.map((p) => `${PUBLIC_SITE_ORIGIN}${blogPostPath(p)}`));
  // Tên bài được dẫn link có thể chứa con số (ví dụ W240). Đó là tên bài, không phải số liệu bịa.
  const linkedTitles = published.filter((p) => post.content.includes(blogPostPath(p))).map((p) => p.title);
  const allowedUrls = new Set<string>([...publishedUrls, ...(payload.category_url ? [payload.category_url] : []), ...sources.map((s) => s.url)]);
  const ctaUrl = typeof review.cta_url === "string" ? review.cta_url : null;
  const base = {
    title: post.title, excerpt: post.excerpt, metaTitle: post.meta_title, metaDescription: post.meta_description,
    slug: post.slug, blocks: blocksFromContent(post.content), ctaUrl, claims,
  };
  const fingerprint = editorialFingerprint(base);
  const expert = review.expert as { fingerprint?: string } | undefined;
  const saved = (Array.isArray(brief?.meta.evidence) ? brief.meta.evidence : []) as { summary?: unknown }[];
  const summaries = saved.map((e) => e.summary).filter((x): x is string => typeof x === "string");
  const evidenceText = summaries.length > 0
    ? [...summaries, ...stored.map((c) => c.statement), payload.query ?? "", payload.h1 ?? "", ...linkedTitles].join("\n")
    : undefined;
  const input: ReviewInput = { ...base, evidenceText, allowedUrls, sources, expertApproved: expert?.fingerprint === fingerprint };
  return { input, claims, fingerprint };
}

/**
 * Kiểm duyệt biên tập: lớp 1 luôn chạy trước. Lớp 2 (AI) chỉ chạy khi lớp 1 không có lỗi chặn.
 * Không đổi trạng thái xuất bản. Kết quả lưu trong ai_review.editorial, gắn vân tay nội dung.
 */
export async function runEditorialReview(postId: string, actor: { email: string; name: string | null }, deps: EditorialDeps = {}): Promise<ReviewResult> {
  const store = deps.store ?? getStore();
  const now = deps.now ?? new Date();
  const post = await store.getPost(postId);
  if (!post) return { ok: false, message: "Không tìm thấy bản nháp." };
  if (post.origin !== "ai") return { ok: false, message: "Bước này chỉ kiểm duyệt bản nháp do AI soạn." };
  const state = String(reviewOf(post).state ?? "none");
  if (state !== "ready") return { ok: false, message: "Bản nháp chưa có nội dung để kiểm tra. Hoàn tất việc viết trước." };

  const { input, claims, fingerprint } = await buildReviewInput(post, store);
  const rules = runDeterministicChecks(input);
  const hasRuleBlock = rules.some((i) => i.severity === "BLOCK");
  let issues: ReviewIssue[] = [...rules, VISUAL_PENDING];
  let scores: Scores | null = null;
  let aiRan = false;
  let claimNotes: string[] = [];
  let scoresRaw: Scores | null = null;
  let depth: DepthApplied | null = null;

  if (!hasRuleBlock) {
    const aiInput = JSON.stringify({
      today: now.toISOString().slice(0, 10),
      title: input.title,
      excerpt: input.excerpt,
      sections: input.blocks.map((b) => ({ kind: b.kind, location: b.location, text: b.text })),
      links: [...new Set([...post.content.matchAll(/href=\\*"([^"\\]+)/g)].map((m) => m[1]))],
      claims: claims.map((c) => ({ statement: c.statement, scope: c.scope, status: c.status })),
    });
    const ai = await (deps.runAi ?? ((req) => runStudioAi(req, { store, fetchImpl: deps.fetchImpl, apiKey: deps.apiKey })))({
      feature: "review",
      instructions: REVIEWER_INSTRUCTIONS,
      input: aiInput,
      schemaName: "editorial_review",
      schema: AI_REVIEW_SCHEMA,
      maxOutputTokens: 8000,
      timeoutMs: 120_000,
      model: configuredModel((await store.getStudioSettings())?.ai_model).id,
      postId,
      actorName: actor.name,
    });
    if (!ai.ok) return { ok: false, message: ai.message };
    const parsed = parseAiReview(ai.text);
    if (!parsed.ok) return { ok: false, message: `Kết quả kiểm duyệt không đạt kiểm tra nội bộ: ${parsed.reason}` };
    // Điểm AI là đầu vào. Chiều sâu theo mục đích hạ điểm trước khi quyết định; điểm AI gốc vẫn được lưu để đối chiếu.
    scoresRaw = parsed.value.scores;
    depth = applyDepthCaps(scoresRaw, input.blocks.map((b) => b.text).join(" "), await intentForPost(post, store));
    scores = depth.scores;
    if (depth.assessment.shallow) issues = [...issues, depthIssue(depth)];
    issues = [...issues, ...parsed.value.issues];
    claimNotes = parsed.value.claimNotes;
    aiRan = true;
  }

  const decision = decideReview(issues, scores);
  await persistReview(post, store, {
    decision, fingerprint, scores, scoresRaw, depth, issues, claimNotes, claims, now, aiRan,
    expertApproved: input.expertApproved,
    expert: reviewOf(post).expert as { by?: string; at?: string; fingerprint?: string } | undefined,
  });
  await store.addAuditLog({
    actor_email: actor.email, entity: "post", entity_id: postId, action: "content_studio.editorial_reviewed",
    before: null, after: { decision, ai_ran: aiRan, blocks: issues.filter((i) => i.severity === "BLOCK").length, fingerprint },
  }).catch(() => undefined);
  return { ok: true, decision, issues, scores, aiRan, fingerprint };
}

async function persistReview(
  post: Post,
  store: DataStore,
  args: { decision: ReviewDecision; fingerprint: string; scores: Scores | null; scoresRaw: Scores | null; depth: DepthApplied | null; issues: ReviewIssue[]; claimNotes: string[]; claims: ClaimRecord[]; now: Date; aiRan: boolean; expertApproved: boolean; expert?: { by?: string; at?: string; fingerprint?: string } },
) {
  const review = reviewOf(post);
  const editorial = {
    decision: args.decision,
    fingerprint: args.fingerprint,
    scores: args.scores,
    scores_raw: args.scoresRaw,
    depth: args.depth
      ? {
        profile: args.depth.assessment.profile,
        label: args.depth.assessment.label,
        shallow: args.depth.assessment.shallow,
        present: args.depth.assessment.present.length,
        minimum: args.depth.assessment.minimum,
        capped: args.depth.capped,
      }
      : null,
    issues: args.issues,
    claim_notes: args.claimNotes,
    ai_ran: args.aiRan,
    reviewed_at: args.now.toISOString(),
    reviewer_policy: EDITORIAL_POLICY_VERSION,
    reviewer_prompt: REVIEWER_PROMPT_VERSION,
    expert_fingerprint: args.expertApproved ? args.fingerprint : null,
  };
  await store.updatePost(post.id, { ai_review: { ...review, claims: args.claims, editorial } });
}

/**
 * Chuyển quyết định khi người chuyên gia xác nhận nhóm pháp lý/thuế/an toàn thực phẩm.
 * Dùng lại điểm AI đã lưu cho đúng vân tay; không gọi AI thêm.
 */
export async function recordExpertApproval(postId: string, actor: { email: string; name: string | null }, deps: EditorialDeps = {}): Promise<ReviewResult> {
  const store = deps.store ?? getStore();
  const now = deps.now ?? new Date();
  const post = await store.getPost(postId);
  if (!post) return { ok: false, message: "Không tìm thấy bản nháp." };
  const review = reviewOf(post);
  const stored = (review.editorial ?? null) as (StoredEditorialReview & { issues?: ReviewIssue[]; claim_notes?: string[] }) | null;
  if (!stored) return { ok: false, message: "Chưa có kết quả kiểm duyệt. Chạy kiểm tra trước." };
  const { input, claims, fingerprint } = await buildReviewInput(post, store);
  if (stored.fingerprint !== fingerprint) return { ok: false, message: "Nội dung đã đổi sau lần kiểm tra. Kiểm tra lại trước khi xác nhận." };
  const expertNow = { by: actor.email, at: now.toISOString(), fingerprint };
  const merged = { ...input, expertApproved: true };
  const rules = runDeterministicChecks(merged);
  // Giữ lỗi do AI và lỗi chiều sâu: nếu bỏ, xác nhận chuyên gia có thể đổi quyết định sai.
  const aiIssues = (stored.issues ?? []).filter((i) => i.source === "ai" || i.code === "DEPTH_SHALLOW");
  const issues = [...rules, ...aiIssues, VISUAL_PENDING];
  const decision = decideReview(issues, stored.scores ?? null);
  await store.updatePost(post.id, {
    ai_review: {
      ...review,
      claims,
      expert: expertNow,
      editorial: { ...stored, decision, issues, expert_fingerprint: fingerprint, reviewed_at: now.toISOString() },
    },
  });
  await store.addAuditLog({
    actor_email: actor.email, entity: "post", entity_id: postId, action: "content_studio.expert_recorded",
    before: null, after: { decision, fingerprint, expert_required: hasExpertTopic(issues) },
  }).catch(() => undefined);
  return { ok: true, decision, issues, scores: stored.scores ?? null, aiRan: false, fingerprint };
}

/** Người có quyền ghi nhận đã duyệt biên tập cho đúng vân tay. Không đăng bài. */
export async function recordHumanApproval(postId: string, actor: { email: string; name: string | null }, deps: EditorialDeps = {}): Promise<{ ok: true } | { ok: false; message: string }> {
  const store = deps.store ?? getStore();
  const now = deps.now ?? new Date();
  const post = await store.getPost(postId);
  if (!post) return { ok: false, message: "Không tìm thấy bản nháp." };
  if (post.origin !== "ai") return { ok: false, message: "Bước này chỉ áp dụng cho bản nháp do AI soạn." };
  const review = reviewOf(post);
  const stored = (review.editorial ?? null) as StoredEditorialReview | null;
  const { fingerprint, claims } = await buildReviewInput(post, store);
  const issues = (stored as unknown as { issues?: ReviewIssue[] })?.issues ?? [];
  const block = publishGate({
    origin: post.origin, fingerprint, review: stored, approval: null,
    hasExpertBlocker: hasExpertTopic(issues), scoreOnly: heldByScoreOnly(issues),
  });
  // Cho phép ghi nhận duyệt khi chỉ còn thiếu bước "người duyệt" (không tính lỗi khác).
  if (block && gateNextStep(block) !== "approve") return { ok: false, message: block };
  await store.updatePost(post.id, {
    ai_review: { ...review, claims, human_approval: { by: actor.email, name: actor.name, at: now.toISOString(), fingerprint } },
  });
  await store.addAuditLog({
    actor_email: actor.email, entity: "post", entity_id: postId, action: "content_studio.editorial_approved",
    before: null, after: { fingerprint, status: "draft", ai_decision: stored?.decision ?? null },
  }).catch(() => undefined);
  return { ok: true };
}

/**
 * Xác nhận thủ công một claim của người có thẩm quyền. AI không gọi hàm này.
 * Thay đổi claim làm đổi vân tay, nên duyệt biên tập cũ không còn hiệu lực.
 */
export async function recordClaimVerification(postId: string, claimIndex: number, actor: { email: string; name: string | null }, deps: EditorialDeps = {}): Promise<{ ok: true } | { ok: false; message: string }> {
  const store = deps.store ?? getStore();
  const post = await store.getPost(postId);
  if (!post) return { ok: false, message: "Không tìm thấy bản nháp." };
  const review = reviewOf(post);
  const claims = ((Array.isArray(review.claims) ? review.claims : []) as ClaimRecord[]).map((c) => ({ ...c }));
  const target = claims[claimIndex];
  if (!target) return { ok: false, message: "Không tìm thấy khẳng định." };
  target.human_verified_by = actor.email;
  target.human_verified_at = (deps.now ?? new Date()).toISOString();
  target.status = "HUMAN_VERIFIED";
  await store.updatePost(post.id, { ai_review: { ...review, claims } });
  await store.addAuditLog({
    actor_email: actor.email, entity: "post", entity_id: postId, action: "content_studio.claim_verified",
    before: null, after: { claim_index: claimIndex },
  }).catch(() => undefined);
  return { ok: true };
}

/**
 * Cổng đăng bài dùng ở máy chủ: đối chiếu với nội dung SẼ được lưu (không tin dữ liệu từ form).
 * `merged` là bài sau khi áp dụng thay đổi. Bài thủ công không bị ảnh hưởng.
 */
export async function publishGateForSave(current: Post, merged: Post): Promise<string | null> {
  if (current.origin !== "ai") return null;
  const review = reviewOf(current);
  const claims = (Array.isArray(review.claims) ? review.claims : []) as ClaimRecord[];
  const stored = (review.editorial ?? null) as (StoredEditorialReview & { issues?: ReviewIssue[] }) | null;
  const approval = (review.human_approval ?? null) as { fingerprint: string; by: string; at: string } | null;
  const fingerprint = editorialFingerprint({
    title: merged.title, excerpt: merged.excerpt, metaTitle: merged.meta_title, metaDescription: merged.meta_description,
    slug: merged.slug, blocks: blocksFromContent(merged.content), ctaUrl: typeof review.cta_url === "string" ? review.cta_url : null, claims,
  });
  return publishGate({
    origin: current.origin, fingerprint, review: stored, approval,
    hasExpertBlocker: hasExpertTopic(stored?.issues ?? []), scoreOnly: heldByScoreOnly(stored?.issues ?? []),
  });
}
