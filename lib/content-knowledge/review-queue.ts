/**
 * Hàng đợi "Kiến thức chờ duyệt" cho người có blog.expert_review.
 * Thuần dữ liệu: không đọc DB, không kiểm phiên (lớp trang làm việc đó).
 * Người chỉ duyệt chỉ thấy: danh sách chờ duyệt, lịch sử quyết định, và đường vào chi tiết để duyệt/từ chối.
 * Không lộ bản nháp của người khác, không lộ nội dung đang sửa.
 */
import type { CategoryKnowledgeVersionRow } from "@/lib/db/types";
import type { CategoryLike } from "@/lib/content-knowledge/admin-view";

export interface ReviewPerms { manage: boolean; review: boolean }

/** Truy cập hàng đợi: duyệt hoặc quản lý tri thức. Không mở rộng quyền. */
export function reviewQueueAccess(perms: ReviewPerms): "allowed" | "denied" {
  return perms.review || perms.manage ? "allowed" : "denied";
}

export interface ReviewQueueItem {
  categoryId: string;
  categoryName: string;
  versionId: string;
  version: number;
  revision: number;
  submittedBy: string | null;
  submittedAt: string | null;
}

export interface ReviewQueueResult {
  /** Tổng số bản đang chờ duyệt (từ dữ liệu thật, không phụ thuộc bộ lọc). */
  total: number;
  /** Số bản sau khi lọc theo ngành. */
  filteredTotal: number;
  items: ReviewQueueItem[];
  /** Ngành có bản chờ duyệt, để lọc. */
  industries: { id: string; name: string; count: number }[];
  /** Mã ngành lọc đã được kiểm là có trong dữ liệu; mã lạ bị bỏ. */
  industryId: string | null;
}

const byNewest = (a: { submittedAt: string | null }, b: { submittedAt: string | null }) =>
  (b.submittedAt ?? "").localeCompare(a.submittedAt ?? "");

export function buildReviewQueue(input: {
  categories: readonly CategoryLike[];
  versionRows: readonly CategoryKnowledgeVersionRow[];
  industryId?: string | null;
}): ReviewQueueResult {
  // Ngành đã lưu trữ không còn để duyệt: loại khỏi hàng đợi và khỏi bộ lọc.
  const nameOf = new Map(input.categories.filter((c) => !c.archived).map((c) => [c.id, c.name]));
  const pending = input.versionRows
    .filter((r) => r.state === "PENDING_REVIEW" && nameOf.has(r.category_id))
    .map((r): ReviewQueueItem => ({
      categoryId: r.category_id,
      categoryName: nameOf.get(r.category_id) ?? r.category_id,
      versionId: r.id,
      version: r.version,
      revision: r.revision,
      submittedBy: r.submitted_by ?? r.created_by,
      submittedAt: r.submitted_at ?? r.updated_at ?? null,
    }))
    .sort(byNewest);

  const counts = new Map<string, number>();
  for (const p of pending) counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
  const industries = [...counts.entries()]
    .map(([id, count]) => ({ id, name: nameOf.get(id) ?? id, count }))
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));

  const industryId = input.industryId && counts.has(input.industryId) ? input.industryId : null;
  const items = industryId ? pending.filter((p) => p.categoryId === industryId) : pending;
  return { total: pending.length, filteredTotal: items.length, items, industries, industryId };
}

export interface ReviewDecision {
  categoryId: string;
  categoryName: string;
  versionId: string;
  version: number;
  outcome: "approved" | "rejected";
  submittedBy: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  /** Lý do từ chối (chỉ với bản bị từ chối). */
  reason: string | null;
}

/** Lịch sử quyết định gần đây (đã duyệt hoặc từ chối). Không gồm bản nháp hay chờ duyệt. */
export function recentReviewDecisions(input: {
  categories: readonly CategoryLike[];
  versionRows: readonly CategoryKnowledgeVersionRow[];
  limit?: number;
}): ReviewDecision[] {
  const nameOf = new Map(input.categories.map((c) => [c.id, c.name]));
  const out: ReviewDecision[] = [];
  for (const r of input.versionRows) {
    if (!nameOf.has(r.category_id)) continue;
    if (r.state !== "APPROVED" && r.state !== "REJECTED") continue;
    const reasonMatch = r.state === "REJECTED" ? /\[Từ chối\]\s*([\s\S]*)$/.exec(r.change_reason ?? "") : null;
    out.push({
      categoryId: r.category_id,
      categoryName: nameOf.get(r.category_id) ?? r.category_id,
      versionId: r.id,
      version: r.version,
      outcome: r.state === "APPROVED" ? "approved" : "rejected",
      submittedBy: r.submitted_by ?? r.created_by,
      decidedBy: r.state === "APPROVED" ? r.approved_by : r.updated_by,
      decidedAt: r.state === "APPROVED" ? r.approved_at : r.updated_at,
      reason: reasonMatch ? reasonMatch[1].trim().slice(0, 500) || null : null,
    });
  }
  return out.sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? "")).slice(0, input.limit ?? 20);
}

