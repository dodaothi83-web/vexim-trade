/**
 * Cầu nối giữa dữ liệu lưu trữ (categories, category_knowledge_versions) và resolver thuần.
 * Không truy vấn DB ở đây: người gọi nạp dữ liệu qua DataStore rồi truyền vào.
 */
import type { Category, SupplierProduct } from "@/lib/types";
import type { CategoryKnowledgeVersionRow } from "@/lib/db/types";
import { EMPTY_PAYLOAD, validatePayload, type CategoryKnowledgePayload } from "@/lib/content-knowledge/schema";
import { projectPayloadForAi } from "@/lib/content-knowledge/ai-sections";
import {
  resolveContentKnowledge,
  type CategoryRecord,
  type KnowledgeVersionRecord,
  type PublicProductRef,
  type ResolveInput,
  type ResolveResult,
} from "@/lib/content-knowledge/resolver";
import { DEFAULT_KNOWLEDGE_BUDGET } from "@/lib/content-knowledge/resolver";
import { publicProductCategorySlug } from "@/lib/public/product-selection";

function nameOf(c: Category): string {
  const i18n = c.name_i18n as Record<string, string> | null | undefined;
  return (i18n?.en || i18n?.vi || c.slug).trim();
}

/** Danh mục lưu trữ = status 'archived'. Cột status không có CHECK nên không cần đổi schema. */
/**
 * Danh mục công khai khi và chỉ khi status và is_published KHÔNG mâu thuẫn:
 * - archived luôn không công khai;
 * - có status: cần status === "published" VÀ is_published !== false;
 * - không có status (dữ liệu cũ): cần is_published === true.
 */
export function isCategoryPublicForAi(c: Pick<Category, "status" | "is_published">): boolean {
  if (c.status === "archived") return false;
  if (c.status === undefined || c.status === null) return c.is_published === true;
  return c.status === "published" && c.is_published !== false;
}

export function toCategoryRecords(categories: readonly Category[]): CategoryRecord[] {
  return categories.map((c) => {
    const status = c.status;
    return {
      id: c.id,
      slug: c.slug,
      parent_id: c.parent_id ?? null,
      archived: status === "archived",
      name: nameOf(c),
      isPublished: isCategoryPublicForAi(c),
      productFields: (c.product_fields ?? []) as unknown as CategoryRecord["productFields"],
    };
  });
}

export interface VersionAdaptResult {
  versions: KnowledgeVersionRecord[];
  /** Bản ghi có payload không hợp lệ: bị bỏ qua và được báo là thiếu tri thức, không dùng âm thầm. */
  invalid: { id: string; categoryId: string; errors: string[] }[];
}

export function toVersionRecords(rows: readonly CategoryKnowledgeVersionRow[]): VersionAdaptResult {
  const versions: KnowledgeVersionRecord[] = [];
  const invalid: VersionAdaptResult["invalid"] = [];
  for (const r of rows) {
    const checked = validatePayload(r.payload);
    if (!checked.ok) {
      invalid.push({ id: r.id, categoryId: r.category_id, errors: checked.errors });
      continue;
    }
    versions.push({
      id: r.id,
      category_id: r.category_id,
      version: r.version,
      revision: r.revision,
      state: r.state,
      origin: r.origin,
      payload: checked.value,
      content_hash: r.content_hash,
      change_reason: r.change_reason,
      created_by: r.created_by,
      created_at: r.created_at,
      updated_at: r.updated_at,
      approved_by: r.approved_by,
      approved_at: r.approved_at,
      approved_hash: r.approved_hash,
      approval_scope: r.approval_scope,
    });
  }
  return { versions, invalid };
}

/** Sản phẩm công khai theo danh mục, dùng đúng hàm projection công khai đã có. */
export function toPublicProductRefs(products: readonly SupplierProduct[], categories: readonly Category[]): PublicProductRef[] {
  const idBySlug = new Map(categories.map((c) => [c.slug, c.id]));
  const refs: PublicProductRef[] = [];
  for (const p of products) {
    const slug = publicProductCategorySlug(p as never, categories.map((c) => ({ ...c, id: c.id })) as never);
    const categoryId = slug ? idBySlug.get(slug) : undefined;
    if (!categoryId) continue;
    refs.push({ id: p.id, name: (p as { name?: string }).name ?? p.id, categoryId });
  }
  return refs;
}

export interface KnowledgeRequest extends Omit<ResolveInput, "categories" | "versions" | "publicProducts"> {}

export interface ResolvedKnowledge {
  result: ResolveResult;
  invalidVersions: VersionAdaptResult["invalid"];
  /** Chỉ các mục đã lọc theo allowlist. Đây là nguồn duy nhất của kinh nghiệm thương mại trong prompt. */
  aiExperiences: AiExperienceContext[];
  catalogFields: AiCatalogField[];
}

