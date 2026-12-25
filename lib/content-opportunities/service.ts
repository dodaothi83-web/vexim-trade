import "server-only";


import { configuredModel, runStudioAi } from "@/lib/ai/studio-openai";
import {
  researchFingerprint, researchJobKey, researchOperationPrefix, isSameOperation,
  SAME_OPERATION_WINDOW_MS, STALE_JOB_MS,
} from "@/lib/content-opportunities/idempotency";
import { getStore } from "@/lib/db";
import type { DataStore } from "@/lib/db/types";
import { buyerVisibleProduct } from "@/lib/public/catalog";
import { publicProductCategorySlug } from "@/lib/public/product-selection";
import type { Category, Post, SeoBrief, SeoBriefInput, SeoTopic, SeoTopicInput, SupplierGuide, SupplierProduct } from "@/lib/types";
import { RESEARCH_LIMITS } from "@/lib/content-studio/constants";
import { DEFAULT_STUDIO_MODEL } from "@/lib/content-studio/models";
import { STUDIO_AI_MESSAGES } from "@/lib/content-studio/ai-core";
import { loadKnowledgeBase, knowledgeUsability, type KnowledgeSnapshot } from "@/lib/seo-kb/kb-loader";
import { selectKnowledge } from "@/lib/seo-kb/retrieval";
import { renderKnowledgeForPrompt, resolveFromStoredData } from "@/lib/content-knowledge/adapter";
import { buildKnowledgeUsage, permissionsFor, gateFor, readKnowledgeUsage, compareKnowledgeUsage, GATE_MESSAGES_VI, type GateDecision, type KnowledgeChange, type KnowledgeUsage } from "@/lib/content-opportunities/knowledge-usage";
import { isCategoryPublicForAi } from "@/lib/content-knowledge/adapter";
import { keywordKey, PUBLIC_SITE_ORIGIN } from "@/lib/content-opportunities/normalize";
import { blogPostPath } from "@/lib/blog/blog-categories";
import { classifyIntent, INTENT_LABELS, type SearchIntent } from "@/lib/content-opportunities/intent";
import { assessDuplicateIntent, type CorpusItem, type DuplicateAssessment } from "@/lib/content-opportunities/duplicates";
import { scoreOpportunity, type OpportunityFacts, type OpportunityScore } from "@/lib/content-opportunities/scoring";
import { classifyAll, type InventoryResult } from "@/lib/content-opportunities/inventory";
import { buildPacket, type PacketProduct } from "@/lib/content-opportunities/packet";
import { BRIEF_SCHEMA, briefFingerprint, checkBrief, approvalBlock, type BriefContract, type ResearchDecisionStatus } from "@/lib/content-opportunities/brief-rules";
import { buildBriefPrompt, OPPORTUNITY_PROMPT_VERSION } from "@/lib/content-opportunities/prompt";
import { subtopicsFor, clusterQuery } from "@/lib/content-opportunities/clusters";
import { categoryFaqQuestions, hasHarvest, industryReadiness, inferCategorySlugs, pickEvidenceProducts, type IndustryReadiness } from "@/lib/content-opportunities/industry";
import { researchWeb, type GuideLandscape } from "@/lib/content-opportunities/web-research";
import { previewTopicCsv, type CsvPreview, type CsvPreviewRow } from "@/lib/content-opportunities/csv-import";
import { parseManualTopic, publicCategoryUrl, type ManualTopicRaw } from "@/lib/content-opportunities/topic-input";
import { PROMPT_VERSION } from "@/lib/content-studio/constants";

/**
 * Dịch vụ Cơ hội nội dung (chỉ máy chủ).
 * - Phân tích trong CSDL trước; luật xác định; không gọi AI khi tìm cơ hội.
 * - AI chỉ chạy khi người dùng bấm "Tạo đề cương" cho một chủ đề đã duyệt; qua runStudioAi (ngân sách, dừng khẩn cấp, giữ chỗ).
 * - Không giữ transaction CSDL khi chờ AI: ghi job trước, gọi AI, rồi ghi kết quả.
 */

export interface Actor {
  email: string | null;
  name: string | null;
}

export type ServiceResult<T = undefined> = ({ ok: true } & (T extends undefined ? object : { value: T })) | { ok: false; message: string };

const ORIGIN = PUBLIC_SITE_ORIGIN;
const MAX_NEW_TOPICS_PER_RUN = 30;
const MAX_FAILED_JOBS_PER_DAY = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface OpportunityContext {
  categories: Category[];
  categoryBySlug: Map<string, Category>;
  products: SupplierProduct[];
  supplierNames: Map<string, string>;
  posts: Post[];
  guides: SupplierGuide[];
  topics: SeoTopic[];
  briefs: SeoBrief[];
}

export function categoryName(category: Category | undefined | null): string {
  if (!category) return "";
  const i18n = category.name_i18n as Record<string, string> | null | undefined;
  return (i18n?.en || i18n?.vi || category.slug).trim();
}

export async function loadOpportunityContext(store: DataStore = getStore()): Promise<OpportunityContext> {
  const [categories, products, suppliers, posts, guides, topics, briefs] = await Promise.all([
    store.listCategories(),
    store.listProducts(),
    store.listSuppliers(),
    store.listPosts(),
    store.listSupplierGuides(),
    store.listSeoTopics(),
    store.listSeoBriefs(),
  ]);
  const categoryBySlug = new Map(categories.map((c) => [c.slug, c]));
  const supplierNames = new Map(suppliers.map((s) => [s.id, (s.display_name || s.trade_name || s.name || s.id).trim()]));
  return { categories, categoryBySlug, products, supplierNames, posts, guides, topics, briefs };
}

/** Sản phẩm công khai thuộc ngành hàng, theo đúng quy tắc hiển thị của trang công khai. */
export function publicProductsIn(ctx: OpportunityContext, categorySlug: string): SupplierProduct[] {
  return ctx.products.filter((p) => {
    if (!buyerVisibleProduct(p, ctx.categories, false)) return false;
    return publicProductCategorySlug(p, ctx.categories) === categorySlug;
  });
}

