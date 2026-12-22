/**
 * Vòng đời duyệt tri thức ngành: DRAFT → PENDING_REVIEW → APPROVED (→ SUPERSEDED / ARCHIVED), có từ chối.
 * Mọi kiểm quyền thực hiện ở server. Client không gửi metadata duyệt (người duyệt, thời điểm, băm).
 * AI không đi qua module này để duyệt: không có đường nào AI đặt trạng thái duyệt.
 */
import { createHash } from "node:crypto";
import type { DataStore, CategoryKnowledgeVersionRow } from "@/lib/db/types";
import { hasPermission } from "@/lib/auth/permissions";
import type { UserRole } from "@/lib/types";
import { canonicalPayload, validatePayload, type ApprovalScope, type CategoryKnowledgePayload } from "@/lib/content-knowledge/schema";

export interface KnowledgeActor {
  email: string;
  role: UserRole | string | null;
}

export type WorkflowResult<T = void> =
  | { ok: true; value: T }
  | { ok: false; code: "forbidden" | "invalid" | "stale" | "not_found" | "bad_state" | "open_exists" | "self_approval" | "approved_conflict" | "reason_required"; message: string };

export function contentHash(payload: CategoryKnowledgePayload): string {
  return createHash("sha256").update(JSON.stringify(canonicalPayload(payload))).digest("hex");
}

const EDIT_PERMS = ["seo.manage", "blog.manage"] as const;
const REVIEW_PERMS = ["blog.expert_review"] as const;

function can(actor: KnowledgeActor, perms: readonly string[]): boolean {
  return perms.some((p) => hasPermission(actor.role as UserRole, p as never));
}

const forbidden = <T>(): WorkflowResult<T> => ({ ok: false, code: "forbidden", message: "Bạn không có quyền thực hiện thao tác này." });

async function load(store: DataStore, id: string): Promise<CategoryKnowledgeVersionRow | null> {
  return (await store.listCategoryKnowledgeVersions()).find((r) => r.id === id) ?? null;
}

function nextVersionNumber(rows: CategoryKnowledgeVersionRow[], categoryId: string): number {
  return Math.max(0, ...rows.filter((r) => r.category_id === categoryId).map((r) => r.version)) + 1;
}

/** Tạo bản nháp mới (cũng là đường "sửa" sau khi bị từ chối). Không ghi đè bản đã duyệt. */
export async function createKnowledgeDraft(
  store: DataStore, actor: KnowledgeActor,
  input: { categoryId: string; payload: unknown; changeReason: string; origin?: "manual" | "ai_proposal" },
): Promise<WorkflowResult<CategoryKnowledgeVersionRow>> {
  if (!can(actor, EDIT_PERMS)) return forbidden();
  const checked = validatePayload(input.payload);
  if (!checked.ok) return { ok: false, code: "invalid", message: checked.errors.join("; ") };
  if (!input.changeReason.trim()) return { ok: false, code: "reason_required", message: "Ghi lý do thay đổi." };
  const rows = await store.listCategoryKnowledgeVersions();
  const r = await store.insertCategoryKnowledgeVersion({
    category_id: input.categoryId, version: nextVersionNumber(rows, input.categoryId), revision: 1, state: "DRAFT",
    origin: input.origin ?? "manual", payload: checked.value, content_hash: contentHash(checked.value),
    change_reason: input.changeReason.trim(), created_by: actor.email, updated_by: actor.email,
    submitted_by: null, submitted_at: null, approved_by: null, approved_at: null, approved_hash: null, approval_scope: null,
  });
  if (!r.ok) return { ok: false, code: "open_exists", message: "Danh mục này đang có bản nháp hoặc bản chờ duyệt. Mở bản đó để sửa." };
  return { ok: true, value: r.row };
}

