import type { ResolveResult } from "@/lib/content-knowledge/resolver";

/**
 * Theo dõi "kiến thức đã dùng" cho đề cương (Phase 4B.2C nhóm 5B).
 *
 * Snapshot được chụp lúc resolve tri thức, trước khi gọi AI, và lưu trong meta của đề cương.
 * Module này chỉ xử lý metadata: không chứa nội dung tri thức, prompt, hash hay payload.
 * Mã nội bộ (ID, hash, fingerprint) chỉ dùng để so sánh; giao diện không hiển thị.
 */

export const KNOWLEDGE_USAGE_VERSION = 1 as const;

export interface KnowledgeUsageVersion {
  categoryId: string;
  versionId: string;
  version: number;
  contentHash: string;
  name: string;
  /** true nếu bản này thuộc danh mục cha (không phải ngành đang lập đề cương). */
  inherited: boolean;
}

export interface KnowledgeUsageAttribute {
  key: string;
  label: string;
  dataType: string;
  unit: string | null;
  comparable: boolean;
  publicVisible: boolean;
}

export interface KnowledgeUsage {
  version: typeof KNOWLEDGE_USAGE_VERSION;
  resolvedAt: string;
  resolverVersion: string;
  policyVersion: string;
  fingerprint: string;
  /** Ngành gốc (cấp 1) và danh mục đang lập đề cương. */
  industry: { categoryId: string; name: string } | null;
  category: { categoryId: string; name: string } | null;
  /** Đường dẫn từ gốc đến lá, dùng để phát hiện thay đổi cấu trúc. */
  path: { categoryId: string; name: string; archived: boolean }[];
  versions: KnowledgeUsageVersion[];
  attributes: KnowledgeUsageAttribute[];
  expiredSourceIds: string[];
}

export type KnowledgeChangeLevel = "none" | "minor" | "important" | "unrecorded";

export interface KnowledgeChange {
  level: KnowledgeChangeLevel;
  /** Mã lý do nội bộ, không hiển thị trực tiếp. */
  reasons: string[];
}

export function buildKnowledgeUsage(result: ResolveResult, now: Date): KnowledgeUsage | null {
  if (!result.found) return null;
  const path = result.categoryPath.map((n) => ({ categoryId: n.id, name: n.name, archived: n.archived }));
  const leafId = result.categoryId;
  const nameOf = new Map(path.map((n) => [n.categoryId, n.name]));
  const industry = path[0] ? { categoryId: path[0].categoryId, name: path[0].name } : null;
  const leaf = path.find((n) => n.categoryId === leafId) ?? null;
  return {
    version: KNOWLEDGE_USAGE_VERSION,
    resolvedAt: now.toISOString(),
    resolverVersion: result.resolverVersion,
    policyVersion: result.globalPolicies.version,
    fingerprint: result.knowledgeFingerprint,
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
    attributes: result.technicalAttributes.map((a) => ({
      key: a.key,
      label: a.label,
      dataType: a.dataType,
      unit: a.unit ?? null,
      comparable: a.comparable,
      publicVisible: a.publicVisible,
    })),
    expiredSourceIds: result.expiredSources.map((s) => s.id).sort(),
  };
}

/**
 * So sánh snapshot đã lưu với trạng thái hiện tại.
 * - important: thay đổi bản tri thức đang dùng, chuỗi kế thừa, cấu trúc danh mục, định nghĩa thuộc tính,
 *   nguồn hết hạn, hoặc phiên bản chính sách/resolver. Cần kiểm tra lại đề cương.
 * - minor: fingerprint đổi nhưng không thuộc nhóm trên (không yêu cầu kiểm tra lại).
 * - unrecorded: đề cương tạo trước khi có snapshot.
 */
export function compareKnowledgeUsage(stored: KnowledgeUsage | null | undefined, current: KnowledgeUsage | null): KnowledgeChange {
  if (!stored) return { level: "unrecorded", reasons: [] };
  if (!current) return { level: "important", reasons: ["category_missing"] };
  if (stored.fingerprint === current.fingerprint) return { level: "none", reasons: [] };

  const reasons: string[] = [];
  if (stored.policyVersion !== current.policyVersion) reasons.push("policy");
  if (stored.resolverVersion !== current.resolverVersion) reasons.push("resolver");
  if (stored.path.map((p) => p.categoryId).join("|") !== current.path.map((p) => p.categoryId).join("|")) reasons.push("path");
  const versionKey = (v: KnowledgeUsageVersion) => `${v.categoryId}:${v.versionId}:${v.version}:${v.contentHash}`;
  if (stored.versions.map(versionKey).sort().join("|") !== current.versions.map(versionKey).sort().join("|")) reasons.push("versions");
  const attrKey = (a: KnowledgeUsageAttribute) => `${a.key}:${a.label}:${a.dataType}:${a.unit ?? ""}:${a.comparable}:${a.publicVisible}`;
  if (stored.attributes.map(attrKey).sort().join("|") !== current.attributes.map(attrKey).sort().join("|")) reasons.push("attributes");
  if (stored.expiredSourceIds.join("|") !== current.expiredSourceIds.join("|")) reasons.push("expired_sources");

  return reasons.length > 0 ? { level: "important", reasons } : { level: "minor", reasons: ["fingerprint"] };
}

export interface KnowledgeUsageView {
  industryName: string | null;
  categoryName: string | null;
  /** Nguồn tri thức của ngành hiện tại: riêng hoặc kế thừa từ cha. */
  sources: { label: string; version: number }[];
  /** Thuộc tính công khai (tên và đơn vị), không kèm mã nội bộ. */
  attributes: { label: string; unit: string | null }[];
  resolvedAtLabel: string | null;
}

/** Dữ liệu hiển thị cho người dùng: không có hash, fingerprint, ID hay tên bảng. */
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
    attributes: usage.attributes.filter((a) => a.publicVisible).map((a) => ({ label: a.label, unit: a.unit })),
    resolvedAtLabel: formatDate(usage.resolvedAt),
  };
}

/** Lấy snapshot từ meta của đề cương, bỏ qua dữ liệu không đúng cấu trúc. */
export function readKnowledgeUsage(meta: Record<string, unknown> | null | undefined): KnowledgeUsage | null {
  const raw = meta?.knowledge_usage;
  if (!raw || typeof raw !== "object") return null;
  const u = raw as Partial<KnowledgeUsage>;
  if (u.version !== KNOWLEDGE_USAGE_VERSION || typeof u.fingerprint !== "string" || !Array.isArray(u.versions) || !Array.isArray(u.path) || !Array.isArray(u.attributes)) return null;
  return {
    version: KNOWLEDGE_USAGE_VERSION,
    resolvedAt: String(u.resolvedAt ?? ""),
    resolverVersion: String(u.resolverVersion ?? ""),
    policyVersion: String(u.policyVersion ?? ""),
    fingerprint: u.fingerprint,
    industry: u.industry ?? null,
    category: u.category ?? null,
    path: u.path,
    versions: u.versions,
    attributes: u.attributes,
    expiredSourceIds: Array.isArray(u.expiredSourceIds) ? u.expiredSourceIds : [],
  };
}