export function buildCorpus(ctx: OpportunityContext, excludeTopicId?: string | null): CorpusItem[] {
  const items: CorpusItem[] = [];
  for (const c of ctx.categories) {
    const name = categoryName(c);
    items.push({
      kind: "category", id: c.id, title: name, url: c.is_published ? publicCategoryUrl(c.slug) : null,
      keyKey: keywordKey(name), categorySlug: c.slug, intent: "SUPPLIER_DISCOVERY",
      state: c.is_published ? "published" : "draft",
    });
  }
  const slugById = new Map(ctx.categories.map((c) => [c.id, c.slug]));
  const named = ctx.categories.map((c) => ({ id: c.id, parent_id: c.parent_id, slug: c.slug, name: categoryName(c) }));
  for (const post of ctx.posts) {
    const categorySlug = (post.related_categories ?? []).map((id) => slugById.get(id)).find(Boolean) ?? null;
    const text = post.focus_keyword || post.title;
    const textKey = keywordKey(text);
    items.push({
      kind: post.status === "published" ? "post" : "draft",
      id: post.id, title: post.title, url: post.status === "published" ? `${ORIGIN}/blog/${post.slug}` : null,
      keyKey: textKey, categorySlug, intent: classifyIntent({ query: text }) ?? classifyIntent({ query: text, buyerQuestion: post.excerpt }),
      inferredCategorySlugs: categorySlug ? [] : inferCategorySlugs(textKey, named),
      state: post.status === "published" ? "published" : "draft",
    });
  }
  for (const guide of ctx.guides) {
    items.push({
      kind: "supplier_guide", id: guide.id, title: guide.title, url: null,
      keyKey: keywordKey(guide.title), categorySlug: null, intent: "SUPPLIER_DISCOVERY",
      state: guide.status === "published" ? "published" : "draft",
    });
  }
  for (const brief of ctx.briefs) {
    if (brief.topic_id === excludeTopicId) continue;
    if (!["DRAFT", "PENDING_REVIEW", "APPROVED"].includes(brief.status)) continue;
    const topic = ctx.topics.find((t) => t.id === brief.topic_id);
    if (!topic) continue;
    items.push({
      kind: "brief", id: brief.id, title: String((brief.payload as { h1?: string }).h1 ?? topic.query), url: null,
      keyKey: topic.normalized_key, categorySlug: topic.category_id ? ctx.categories.find((c) => c.id === topic.category_id)?.slug ?? null : null,
      intent: topic.intent, state: "queued",
    });
  }
  return items;
}

export function duplicateFor(topic: { normalized_key: string; intent: SearchIntent | null; category_id: string | null; id?: string }, ctx: OpportunityContext): DuplicateAssessment {
  const category = topic.category_id ? ctx.categories.find((c) => c.id === topic.category_id) ?? null : null;
  return assessDuplicateIntent(
    { keyKey: topic.normalized_key, categorySlug: category?.slug ?? null, categoryTokens: keywordKey(categoryName(category)).split(" "), intent: topic.intent, excludeId: topic.id ?? null },
    buildCorpus(ctx, topic.id ?? null),
  );
}

/** Ngành này đã đủ dữ liệu để viết bài chưa, và còn thiếu gì. */
export function readinessFor(ctx: OpportunityContext, category: Category): IndustryReadiness {
  const questions = new Set([
    ...categoryFaqQuestions(category),
    ...ctx.topics.filter((t) => t.category_id === category.id && t.status !== "archived").map((t) => t.buyer_question ?? ""),
  ].filter(Boolean).map((q) => q.toLowerCase()));
  return industryReadiness(publicProductsIn(ctx, category.slug), questions.size);
}

/** Điểm ưu tiên cho một chủ đề. Thiếu bằng chứng đã đối chiếu thì bị giới hạn (không khẳng định nhu cầu cao). */
export function scoreTopic(topic: Pick<SeoTopic, "intent" | "category_id" | "normalized_key"> & { id?: string }, ctx: OpportunityContext, duplicate?: DuplicateAssessment): OpportunityScore {
  const category = topic.category_id ? ctx.categories.find((c) => c.id === topic.category_id) ?? null : null;
  const products = category ? publicProductsIn(ctx, category.slug) : [];
  const suppliers = new Set(products.map((p) => p.supplier_id));
  const dup = duplicate ?? duplicateFor(topic, ctx);
  const hasChecked = ctx.briefs.some((b) => b.topic_id === topic.id && (b.research_decision === "READY" || b.research_decision === "UPDATE"));
  const facts: OpportunityFacts = {
    intent: topic.intent,
    productCount: products.length,
    supplierCount: suppliers.size,
    duplicate: dup.matches.some((m) => m.match === "exact_key") ? "exact" : dup.matches.length > 0 ? "similar" : "none",
    hasCategoryPage: Boolean(category?.is_published),
    hasCheckedEvidence: hasChecked,
  };
  return scoreOpportunity(facts);
}

export function priorityFields(score: OpportunityScore) {
  return {
    priority_score: score.score,
    priority: score.priority,
    priority_reason: score.missing.length > 0 ? `Cần bổ sung: ${score.missing.join("; ")}` : null,
    reasons: score.reasons,
  };
}

function fail(message: string) {
  return { ok: false as const, message };
}

export function formatIntent(intent: SearchIntent | null): string {
  return intent ? INTENT_LABELS[intent] : "Chưa phân loại";
}

/* ----------------------------- Thêm chủ đề ----------------------------- */

export async function createManualTopic(raw: ManualTopicRaw, actor: Actor, store: DataStore = getStore()): Promise<ServiceResult<SeoTopic>> {
  const ctx = await loadOpportunityContext(store);
  const parsed = parseManualTopic(raw, new Set(ctx.categories.map((c) => c.slug)));
  if (!parsed.ok) return fail(parsed.errors.join(" "));
  const v = parsed.value;
  const category = v.categorySlug ? ctx.categoryBySlug.get(v.categorySlug) ?? null : null;
  const input: SeoTopicInput = {
    created_by: actor.email, updated_by: actor.email, origin: "manual", source_key: null, kb_version: null,
    query: v.query, normalized_key: v.normalizedKey, related_queries: [], buyer_question: v.buyerQuestion,
    required_evidence: v.requiredEvidence, cta_label: v.ctaLabel, reference_url: category ? publicCategoryUrl(category.slug) : null,
    category_id: category?.id ?? null, intent: v.intent, format: v.format, target_country: "Vietnam", language: "en",
    status: "candidate", priority_adjusted: false, parent_topic_id: null, existing_url: null, duplicate_decision: null,
    priority_score: null, priority: "low", priority_reason: null, reasons: [],
  };
  const duplicate = duplicateFor({ ...input, id: undefined }, ctx);
  if (duplicate.decision === "HOLD" || duplicate.decision === "UPDATE") {
    return fail(`${duplicate.reason} Mở trang đã có để kiểm tra trước khi thêm chủ đề.`);
  }
  const score = scoreTopic({ ...input }, ctx, duplicate);
  const result = await store.insertSeoTopics([{ ...input, ...priorityFields(score), duplicate_decision: duplicate.decision }]);
  if (result.inserted.length === 0) return fail("Chủ đề này đã có trong danh sách.");
  await store.addAuditLog({
    actor_email: actor.email, entity: "seo_topic", entity_id: result.inserted[0].id, action: "content_opportunity.topic_created",
    before: null, after: { origin: "manual", query: v.query },
  }).catch(() => undefined);
  return { ok: true, value: result.inserted[0] } as ServiceResult<SeoTopic>;
}

/* ----------------------------- Nhập CSV ----------------------------- */