/**
 * Kinh nghiệm thương mại được phép vào AI context. Allowlist: chỉ khi
 * (1) phiên bản đang dùng là APPROVED, (2) danh mục đang công khai và chưa lưu trữ,
 * (3) usage = public, (4) confirmation = confirmed, (5) không phải dữ liệu mẫu.
 * Chỉ các trường ít nhạy cảm được gửi; bằng chứng nội bộ, người xác nhận, quyền sử dụng và mã không bao giờ gửi đi.
 */
export interface AiExperienceContext {
  title: string;
  experience: string;
  recommendation: string;
  buyerProblem: string;
  scope: string;
  reviewedOn: string | null;
  fromCategory: string;
  inherited: boolean;
}

export interface AiExperienceSelection {
  items: AiExperienceContext[];
  /** Số mục bị loại theo lý do. Dùng để kiểm thử và báo cáo, không đưa vào prompt. */
  excluded: Record<"not_approved" | "category_archived" | "category_unpublished" | "not_public_use" | "unconfirmed" | "sample", number>;
}

export function selectAiExperiences(input: {
  categories: readonly Category[];
  versionRows: readonly CategoryKnowledgeVersionRow[];
  categoryId: string;
  maxItems?: number;
}): AiExperienceSelection {
  const records = toCategoryRecords(input.categories);
  const byId = new Map(records.map((r) => [r.id, r]));
  const { versions } = toVersionRecords(input.versionRows);
  const excluded: AiExperienceSelection["excluded"] = { not_approved: 0, category_archived: 0, category_unpublished: 0, not_public_use: 0, unconfirmed: 0, sample: 0 };
  const items: AiExperienceContext[] = [];
  // Chuỗi: danh mục hiện tại, rồi các cha. Dừng nếu gặp vòng lặp.
  const chain: CategoryRecord[] = [];
  const seen = new Set<string>();
  let cur = byId.get(input.categoryId);
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    chain.push(cur);
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
  }
  for (const node of chain) {
    const inherited = node.id !== input.categoryId;
    if (node.archived) { excluded.category_archived++; continue; }
    if (!node.isPublished) { excluded.category_unpublished++; continue; }
    const ap = versions.find((v) => v.category_id === node.id && v.state === "APPROVED");
    if (!ap) { excluded.not_approved++; continue; }
    // Nhóm kinh nghiệm phải được phân loại công khai; dữ liệu chưa phân loại không đi ra AI.
    if (ap.payload.section_usage?.experiences !== "public") { excluded.not_public_use++; continue; }
    for (const e of ap.payload.commercial_experiences) {
      if (e.usage !== "public") { excluded.not_public_use++; continue; }
      if (e.confirmation !== "confirmed") { excluded.unconfirmed++; continue; }
      if (e.is_sample) { excluded.sample++; continue; }
      items.push({
        title: e.title, experience: e.experience, recommendation: e.recommendation, buyerProblem: e.buyer_problem,
        scope: e.scope, reviewedOn: e.reviewed_on, fromCategory: node.name, inherited,
      });
    }
  }
  return { items: items.slice(0, input.maxItems ?? 6), excluded };
}

/**
 * Thông số catalog công khai của chính danh mục (không gồm trường do nhà cung cấp tự thêm).
 * Chỉ tên, loại và lựa chọn; không có dữ liệu sản phẩm.
 */
export interface AiCatalogField { key: string; label: string; type: "select" | "text"; options: string[] }
export function catalogFieldsForAi(categories: readonly Category[], categoryId: string): AiCatalogField[] {
  const cat = categories.find((c) => c.id === categoryId);
  if (!cat || !isCategoryPublicForAi(cat)) return [];
  return (cat.product_fields ?? [])
    .filter((f) => !f.supplier_added)
    .map((f) => ({ key: f.key, label: f.label, type: f.type, options: [...(f.options ?? [])].slice(0, 40) }));
}

/**
 * Điểm vào duy nhất để các dịch vụ lấy tri thức đã phân giải.
 * Bản đã duyệt được CHIẾU qua allowlist trước khi vào resolver; bản khác (nháp, chờ duyệt, đã thay thế)
 * được thay bằng payload rỗng, nên không thể đi vào prompt dù resolver có đọc chúng.
 */
