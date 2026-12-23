import { createHash } from "node:crypto";
import type { ResolveResult } from "@/lib/content-knowledge/resolver";
import type { SectionKey } from "@/lib/content-knowledge/schema";

/**
 * Theo dõi "kiến thức đã dùng" cho đề cương (Phase 4B.2C).
 *
 * Snapshot ghi lại từng phần kiến thức THỰC SỰ được đưa vào đề cương (phần có nội dung sau khi lọc),
 * dưới dạng digest SHA-256. Không lưu nội dung, nội bộ, ghi chú hay dữ liệu hạn chế.
 * Giao diện không hiển thị hash, digest, ID hay tên bảng.
 *
 * Phân loại (xem compareKnowledgeUsage và gateFor):
 * - A (none): không có phần đã dùng nào đổi; metadata, version ID hay phần không dùng đổi không tính.
 * - B (important): phần đã dùng đổi nội dung hiệu lực. Cần rà soát và nghiên cứu lại trước khi duyệt hoặc viết.
 * - C (blocking): phần đã dùng bị thu hồi quyền dùng, bằng chứng bắt buộc mất, nguồn bắt buộc bị thu hồi
 *   hoặc hết hạn, hoặc điều kiện bắt buộc không xác minh được. Chặn ở server.
 */

export const KNOWLEDGE_USAGE_VERSION = 3 as const;

/** Khóa phần kiến thức đã dùng. Thứ tự không quan trọng; digest mới quyết định thay đổi. */
export const USED_SECTION_KEYS = [
  "industryOverview", "terminology", "buyerQuestions", "sourcingChecklists", "procurementPriorities",
  "commercialRisks", "editorialGuidance", "prohibitedAssumptions", "excludedTerms", "technicalAttributes",
  "comparableKeys", "evidenceRequirements", "regulatoryTopics", "requiredSources", "experiences", "catalogFields",
] as const;
export type UsedSectionKey = (typeof USED_SECTION_KEYS)[number];

/** Nhóm nguyên nhân cho B, dùng để giải thích; không hiển thị mã. */
const SECTION_CAUSE: Record<UsedSectionKey, "specs" | "commercial" | "expert" | "evidence"> = {
  industryOverview: "expert", terminology: "expert", buyerQuestions: "expert", sourcingChecklists: "commercial",
  procurementPriorities: "commercial", commercialRisks: "commercial", editorialGuidance: "expert",
  prohibitedAssumptions: "expert", excludedTerms: "expert", technicalAttributes: "specs", comparableKeys: "specs",
  evidenceRequirements: "evidence", regulatoryTopics: "evidence", requiredSources: "evidence", experiences: "commercial",
  catalogFields: "specs",
};

/** Nhóm quyền sử dụng (section_usage) mà mỗi phần đã dùng phụ thuộc vào. Không có nhóm = được kiểm ở chỗ khác. */
export const SECTION_PERMISSION_GROUP: Record<UsedSectionKey, SectionKey | null> = {
  industryOverview: "overview", terminology: "terminology", buyerQuestions: "buyer_questions",
  sourcingChecklists: "commercial_terms", procurementPriorities: "commercial_terms", commercialRisks: "risks",
  prohibitedAssumptions: "risks", editorialGuidance: "notes", excludedTerms: "notes",
  // Thuộc tính và tiêu chí so sánh suy ra từ trường sản phẩm của danh mục, không phải từ nhóm section_usage.
  technicalAttributes: null, comparableKeys: null,
  evidenceRequirements: "standards", regulatoryTopics: "standards", requiredSources: "sources",
  experiences: "experiences", catalogFields: null,
};

/**
 * Quyền công khai hiện tại cho từng phần đã dùng, lấy từ các bản ĐÃ DUYỆT trong chuỗi danh mục.
 * Phần có quyền công khai ở bất kỳ bản nào của chuỗi = true. Không có nhóm quyền = true (kiểm ở cổng danh mục).
 */
