/**
 * Cầu nối giữa dữ liệu lưu trữ (categories, category_knowledge_versions) và resolver thuần.
 * Không truy vấn DB ở đây: người gọi nạp dữ liệu qua DataStore rồi truyền vào.
 */
import type { Category, SupplierProduct } from "@/lib/types";
import type { CategoryKnowledgeVersionRow } from "@/lib/db/types";
import { validatePayload, type CategoryKnowledgePayload } from "@/lib/content-knowledge/schema";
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
export function toCategoryRecords(categories: readonly Category[]): CategoryRecord[] {
  return categories.map((c) => {
    const status = (c as { status?: string }).status;
    return {
      id: c.id,
      slug: c.slug,
      parent_id: c.parent_id ?? null,
      archived: status === "archived",
      name: nameOf(c),
      isPublished: status === "published" || (status === undefined && c.is_published === true),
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
}

/** Điểm vào duy nhất để các dịch vụ lấy tri thức đã phân giải. */
export function resolveFromStoredData(input: {
  categories: readonly Category[];
  versionRows: readonly CategoryKnowledgeVersionRow[];
  products?: readonly SupplierProduct[];
  request: KnowledgeRequest;
}): ResolvedKnowledge {
  const { versions, invalid } = toVersionRecords(input.versionRows);
  const result = resolveContentKnowledge({
    ...input.request,
    knowledgeBudget: input.request.knowledgeBudget ?? DEFAULT_KNOWLEDGE_BUDGET,
    categories: toCategoryRecords(input.categories),
    versions,
    publicProducts: input.products ? toPublicProductRefs(input.products, input.categories) : [],
  });
  return { result, invalidVersions: invalid };
}

function list(title: string, items: readonly { text: string; from?: string }[]): string[] {
  if (items.length === 0) return [];
  return [title, ...items.map((i) => `- ${i.text}`)];
}

/**
 * Khối văn bản đưa vào prompt. Không có ID, băm, JSON hay tên bảng.
 * Chỉ chứa khẳng định mà bài viết được phép đưa ra (claimScope) và các giới hạn an toàn.
 */
export function renderKnowledgeForPrompt(result: ResolveResult, budget = DEFAULT_KNOWLEDGE_BUDGET): { text: string; truncated: boolean } {
  const lines: string[] = [];
  lines.push(`Claim scope: ${result.claimScope}. Readiness: ${result.readiness.status}.`);
  if (result.claimScope !== "category_approved") {
    lines.push("Do NOT state category-specific technical thresholds, certifications, regulations or food-safety conclusions. Use general B2B wording only.");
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
