import { createHash } from "node:crypto";
import type { ResolveResult } from "@/lib/content-knowledge/resolver";

/**
 * Theo dõi "kiến thức đã dùng" cho đề cương (Phase 4B.2C, nhóm 5B và nghiệm thu 6).
 *
 * Nguồn sự thật là ĐOẠN VĂN BẢN tri thức thực sự gửi cho AI (sau lọc allowlist và giới hạn độ dài).
 * Snapshot chỉ lưu digest SHA-256 của đoạn đó, tên danh mục, số phiên bản và nhãn thuộc tính công khai.
 * Không lưu nội dung tri thức, nội dung nội bộ, ghi chú, nguồn chưa xác minh hay dữ liệu hạn chế.
 * Giao diện không hiển thị hash, digest, ID hay tên bảng.
 */

export const KNOWLEDGE_USAGE_VERSION = 2 as const;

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
  /** Digest của đoạn tri thức đã gửi cho AI. Đây là tiêu chí so sánh chính. */
  promptDigest: string;
  industry: { categoryId: string; name: string } | null;
  category: { categoryId: string; name: string } | null;
  path: { categoryId: string; name: string; archived: boolean }[];
  versions: KnowledgeUsageVersion[];
  /** Chỉ thuộc tính công khai (nhãn và đơn vị). */
  attributes: KnowledgeUsageAttribute[];
  expiredSourceIds: string[];
}

/** A: không ảnh hưởng. B: có thay đổi ý nghĩa, cần rà soát. C: vi phạm điều kiện bắt buộc. */
export type KnowledgeChangeLevel = "none" | "important" | "blocking" | "unrecorded";

export interface KnowledgeChange {
  level: KnowledgeChangeLevel;
  /** Mã lý do nội bộ, không hiển thị trực tiếp. */
  reasons: string[];
}

export function promptDigest(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * Snapshot từ kết quả resolver VÀ đoạn văn bản thực sự đưa vào prompt.
 * Không dùng toàn bộ dữ liệu resolver làm "đã dùng": chỉ digest của đoạn gửi đi được coi là đã dùng.
 */
export function buildKnowledgeUsage(result: ResolveResult, now: Date, usedText: string): KnowledgeUsage | null {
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
    promptDigest: promptDigest(usedText),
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
    attributes: result.technicalAttributes
      .filter((a) => a.publicVisible)
      .map((a) => ({ label: a.label, unit: a.unit ?? null })),
    expiredSourceIds: result.expiredSources.map((s) => s.id).sort(),
  };
}

/**
 * So sánh snapshot đã lưu với trạng thái hiện tại (chỉ dựa trên đoạn đã gửi cho AI).
 * - none: đoạn tri thức gửi cho AI không đổi (kể cả khi metadata hoặc version ID đổi).
 * - important: đoạn tri thức đổi. Cần rà soát và nghiên cứu lại trước khi duyệt hoặc viết bài.
 * - unrecorded: đề cương cũ không có snapshot. Không tự tạo snapshot giả.
 * Điều kiện bắt buộc được xét riêng ở gateFor (mức C).
 */
export function compareKnowledgeUsage(stored: KnowledgeUsage | null | undefined, current: KnowledgeUsage | null): KnowledgeChange {
  if (!stored) return { level: "unrecorded", reasons: [] };
  if (!current) return { level: "blocking", reasons: ["category_unavailable"] };
  if (stored.promptDigest === current.promptDigest) return { level: "none", reasons: [] };
  const reasons: string[] = ["prompt_content"];
  if (stored.path.map((p) => p.categoryId).join("|") !== current.path.map((p) => p.categoryId).join("|")) reasons.push("path");
  const vkey = (v: KnowledgeUsageVersion) => `${v.categoryId}:${v.version}`;
  if (stored.versions.map(vkey).sort().join("|") !== current.versions.map(vkey).sort().join("|")) reasons.push("versions");
  return { level: "important", reasons };
}

export interface GateInput {
  stored: KnowledgeUsage | null | undefined;
  current: KnowledgeUsage | null;
  /** Danh mục còn công khai cho AI (không archived, không mâu thuẫn trạng thái). */
  categoryPublic: boolean;
  /** Không thể xác minh điều kiện (lỗi khi resolve). */
  verificationFailed: boolean;
}

