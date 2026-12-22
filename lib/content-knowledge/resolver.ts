/**
 * Bộ phân giải tri thức nội dung (Phase 4B.2). Hàm thuần: nhận dữ liệu đã nạp, trả kết quả có cấu trúc.
 *
 * - Không gọi AI, không gọi mạng. Dữ liệu nạp từ DataStore do service truyền vào.
 * - Chỉ dùng phiên bản ĐÃ DUYỆT. Bản nháp hoặc chờ duyệt không bao giờ vào ngữ cảnh.
 * - Khóa là `categoryId`. Không dùng slug trong logic. Slug chỉ để hiển thị.
 * - Chỉ đưa vào các mục liên quan đến `taskType`, trong `knowledgeBudget`. Bảo vệ toàn cục luôn có mặt.
 * - Vân tay chỉ phụ thuộc vào phiên bản đã dùng, phiên bản chính sách và loại tác vụ.
 */
import { sha256, stableJson } from "@/lib/seo-kb/kb-core";
import { CRITICAL_FIELDS, TRADE_KNOWLEDGE, GLOBAL_SAFEGUARDS, GLOBAL_POLICY_VERSION, KNOWLEDGE_MODEL_VERSION, type KnowledgeTaskType, KNOWLEDGE_TASK_TYPES } from "@/lib/content-knowledge/policy";
import { resolveAncestry, type CategoryNode } from "@/lib/content-knowledge/hierarchy";
import { mergeKnowledge, type EffectiveKnowledge, type KnowledgeLevel, type Conflict, type Exclusion, type Item } from "@/lib/content-knowledge/merge";
import { discoverAttributes, comparableAttributes, type AttributeDefinition, type ProductFieldLike } from "@/lib/content-knowledge/attributes";
import { canonicalPayload, type CategoryKnowledgePayload, type ApprovalScope, type KnowledgeSource, type KnowledgeEvidenceRequirement, type KnowledgeRegulatoryTopic, type KnowledgeImageGuideline, type KnowledgeProhibition } from "@/lib/content-knowledge/schema";

export const RESOLVER_VERSION = "knowledge-resolver-4b2.1";
export const DEFAULT_KNOWLEDGE_BUDGET = 6000;

/** Trạng thái biên tập của một phiên bản đã lưu. */
export type VersionState = "DRAFT" | "PENDING_REVIEW" | "APPROVED" | "REJECTED" | "SUPERSEDED" | "ARCHIVED";

/** Trạng thái vận hành (hiển thị cho biên tập viên). Tách khỏi trạng thái duyệt. */
export type Readiness = "GENERAL_ONLY" | "INHERITED" | "INCOMPLETE" | "PENDING_REVIEW" | "APPROVED" | "REVIEW_REQUIRED" | "ARCHIVED";

export const READINESS_MESSAGE_VI: Record<Readiness, string> = {
  GENERAL_ONLY: "Danh mục này đang sử dụng kiến thức chung.",
  INHERITED: "Đã kế thừa kiến thức từ ngành hàng cha.",
  INCOMPLETE: "Kiến thức ngành hàng cần bổ sung.",
  PENDING_REVIEW: "Kiến thức đang chờ duyệt.",
  APPROVED: "Đã duyệt kiến thức ngành hàng.",
  REVIEW_REQUIRED: "Thông tin chuyên ngành cần được xác nhận.",
  ARCHIVED: "Danh mục đã lưu trữ. Không dùng kiến thức này cho bài mới.",
};

export interface KnowledgeVersionRecord {
  id: string;
  category_id: string;
  version: number;
  revision: number;
  state: VersionState;
  origin: "manual" | "ai_proposal";
  payload: CategoryKnowledgePayload;
  content_hash: string;
  change_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  approved_by: string | null;
  approved_at: string | null;
  approved_hash: string | null;
  approval_scope: ApprovalScope | null;
}

export interface CategoryRecord extends CategoryNode {
  name: string;
  isPublished: boolean;
  productFields: ProductFieldLike[];
}

export interface PublicProductRef { id: string; name: string; categoryId: string }

