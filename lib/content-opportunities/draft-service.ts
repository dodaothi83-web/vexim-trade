import "server-only";
import { runStudioAi, type StudioAiRequest, type StudioAiResult } from "@/lib/ai/studio-openai";
import { ensureUniqueSlug, slugify } from "@/lib/blog/post-payload";
import { getStore } from "@/lib/db";
import { isDuplicateOperationError, type DataStore } from "@/lib/db/types";
import type { Post, PostInput } from "@/lib/types";
import { loadKnowledgeBase, type KnowledgeSnapshot } from "@/lib/seo-kb/kb-loader";
import { briefFingerprint, type BriefContract } from "@/lib/content-opportunities/brief-rules";
import { keyOverlap, keywordKey, PUBLIC_SITE_ORIGIN } from "@/lib/content-opportunities/normalize";
import { categoryName, knowledgeGateFor, loadOpportunityContext, resolveBriefKnowledge } from "@/lib/content-opportunities/service";
import { blogPostPath, DEFAULT_BLOG_CATEGORY } from "@/lib/blog/blog-categories";
import {
  DRAFT_SCHEMA,
  WRITER_INSTRUCTIONS,
  WRITER_PROMPT_HASH,
  WRITER_PROMPT_VERSION,
  draftContentJson,
  draftEligibility,
  parseDraftOutput,
  publishBlockers,
  type DraftOutput,
  type FollowUpLink,
} from "@/lib/content-opportunities/draft-rules";
import { nextArticleFor } from "@/lib/content-opportunities/roadmap";
import { addProductPhotos, type ImageDeps } from "@/lib/content-studio/article-image-service";
import { WRITING_MODEL } from "@/lib/content-studio/models";
import { blocksFromContent, postFingerprintFromStored, type ClaimRecord, type ReviewIssue } from "@/lib/content-studio/editorial-rules";

/**
 * Viết bản nháp AI từ đề cương đã duyệt (Phase 4A, mở rộng 4B).
 *
 * Mô hình thao tác: MỘT hàng bài cho mỗi (đề cương, revision, vân tay, phiên bản prompt), giữ trong `ai_operation_key`.
 * - generate: tạo hàng chờ (chống trùng bằng chỉ mục duy nhất) rồi viết.
 * - retry: chỉ khi lần trước lỗi. Không tạo hàng mới, không tạo tác vụ trùng.
 * - regenerate: viết lại có chủ đích, chỉ khi đang có bản sẵn. Giới hạn số lần.
 * Trạng thái AI nằm trong `ai_review.state`: generating | ready | failed. Chiếm trạng thái có điều kiện (CAS).
 *
 * Không giữ giao dịch mở khi chờ OpenAI: chỉ chiếm trạng thái, gọi AI, rồi ghi kết quả.
 * Nếu người đã sửa bản nháp trong lúc AI chạy, kết quả được lưu thành đề xuất riêng, không ghi đè.
 * UPDATE: bản nháp là đề xuất riêng; bài đang công khai không bị sửa.
 */

export type DraftResult =
  | { ok: true; postId: string; reused: boolean; mode: DraftMode; proposal: boolean }
  | { ok: false; message: string };

export type DraftMode = "generate" | "retry" | "regenerate";

export const MAX_DRAFT_ATTEMPTS = 3;

export interface DraftDeps {
  store?: DataStore;
  kb?: KnowledgeSnapshot;
  now?: Date;
  /** Thay thế lời gọi AI trong test. Mặc định là runStudioAi (ngân sách, dừng khẩn cấp, quyết toán có sẵn). */
  runAi?: (req: StudioAiRequest) => Promise<StudioAiResult>;
  fetchImpl?: typeof fetch;
  apiKey?: string | null;
  /** Thay kho ảnh trong test. */
  images?: Pick<ImageDeps, "readObject" | "writeObject">;
}

/** Trang CRM chạy tối đa 300 giây. Quá mốc này thì để người dùng bấm chọn ảnh sau. */
const PHOTO_START_LIMIT_MS = 200_000;

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function fail(message: string): DraftResult {
  return { ok: false, message };
}

export function draftOperationKey(briefId: string, revision: number, fingerprint: string | null): string {
  return `draft:${briefId}:${revision}:${fingerprint ?? "none"}:${WRITER_PROMPT_VERSION}`;
}

type AiState = "generating" | "ready" | "failed";