export function previewTopicImport(text: string, ctx: OpportunityContext): CsvPreview {
  const categories = ctx.categories.map((c) => ({ id: c.id, slug: c.slug, name: categoryName(c) }));
  const existing = ctx.topics.map((t) => ({ sourceKey: t.source_key, normalizedKey: t.normalized_key, query: t.query }));
  return previewTopicCsv(text, categories, existing);
}

function topicFromRow(row: CsvPreviewRow, ctx: OpportunityContext, actor: Actor, kbVersion: string | null): SeoTopicInput {
  const category = row.categoryId ? ctx.categories.find((c) => c.id === row.categoryId) ?? null : null;
  const base: SeoTopicInput = {
    created_by: actor.email, updated_by: actor.email, origin: "kb", source_key: row.sourceKey, kb_version: kbVersion,
    query: row.query, normalized_key: row.normalizedKey, related_queries: [], buyer_question: row.buyerQuestion || null,
    required_evidence: row.requiredEvidence || null, cta_label: row.cta || null, reference_url: row.referenceUrl || null,
    category_id: category?.id ?? null, intent: row.intent, format: (row.format as SeoTopicInput["format"]) ?? null,
    target_country: "Vietnam", language: "en", status: "candidate", priority_adjusted: false, parent_topic_id: null,
    existing_url: null, duplicate_decision: null, priority_score: null, priority: "low", priority_reason: null, reasons: [],
  };
  const duplicate = duplicateFor({ ...base }, ctx);
  const score = scoreTopic(base, ctx, duplicate);
  return { ...base, ...priorityFields(score), duplicate_decision: duplicate.decision, existing_url: duplicate.existingUrl };
}

/** Nhập các dòng được chọn. Kiểm tra lại trên máy chủ: chỉ dòng hợp lệ và chưa có mới được thêm. */
export async function importSelectedTopics(text: string, selectedLines: number[], actor: Actor, store: DataStore = getStore()): Promise<ServiceResult<{ inserted: number; skipped: number }>> {
  const ctx = await loadOpportunityContext(store);
  const preview = previewTopicImport(text, ctx);
  if (preview.fatal) return fail(preview.fatal);
  const wanted = new Set(selectedLines);
  const rows = preview.rows.filter((r) => wanted.has(r.line) && r.selectable);
  if (rows.length === 0) return fail("Chọn ít nhất một dòng hợp lệ để nhập.");
  const kb = loadKnowledgeBase();
  const inputs = rows.map((r) => topicFromRow(r, ctx, actor, kb.version));
  const result = await store.insertSeoTopics(inputs);
  await store.addAuditLog({
    actor_email: actor.email, entity: "seo_topic", entity_id: "csv-import", action: "content_opportunity.csv_imported",
    before: null, after: { inserted: result.inserted.length, conflicts: result.conflicts.length },
  }).catch(() => undefined);
  return { ok: true, value: { inserted: result.inserted.length, skipped: rows.length - result.inserted.length + (preview.rows.length - rows.length) * 0 } } as ServiceResult<{ inserted: number; skipped: number }>;
}

/* ----------------------------- Tìm cơ hội (không AI) ----------------------------- */

export interface DiscoveryResult {
  created: number;
  updateCandidates: number;
  held: number;
  skippedExisting: number;
}

/** Quét ngành hàng công khai và đề xuất chủ đề theo nhóm mở rộng. Chỉ ghi chủ đề ứng viên; không gọi AI. */
export async function discoverOpportunities(actor: Actor, store: DataStore = getStore(), options: { readyOnly?: boolean } = {}): Promise<ServiceResult<DiscoveryResult>> {
  const ctx = await loadOpportunityContext(store);
  const kb = loadKnowledgeBase();
  const result: DiscoveryResult = { created: 0, updateCandidates: 0, held: 0, skippedExisting: 0 };
  const inputs: SeoTopicInput[] = [];
  for (const category of ctx.categories) {
    if (!category.is_published) continue;
    const name = categoryName(category);
    if (publicProductsIn(ctx, category.slug).length === 0) continue;
    if (options.readyOnly && !readinessFor(ctx, category).ready) continue;
    for (const sub of subtopicsFor({ hasHarvest: hasHarvest(category, ctx.categories) })) {
      if (inputs.length >= MAX_NEW_TOPICS_PER_RUN) break;
      const query = clusterQuery(sub.queryTemplate, name);
      const base: SeoTopicInput = {
        created_by: actor.email, updated_by: actor.email, origin: "discovery", source_key: `auto:${category.slug}:${sub.key}`,
        kb_version: kb.version, query, normalized_key: keywordKey(query), related_queries: [], buyer_question: sub.buyerQuestion,
        required_evidence: sub.requiredEvidence, cta_label: sub.ctaLabel, reference_url: publicCategoryUrl(category.slug),
        category_id: category.id, intent: sub.intent, format: sub.format, target_country: "Vietnam", language: "en",
        status: "candidate", priority_adjusted: false, parent_topic_id: null, existing_url: null, duplicate_decision: null,
        priority_score: null, priority: "low", priority_reason: null, reasons: [],
      };
      const duplicate = duplicateFor(base, ctx);
      if (duplicate.decision === "HOLD") { result.held += 1; continue; }
      if (duplicate.decision === "UPDATE" && !duplicate.existingUrl) { result.held += 1; continue; }
      if (ctx.topics.some((t) => t.normalized_key === base.normalized_key && t.status !== "archived")) { result.skippedExisting += 1; continue; }
      const score = scoreTopic(base, ctx, duplicate);
      inputs.push({ ...base, ...priorityFields(score), duplicate_decision: duplicate.decision, existing_url: duplicate.existingUrl });
      if (duplicate.decision === "UPDATE") result.updateCandidates += 1;
    }
  }
  const inserted = await store.insertSeoTopics(inputs);
  result.created = inserted.inserted.length;
  result.skippedExisting += inserted.conflicts.length;
  await store.addAuditLog({
    actor_email: actor.email, entity: "seo_topic", entity_id: "discovery", action: "content_opportunity.discovery_run",
    before: null, after: { ...result } as Record<string, unknown>,
  }).catch(() => undefined);
  return { ok: true, value: result } as ServiceResult<DiscoveryResult>;
}

/** Kiểm kê bài hiện có (chỉ đọc) để hiển thị ở tab "Nội dung cần cập nhật". */
export function inventoryForDisplay(ctx: OpportunityContext): InventoryResult[] {
  const slugById = new Map(ctx.categories.map((c) => [c.id, c.slug]));
  const posts = ctx.posts.map((p) => ({
    id: p.id, title: p.title, status: (p.status === "published" ? "published" : "draft") as "published" | "draft",
    excerpt: p.excerpt, meta_description: p.meta_description, focus_keyword: p.focus_keyword,
    categories: (p.related_categories ?? []).map((id) => slugById.get(id)).filter((s): s is string => Boolean(s)),
    wordCount: (p.content ?? "").split(/\s+/).filter(Boolean).length, keyKey: keywordKey(p.focus_keyword || p.title),
  }));
  return classifyAll(posts);
}

