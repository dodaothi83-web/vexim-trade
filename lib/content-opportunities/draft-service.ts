import "server-only";
import { configuredModel, runStudioAi, type StudioAiRequest, type StudioAiResult } from "@/lib/ai/studio-openai";
import { ensureUniqueSlug, slugify } from "@/lib/blog/post-payload";
import { getStore } from "@/lib/db";
import type { DataStore } from "@/lib/db/types";
import type { Post, PostInput } from "@/lib/types";
import { loadKnowledgeBase, type KnowledgeSnapshot } from "@/lib/seo-kb/kb-loader";
import { briefFingerprint, type BriefContract } from "@/lib/content-opportunities/brief-rules";
import {
  DRAFT_SCHEMA,
  WRITER_INSTRUCTIONS,
  WRITER_PROMPT_HASH,
  WRITER_PROMPT_VERSION,
  draftContentJson,
  draftEligibility,
  parseDraftOutput,
  publishBlockers,
  vietnamDay,
} from "@/lib/content-opportunities/draft-rules";

export type DraftResult =
  | { ok: true; postId: string; reused: boolean }
  | { ok: false; message: string };

export interface DraftDeps {
  store?: DataStore;
  kb?: KnowledgeSnapshot;
  now?: Date;
  /** Thay thế lời gọi AI trong test. Mặc định là runStudioAi (đã có ngân sách, timeout, quyết toán). */
  runAi?: (req: StudioAiRequest) => Promise<StudioAiResult>;
  fetchImpl?: typeof fetch;
  apiKey?: string | null;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function fail(message: string): DraftResult {
  return { ok: false, message };
}

/**
 * Tạo bản nháp AI (origin=ai, status=draft) từ đề cương READY đã duyệt đúng revision.
 * Không gọi đường lưu bài công khai: không làm mới trang, không IndexNow, không email, không xuất bản.
 * Gọi lại với cùng đề cương/revision/vân tay/phiên bản thì trả về bản nháp đã có, không gọi AI lần nữa.
 */
export async function createAiDraftFromBrief(
  briefId: string,
  actor: { email: string; name: string | null },
  deps: DraftDeps = {},
): Promise<DraftResult> {
  const store = deps.store ?? getStore();
  const now = deps.now ?? new Date();
  const brief = await store.getSeoBrief(briefId);
  if (!brief) return fail("Không tìm thấy đề cương.");
  const kb = deps.kb ?? loadKnowledgeBase();
  const payload = brief.payload as unknown as BriefContract;
  if (!kb.version) return fail("Bộ kiến thức chưa sẵn sàng. Không viết bản nháp.");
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

  const posts = await store.listPosts();
  const sameOperation = (p: Post) => {
    const r = (p.ai_review ?? {}) as Record<string, unknown>;
    return p.origin === "ai" && r.brief_id === brief.id && r.revision === brief.revision
      && r.fingerprint === brief.fingerprint && r.prompt_version === WRITER_PROMPT_VERSION;
  };
  const existing = posts.find(sameOperation);
  if (existing) return { ok: true, postId: existing.id, reused: true };

  // Giới hạn theo ngày (một bản mỗi ngày Việt Nam) và theo tuần (weekly_post_target).
  const settings = await store.getStudioSettings();
  const weeklyTarget = settings?.weekly_post_target ?? 3;
  const today = vietnamDay(now);
  const aiDrafts = posts.filter((p) => p.origin === "ai");
  if (aiDrafts.some((p) => vietnamDay(new Date(p.created_at)) === today)) {
    return fail("Hôm nay đã có bản nháp AI. Mỗi ngày chỉ tạo một bản nháp.");
  }
  const recent = aiDrafts.filter((p) => now.getTime() - new Date(p.created_at).getTime() < WEEK_MS).length;
  if (recent >= weeklyTarget) return fail(`Đã đủ ${weeklyTarget} bản nháp AI trong tuần này.`);

  const topic = await store.getSeoTopic(brief.topic_id);
  const model = configuredModel(settings?.ai_model);
  const input = JSON.stringify({
    h1: payload.h1,
    buyer: payload.buyer,
    buyer_decision: payload.decision,
    related_queries: payload.related_queries,
    outline: payload.outline,
    claims: payload.claims.map((c) => ({ statement: c.statement, source_id: c.source_id, scope: c.scope })),
    sources: payload.sources.map((s) => ({ id: s.id, url: s.url, locator: s.locator, accessed: s.accessed, state: s.state })),
    cta: payload.cta,
  });

  const ai = await (deps.runAi ?? ((req) => runStudioAi(req, { store, fetchImpl: deps.fetchImpl, apiKey: deps.apiKey })))({
    feature: "writing",
    instructions: WRITER_INSTRUCTIONS,
    input,
    schemaName: "seo_draft",
    schema: DRAFT_SCHEMA,
    maxOutputTokens: 6000,
    postId: null,
    actorName: actor.name,
    model: model.id,
  });
  if (!ai.ok) return fail(ai.message);

  const parsed = parseDraftOutput(ai.text, payload.sources.map((s) => s.id));
  if (!parsed.ok) return fail(`Bản nháp AI không đạt kiểm tra nội bộ: ${parsed.reason}`);
  const out = parsed.value;

  const blockers = publishBlockers(payload.claims, payload.sources);
  const slug = await ensureUniqueSlug(store, slugify(out.title));
  const input_: PostInput = {
    title: out.title,
    slug,
    excerpt: out.excerpt,
    content: draftContentJson(out),
    category: topic?.category_id ?? "",
    featured_image: null,
    featured_image_alt: null,
    meta_title: out.meta_title,
    meta_description: out.meta_description,
    focus_keyword: topic?.query ?? null,
    author_name: null,
    reviewer_name: null,
    related_categories: topic?.category_id ? [topic.category_id] : [],
    status: "draft",
    published_at: null,
    origin: "ai",
    created_by: actor.name ?? actor.email,
    updated_by: actor.name ?? actor.email,
    published_by: null,
    ai_review: {
      brief_id: brief.id,
      topic_id: brief.topic_id,
      revision: brief.revision,
      fingerprint: brief.fingerprint,
      kb_version: brief.approved_kb_version,
      prompt_version: WRITER_PROMPT_VERSION,
      prompt_hash: WRITER_PROMPT_HASH,
      model: model.id,
      usage_id: ai.usageId,
      cost_usd: ai.costUsd,
      generated_at: now.toISOString(),
      source_ids: out.source_ids,
      // Claim do AI soạn chưa được xác nhận; trạng thái chỉ đổi qua kiểm tra của người.
      claims: payload.claims.map((c) => ({ statement: c.statement, source_id: c.source_id, status: "unverified" })),
      blockers,
      publish_blocked: blockers.length > 0,
      requires_human_review: true,
    },
  };

  const post = await store.createPost(input_);
  await store.createPostRevision({
    post_id: post.id, created_by: actor.name ?? actor.email, reason: "create",
    status: post.status, title: post.title, excerpt: post.excerpt, content: post.content, category: post.category,
  }).catch(() => undefined);
  await store.addAuditLog({
    actor_email: actor.email, entity: "post", entity_id: post.id, action: "content_studio.draft_created",
    before: null, after: { status: "draft", origin: "ai", brief_id: brief.id, revision: brief.revision },
  }).catch(() => undefined);
  return { ok: true, postId: post.id, reused: false };
}