export function permissionsFor(
  rows: readonly { category_id: string; state: string; payload: unknown }[],
  categoryIds: readonly string[],
): Partial<Record<UsedSectionKey, boolean>> {
  const ids = new Set(categoryIds);
  const approved = rows.filter((r) => r.state === "APPROVED" && ids.has(r.category_id));
  const out: Partial<Record<UsedSectionKey, boolean>> = {};
  for (const key of USED_SECTION_KEYS) {
    const group = SECTION_PERMISSION_GROUP[key];
    out[key] = group === null ? true : approved.some((r) => (r.payload as { section_usage?: Partial<Record<SectionKey, string>> } | null)?.section_usage?.[group] === "public");
  }
  return out;
}

export interface KnowledgeUsageVersion {
  categoryId: string;
  versionId: string;
  version: number;
  contentHash: string;
  name: string;
  /** true nếu bản này không thuộc ngành đang lập đề cương (kế thừa từ cha). */
  inherited: boolean;
}

export interface KnowledgeUsageAttribute {
  label: string;
  unit: string | null;
}

export interface KnowledgeUsage {
  version: typeof KNOWLEDGE_USAGE_VERSION;
  resolvedAt: string;
  resolverVersion: string;
  policyVersion: string;
  /** Digest của toàn bộ đoạn tri thức gửi cho AI. Dùng để xác nhận nhanh: giống thì không đổi. */
  promptDigest: string;
  /** Digest từng phần đã dùng (chỉ phần có nội dung). */
  sections: Partial<Record<UsedSectionKey, string>>;
  /** Nguồn bắt buộc: chỉ có khi ngành có yêu cầu bằng chứng hoặc chủ đề pháp lý. */
  requiredSourceIds: string[];
  industry: { categoryId: string; name: string } | null;
  category: { categoryId: string; name: string } | null;
  path: { categoryId: string; name: string; archived: boolean }[];
  versions: KnowledgeUsageVersion[];
  /** Chỉ thuộc tính công khai (nhãn và đơn vị). */
  attributes: KnowledgeUsageAttribute[];
  expiredSourceIds: string[];
  /** Quyền công khai hiện tại của từng phần đã dùng (false = đã bị thu hồi quyền). */
  permissions: Partial<Record<UsedSectionKey, boolean>>;
}

export type KnowledgeChangeLevel = "none" | "important" | "blocking" | "unrecorded";

export interface KnowledgeChange {
  level: KnowledgeChangeLevel;
  /** Mã lý do nội bộ, không hiển thị trực tiếp. */
  reasons: string[];
}

export function promptDigest(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Bỏ metadata nguồn gốc (nhãn kế thừa, phiên bản, hash) để chỉ so sánh nội dung hiệu lực. */
const PROVENANCE_KEYS = new Set(["from", "inherited", "conflict", "categoryId", "versionId", "version", "contentHash", "fromCategory", "updated_at", "created_at"]);
function stripProvenance(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripProvenance);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) {
      if (!PROVENANCE_KEYS.has(k)) out[k] = stripProvenance(v);
    }
    return out;
  }
  return value;
}

function sectionDigest(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value) && value.length === 0) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  if (typeof value === "object" && !Array.isArray(value) && Object.keys(value as object).length === 0) return null;
  return createHash("sha256").update(JSON.stringify(stripProvenance(value)), "utf8").digest("hex");
}

export interface UsageExtras {
  experiences?: readonly unknown[];
  catalogFields?: readonly unknown[];
  permissions?: Partial<Record<UsedSectionKey, boolean>>;
}

/**
 * Snapshot từ kết quả resolver, đoạn văn bản đã gửi cho AI, và các phần bổ sung đã lọc (kinh nghiệm, thuộc tính).
 * Chỉ phần có nội dung mới được coi là "đã dùng".
 */