/* ----------------------------- Nghiên cứu đề cương ----------------------------- */

export interface ResearchOutcome {
  briefId: string;
  status: SeoBrief["status"];
  decision: ResearchDecisionStatus;
  blockers: string[];
}

function sanitizeError(text: string): string {
  return text.replace(/\s+/g, " ").slice(0, 200);
}

interface ResearchDeps {
  store?: DataStore;
  now?: Date;
  kb?: KnowledgeSnapshot;
  apiKey?: string | null;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  /** true khi người dùng bấm "Nghiên cứu lại" (yêu cầu mới có chủ ý, không phải bấm lặp). */
  manual?: boolean;
  /** Đề cương cũ sẽ được lưu trữ khi (và chỉ khi) tác vụ mới được tạo. */
  replaceBriefId?: string;
  /** Tra cứu thêm nguồn ngoài (tốn phí tìm kiếm). */
  webResearch?: boolean;
  /** Người dùng xác nhận chủ đề khác bài gần giống đã có. Không áp dụng khi trùng hẳn. */
  confirmDistinct?: boolean;
}

/** Lưu trữ đề cương cũ khi nghiên cứu lại. Trả false nếu đề cương vừa thay đổi. */
async function archiveReplacedBrief(store: DataStore, briefId: string, actor: Actor): Promise<boolean> {
  const brief = await store.getSeoBrief(briefId);
  if (!brief || brief.status === "APPROVED" || brief.status === "ARCHIVED") return false;
  const archived = await store.updateSeoBrief(brief.id, { status: "ARCHIVED", updated_by: actor.email }, brief.revision);
  if (!archived.ok) return false;
  await store.addSeoBriefRevision({ brief_id: brief.id, revision: archived.brief.revision, created_by: actor.email, reason: "archived", status: "ARCHIVED", research_decision: brief.research_decision, payload: brief.payload });
  return true;
}