function aiState(post: Post): string {
  return String((post.ai_review ?? {}).state ?? "none");
}

function reviewOf(post: Post): Record<string, unknown> {
  return (post.ai_review ?? {}) as Record<string, unknown>;
}

/**
 * Vân tay nội dung đã lưu, dùng để biết người đã sửa hay chưa.
 * Không tính khẳng định: bước kiểm tra tự cập nhật trạng thái khẳng định, đó không phải là người sửa bài.
 */
export function fingerprintOfPost(post: Post): string {
  const r = reviewOf(post);
  return postFingerprintFromStored(post, [], typeof r.cta_url === "string" ? r.cta_url : null);
}

function contentFields(out: DraftOutput, followUps: FollowUpLink[]) {
  return {
    title: out.title,
    excerpt: out.excerpt,
    content: draftContentJson(out, followUps),
    meta_title: out.meta_title,
    meta_description: out.meta_description,
  };
}

interface WriterEvidence { id: string; where: string; accessed: string; says: string }

/** Nội dung bằng chứng đã lưu cùng đề cương. Đây là dữ kiện duy nhất bài viết được dùng. */
function evidenceOf(meta: Record<string, unknown>): WriterEvidence[] {
  const list = Array.isArray(meta.evidence) ? meta.evidence : [];
  return (list as { id?: unknown; locator?: unknown; accessed?: unknown; state?: unknown; summary?: unknown }[])
    .filter((e) => typeof e.id === "string" && typeof e.summary === "string" && e.state === "checked")
    .map((e) => ({ id: String(e.id), where: String(e.locator ?? ""), accessed: String(e.accessed ?? ""), says: String(e.summary) }));
}

const MAX_LINK_OPTIONS = 12;

/** Trang được phép dẫn link: danh mục, bài đã đăng cùng ngành và nguồn ngoài trong đề cương. */
async function linkOptionsFor(store: DataStore, categoryId: string | null, payload: BriefContract, followUps: FollowUpLink[], now: Date): Promise<{ url: string; title: string }[]> {
  const path = (url: string) => (url.startsWith(`${PUBLIC_SITE_ORIGIN}/`) ? url.slice(PUBLIC_SITE_ORIGIN.length) : url);
  const posts = (await store.listPosts({ status: "published" }))
    .filter((p) => p.category === DEFAULT_BLOG_CATEGORY && (!p.published_at || new Date(p.published_at) <= now))
    .map((p) => ({ post: p, related: categoryId !== null && (p.related_categories ?? []).includes(categoryId), shared: keyOverlap(keywordKey(p.title), keywordKey(payload.query)) }))
    .filter((x) => x.related || x.shared >= 0.15)
    .sort((a, b) => b.shared - a.shared)
    .slice(0, 6)
    .map((x) => ({ url: blogPostPath(x.post), title: x.post.title }));
  const all = [
    { url: path(payload.category_url), title: "Category page: compare suppliers and listings" },
    ...followUps.slice(1).map((f) => ({ url: f.url, title: `Next article to read: ${f.label}` })),
    ...posts,
    ...payload.sources.filter((s) => s.state === "checked").map((s) => ({ url: path(s.url), title: s.locator })),
  ];
  const seen = new Set<string>();
  return all.filter((l) => !seen.has(l.url) && seen.add(l.url)).slice(0, MAX_LINK_OPTIONS);
}

/** Viết lại: gửi bản hiện tại kèm lỗi của lần kiểm tra gần nhất để sửa đúng chỗ. */
function revisionInput(post: Post, note: string): { previous_draft: { kind: string; text: string }[]; revision_notes: string[] } | null {
  const editorial = reviewOf(post).editorial as { issues?: ReviewIssue[] } | undefined;
  const notes = (editorial?.issues ?? []).filter((i) => i.severity !== "INFO").slice(0, 20)
    .map((i) => [i.code, i.original && `Text: "${i.original}"`, i.explanation, i.correction].filter(Boolean).join(" | "));
  if (note) notes.unshift(`EDITOR_REQUEST | ${note}`);
  if (notes.length === 0) return null;
  return { previous_draft: blocksFromContent(post.content).map((b) => ({ kind: b.kind, text: b.text })), revision_notes: notes };
}