export async function updateKnowledgeDraft(
  store: DataStore, actor: KnowledgeActor,
  input: { id: string; expectedRevision: number; payload: unknown; changeReason: string },
): Promise<WorkflowResult<CategoryKnowledgeVersionRow>> {
  if (!can(actor, EDIT_PERMS)) return forbidden();
  const current = await load(store, input.id);
  if (!current) return { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  if (current.state !== "DRAFT") return { ok: false, code: "bad_state", message: "Chỉ sửa được bản nháp. Bản đã gửi duyệt hoặc đã duyệt không bị ghi đè." };
  const checked = validatePayload(input.payload);
  if (!checked.ok) return { ok: false, code: "invalid", message: checked.errors.join("; ") };
  const r = await store.updateCategoryKnowledgeVersion(input.id, {
    payload: checked.value, content_hash: contentHash(checked.value), change_reason: input.changeReason.trim() || current.change_reason, updated_by: actor.email,
  }, input.expectedRevision);
  if (!r.ok) return r.reason === "stale" ? { ok: false, code: "stale", message: "Bản này vừa thay đổi. Tải lại trang." } : { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  return { ok: true, value: r.row };
}

export async function submitKnowledgeDraft(store: DataStore, actor: KnowledgeActor, id: string, expectedRevision: number): Promise<WorkflowResult<CategoryKnowledgeVersionRow>> {
  if (!can(actor, EDIT_PERMS)) return forbidden();
  const current = await load(store, id);
  if (!current) return { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  if (current.state !== "DRAFT") return { ok: false, code: "bad_state", message: "Chỉ gửi duyệt được bản nháp." };
  const r = await store.updateCategoryKnowledgeVersion(id, { state: "PENDING_REVIEW", submitted_by: actor.email, submitted_at: new Date().toISOString(), updated_by: actor.email }, expectedRevision);
  if (!r.ok) return r.reason === "stale" ? { ok: false, code: "stale", message: "Bản này vừa thay đổi. Tải lại trang." } : { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  return { ok: true, value: r.row };
}

export async function approveKnowledgeVersion(
  store: DataStore, actor: KnowledgeActor,
  input: { id: string; expectedRevision: number; scope: ApprovalScope },
): Promise<WorkflowResult<CategoryKnowledgeVersionRow>> {
  if (!can(actor, REVIEW_PERMS)) return forbidden();
  const current = await load(store, input.id);
  if (!current) return { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  if (current.state !== "PENDING_REVIEW") return { ok: false, code: "bad_state", message: "Chỉ duyệt được bản đang chờ duyệt." };
  if (current.submitted_by && current.submitted_by === actor.email) {
    return { ok: false, code: "self_approval", message: "Người gửi duyệt không thể tự duyệt bản của mình." };
  }
  // Băm lại nội dung để chắc bản duyệt đúng với nội dung đang lưu.
  const checked = validatePayload(current.payload);
  if (!checked.ok || contentHash(checked.value) !== current.content_hash) {
    return { ok: false, code: "invalid", message: "Nội dung bản này không khớp dấu vết lưu. Không thể duyệt." };
  }
  // Bản duyệt cũ của danh mục được chuyển sang SUPERSEDED trước (ràng buộc DB: chỉ một bản APPROVED).
  const rows = await store.listCategoryKnowledgeVersions();
  const previous = rows.find((r) => r.category_id === current.category_id && r.state === "APPROVED");
  if (previous) {
    const s = await store.updateCategoryKnowledgeVersion(previous.id, { state: "SUPERSEDED", updated_by: actor.email }, previous.revision);
    if (!s.ok) return { ok: false, code: "stale", message: "Bản duyệt cũ vừa thay đổi. Tải lại trang." };
  }
  const now = new Date().toISOString();
  const r = await store.updateCategoryKnowledgeVersion(input.id, {
    state: "APPROVED", approved_by: actor.email, approved_at: now, approved_hash: current.content_hash,
    approval_scope: input.scope, updated_by: actor.email,
  }, input.expectedRevision);
  if (!r.ok) {
    return r.reason === "stale" ? { ok: false, code: "stale", message: "Bản này vừa thay đổi. Tải lại trang." } : { ok: false, code: "approved_conflict", message: "Không duyệt được. Tải lại trang." };
  }
  return { ok: true, value: r.row };
}

export async function rejectKnowledgeVersion(store: DataStore, actor: KnowledgeActor, id: string, expectedRevision: number, reason: string): Promise<WorkflowResult<CategoryKnowledgeVersionRow>> {
  if (!can(actor, REVIEW_PERMS)) return forbidden();
  if (!reason.trim()) return { ok: false, code: "reason_required", message: "Ghi lý do từ chối để người viết sửa." };
  const current = await load(store, id);
  if (!current) return { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  if (current.state !== "PENDING_REVIEW") return { ok: false, code: "bad_state", message: "Chỉ từ chối được bản đang chờ duyệt." };
  const r = await store.updateCategoryKnowledgeVersion(id, { state: "REJECTED", change_reason: `${current.change_reason ?? ""}\n[Từ chối] ${reason.trim()}`.trim(), updated_by: actor.email }, expectedRevision);
  if (!r.ok) return r.reason === "stale" ? { ok: false, code: "stale", message: "Bản này vừa thay đổi. Tải lại trang." } : { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  return { ok: true, value: r.row };
}

/** Lưu trữ bản đã duyệt của danh mục đã lưu trữ hoặc bản nháp bị bỏ. Không xóa dữ liệu. */
export async function archiveKnowledgeVersion(store: DataStore, actor: KnowledgeActor, id: string, expectedRevision: number): Promise<WorkflowResult<CategoryKnowledgeVersionRow>> {
  if (!can(actor, EDIT_PERMS)) return forbidden();
  const current = await load(store, id);
  if (!current) return { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  if (current.state === "ARCHIVED" || current.state === "SUPERSEDED") return { ok: false, code: "bad_state", message: "Bản này đã được lưu trữ." };
  const r = await store.updateCategoryKnowledgeVersion(id, { state: "ARCHIVED", updated_by: actor.email }, expectedRevision);
  if (!r.ok) return r.reason === "stale" ? { ok: false, code: "stale", message: "Bản này vừa thay đổi. Tải lại trang." } : { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  return { ok: true, value: r.row };
}