export async function researchBrief(topicId: string, actor: Actor, deps: ResearchDeps = {}): Promise<ServiceResult<ResearchOutcome>> {
  const store = deps.store ?? getStore();
  const now = deps.now ?? new Date();
  const topic = await store.getSeoTopic(topicId);
  if (!topic || topic.status === "archived") return fail("Không tìm thấy chủ đề.");
  if (topic.status !== "approved") return fail("Duyệt cơ hội nội dung trước khi tạo đề cương.");
  if (!topic.category_id) return fail("Chọn ngành hàng cho chủ đề trước khi tạo đề cương.");

  const ctx = await loadOpportunityContext(store);
  if (ctx.briefs.some((b) => b.topic_id === topic.id && b.id !== deps.replaceBriefId && ["DRAFT", "PENDING_REVIEW", "APPROVED"].includes(b.status))) {
    return fail("Chủ đề này đã có đề cương. Mở đề cương để xem, hoặc nghiên cứu lại.");
  }
  const settings = await store.getStudioSettings();
  if (settings?.emergency_stopped) return fail(STUDIO_AI_MESSAGES.emergency_stop);

  const kb = deps.kb ?? loadKnowledgeBase();
  const usable = knowledgeUsability(kb);
  if (!usable.ok) return fail(usable.reason);

  const category = ctx.categories.find((c) => c.id === topic.category_id);
  if (!category) return fail("Ngành hàng của chủ đề không còn tồn tại.");
  const name = categoryName(category);
  const topicCode = topic.source_key?.replace(/^kb:/, "") ?? topic.id;
  const categoryUrl = publicCategoryUrl(category.slug);

  // Lọc trước khi gọi: chỉ dữ liệu công khai; không đưa RFQ, chat, liên hệ hay tài liệu riêng.
  const products = publicProductsIn(ctx, category.slug);
  const packetProducts: PacketProduct[] = pickEvidenceProducts(products, 8).map((p) => ({
    id: p.id,
    name: (p.display_name || p.name).trim(),
    grade: typeof p.specs?.grade === "string" ? p.specs.grade : null,
    detail: p.spec_i18n?.en || p.spec || null,
    moq: p.moq ?? null,
    pack: p.packaging_i18n?.en || p.packaging || null,
    leadTimeDays: p.lead_time_days ?? null,
    port: p.export_port ?? null,
    supplierName: ctx.supplierNames.get(p.supplier_id) ?? "Nhà cung cấp",
    path: `/products/${category.slug}/${p.id}`,
    complete: Boolean(p.name && (p.moq || p.packaging || p.spec)),
    // Trang niêm yết được đọc trực tiếp lúc này, nên ngày đối chiếu là hôm nay. Bài viết ghi rõ đây là lời nhà cung cấp.
    updatedAt: null,
  }));
  const existingContent = ctx.posts
    .filter((p) => (p.related_categories ?? []).includes(category.id))
    .slice(0, 12)
    .map((p) => ({
      id: p.id, title: p.title, path: `/blog/${p.slug}`, state: (p.status === "published" ? "published" : "draft") as "published" | "draft",
      keyKey: keywordKey(p.focus_keyword || p.title), intent: classifyIntent({ query: p.focus_keyword || p.title, buyerQuestion: p.excerpt }),
    }));
  const packet = buildPacket({
    category: { slug: category.slug, name, path: `/products/${category.slug}` },
    checkedOn: now.toISOString().slice(0, 10),
    products: packetProducts,
    supplierCount: new Set(products.map((p) => p.supplier_id)).size,
    existingContent,
  });

  let duplicate = duplicateFor(topic, ctx);
  if (deps.confirmDistinct && duplicate.decision === "HOLD" && !duplicate.matches.some((m) => m.match === "exact_key")) {
    duplicate = { ...duplicate, decision: "RESEARCH", reason: "Người dùng xác nhận chủ đề khác các bài gần giống." };
  }
  const base = { created_by: actor.email, topic_id: topic.id };
  if (duplicate.decision === "HOLD" || (duplicate.decision === "UPDATE" && !duplicate.existingUrl)) {
    // Trùng rõ hoặc chưa chắc: không gọi AI (tiết kiệm chi phí), lưu đề cương ở trạng thái cần bổ sung.
    const payload = { version: "1.0", topic_id: topicCode, status: "HOLD", existing_url: null, category_url: categoryUrl, query: topic.query, related_queries: [], buyer: topic.buyer_question ?? "", decision: topic.buyer_question ?? "", h1: topic.query, outline: [], sources: [], claims: [], cta: { label: topic.cta_label ?? "Compare listings", url: categoryUrl }, blockers: [duplicate.reason] };
    if (deps.replaceBriefId && !(await archiveReplacedBrief(store, deps.replaceBriefId, actor))) return fail("Đề cương vừa thay đổi. Tải lại trang.");
    return saveBrief(store, topic, actor, now, payload as unknown as BriefContract, "HOLD", kb, null, null, { duplicate, reason: "duplicate_hold" }, packet.evidence);
  }

  // KB 1.0 giữ nguyên đường chọn cũ (để không đổi hash). Tri thức riêng của ngành hàng lấy theo categoryId qua resolver.
  const baseKnowledge = selectKnowledge({ texts: kb.texts, categorySlug: category.slug, intent: topic.intent });
  // Tri thức ngành đưa vào prompt: đúng đoạn văn bản đã lọc; snapshot lấy từ chính đoạn này.
  const bk = await resolveBriefKnowledge(store, ctx, category.id, topic.intent, now);
  const knowledge = {
    ...baseKnowledge,
    text: bk.text ? `${baseKnowledge.text}\n\nCategory knowledge (resolved for this category):\n${bk.text}` : baseKnowledge.text,
    truncated: baseKnowledge.truncated || bk.truncated,
  };
  const knowledgeUsage = bk.usage;
  let landscape: GuideLandscape = { already_covered: [], missing: [] };
  const promptFor = (evidence: typeof packet.evidence) => buildBriefPrompt({
    landscape,
    query: topic.query, buyerQuestion: topic.buyer_question ?? "", format: topic.format ?? "guide", ctaLabel: topic.cta_label ?? "",
    intent: topic.intent, topicId: topicCode, kbVersion: kb.version, knowledge, evidence, categoryUrl,
    existingUrls: [...packet.publishedUrls], allowedCtaUrls: [...packet.allowedCtaUrls], today: now.toISOString().slice(0, 10),
  });
  let prompt = promptFor(packet.evidence);

  // Chống gọi trả phí trùng (xem lib/content-opportunities/idempotency.ts).
  const fingerprint = researchFingerprint({
    topicId: topic.id,
    briefRevision: Math.max(0, ...ctx.briefs.filter((b) => b.topic_id === topic.id).map((b) => b.revision)),
    evidence: packet.evidence,
    kbVersion: kb.version,
    kbHash: kb.kbHash,
    promptVersion: prompt.promptVersion,
    promptHash: prompt.promptHash,
    model: configuredModel(settings?.ai_model).id,
  });
  const prefix = researchOperationPrefix(topic.id, fingerprint);
  const allJobs = await store.listSeoJobs({ topicId: topic.id });
  // Tác vụ treo quá lâu (tiến trình bị dừng giữa chừng) được đánh dấu gián đoạn.
  // Ngân sách đã giữ chỗ KHÔNG được giải phóng: chi phí thực chưa xác định nên vẫn tính như đã chi.
  const stale = allJobs.filter((j) => (j.status === "running" || j.status === "queued")
    && now.getTime() - Date.parse(j.started_at ?? j.created_at) > STALE_JOB_MS);
  for (const j of stale) {
    await store.updateSeoJob(j.id, { status: "failed", error_code: "interrupted", finished_at: now.toISOString() });
  }
  const staleIds = new Set(stale.map((j) => j.id));
  const live = allJobs.filter((j) => !staleIds.has(j.id));
  if (live.some((j) => j.status === "running" || j.status === "queued")) {
    return fail("Đang có tác vụ nghiên cứu cho chủ đề này. Chờ kết thúc rồi thử lại.");
  }
  // Số lần đã yêu cầu cùng dữ liệu tính trên TẤT CẢ job (kể cả job vừa bị đánh dấu gián đoạn),
  // để khóa mới không trùng khóa cũ. Cửa sổ chống trùng chỉ xét job còn sống.
  const sameOp = allJobs.filter((j) => isSameOperation(j.idempotency_key, prefix));
  const recent = live.filter((j) => isSameOperation(j.idempotency_key, prefix) && Date.parse(j.created_at) > now.getTime() - SAME_OPERATION_WINDOW_MS);
  if (recent.some((j) => j.status === "succeeded")) {
    return fail("Vừa có một lần nghiên cứu thành công cho dữ liệu này. Đợi vài phút rồi thử lại nếu cần.");
  }
  if (recent.length > 0) return fail("Yêu cầu nghiên cứu này vừa được thử. Đợi vài phút rồi thử lại.");
  // Tự động (không phải nghiên cứu lại thủ công): đã có kết quả thành công cho cùng dữ liệu thì trả lại, không gọi AI.
  if (!deps.manual) {
    const done = sameOp.find((j) => j.status === "succeeded" && j.brief_id);
    const existing = done?.brief_id ? await store.getSeoBrief(done.brief_id) : null;
    if (existing && existing.status !== "ARCHIVED") {
      return { ok: true, value: { briefId: existing.id, status: existing.status, decision: existing.research_decision as ResearchDecisionStatus, blockers: existing.blockers ?? [] } };
    }
  }
  const failedToday = live.filter((j) => j.status === "failed" && Date.parse(j.created_at) > now.getTime() - DAY_MS).length;
  if (failedToday >= MAX_FAILED_JOBS_PER_DAY) {
    return fail("Chủ đề đã thử lại nhiều lần trong ngày. Báo người phụ trách kỹ thuật kiểm tra trước khi thử tiếp.");
  }

  // Khóa duy nhất trong cơ sở dữ liệu chặn hai yêu cầu đồng thời cùng khóa (cùng số n).
  const job = await store.createSeoJob({ ...base, kind: "research_brief", idempotency_key: researchJobKey(topic.id, fingerprint, sameOp.length) });
  if (!job.ok) return fail(job.reason === "active_job" ? "Đang có tác vụ nghiên cứu cho chủ đề này." : "Yêu cầu này đã được gửi. Tải lại trang để xem kết quả.");
  await store.updateSeoJob(job.job.id, { status: "running", started_at: now.toISOString(), attempts: 1 });
  if (deps.replaceBriefId && !(await archiveReplacedBrief(store, deps.replaceBriefId, actor))) {
    await store.updateSeoJob(job.job.id, { status: "failed", error_code: "conflict", finished_at: new Date().toISOString() });
    return fail("Đề cương vừa thay đổi. Tải lại trang.");
  }

  const runAi = (req: Parameters<typeof runStudioAi>[0]) => runStudioAi(req, { store, apiKey: deps.apiKey, fetchImpl: deps.fetchImpl, sleep: deps.sleep });
  if (deps.webResearch) {
    const found = await researchWeb({ query: topic.query, buyerQuestion: topic.buyer_question ?? topic.query, industry: name, today: now.toISOString().slice(0, 10) }, runAi, actor.name);
    packet.evidence.push(...found.evidence);
    landscape = found.landscape;
    prompt = promptFor(packet.evidence);
  }

  const ai = await runAi({
    feature: "research",
    instructions: prompt.instructions,
    input: prompt.input,
    schemaName: "opportunity_brief",
    schema: BRIEF_SCHEMA,
    maxOutputTokens: RESEARCH_LIMITS.maxOutputTokens,
    postId: null,
    actorName: actor.name,
    model: configuredModel(settings?.ai_model).id,
    timeoutMs: 120_000,
  });

  if (!ai.ok) {
    await store.updateSeoJob(job.job.id, { status: "failed", error_code: ai.code, finished_at: new Date().toISOString() });
    return fail(ai.message);
  }

  let raw: unknown = null;
  try {
    raw = JSON.parse(ai.text);
  } catch {
    raw = null;
  }
  const checked = raw === null
    ? { ok: false as const, errors: ["json"], brief: null, status: null, blockers: [], modelStatus: null }
    : checkBrief(raw, {
      topicId: topicCode, categoryUrl, evidence: packet.evidence, allowedCtaUrls: packet.allowedCtaUrls,
      publishedUrls: packet.publishedUrls, duplicate, now,
    });
  if (!checked.ok || !checked.brief || !checked.status) {
    await store.updateSeoJob(job.job.id, { status: "failed", error_code: "validation", finished_at: new Date().toISOString(), usage_id: ai.usageId });
    return fail(`Kết quả nghiên cứu chưa đạt kiểm tra nội bộ (${sanitizeError(checked.ok ? "" : checked.errors.join("; "))}). Thử lại hoặc bổ sung thông tin nguồn.`);
  }

  const saved = await saveBrief(store, topic, actor, now, checked.brief, checked.status, kb, ai.usageId, prompt, { duplicate, reason: "researched", knowledgeUsage, modelNotes: checked.modelNotes, model: configuredModel(settings?.ai_model).id }, packet.evidence);
  if (!saved.ok) {
    await store.updateSeoJob(job.job.id, { status: "failed", error_code: "conflict", finished_at: new Date().toISOString(), usage_id: ai.usageId });
    return saved;
  }
  await store.updateSeoJob(job.job.id, { status: "succeeded", brief_id: saved.value.briefId, usage_id: ai.usageId, finished_at: new Date().toISOString() });
  return saved;
}