export async function createAiDraftFromBrief(
  briefId: string,
  actor: { email: string; name: string | null },
  deps: DraftDeps & { mode?: DraftMode; /** Góp ý thêm của người duyệt khi viết lại. */ note?: string } = {},
): Promise<DraftResult> {
  const store = deps.store ?? getStore();
  const now = deps.now ?? new Date();
  const startedAt = Date.now();
  const mode: DraftMode = deps.mode ?? "generate";
  const brief = await store.getSeoBrief(briefId);
  if (!brief) return fail("Không tìm thấy đề cương.");
  // AI Writer chỉ nhận đề cương còn khớp tri thức đã dùng (kiểm lại tại thời điểm viết).
  const gate = await knowledgeGateFor(store, brief, now, "writer");
  if (gate) return fail(gate);
  const kb = deps.kb ?? loadKnowledgeBase();
  if (!kb.version) return fail("Bộ kiến thức chưa sẵn sàng. Không viết bản nháp.");
  const payload = brief.payload as unknown as BriefContract;
  const currentFingerprint = briefFingerprint(payload, kb.version);

  const block = draftEligibility({
    status: brief.status,
    research_decision: brief.research_decision,
    existing_url: brief.existing_url,
    blockers: brief.blockers,
    revision: brief.revision,
    approved_revision: brief.approved_revision,
    fingerprint: brief.fingerprint,
    approved_fingerprint: brief.approved_fingerprint,
    approved_kb_version: brief.approved_kb_version,
    currentFingerprint,
    currentKbVersion: kb.version,
  });
  if (block) return fail(block);

  // UPDATE: chỉ nhận trang đang công khai; trang đó không bị sửa.
  let target: Post | null = null;
  if (brief.research_decision === "UPDATE") {
    const published = await store.listPosts({ status: "published" });
    target = published.find((p) => `${PUBLIC_SITE_ORIGIN}${blogPostPath(p)}` === brief.existing_url) ?? null;
    if (!target) return fail("Trang cần cập nhật không còn công khai. Kiểm tra lại đề cương.");
  }

  const key = draftOperationKey(brief.id, brief.revision, brief.fingerprint);
  const all = await store.listPosts();
  // Thử lại hoặc viết lại: bài viết bằng phiên bản prompt cũ vẫn là bài đó, không mất dấu khi prompt đổi.
  const existing = all.find((p) => p.ai_operation_key === key)
    ?? (mode === "generate" ? null : all.filter((p) => p.ai_operation_key?.startsWith(key.slice(0, -WRITER_PROMPT_VERSION.length))).sort((a, b) => b.created_at.localeCompare(a.created_at))[0])
    ?? null;
  const sources = payload.sources.map((s) => ({ id: s.id, url: s.url, state: s.state }));
  // Claim do AI soạn luôn lưu ở trạng thái unverified (quy định 4A). Trạng thái kiểm chứng được tính lại khi kiểm duyệt, không do AI đặt.
  const claimRecords: ClaimRecord[] = payload.claims.map((c) => ({
    statement: c.statement, source_id: c.source_id, scope: c.scope, status: "UNVERIFIED",
  }));

  let postId: string;
  let claimedPost: Post;
  if (!existing) {
    if (mode !== "generate") return fail("Chưa có bản nháp để thử lại hoặc viết lại. Dùng Viết bản nháp trước.");
    // Nhịp viết theo mục tiêu tuần trong Cài đặt nội dung.
    const aiDrafts = all.filter((p) => p.origin === "ai");
    const weeklyTarget = (await store.getStudioSettings())?.weekly_post_target ?? 3;
    const recent = aiDrafts.filter((p) => now.getTime() - new Date(p.created_at).getTime() < WEEK_MS).length;
    if (recent >= weeklyTarget) return fail(`Đã đủ ${weeklyTarget} bản nháp AI trong tuần này. Tăng mục tiêu tuần trong Cài đặt nội dung nếu cần thêm.`);

    const slug = await ensureUniqueSlug(store, slugify(payload.h1));
    const topic = await store.getSeoTopic(brief.topic_id);
    const placeholderReview = {
      state: "generating", brief_id: brief.id, topic_id: brief.topic_id, revision: brief.revision, fingerprint: brief.fingerprint,
      kb_version: brief.approved_kb_version, prompt_version: WRITER_PROMPT_VERSION, prompt_hash: WRITER_PROMPT_HASH,
      model: WRITING_MODEL, mode: "generate", attempts: 1, cta_url: payload.cta.url, claims: claimRecords,
      kind: brief.research_decision === "UPDATE" ? "update_proposal" : "new_article",
      target_post_id: target?.id ?? null, target_slug: target?.slug ?? null,
      target_fingerprint: target ? fingerprintOfPost(target) : null,
      generated_fingerprint: null as string | null, pending_proposal: null,
    };
    // Vân tay lúc tạo hàng chờ là mốc để phát hiện người sửa trong lúc AI chạy.
    const placeholder: PostInput = {
      title: payload.h1.slice(0, 120), slug, excerpt: null, content: "[]",
      category: DEFAULT_BLOG_CATEGORY, related_categories: topic?.category_id ? [topic.category_id] : [],
      featured_image: null, featured_image_alt: null, meta_title: null, meta_description: null,
      focus_keyword: topic?.query ?? null, author_name: null, reviewer_name: null,
      status: "draft", published_at: null, origin: "ai",
      created_by: actor.name ?? actor.email, updated_by: actor.name ?? actor.email, published_by: null,
      ai_operation_key: key,
      ai_review: { ...placeholderReview, generated_fingerprint: null },
    };
    placeholder.ai_review = { ...placeholderReview, generated_fingerprint: fingerprintOfPost({ ...placeholder, id: "", created_at: "", updated_at: "" } as Post) };
    try {
      claimedPost = await store.createPost(placeholder);
    } catch (error) {
      if (isDuplicateOperationError(error)) return fail("Đang có tác vụ viết cho đề cương này. Chờ hoàn tất rồi tải lại trang.");
      throw error;
    }
    postId = claimedPost.id;
  } else {
    postId = existing.id;
    const state = aiState(existing);
    if (mode === "generate") {
      if (state === "ready") return { ok: true, postId, reused: true, mode, proposal: false };
      if (state === "generating") return fail("Đang viết bản nháp cho đề cương này. Chờ hoàn tất rồi tải lại trang.");
      return fail("Lần viết trước chưa thành công. Dùng Thử lại để tiếp tục, không tạo thêm bản nháp.");
    }
    const r = reviewOf(existing);
    const attempts = Number(r.attempts ?? 1);
    if (attempts >= MAX_DRAFT_ATTEMPTS) return fail(`Đã đủ ${MAX_DRAFT_ATTEMPTS} lần viết cho đề cương này. Liên hệ người phụ trách.`);
    const from = mode === "retry" ? ["failed"] : ["ready"];
    const claimed = await store.claimPostForAi(existing.id, from, { state: "generating", mode, attempts: attempts + 1, last_error: null });
    if (!claimed) return fail(mode === "retry" ? "Trạng thái bản nháp đã đổi. Tải lại trang rồi thử lại." : "Chỉ viết lại được bản nháp đã sẵn sàng, và không có tác vụ khác đang chạy.");
    claimedPost = claimed;
  }

  // Gọi AI chỉ với đề cương đã duyệt và chỉ dẫn viết. Không đưa dữ liệu người mua, RFQ hay ghi chú nội bộ.
  const topic = await store.getSeoTopic(brief.topic_id);
  const evidence = evidenceOf(brief.meta);
  const ctx = await loadOpportunityContext(store);
  const next = topic ? nextArticleFor(ctx, topic, now) : null;
  const followUps: FollowUpLink[] = [
    { url: payload.category_url.replace(PUBLIC_SITE_ORIGIN, ""), label: categoryName(ctx.categories.find((c) => c.id === topic?.category_id)) || payload.query, lead: "Compare suppliers and current listings:" },
    ...(next ? [{ url: next.path, label: next.title, lead: "Read next:" }] : []),
  ];
  const linkOptions = await linkOptionsFor(store, topic?.category_id ?? null, payload, followUps, now);
  const knowledge = topic?.category_id
    ? (await resolveBriefKnowledge(store, ctx, topic.category_id, topic.intent, now)).text
    : "";
  const previous = mode === "regenerate" ? revisionInput(claimedPost, (deps.note ?? "").replace(/\s+/g, " ").trim().slice(0, 1000)) : null;
  const input = JSON.stringify({
    today: now.toISOString().slice(0, 10),
    main_query: topic?.query ?? payload.query,
    buyer_question: topic?.buyer_question ?? payload.decision,
    h1: payload.h1,
    buyer: payload.buyer,
    buyer_decision: payload.decision,
    related_queries: payload.related_queries,
    outline: payload.outline,
    claims: payload.claims.map((c) => ({ statement: c.statement, source_id: c.source_id, scope: c.scope })),
    sources: payload.sources.map((s) => ({ id: s.id, url: s.url, locator: s.locator, accessed: s.accessed, state: s.state })),
    evidence,
    industry_notes: knowledge,
    link_options: linkOptions,
    cta: payload.cta,
    ...(previous ?? {}),
  });
  const ai = await (deps.runAi ?? ((req) => runStudioAi(req, { store, fetchImpl: deps.fetchImpl, apiKey: deps.apiKey })))({
    feature: "writing",
    instructions: WRITER_INSTRUCTIONS,
    input,
    schemaName: "seo_draft",
    schema: DRAFT_SCHEMA,
    maxOutputTokens: 20_000,
    timeoutMs: 180_000,
    postId,
    actorName: actor.name,
    model: WRITING_MODEL,
  });

  const markFailed = async (message: string): Promise<DraftResult> => {
    const latest = (await store.getPost(postId)) ?? claimedPost;
    await store.updatePost(postId, { ai_review: { ...reviewOf(latest), state: "failed", last_error: message, failed_at: now.toISOString() } });
    return fail(message);
  };

  if (!ai.ok) return markFailed(ai.message);
  const parsed = parseDraftOutput(ai.text, [...payload.sources.map((s) => s.id), ...evidence.map((e) => e.id)], linkOptions.map((l) => l.url));
  if (!parsed.ok) return markFailed(`Bản nháp AI không đạt kiểm tra nội bộ: ${parsed.reason}`);
  const out = parsed.value;
  const blockers = publishBlockers(payload.claims, payload.sources);

  const latest = (await store.getPost(postId)) ?? claimedPost;
  const base = reviewOf(latest);
  const reviewPatch = {
    state: "ready",
    last_error: null,
    generated_at: now.toISOString(),
    usage_id: ai.usageId,
    cost_usd: ai.costUsd,
    source_ids: out.source_ids,
    claims: claimRecords,
    cta_url: payload.cta.url,
    blockers,
    publish_blocked: blockers.length > 0,
    requires_human_review: true,
    // Bài mới không còn ảnh cũ trong thân bài; ảnh bìa vẫn giữ.
    model: WRITING_MODEL,
    images: (Array.isArray(base.images) ? (base.images as { role?: string }[]) : []).filter((i) => i.role === "cover"),
  };
  const generatedFields = contentFields(out, followUps);

  // Người đã sửa bản nháp sau lần viết trước (hoặc trong lúc AI chạy): lưu đề xuất riêng, không ghi đè.
  const humanEdited = fingerprintOfPost(latest) !== base.generated_fingerprint;
  if (humanEdited) {
    const proposal = { ...generatedFields, generated_at: now.toISOString(), fingerprint: null as string | null };
    const candidate = { ...latest, ...generatedFields };
    proposal.fingerprint = fingerprintOfPost({ ...candidate, ai_review: { ...base, claims: claimRecords, cta_url: payload.cta.url } } as Post);
    await store.updatePost(postId, { ai_review: { ...base, ...reviewPatch, pending_proposal: proposal } });
  } else {
    const newFp = fingerprintOfPost({ ...latest, ...generatedFields, ai_review: { ...base, claims: claimRecords, cta_url: payload.cta.url } } as Post);
    await store.updatePost(postId, {
      ...generatedFields,
      ai_review: { ...base, ...reviewPatch, generated_fingerprint: newFp, pending_proposal: null },
    });
  }

  await store.addAuditLog({
    actor_email: actor.email, entity: "post", entity_id: postId, action: "content_studio.draft_generated",
    before: null, after: { mode, origin: "ai", status: "draft", proposal: humanEdited, brief_id: brief.id, revision: brief.revision },
  }).catch(() => undefined);

  // Chọn ảnh là bước phụ: lỗi ở đây không làm hỏng bài vừa viết.
  if (!humanEdited && Date.now() - startedAt < PHOTO_START_LIMIT_MS) {
    await addProductPhotos(postId, actor, {
      store, now, ...deps.images,
      runAi: deps.runAi ?? ((req) => runStudioAi(req, { store, fetchImpl: deps.fetchImpl, apiKey: deps.apiKey })),
    }).catch(() => console.error("[content-studio] không chọn được ảnh cho bản nháp"));
  }

  return { ok: true, postId, reused: false, mode, proposal: humanEdited };
}

export type { DraftOutput };