export function buildKnowledgeUsage(result: ResolveResult, now: Date, usedText: string, extras: UsageExtras = {}): KnowledgeUsage | null {
  if (!result.found) return null;
  const path = result.categoryPath.map((n) => ({ categoryId: n.id, name: n.name, archived: n.archived }));
  const leafId = result.categoryId;
  const nameOf = new Map(path.map((n) => [n.categoryId, n.name]));
  const industry = path[0] ? { categoryId: path[0].categoryId, name: path[0].name } : null;
  const leaf = path.find((n) => n.categoryId === leafId) ?? null;
  const ck = result.categoryKnowledge;
  const needsSources = result.evidenceRequirements.length > 0 || result.regulatoryTopics.length > 0;
  const requiredSources = needsSources ? result.approvedSources : [];
  const candidates: Record<UsedSectionKey, unknown> = {
    industryOverview: ck?.industryOverview ?? null,
    terminology: ck?.terminology ?? [],
    buyerQuestions: result.buyerQuestions,
    sourcingChecklists: ck?.sourcingChecklists ?? [],
    procurementPriorities: ck?.procurementPriorities ?? [],
    commercialRisks: result.commercialRisks,
    editorialGuidance: ck?.editorialGuidance ?? [],
    prohibitedAssumptions: result.prohibitedAssumptions,
    excludedTerms: result.excludedTerms,
    technicalAttributes: result.technicalAttributes.filter((a) => a.publicVisible),
    comparableKeys: result.comparisonRules.comparableAttributeKeys,
    evidenceRequirements: result.evidenceRequirements,
    regulatoryTopics: result.regulatoryTopics,
    requiredSources,
    experiences: extras.experiences ?? [],
    catalogFields: extras.catalogFields ?? [],
  };
  const sections: Partial<Record<UsedSectionKey, string>> = {};
  for (const key of USED_SECTION_KEYS) {
    const d = sectionDigest(candidates[key]);
    if (d) sections[key] = d;
  }
  return {
    version: KNOWLEDGE_USAGE_VERSION,
    resolvedAt: now.toISOString(),
    resolverVersion: result.resolverVersion,
    policyVersion: result.globalPolicies.version,
    promptDigest: promptDigest(usedText),
    sections,
    requiredSourceIds: requiredSources.map((s) => (s as { id: string }).id).sort(),
    industry,
    category: leaf ? { categoryId: leaf.categoryId, name: leaf.name } : null,
    path,
    versions: result.knowledgeVersions.map((v) => ({
      categoryId: v.categoryId,
      versionId: v.versionId,
      version: v.version,
      contentHash: v.contentHash,
      name: nameOf.get(v.categoryId) ?? v.categoryId,
      inherited: v.categoryId !== leafId,
    })),
    attributes: result.technicalAttributes.filter((a) => a.publicVisible).map((a) => ({ label: a.label, unit: a.unit ?? null })),
    expiredSourceIds: result.expiredSources.map((s) => s.id).sort(),
    permissions: extras.permissions ?? {},
  };
}

/**
 * Phân loại thay đổi (A/B/C) so với snapshot đã lưu. Trả về mức nghiêm trọng nhất.
 * Chỉ xét các phần ĐÃ DÙNG trong snapshot này: thay đổi ở ngành/nguồn không liên quan không ảnh hưởng.
 */