export type GateDecision = { allowed: true; change: KnowledgeChange } | { allowed: false; change: KnowledgeChange; reason: GateReason };

export type GateReason =
  | "verification_failed"
  | "category_not_public"
  | "knowledge_withdrawn"
  | "source_expired"
  | "knowledge_changed"
  | "unverified_legacy";

/**
 * Cổng quyết định cho duyệt (approval) và AI Writer (writer).
 * C (blocking) chặn cả hai. B (important) chặn cả hai cho đến khi nghiên cứu lại.
 * Đề cương cũ (unrecorded) được duyệt, nhưng không được đưa vào AI Writer.
 */
export function gateFor(input: GateInput, purpose: "approval" | "writer"): GateDecision {
  const change = compareKnowledgeUsage(input.stored, input.current);
  if (input.verificationFailed) return { allowed: false, change: { level: "blocking", reasons: ["verification_failed"] }, reason: "verification_failed" };
  if (!input.categoryPublic) return { allowed: false, change: { level: "blocking", reasons: ["category_not_public"] }, reason: "category_not_public" };
  if (change.level === "unrecorded") {
    return purpose === "writer"
      ? { allowed: false, change, reason: "unverified_legacy" }
      : { allowed: true, change };
  }
  if (input.current && input.stored) {
    const currentVersionCats = new Set(input.current.versions.map((v) => v.categoryId));
    const withdrawn = input.stored.versions.some((v) => !currentVersionCats.has(v.categoryId));
    if (withdrawn) return { allowed: false, change: { level: "blocking", reasons: ["knowledge_withdrawn"] }, reason: "knowledge_withdrawn" };
    const storedExpired = new Set(input.stored.expiredSourceIds);
    if (input.current.expiredSourceIds.some((id) => !storedExpired.has(id))) {
      return { allowed: false, change: { level: "blocking", reasons: ["source_expired"] }, reason: "source_expired" };
    }
  }
  if (change.level === "blocking") return { allowed: false, change, reason: "category_not_public" };
  if (change.level === "important") return { allowed: false, change, reason: "knowledge_changed" };
  return { allowed: true, change };
}

export const GATE_MESSAGES_VI: Record<GateReason, string> = {
  verification_failed: "Chưa xác minh được điều kiện sử dụng tri thức của ngành. Thử lại sau hoặc báo người phụ trách.",
  category_not_public: "Ngành hàng không còn công khai, nên không thể duyệt hoặc viết bài từ đề cương này.",
  knowledge_withdrawn: "Một phần tri thức đã dùng không còn được duyệt sử dụng. Cần nghiên cứu lại đề cương trước khi tiếp tục.",
  source_expired: "Có nguồn bắt buộc đã hết hạn. Cần nghiên cứu lại đề cương trước khi tiếp tục.",
  knowledge_changed: "Kiến thức ngành hàng đã thay đổi. Cần rà soát và nghiên cứu lại đề cương trước khi duyệt hoặc viết bài.",
  unverified_legacy: "Đề cương này được tạo trước khi ghi nhận kiến thức đã dùng. Nghiên cứu lại đề cương trước khi viết bài.",
};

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

/** Đọc snapshot từ meta. Snapshot phiên bản cũ hoặc sai cấu trúc được coi là chưa ghi nhận. */
export function readKnowledgeUsage(meta: Record<string, unknown> | null | undefined): KnowledgeUsage | null {
  const raw = meta?.knowledge_usage;
  if (!raw || typeof raw !== "object") return null;
  const u = raw as Partial<KnowledgeUsage>;
  if (u.version !== KNOWLEDGE_USAGE_VERSION || typeof u.promptDigest !== "string" || !Array.isArray(u.versions) || !Array.isArray(u.path) || !Array.isArray(u.attributes)) return null;
  return {
    version: KNOWLEDGE_USAGE_VERSION,
    resolvedAt: String(u.resolvedAt ?? ""),
    resolverVersion: String(u.resolverVersion ?? ""),
    policyVersion: String(u.policyVersion ?? ""),
    promptDigest: u.promptDigest,
    industry: u.industry ?? null,
    category: u.category ?? null,
    path: u.path,
    versions: u.versions,
    attributes: u.attributes,
    expiredSourceIds: Array.isArray(u.expiredSourceIds) ? u.expiredSourceIds : [],
  };
}