export interface ResolveInput {
  categoryId: string;
  taskType: KnowledgeTaskType;
  language?: string;
  searchIntent?: string | null;
  targetMarket?: string | null;
  productIds?: string[];
  knowledgeBudget?: number;
  /** `public`: không trả về bất kỳ tri thức nội bộ nào. */
  audience?: "internal" | "public";
  categories: readonly CategoryRecord[];
  versions: readonly KnowledgeVersionRecord[];
  /** Sản phẩm công khai, đã lọc bằng hàm projection được phép. Resolver không tự truy vấn sản phẩm. */
  publicProducts?: readonly PublicProductRef[];
  now?: Date;
}

/** Mục danh sách kèm nguồn gốc để biên tập viên biết mục đến từ đâu. */
export interface ListOut { text: string; from: string; inherited: boolean; conflict: boolean }
/** Mục có cấu trúc kèm nguồn gốc (phẳng). */
export type Provenance = { from: string; inherited: boolean; conflict: boolean };
export type Flat<T> = T & Provenance;

export interface Section { name: string; priority: number; value: unknown; mandatory: boolean }

export interface ResolveResult {
  resolverVersion: string;
  taskType: KnowledgeTaskType;
  categoryId: string;
  found: boolean;
  globalPolicies: { version: string; safeguards: typeof GLOBAL_SAFEGUARDS };
  tradeKnowledge: typeof TRADE_KNOWLEDGE | null;
  categoryPath: { id: string; name: string; archived: boolean }[];
  inheritedFrom: { categoryId: string; version: number; contentHash: string }[];
  readiness: { status: Readiness; messageVi: string };
  editorialState: VersionState | "NONE";
  /** Phạm vi khẳng định mà bài viết được phép đưa ra. */
  claimScope: "general_b2b" | "category_approved" | "specialist_required";
  categoryKnowledge: { industryOverview: unknown; terminology: unknown[]; sourcingChecklists: ListOut[]; procurementPriorities: ListOut[]; editorialGuidance: ListOut[] } | null;
  technicalAttributes: AttributeDefinition[];
  buyerQuestions: ListOut[];
  commercialRisks: ListOut[];
  comparisonRules: { criteria: EffectiveKnowledge["comparisonCriteria"]; units: EffectiveKnowledge["measurementUnits"]; comparableAttributeKeys: string[]; canCompare: boolean };
  approvedSources: Flat<KnowledgeSource>[];
  evidenceRequirements: Flat<KnowledgeEvidenceRequirement>[];
  regulatoryTopics: Flat<KnowledgeRegulatoryTopic>[];
  mediaGuidelines: Flat<KnowledgeImageGuideline>[];
  prohibitedAssumptions: Flat<KnowledgeProhibition>[];
  excludedTerms: ListOut[];
  publicMarketplaceFacts: { categoryPublished: boolean; publicProductCount: number; products: PublicProductRef[] };
  missingKnowledge: string[];
  conflicts: Conflict[];
  exclusions: Exclusion[];
  expiredSources: { id: string; title: string; expiresAt: string }[];
  truncatedSections: string[];
  knowledgeVersions: { categoryId: string; versionId: string; version: number; contentHash: string }[];
  knowledgeFingerprint: string;
}

const TASK_SECTIONS: Record<KnowledgeTaskType, readonly string[]> = {
  TOPIC_DISCOVERY: ["buyerQuestions", "procurementPriorities", "terminology"],
  RESEARCH: ["approvedSources", "evidenceRequirements", "regulatoryTopics", "buyerQuestions", "prohibitedAssumptions", "industryOverview"],
  CONTENT_BRIEF: ["terminology", "buyerQuestions", "commercialRisks", "evidenceRequirements", "technicalAttributes", "approvedSources", "sourcingChecklists", "procurementPriorities", "regulatoryTopics", "industryOverview"],
  ARTICLE_WRITING: ["industryOverview", "terminology", "buyerQuestions", "sourcingChecklists", "prohibitedAssumptions", "excludedTerms", "editorialGuidance", "evidenceRequirements", "regulatoryTopics", "technicalAttributes"],
  EDITORIAL_REVIEW: ["prohibitedAssumptions", "excludedTerms", "evidenceRequirements", "regulatoryTopics", "terminology", "technicalAttributes"],
  CONTEXTUAL_EDITING: ["terminology", "technicalAttributes", "prohibitedAssumptions", "excludedTerms"],
  PRODUCT_COMPARISON: ["comparisonRules", "technicalAttributes", "evidenceRequirements", "commercialRisks"],
  INTERNAL_LINKING: [],
  MEDIA_MATCHING: ["mediaGuidelines", "prohibitedAssumptions", "evidenceRequirements"],
  IMAGE_GENERATION: ["mediaGuidelines", "prohibitedAssumptions", "evidenceRequirements"],
  INFOGRAPHIC_GENERATION: ["mediaGuidelines", "prohibitedAssumptions", "evidenceRequirements", "comparisonRules"],
};