interface SaveMeta {
  duplicate: DuplicateAssessment;
  reason: string;
  knowledgeUsage?: KnowledgeUsage | null;
  modelNotes?: string[];
  model?: string;
}

async function saveBrief(
  store: DataStore,
  topic: SeoTopic,
  actor: Actor,
  now: Date,
  payload: BriefContract,
  decision: ResearchDecisionStatus,
  kb: KnowledgeSnapshot,
  usageId: string | null,
  prompt: { promptHash: string; promptVersion: string } | null,
  meta: SaveMeta,
  evidence: { id: string; url: string; locator: string; accessed: string; state: string; summary: string }[],
): Promise<ServiceResult<ResearchOutcome>> {
  const status: SeoBrief["status"] = decision === "HOLD" ? "DRAFT" : "PENDING_REVIEW";
  const fingerprint = briefFingerprint(payload, kb.version);
  const input: SeoBriefInput = {
    created_by: actor.email, updated_by: actor.email, topic_id: topic.id, revision: 1, status,
    research_decision: decision, existing_url: payload.existing_url ?? null, payload: payload as unknown as Record<string, unknown>,
    meta: {
      reason: meta.reason,
      kb_version: kb.version,
      kb_hash: kb.kbHash,
      kb_integrity: kb.integrity,
      prompt_version: prompt?.promptVersion ?? null,
      prompt_hash: prompt?.promptHash ?? null,
      model: meta.model ?? DEFAULT_STUDIO_MODEL,
      model_notes: meta.modelNotes ?? [],
      duplicate_decision: meta.duplicate.decision,
      duplicate_matches: meta.duplicate.matches.map((m) => ({ kind: m.kind, title: m.title, url: m.url, state: m.state, match: m.match })),
      evidence: evidence.map((e) => ({ id: e.id, url: e.url, locator: e.locator, accessed: e.accessed, state: e.state, summary: e.summary })),
      generated_at: now.toISOString(),
      studio_prompt_version: PROMPT_VERSION,
      opportunity_prompt_version: OPPORTUNITY_PROMPT_VERSION,
      knowledge_usage: meta.knowledgeUsage ?? null,
    },
    blockers: payload.blockers ?? [],
    fingerprint,
    kb_version: kb.version,
    prompt_version: prompt?.promptVersion ?? null,
    prompt_hash: prompt?.promptHash ?? null,
    model: meta.model ?? DEFAULT_STUDIO_MODEL,
    usage_id: usageId,
    reject_reason: null,
    approved_by: null, approved_at: null, approved_revision: null, approved_kb_version: null, approved_fingerprint: null,
  };
  const inserted = await store.insertSeoBrief(input, {
    revision: 1, reason: "generated", status, research_decision: decision, created_by: actor.email, payload: input.payload,
  });
  if (!inserted.ok) return fail("Chủ đề đã có đề cương đang mở. Tải lại trang.");
  await store.updateSeoTopic(topic.id, { duplicate_decision: meta.duplicate.decision, existing_url: meta.duplicate.existingUrl, updated_by: actor.email });
  await store.addAuditLog({
    actor_email: actor.email, entity: "seo_brief", entity_id: inserted.brief.id, action: "content_opportunity.brief_generated",
    before: null, after: { decision, status, kb_version: kb.version },
  }).catch(() => undefined);
  return { ok: true, value: { briefId: inserted.brief.id, status, decision, blockers: input.blockers } } as ServiceResult<ResearchOutcome>;
}

/** Tên hiển thị trong snapshot theo đúng quy tắc của giao diện (categoryName). */
export function localizeUsage(usage: KnowledgeUsage | null, ctx: OpportunityContext): KnowledgeUsage | null {
  if (!usage) return usage;
  const nameOf = (id: string, fallback: string) => {
    const c = ctx.categories.find((x) => x.id === id);
    return c ? categoryName(c) : fallback;
  };
  return {
    ...usage,
    industry: usage.industry ? { ...usage.industry, name: nameOf(usage.industry.categoryId, usage.industry.name) } : null,
    category: usage.category ? { ...usage.category, name: nameOf(usage.category.categoryId, usage.category.name) } : null,
    path: usage.path.map((p) => ({ ...p, name: nameOf(p.categoryId, p.name) })),
    versions: usage.versions.map((v) => ({ ...v, name: nameOf(v.categoryId, v.name) })),
  };
}