export function resolveFromStoredData(input: {
  categories: readonly Category[];
  versionRows: readonly CategoryKnowledgeVersionRow[];
  products?: readonly SupplierProduct[];
  request: KnowledgeRequest;
}): ResolvedKnowledge {
  const { versions, invalid } = toVersionRecords(input.versionRows);
  // Danh mục không công khai (archived, status/is_published mâu thuẫn, không tồn tại): không gửi tri thức của nó.
  const publicIds = new Set(input.categories.filter(isCategoryPublicForAi).map((c) => c.id));
  const aiVersions = versions.map((v) => ({
    ...v,
    payload: v.state === "APPROVED" && publicIds.has(v.category_id) ? projectPayloadForAi(v.payload) : structuredClone(EMPTY_PAYLOAD),
  }));
  const result = resolveContentKnowledge({
    ...input.request,
    knowledgeBudget: input.request.knowledgeBudget ?? DEFAULT_KNOWLEDGE_BUDGET,
    categories: toCategoryRecords(input.categories),
    versions: aiVersions,
    publicProducts: input.products ? toPublicProductRefs(input.products, input.categories) : [],
  });
  const aiExperiences = selectAiExperiences({ categories: input.categories, versionRows: input.versionRows, categoryId: input.request.categoryId }).items;
  const catalogFields = catalogFieldsForAi(input.categories, input.request.categoryId);
  return { result, invalidVersions: invalid, aiExperiences, catalogFields };
}

function list(title: string, items: readonly { text: string; from?: string }[]): string[] {
  if (items.length === 0) return [];
  return [title, ...items.map((i) => `- ${i.text}`)];
}

/**
 * Khối văn bản đưa vào prompt. Không có ID, băm, JSON hay tên bảng.
 * Chỉ chứa khẳng định mà bài viết được phép đưa ra (claimScope) và các giới hạn an toàn.
 */
export function renderKnowledgeForPrompt(result: ResolveResult, budget = DEFAULT_KNOWLEDGE_BUDGET, experiences: readonly AiExperienceContext[] = [], catalogFields: readonly AiCatalogField[] = []): { text: string; truncated: boolean } {
  const lines: string[] = [];
  lines.push(`Claim scope: ${result.claimScope}. Readiness: ${result.readiness.status}.`);
  if (result.claimScope !== "category_approved") {
    lines.push("Do NOT state category-specific technical thresholds, certifications, regulations or food-safety conclusions unless an evidence item states them.");
  }
  lines.push(...list("Global safeguards:", result.globalPolicies.safeguards.map((g) => ({ text: g.rule }))));
  const ck = result.categoryKnowledge;
  if (ck?.industryOverview) lines.push(`Industry overview: ${JSON.stringify(ck.industryOverview).slice(0, 600)}`);
  lines.push(...list("Terminology:", (ck?.terminology ?? []).map((t) => {
    const x = t as { term?: string; definition?: string };
    return { text: `${x.term ?? ""}: ${x.definition ?? ""}` };
  })));
  lines.push(...list("Buyer questions:", result.buyerQuestions));
  lines.push(...list("Sourcing checklist:", ck?.sourcingChecklists ?? []));
  lines.push(...list("Procurement priorities:", ck?.procurementPriorities ?? []));
  lines.push(...list("Commercial risks:", result.commercialRisks));
  if (catalogFields.length) {
    lines.push(...list("Catalog attributes of this category (public; names only, do not invent values):", catalogFields.map((f) => ({
      text: `${f.label} (${f.type === "select" ? `options: ${f.options.join(", ")}` : "free text"})`,
    }))));
  }
  if (experiences.length) {
    lines.push("Practical commercial observations (from past orders and sourcing work; NOT industry-wide rules; NOT Vexim Global's own claims unless the text says so; apply only within the stated scope):");
    for (const e of experiences) {
      const parts = [`- ${e.title}: ${e.experience}`];
      if (e.buyerProblem) parts.push(`Buyer issue: ${e.buyerProblem}`);
      if (e.recommendation) parts.push(`Recommendation: ${e.recommendation}`);
      if (e.scope) parts.push(`Scope: ${e.scope}`);
      if (e.inherited) parts.push(`(from parent category ${e.fromCategory})`);
      lines.push(parts.join(" "));
    }
  }
  lines.push(...list("Editorial guidance:", ck?.editorialGuidance ?? []));
  lines.push(...list("Comparable attributes (only these may be compared):", result.comparisonRules.comparableAttributeKeys.map((k) => ({ text: k }))));
  lines.push(...list("Prohibited assumptions:", result.prohibitedAssumptions.map((p) => ({ text: p.label }))));
  lines.push(...list("Excluded terms (do not use):", result.excludedTerms));
  if (result.missingKnowledge.length) lines.push(...list("Missing knowledge (state as unknown, do not invent):", result.missingKnowledge.map((m) => ({ text: m }))));
  let text = lines.join("\n");
  const truncated = text.length > budget;
  if (truncated) text = text.slice(0, budget);
  return { text, truncated };
}