/** Mức ưu tiên khi cắt theo ngân sách (số nhỏ được giữ trước). Bảo vệ toàn cục không bao giờ bị cắt. */
const SECTION_PRIORITY: Record<string, number> = {
  prohibitedAssumptions: 0, regulatoryTopics: 1, evidenceRequirements: 2, excludedTerms: 3, terminology: 4,
  technicalAttributes: 5, approvedSources: 6, buyerQuestions: 7, comparisonRules: 8, mediaGuidelines: 9,
  sourcingChecklists: 10, commercialRisks: 11, procurementPriorities: 12, editorialGuidance: 13, industryOverview: 14,
};

export function resolveContentKnowledge(input: ResolveInput): ResolveResult {
  const now = input.now ?? new Date();
  const budget = input.knowledgeBudget ?? DEFAULT_KNOWLEDGE_BUDGET;
  const categories = input.categories;
  const nameOf = new Map(categories.map((c) => [c.id, c.name]));
  const ancestry = resolveAncestry(categories, input.categoryId);
  const leaf = categories.find((c) => c.id === input.categoryId) ?? null;
  const publicProducts = (input.publicProducts ?? []).filter((p) => p.categoryId === input.categoryId);
  const missingKnowledge: string[] = [];

  const publicFacts = {
    categoryPublished: !!leaf?.isPublished && !leaf?.archived,
    publicProductCount: publicProducts.length,
    products: publicProducts,
  };
  const empty = (status: Readiness, editorial: ResolveResult["editorialState"]): ResolveResult => ({
    resolverVersion: RESOLVER_VERSION, taskType: input.taskType, categoryId: input.categoryId, found: !!leaf,
    globalPolicies: { version: GLOBAL_POLICY_VERSION, safeguards: GLOBAL_SAFEGUARDS },
    tradeKnowledge: input.audience === "public" ? null : TRADE_KNOWLEDGE,
    categoryPath: [], inheritedFrom: [], readiness: { status, messageVi: READINESS_MESSAGE_VI[status] }, editorialState: editorial,
    claimScope: "general_b2b", categoryKnowledge: null, technicalAttributes: [], buyerQuestions: [], commercialRisks: [],
    comparisonRules: { criteria: [], units: [], comparableAttributeKeys: [], canCompare: false },
    approvedSources: [], evidenceRequirements: [], regulatoryTopics: [], mediaGuidelines: [], prohibitedAssumptions: [], excludedTerms: [],
    publicMarketplaceFacts: publicFacts, missingKnowledge: leaf ? missingKnowledge : ["Không tìm thấy danh mục."], conflicts: [], exclusions: [],
    expiredSources: [], truncatedSections: [], knowledgeVersions: [],
    knowledgeFingerprint: sha256(stableJson({ resolver: RESOLVER_VERSION, policy: GLOBAL_POLICY_VERSION, model: KNOWLEDGE_MODEL_VERSION, task: input.taskType, categoryId: input.categoryId, found: !!leaf, status })),
  });

  if (!leaf) return empty("GENERAL_ONLY", "NONE");
  if (!(KNOWLEDGE_TASK_TYPES as readonly string[]).includes(input.taskType)) throw new Error("Loại tác vụ không được hỗ trợ.");

  const path = ancestry.path;
  if (ancestry.missingParentId) missingKnowledge.push("Thiếu danh mục cha trong dữ liệu. Đang dùng kiến thức của danh mục hiện tại.");
  if (ancestry.cycle) missingKnowledge.push("Cấu trúc danh mục có vòng lặp. Cần sửa cây danh mục trước khi dùng kiến thức kế thừa.");
  const archivedNodes = path.filter((n) => n.archived);
  if (archivedNodes.length > 0) missingKnowledge.push(`Có danh mục đã lưu trữ trong chuỗi cha (${archivedNodes.map((n) => nameOf.get(n.id) ?? n.id).join(", ")}). Kiến thức của các danh mục này không được kế thừa.`);

  // Phiên bản đã duyệt cho từng danh mục trong chuỗi (không lấy bản nháp).
  const approvedFor = (categoryId: string): KnowledgeVersionRecord | null => {
    const rows = input.versions.filter((v) => v.category_id === categoryId && v.state === "APPROVED");
    return rows.sort((a, b) => b.version - a.version)[0] ?? null;
  };
  const usableNodes = path.filter((n) => !n.archived);
  const approvedNodes = usableNodes.map((n) => ({ node: n, version: approvedFor(n.id) })).filter((x): x is { node: CategoryNode; version: KnowledgeVersionRecord } => x.version !== null);

  // Nguồn hết hạn: không dùng làm bằng chứng. Nguồn chỉ cần rà soát thì vẫn dùng, có đánh dấu.
  const expiredSources: ResolveResult["expiredSources"] = [];
  const levels: KnowledgeLevel[] = approvedNodes.map(({ node, version }) => {
    const keep = version.payload.approved_sources.filter((s) => {
      if (s.expires_at && Date.parse(s.expires_at) < now.getTime()) {
        expiredSources.push({ id: s.id, title: s.title, expiresAt: s.expires_at });
        return false;
      }
      return true;
    });
    return { categoryId: node.id, payload: { ...version.payload, approved_sources: keep } };
  });
  if (expiredSources.length > 0) missingKnowledge.push(`Có ${expiredSources.length} nguồn đã hết hạn, không dùng làm bằng chứng cho đến khi được rà soát lại.`);

  const effective = mergeKnowledge(levels, input.categoryId);
  const fieldSources = usableNodes.map((n) => ({ categoryId: n.id, fields: categories.find((c) => c.id === n.id)?.productFields ?? [] }));
  const attributes = discoverAttributes(fieldSources, effective.attributeNotes, input.categoryId);
  const comparable = comparableAttributes(attributes);
  const canCompare = comparable.length > 0 || effective.measurementUnits.length > 0;

  // Trạng thái sẵn sàng.
  const own = input.versions
    .filter((v) => v.category_id === input.categoryId && v.state !== "ARCHIVED" && v.state !== "SUPERSEDED" && v.state !== "REJECTED")
    .sort((a, b) => b.version - a.version)[0] ?? null;
  const ownApproved = approvedNodes.find((x) => x.node.id === input.categoryId)?.version ?? null;
  const inheritedApproved = approvedNodes.some((x) => x.node.id !== input.categoryId);
  const regulatoryNeedsSpecialist = effective.regulatoryTopics.length > 0 && approvedNodes.some((x) => x.version.approval_scope !== "specialist");
  const expiredSpecialist = expiredSources.length > 0 && effective.regulatoryTopics.length > 0;
  const conflictCount = effective.conflicts.length;
  let readiness: Readiness;
  let editorialState: ResolveResult["editorialState"] = own ? own.state : "NONE";
  if (leaf.archived) readiness = "ARCHIVED";
  else if (ownApproved && (regulatoryNeedsSpecialist || expiredSpecialist || conflictCount > 0)) readiness = "REVIEW_REQUIRED";
  else if (ownApproved) readiness = "APPROVED";
  else if (own?.state === "PENDING_REVIEW") readiness = "PENDING_REVIEW";
  else if (inheritedApproved && (regulatoryNeedsSpecialist || expiredSpecialist || conflictCount > 0)) readiness = "REVIEW_REQUIRED";
  else if (inheritedApproved) readiness = "INHERITED";
  else if (own?.state === "DRAFT") readiness = "INCOMPLETE";
  else readiness = "GENERAL_ONLY";
  if (!ownApproved && !inheritedApproved && !own) editorialState = "NONE";
  if (!ownApproved && !inheritedApproved) missingKnowledge.push("Chưa có kiến thức ngành được duyệt. Chỉ dùng hướng dẫn B2B chung.");

  for (const field of CRITICAL_FIELDS) {
    const empty_ = field === "industry_overview" ? !effective.industryOverview : effective.lists.buyer_questions.length === 0;
    if (empty_ && (ownApproved || inheritedApproved)) missingKnowledge.push(`Thiếu: ${field === "industry_overview" ? "tổng quan ngành hàng" : "câu hỏi người mua"}.`);
  }
  if (input.taskType === "PRODUCT_COMPARISON" && !canCompare) missingKnowledge.push("Cần bổ sung thông số để so sánh sản phẩm.");
  if (conflictCount > 0) missingKnowledge.push(`Có ${conflictCount} mục xung đột giữa các danh mục. Các mục này không được dùng tự động.`);

  const claimScope: ResolveResult["claimScope"] =
    readiness === "GENERAL_ONLY" || readiness === "PENDING_REVIEW" || readiness === "INCOMPLETE" ? "general_b2b"
    : (effective.regulatoryTopics.length > 0 && (regulatoryNeedsSpecialist || expiredSpecialist)) ? "specialist_required"
    : readiness === "ARCHIVED" ? "general_b2b"
    : "category_approved";

  // Phần nội dung theo tác vụ, trong ngân sách.
  const sections: Section[] = [];
  const wanted = new Set(TASK_SECTIONS[input.taskType]);
  const add = (name: string, value: unknown, mandatory = false) => {
    if (!wanted.has(name) && !mandatory) return;
    if (value === null || value === undefined) return;
    if (Array.isArray(value) && value.length === 0) return;
    sections.push({ name, priority: SECTION_PRIORITY[name] ?? 50, value, mandatory });
  };
  // Mục theo tác vụ: nếu không có trong danh sách của tác vụ thì bỏ qua (không nhồi kiến thức không liên quan).
  add("prohibitedAssumptions", effective.prohibitedAssumptions.map(strip), true);
  add("excludedTerms", effective.excludedTerms.map(stripText));
  add("regulatoryTopics", effective.regulatoryTopics.map(strip));
  add("evidenceRequirements", effective.evidenceRequirements.map(strip));
  add("terminology", effective.terminology.map(strip));
  add("technicalAttributes", attributes.filter((a) => !a.conflict));
  add("approvedSources", effective.approvedSources.filter((s) => !s.conflict).map(strip));
  add("buyerQuestions", effective.lists.buyer_questions.map(stripText));
  add("comparisonRules", { criteria: effective.comparisonCriteria.map(strip), units: effective.measurementUnits.map(strip), comparableAttributeKeys: comparable.map((a) => a.key), canCompare });
  add("mediaGuidelines", effective.imageGuidelines.map(strip));
  add("sourcingChecklists", effective.lists.sourcing_checklists.map(stripText));
  add("commercialRisks", effective.lists.commercial_risks.map(stripText));
  add("procurementPriorities", effective.lists.procurement_priorities.map(stripText));
  add("editorialGuidance", effective.lists.editorial_guidance.map(stripText));
  add("industryOverview", effective.industryOverview ? { text: effective.industryOverview.value, from: effective.industryOverview.from } : null);

  const included: Record<string, unknown> = {};
  const truncatedSections: string[] = [];
  let used = 0;
  for (const s of [...sections].sort((a, b) => a.priority - b.priority)) {
    const size = JSON.stringify(s.value).length;
    if (!s.mandatory && used + size > budget) { truncatedSections.push(s.name); continue; }
    used += size;
    included[s.name] = s.value;
  }
  if (truncatedSections.length > 0) missingKnowledge.push(`Một số mục bị bớt do giới hạn ngữ cảnh: ${truncatedSections.join(", ")}.`);

  // Các trường trả ra. Với tác vụ không liên quan, để trống thay vì nhồi dữ liệu.
  const pick = <T>(name: string, fallback: T): T => (name in included ? (included[name] as T) : fallback);

  const versionsUsed = approvedNodes.map(({ node, version }) => ({
    categoryId: node.id, versionId: version.id, version: version.version, contentHash: version.content_hash,
  }));
  const inheritedFrom = approvedNodes.filter((x) => x.node.id !== input.categoryId).map((x) => ({ categoryId: x.node.id, version: x.version.version, contentHash: x.version.content_hash }));

  const fingerprint = sha256(stableJson({
    resolver: RESOLVER_VERSION,
    model: KNOWLEDGE_MODEL_VERSION,
    policy: GLOBAL_POLICY_VERSION,
    task: input.taskType,
    path: path.map((n) => n.id),
    versions: versionsUsed.map((v) => [v.categoryId, v.versionId, v.version, v.contentHash]),
    attributes: attributes.map((a) => [a.key, a.dataType, a.unit, a.comparable]),
    sections: Object.keys(included).sort(),
    expiredSources: expiredSources.map((e) => e.id).sort(),
  }));

  const publicOnly = input.audience === "public";
  const result: ResolveResult = {
    resolverVersion: RESOLVER_VERSION,
    taskType: input.taskType,
    categoryId: input.categoryId,
    found: true,
    globalPolicies: { version: GLOBAL_POLICY_VERSION, safeguards: GLOBAL_SAFEGUARDS },
    tradeKnowledge: publicOnly ? null : TRADE_KNOWLEDGE,
    categoryPath: path.map((n) => ({ id: n.id, name: nameOf.get(n.id) ?? n.id, archived: n.archived })),
    inheritedFrom,
    readiness: { status: readiness, messageVi: READINESS_MESSAGE_VI[readiness] },
    editorialState,
    claimScope,
    categoryKnowledge: publicOnly ? null : {
      industryOverview: pick("industryOverview", null),
      terminology: pick("terminology", [] as unknown[]),
      sourcingChecklists: pick("sourcingChecklists", [] as ListOut[]),
      procurementPriorities: pick("procurementPriorities", [] as ListOut[]),
      editorialGuidance: pick("editorialGuidance", [] as ListOut[]),
    },
    technicalAttributes: publicOnly ? [] : pick("technicalAttributes", [] as AttributeDefinition[]),
    buyerQuestions: publicOnly ? [] : pick("buyerQuestions", [] as ListOut[]),
    commercialRisks: publicOnly ? [] : pick("commercialRisks", [] as ListOut[]),
    comparisonRules: publicOnly ? { criteria: [], units: [], comparableAttributeKeys: [], canCompare: false } : pick("comparisonRules", { criteria: [], units: [], comparableAttributeKeys: [], canCompare }),
    approvedSources: publicOnly ? [] : pick("approvedSources", [] as Flat<KnowledgeSource>[]),
    evidenceRequirements: publicOnly ? [] : pick("evidenceRequirements", [] as Flat<KnowledgeEvidenceRequirement>[]),
    regulatoryTopics: publicOnly ? [] : pick("regulatoryTopics", [] as Flat<KnowledgeRegulatoryTopic>[]),
    mediaGuidelines: publicOnly ? [] : pick("mediaGuidelines", [] as Flat<KnowledgeImageGuideline>[]),
    prohibitedAssumptions: publicOnly ? [] : pick("prohibitedAssumptions", [] as Flat<KnowledgeProhibition>[]),
    excludedTerms: publicOnly ? [] : pick("excludedTerms", [] as ListOut[]),
    publicMarketplaceFacts: publicFacts,
    missingKnowledge,
    conflicts: effective.conflicts,
    exclusions: effective.exclusions,
    expiredSources,
    truncatedSections,
    knowledgeVersions: versionsUsed,
    knowledgeFingerprint: fingerprint,
  };
  return result;
}

function stripText(item: Item<string>): ListOut {
  return { text: item.value, from: item.from, inherited: item.inherited, conflict: item.conflict };
}

function strip<T>(item: Item<T>): T & { from: string; inherited: boolean; conflict: boolean } {
  return { ...(item.value as object), from: item.from, inherited: item.inherited, conflict: item.conflict } as T & { from: string; inherited: boolean; conflict: boolean };
}

/** Bản đã băm của payload dùng để so khớp nội dung. Không chứa metadata không liên quan. */
export function payloadHash(payload: CategoryKnowledgePayload): string {
  return sha256(stableJson(canonicalPayload(payload)));
}