export function compareKnowledgeUsage(stored: KnowledgeUsage | null | undefined, current: KnowledgeUsage | null): KnowledgeChange {
  if (!stored) return { level: "unrecorded", reasons: [] };
  if (!current) return { level: "blocking", reasons: ["category_unavailable"] };

  // Phần đã dùng (có nội dung trong snapshot) và hiện không còn nội dung hay không.
  const dropped = USED_SECTION_KEYS.filter((k) => stored.sections[k] && !current.sections[k]);
  const changed = USED_SECTION_KEYS.filter((k) => stored.sections[k] && current.sections[k] && stored.sections[k] !== current.sections[k]);
  const added = USED_SECTION_KEYS.filter((k) => !stored.sections[k] && current.sections[k]);

  // C: thu hồi quyền công khai của phần đã dùng (không phải chỉ đổi nội dung).
  const revoked = USED_SECTION_KEYS.filter((k) => stored.sections[k] && current.permissions[k] === false);
  if (revoked.length > 0) return { level: "blocking", reasons: ["usage_revoked"] };

  // C: mất bằng chứng bắt buộc hoặc nguồn bắt buộc.
  const reasons: string[] = [];
  if (dropped.includes("requiredSources")) reasons.push("source_withdrawn");
  if (dropped.includes("evidenceRequirements") || dropped.includes("regulatoryTopics")) reasons.push("evidence_lost");
  const currentRequired = new Set(current.requiredSourceIds);
  if (stored.requiredSourceIds.some((id) => !currentRequired.has(id)) && !reasons.includes("source_withdrawn")) reasons.push("source_withdrawn");
  const storedExpired = new Set(stored.expiredSourceIds);
  if (current.expiredSourceIds.some((id) => !storedExpired.has(id) && stored.requiredSourceIds.includes(id))) reasons.push("source_expired");
  if (reasons.length > 0) return { level: "blocking", reasons };

  // B: nội dung đã dùng đổi, mất (quyền vẫn công khai), thêm, hoặc phiên bản kế thừa đổi.
  const causes = new Set<string>();
  for (const k of [...changed, ...added, ...dropped]) causes.add(SECTION_CAUSE[k]);
  // Đổi số phiên bản hoặc ID mà nội dung hiệu lực giống nhau: KHÔNG tính là thay đổi (không báo sai).
  if (changed.length > 0 || added.length > 0 || dropped.length > 0) {
    return { level: "important", reasons: [...causes].sort() };
  }

  // B: đoạn gửi AI đổi mà không phần nào đổi (ví dụ thay đổi chính sách hoặc trạng thái sẵn sàng).
  if (stored.promptDigest !== current.promptDigest) return { level: "important", reasons: ["prompt_text"] };

  // A: không ảnh hưởng (metadata, version ID, phần không dùng, nội dung nội bộ không liên quan).
  return { level: "none", reasons: [] };
}

export interface GateInput {
  stored: KnowledgeUsage | null | undefined;
  current: KnowledgeUsage | null;
  /** Danh mục còn công khai cho AI (không archived, không mâu thuẫn trạng thái). */
  categoryPublic: boolean;
  /** Không thể xác minh điều kiện (lỗi khi resolve). */
  verificationFailed: boolean;
}

export type GateReason =
  | "verification_failed"
  | "category_not_public"
  | "usage_revoked"
  | "evidence_lost"
  | "source_withdrawn"
  | "source_expired"
  | "knowledge_changed"
  | "unverified_legacy";

export type GateDecision = { allowed: true; change: KnowledgeChange } | { allowed: false; change: KnowledgeChange; reason: GateReason };

const BLOCKING_REASON: Record<string, GateReason> = {
  category_unavailable: "category_not_public",
  usage_revoked: "usage_revoked",
  evidence_lost: "evidence_lost",
  source_withdrawn: "source_withdrawn",
  source_expired: "source_expired",
};

/**
 * Cổng quyết định cho duyệt (approval) và AI Writer (writer).
 * C chặn cả hai. B chặn cả hai cho đến khi nghiên cứu lại. Đề cương cũ (unrecorded) được duyệt
 * để giữ lịch sử, nhưng không được đưa vào AI Writer và phải nghiên cứu lại.
 */
export function gateFor(input: GateInput, purpose: "approval" | "writer"): GateDecision {
  const change = compareKnowledgeUsage(input.stored, input.current);
  if (input.verificationFailed) return { allowed: false, change: { level: "blocking", reasons: ["verification_failed"] }, reason: "verification_failed" };
  if (!input.categoryPublic) return { allowed: false, change: { level: "blocking", reasons: ["category_not_public"] }, reason: "category_not_public" };
  if (change.level === "unrecorded") {
    return purpose === "writer" ? { allowed: false, change, reason: "unverified_legacy" } : { allowed: true, change };
  }
  if (change.level === "blocking") {
    const reason = BLOCKING_REASON[change.reasons[0]] ?? "usage_revoked";
    return { allowed: false, change, reason };
  }
  if (change.level === "important") return { allowed: false, change, reason: "knowledge_changed" };
  return { allowed: true, change };
}