/** Resolve tri thức cho đề cương: dùng chung cho lập đề cương và kiểm tra sau này. Chỉ đọc. */
export async function resolveBriefKnowledge(
  store: DataStore,
  ctx: OpportunityContext,
  categoryId: string,
  intent: SearchIntent | null,
  now: Date,
): Promise<{ text: string; truncated: boolean; usage: KnowledgeUsage | null; categoryPublic: boolean }> {
  const versionRows = await store.listCategoryKnowledgeVersions();
  const resolved = resolveFromStoredData({
    categories: ctx.categories,
    versionRows,
    products: ctx.products,
    request: { categoryId, taskType: "CONTENT_BRIEF", language: "en", searchIntent: intent, audience: "internal" },
  });
  const rendered = renderKnowledgeForPrompt(resolved.result, undefined, resolved.aiExperiences, resolved.catalogFields);
  const category = ctx.categories.find((c) => c.id === categoryId);
  return {
    text: rendered.text,
    truncated: rendered.truncated,
    usage: localizeUsage(buildKnowledgeUsage(resolved.result, now, rendered.text, { experiences: resolved.aiExperiences, catalogFields: resolved.catalogFields, permissions: permissionsFor(versionRows, resolved.result.categoryPath.map((n) => n.id)) }), ctx),
    categoryPublic: !!category && isCategoryPublicForAi(category),
  };
}

export interface BriefKnowledgeStatus {
  stored: KnowledgeUsage | null;
  current: KnowledgeUsage | null;
  change: KnowledgeChange;
  /** Cổng duyệt và cổng AI Writer; null khi không đánh giá được (đề cương đã lưu trữ hoặc không có chủ đề). */
  gates: { approval: GateDecision; writer: GateDecision } | null;
}

/**
 * Trạng thái "kiến thức đã dùng" của một đề cương so với tri thức hiện tại, kèm cổng duyệt và AI Writer.
 * Chỉ đọc: không gọi AI, không ghi dữ liệu, không tạo snapshot cho đề cương cũ.
 */
export async function briefKnowledgeChange(
  store: DataStore,
  brief: { meta: Record<string, unknown>; status: string },
  topic: { category_id: string | null; intent: SearchIntent | null },
  ctx: OpportunityContext,
  now: Date = new Date(),
): Promise<BriefKnowledgeStatus> {
  const stored = readKnowledgeUsage(brief.meta);
  if (brief.status === "ARCHIVED") return { stored, current: null, change: { level: "none", reasons: [] }, gates: null };
  if (!topic.category_id) return { stored, current: null, change: { level: "unrecorded", reasons: [] }, gates: null };
  let current: KnowledgeUsage | null = null;
  let categoryPublic = false;
  let verificationFailed = false;
  try {
    const bk = await resolveBriefKnowledge(store, ctx, topic.category_id, topic.intent, now);
    current = bk.usage;
    categoryPublic = bk.categoryPublic;
  } catch {
    verificationFailed = true;
  }
  const input = { stored, current, categoryPublic, verificationFailed };
  return {
    stored,
    current,
    change: verificationFailed ? { level: "blocking", reasons: ["verification_failed"] } : compareKnowledgeUsage(stored, current),
    gates: { approval: gateFor(input, "approval"), writer: gateFor(input, "writer") },
  };
}

/** Lý do chặn từ cổng tri thức, hoặc null nếu được phép. Dùng chung cho duyệt đề cương và AI Writer. */
export async function knowledgeGateFor(
  store: DataStore,
  brief: { meta: Record<string, unknown>; status: string; topic_id: string },
  now: Date,
  purpose: "approval" | "writer",
): Promise<string | null> {
  const topic = await store.getSeoTopic(brief.topic_id);
  const ctx = await loadOpportunityContext(store);
  const status = await briefKnowledgeChange(store, brief, topic ?? { category_id: null, intent: null }, ctx, now);
  if (!status.gates) return null;
  const decision = purpose === "approval" ? status.gates.approval : status.gates.writer;
  return decision.allowed ? null : GATE_MESSAGES_VI[decision.reason];
}

/* ----------------------------- Duyệt, sửa, từ chối, nghiên cứu lại ----------------------------- */

export async function approveBrief(briefId: string, actor: Actor, deps: { store?: DataStore; now?: Date; kb?: KnowledgeSnapshot } = {}): Promise<ServiceResult> {
  const store = deps.store ?? getStore();
  const now = deps.now ?? new Date();
  const brief = await store.getSeoBrief(briefId);
  if (!brief) return fail("Không tìm thấy đề cương.");
  // Kiểm lại ở server tại thời điểm duyệt: tri thức đã đổi hoặc điều kiện bắt buộc không đạt thì chặn.
  const gate = await knowledgeGateFor(store, brief, now, "approval");
  if (gate) return fail(gate);
  const kb = deps.kb ?? loadKnowledgeBase();
  const payload = brief.payload as unknown as BriefContract;
  const posts = await store.listPosts({ status: "published" });
  const existingUrlPublished = !brief.existing_url || posts.some((p) => `${ORIGIN}${blogPostPath(p)}` === brief.existing_url);
  const block = approvalBlock({
    status: brief.status,
    decision: brief.research_decision === "READY" || brief.research_decision === "UPDATE" || brief.research_decision === "HOLD" ? brief.research_decision : null,
    blockers: brief.blockers,
    existingUrl: brief.existing_url,
    currentFingerprint: briefFingerprint(payload, kb.version),
    storedFingerprint: brief.fingerprint,
    kbVersion: brief.kb_version,
    currentKbVersion: kb.version,
    existingUrlPublished,
  });
  if (block) return fail(block);
  const updated = await store.updateSeoBrief(brief.id, {
    status: "APPROVED", approved_by: actor.email, approved_at: now.toISOString(),
    // Lưu trạng thái duyệt làm phiên bản tăng một; ghi đúng phiên bản sau khi lưu, nếu không bước viết sẽ coi là đã đổi.
    approved_revision: brief.revision + 1,
    approved_kb_version: kb.version, approved_fingerprint: brief.fingerprint, updated_by: actor.email,
  }, brief.revision);
  if (!updated.ok) return fail("Đề cương vừa thay đổi. Tải lại trang rồi duyệt lại.");
  await store.addSeoBriefRevision({ brief_id: brief.id, revision: updated.brief.revision, created_by: actor.email, reason: "approved", status: "APPROVED", research_decision: brief.research_decision, payload: brief.payload });
  await store.addAuditLog({ actor_email: actor.email, entity: "seo_brief", entity_id: brief.id, action: "content_opportunity.brief_approved", before: { status: brief.status }, after: { status: "APPROVED", revision: updated.brief.revision, kb_version: kb.version } }).catch(() => undefined);
  return { ok: true } as ServiceResult;
}

export interface BriefEdit {
  h1?: string;
  outlineHeadings?: string[];
  relatedQueries?: string[];
}

/** Sửa tiêu đề, heading và truy vấn liên quan. Đề cương đã duyệt bị đưa về chờ duyệt lại khi nội dung đổi. */
export async function editBrief(briefId: string, edit: BriefEdit, actor: Actor, deps: { store?: DataStore; kb?: KnowledgeSnapshot } = {}): Promise<ServiceResult> {
  const store = deps.store ?? getStore();
  const brief = await store.getSeoBrief(briefId);
  if (!brief) return fail("Không tìm thấy đề cương.");
  if (brief.status === "ARCHIVED" || brief.status === "REJECTED") return fail("Đề cương này đã đóng, không thể sửa.");
  const payload = JSON.parse(JSON.stringify(brief.payload)) as BriefContract;
  const h1 = edit.h1?.trim();
  if (h1 !== undefined) {
    if (h1.length < 10 || h1.length > 160) return fail("Tiêu đề (H1) cần từ 10 đến 160 ký tự.");
    payload.h1 = h1;
  }
  if (edit.outlineHeadings) {
    if (edit.outlineHeadings.length !== payload.outline.length) return fail("Số heading phải giữ nguyên khi chỉnh sửa.");
    const headings = edit.outlineHeadings.map((x) => x.trim());
    if (headings.some((x) => x.length < 4 || x.length > 120)) return fail("Mỗi heading cần từ 4 đến 120 ký tự.");
    payload.outline = payload.outline.map((o, i) => ({ ...o, heading: headings[i] }));
  }
  if (edit.relatedQueries) {
    const queries = edit.relatedQueries.map((q) => q.trim()).filter(Boolean);
    if (queries.length > 5 || queries.some((q) => q.length > 120)) return fail("Tối đa 5 truy vấn liên quan, mỗi truy vấn tối đa 120 ký tự.");
    payload.related_queries = queries;
  }
  const kb = deps.kb ?? loadKnowledgeBase();
  const approved = brief.status === "APPROVED";
  const nextStatus: SeoBrief["status"] = approved ? "PENDING_REVIEW" : brief.status;
  const updated = await store.updateSeoBrief(brief.id, {
    payload: payload as unknown as Record<string, unknown>,
    status: nextStatus,
    fingerprint: briefFingerprint(payload, kb.version),
    approved_by: approved ? null : brief.approved_by,
    approved_at: approved ? null : brief.approved_at,
    approved_revision: approved ? null : brief.approved_revision,
    approved_kb_version: approved ? null : brief.approved_kb_version,
    approved_fingerprint: approved ? null : brief.approved_fingerprint,
    updated_by: actor.email,
  }, brief.revision);
  if (!updated.ok) return fail("Đề cương vừa thay đổi. Tải lại trang rồi sửa lại.");
  await store.addSeoBriefRevision({ brief_id: brief.id, revision: updated.brief.revision, created_by: actor.email, reason: "edited", status: nextStatus, research_decision: brief.research_decision, payload: updated.brief.payload });
  await store.addAuditLog({ actor_email: actor.email, entity: "seo_brief", entity_id: brief.id, action: "content_opportunity.brief_edited", before: null, after: { revision: updated.brief.revision, approval_reset: approved } }).catch(() => undefined);
  return { ok: true } as ServiceResult;
}

export async function rejectBrief(briefId: string, reason: string, actor: Actor, store: DataStore = getStore()): Promise<ServiceResult> {
  const brief = await store.getSeoBrief(briefId);
  if (!brief) return fail("Không tìm thấy đề cương.");
  if (brief.status === "APPROVED") return fail("Đề cương đã duyệt. Nghiên cứu lại để thay thế.");
  const trimmed = reason.trim();
  if (trimmed.length < 5) return fail("Ghi lý do từ chối (ít nhất 5 ký tự).");
  const updated = await store.updateSeoBrief(brief.id, { status: "REJECTED", reject_reason: trimmed.slice(0, 300), updated_by: actor.email }, brief.revision);
  if (!updated.ok) return fail("Đề cương vừa thay đổi. Tải lại trang.");
  await store.addSeoBriefRevision({ brief_id: brief.id, revision: updated.brief.revision, created_by: actor.email, reason: "rejected", status: "REJECTED", research_decision: brief.research_decision, payload: brief.payload });
  return { ok: true } as ServiceResult;
}

/** Nghiên cứu lại: lưu đề cương cũ vào lịch sử rồi lưu trữ, sau đó nghiên cứu lại (có kiểm soát chi phí như lần đầu). */
export async function researchBriefAgain(briefId: string, actor: Actor, deps: Omit<ResearchDeps, "manual" | "replaceBriefId"> = {}): Promise<ServiceResult<ResearchOutcome>> {
  const store = deps.store ?? getStore();
  const brief = await store.getSeoBrief(briefId);
  if (!brief) return fail("Không tìm thấy đề cương.");
  if (brief.status === "APPROVED") return fail("Đề cương đã duyệt. Bỏ duyệt hoặc tạo phiên bản mới trước khi nghiên cứu lại.");
  // Bấm lần hai khi bản này đã được lưu trữ: không tạo thêm bản lưu trữ, mở đề cương mới nhất.
  if (brief.status === "ARCHIVED") return fail("Đề cương này đã được thay thế. Tải lại trang để xem đề cương mới nhất.");
  // Lưu trữ bản cũ chỉ khi tác vụ mới được tạo (xem researchBrief).
  return researchBrief(brief.topic_id, actor, { ...deps, store, manual: true, replaceBriefId: brief.id });
}

/** Đặt trạng thái cơ hội (duyệt hoặc lưu trữ) và ghi lý do nếu ưu tiên bị chỉnh tay. */
export async function setTopicStatus(topicId: string, status: "candidate" | "approved" | "archived", actor: Actor, store: DataStore = getStore()): Promise<ServiceResult> {
  const topic = await store.getSeoTopic(topicId);
  if (!topic) return fail("Không tìm thấy chủ đề.");
  if (status === "approved" && (!topic.category_id || topic.duplicate_decision === "HOLD")) {
    return fail("Chủ đề cần ngành hàng và không được đang bị giữ do trùng mục đích.");
  }
  await store.updateSeoTopic(topicId, { status, updated_by: actor.email });
  return { ok: true } as ServiceResult;
}

export async function adjustTopicPriority(topicId: string, level: "high" | "medium" | "low", reason: string, actor: Actor, store: DataStore = getStore()): Promise<ServiceResult> {
  const topic = await store.getSeoTopic(topicId);
  if (!topic) return fail("Không tìm thấy chủ đề.");
  const trimmed = reason.trim();
  if (trimmed.length < 3) return fail("Ghi lý do ngắn khi chỉnh ưu tiên.");
  await store.updateSeoTopic(topicId, { priority: level, priority_adjusted: true, priority_reason: trimmed.slice(0, 200), updated_by: actor.email });
  return { ok: true } as ServiceResult;
}

export function briefStatusLabel(status: SeoBrief["status"]): string {
  return ({ DRAFT: "Đang soạn", PENDING_REVIEW: "Chờ duyệt", APPROVED: "Đã duyệt", REJECTED: "Từ chối", ARCHIVED: "Lưu trữ" } as const)[status];
}

export { classifyIntent, assessDuplicateIntent };