export const GATE_MESSAGES_VI: Record<GateReason, string> = {
  verification_failed: "Chưa xác minh được điều kiện sử dụng tri thức của ngành. Thử lại sau hoặc báo người phụ trách.",
  category_not_public: "Ngành hàng không còn công khai, nên không thể duyệt, nghiên cứu lại hoặc viết bài từ đề cương này.",
  usage_revoked: "Một phần tri thức đã dùng không còn được phép sử dụng công khai. Cần nghiên cứu lại đề cương bằng dữ liệu hiện tại.",
  evidence_lost: "Bằng chứng bắt buộc của đề cương không còn. Cần nghiên cứu lại đề cương trước khi tiếp tục.",
  source_withdrawn: "Nguồn bắt buộc của đề cương đã bị thu hồi hoặc không còn. Cần nghiên cứu lại đề cương trước khi tiếp tục.",
  source_expired: "Nguồn bắt buộc của đề cương đã hết hạn. Cần nghiên cứu lại đề cương trước khi tiếp tục.",
  knowledge_changed: "Kiến thức ngành hàng đã thay đổi. Cần rà soát và nghiên cứu lại đề cương trước khi duyệt hoặc viết bài.",
  unverified_legacy: "Đề cương này được tạo trước khi ghi nhận kiến thức đã dùng. Nghiên cứu lại đề cương trước khi viết bài.",
};

/** Lý do mà nghiên cứu lại có thể khắc phục (không phải lỗi danh mục hay xác minh). */
export function isRecoverableByResearch(reason: GateReason): boolean {
  return reason !== "category_not_public" && reason !== "verification_failed";
}

export interface KnowledgeUsageView {
  industryName: string | null;
  categoryName: string | null;
  sources: { label: string; version: number }[];
  attributes: { label: string; unit: string | null }[];
  resolvedAtLabel: string | null;
}

/** Dữ liệu hiển thị: không có hash, digest, ID hay tên bảng. */
export function knowledgeUsageView(usage: KnowledgeUsage | null | undefined, formatDate: (iso: string) => string): KnowledgeUsageView | null {
  if (!usage) return null;
  const leafId = usage.category?.categoryId ?? null;
  return {
    industryName: usage.industry?.name ?? null,
    categoryName: usage.category?.name ?? null,
    sources: usage.versions.map((v) => ({
      label: v.categoryId === leafId ? "Riêng của ngành này" : `Kế thừa từ ${v.name}`,
      version: v.version,
    })),
    attributes: usage.attributes.map((a) => ({ label: a.label, unit: a.unit })),
    resolvedAtLabel: formatDate(usage.resolvedAt),
  };
}

/** Đọc snapshot từ meta. Snapshot phiên bản khác hoặc sai cấu trúc được coi là chưa ghi nhận (không tạo giả). */
export function readKnowledgeUsage(meta: Record<string, unknown> | null | undefined): KnowledgeUsage | null {
  const raw = meta?.knowledge_usage;
  if (!raw || typeof raw !== "object") return null;
  const u = raw as Partial<KnowledgeUsage>;
  if (u.version !== KNOWLEDGE_USAGE_VERSION || typeof u.promptDigest !== "string" || !u.sections || typeof u.sections !== "object"
    || !Array.isArray(u.versions) || !Array.isArray(u.path) || !Array.isArray(u.attributes)) return null;
  return {
    version: KNOWLEDGE_USAGE_VERSION,
    resolvedAt: String(u.resolvedAt ?? ""),
    resolverVersion: String(u.resolverVersion ?? ""),
    policyVersion: String(u.policyVersion ?? ""),
    promptDigest: u.promptDigest,
    sections: u.sections,
    requiredSourceIds: Array.isArray(u.requiredSourceIds) ? u.requiredSourceIds : [],
    industry: u.industry ?? null,
    category: u.category ?? null,
    path: u.path,
    versions: u.versions,
    attributes: u.attributes,
    expiredSourceIds: Array.isArray(u.expiredSourceIds) ? u.expiredSourceIds : [],
    permissions: u.permissions && typeof u.permissions === "object" ? u.permissions : {},
  };
}
