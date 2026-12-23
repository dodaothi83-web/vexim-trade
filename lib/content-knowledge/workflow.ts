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

/**
 * Quyền dùng lại có sẵn, không thêm quyền mới:
 * - Quản lý kiến thức (tạo, sửa, gửi duyệt, lưu trữ bản nháp): seo.manage. Biên tập bài (blog.manage) KHÔNG đủ.
 * - Duyệt / từ chối kiến thức: blog.expert_review. Hiện đây cũng là quyền xác nhận chuyên môn,
 *   nên chưa tách được "duyệt biên tập" và "xác nhận chuyên môn" (xem báo cáo).
 */
const EDIT_PERMS = ["seo.manage"] as const;
export function canManageKnowledge(actor: KnowledgeActor): boolean { return can(actor, EDIT_PERMS); }
export function canReviewKnowledge(actor: KnowledgeActor): boolean { return can(actor, REVIEW_PERMS); }
const REVIEW_PERMS = ["blog.expert_review"] as const;

function can(actor: KnowledgeActor, perms: readonly string[]): boolean {
  return perms.some((p) => hasPermission(actor.role as UserRole, p as never));
}

/**
 * Quyền xác nhận chuyên môn = blog.expert_review (người duyệt). Người chỉ có seo.manage không đặt được
 * xác nhận hay trạng thái "đã xác minh" của nguồn: giá trị đó bị ghi về "chưa xác nhận" dù client gửi gì.
 * Bản ghi đã xác nhận giữ nguyên khi người không có quyền sửa lại mà không đổi mục đó (xem enforceConfirmation).
 */
export function canConfirm(actor: KnowledgeActor): boolean {
  return can(actor, REVIEW_PERMS);
}

/** Phần nội dung của mục, không tính cờ xác nhận. Dùng để biết mục đã đổi nội dung hay chưa. */
function contentKey(item: unknown): string {
  const { confirmation: _c, confirmed_by: _b, verification: _v, usage: _u, ...rest } = item as Record<string, unknown>;
  return JSON.stringify(rest);
}

/**
 * Áp quy tắc xác nhận ở máy chủ. Không tin cờ do client gửi.
 * - Người có blog.expert_review: đặt được xác nhận; confirmed_by = người lưu.
 * - Người khác: mục đã xác nhận TRƯỚC ĐÓ giữ xác nhận nếu nội dung không đổi; mục mới hoặc đã sửa nội dung bị ghi về chưa xác nhận.
 */
export function enforceConfirmation(payload: CategoryKnowledgePayload, actor: KnowledgeActor, previous?: CategoryKnowledgePayload | null): CategoryKnowledgePayload {
  const allowed = canConfirm(actor);
  const prevExp = new Map((previous?.commercial_experiences ?? []).map((e) => [e.id, e]));
  const prevSrc = new Map((previous?.approved_sources ?? []).map((x) => [x.id, x]));
  return {
    ...payload,
    commercial_experiences: payload.commercial_experiences.map((e) => {
      if (allowed) return { ...e, confirmed_by: e.confirmation === "confirmed" ? actor.email : null };
      const old = prevExp.get(e.id);
      if (old && old.confirmation === "confirmed" && contentKey(old) === contentKey(e)) return { ...e, confirmation: "confirmed", confirmed_by: old.confirmed_by };
      return { ...e, confirmation: "unconfirmed", confirmed_by: null };
    }),
    approved_sources: payload.approved_sources.map((src) => {
      if (allowed || src.verification !== "verified") return src;
      const old = prevSrc.get(src.id);
      if (old && old.verification === "verified" && contentKey(old) === contentKey(src)) return src;
      return { ...src, verification: "unverified" as const };
    }),
  };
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
  const checked0 = validatePayload(input.payload);
  if (!checked0.ok) return { ok: false, code: "invalid", message: checked0.errors.join("; ") };
  const checked = { ok: true as const, value: enforceConfirmation(checked0.value, actor, null) };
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
  input: { id: string; categoryId?: string; expectedRevision: number; payload: unknown; changeReason: string },
): Promise<WorkflowResult<CategoryKnowledgeVersionRow>> {
  if (!can(actor, EDIT_PERMS)) return forbidden();
  const current = await load(store, input.id);
  if (!current || (input.categoryId && current.category_id !== input.categoryId)) return { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  if (current.state !== "DRAFT") return { ok: false, code: "bad_state", message: "Chỉ sửa được bản nháp. Bản đã gửi duyệt hoặc đã duyệt không bị ghi đè." };
  const checked0 = validatePayload(input.payload);
  if (!checked0.ok) return { ok: false, code: "invalid", message: checked0.errors.join("; ") };
  const checked = { ok: true as const, value: enforceConfirmation(checked0.value, actor, current.payload as CategoryKnowledgePayload) };
  const r = await store.updateCategoryKnowledgeVersion(input.id, {
    payload: checked.value, content_hash: contentHash(checked.value), change_reason: input.changeReason.trim() || current.change_reason, updated_by: actor.email,
  }, input.expectedRevision);
  if (!r.ok) return r.reason === "stale" ? { ok: false, code: "stale", message: "Bản này vừa thay đổi. Tải lại trang." } : { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  return { ok: true, value: r.row };
}

export async function submitKnowledgeDraft(store: DataStore, actor: KnowledgeActor, id: string, expectedRevision: number, categoryId?: string): Promise<WorkflowResult<CategoryKnowledgeVersionRow>> {
  if (!can(actor, EDIT_PERMS)) return forbidden();
  const current = await load(store, id);
  if (current && categoryId && current.category_id !== categoryId) return { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  if (!current) return { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  if (current.state !== "DRAFT") return { ok: false, code: "bad_state", message: "Chỉ gửi duyệt được bản nháp." };
  const r = await store.updateCategoryKnowledgeVersion(id, { state: "PENDING_REVIEW", submitted_by: actor.email, submitted_at: new Date().toISOString(), updated_by: actor.email }, expectedRevision);
  if (!r.ok) return r.reason === "stale" ? { ok: false, code: "stale", message: "Bản này vừa thay đổi. Tải lại trang." } : { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  return { ok: true, value: r.row };
}

export async function approveKnowledgeVersion(
  store: DataStore, actor: KnowledgeActor,
  input: { id: string; expectedRevision: number; scope: ApprovalScope; categoryId?: string },
): Promise<WorkflowResult<CategoryKnowledgeVersionRow>> {
  if (!can(actor, REVIEW_PERMS)) return forbidden();
  const current = await load(store, input.id);
  if (current && input.categoryId && current.category_id !== input.categoryId) return { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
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
  // Một thao tác nguyên tử: thay bản đang hoạt động và duyệt bản mới, hoặc không đổi gì.
  const rows = await store.listCategoryKnowledgeVersions();
  const active = rows.find((r) => r.category_id === current.category_id && r.state === "APPROVED");
  const r = await store.approveCategoryKnowledgeAtomic({
    id: input.id, expectedRevision: input.expectedRevision, expectedActiveId: active?.id ?? null,
    expectedHash: current.content_hash, scope: input.scope, actor: actor.email,
  });
  if (r.ok) return { ok: true, value: r.row };
  type Code = Extract<WorkflowResult, { ok: false }>["code"];
  const messages: Record<typeof r.reason, { code: Code; message: string }> = {
    not_found: { code: "not_found", message: "Không tìm thấy bản tri thức." },
    stale: { code: "stale", message: "Bản này vừa thay đổi. Tải lại trang." },
    bad_state: { code: "bad_state", message: "Chỉ duyệt được bản đang chờ duyệt." },
    hash_mismatch: { code: "invalid", message: "Nội dung bản này không khớp dấu vết lưu. Không thể duyệt." },
    active_changed: { code: "approved_conflict", message: "Bản đang hoạt động vừa được thay đổi bởi người khác. Tải lại trang để xem trước khi duyệt." },
  };
  return { ok: false, ...messages[r.reason] } as WorkflowResult<CategoryKnowledgeVersionRow>;
}

export async function rejectKnowledgeVersion(store: DataStore, actor: KnowledgeActor, id: string, expectedRevision: number, reason: string, categoryId?: string): Promise<WorkflowResult<CategoryKnowledgeVersionRow>> {
  if (!can(actor, REVIEW_PERMS)) return forbidden();
  if (!reason.trim()) return { ok: false, code: "reason_required", message: "Ghi lý do từ chối để người viết sửa." };
  const current = await load(store, id);
  if (current && categoryId && current.category_id !== categoryId) return { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  if (!current) return { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  if (current.state !== "PENDING_REVIEW") return { ok: false, code: "bad_state", message: "Chỉ từ chối được bản đang chờ duyệt." };
  const r = await store.updateCategoryKnowledgeVersion(id, { state: "REJECTED", change_reason: `${current.change_reason ?? ""}\n[Từ chối] ${reason.trim()}`.trim(), updated_by: actor.email }, expectedRevision);
  if (!r.ok) return r.reason === "stale" ? { ok: false, code: "stale", message: "Bản này vừa thay đổi. Tải lại trang." } : { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  return { ok: true, value: r.row };
}

/** Lưu trữ bản đã duyệt của danh mục đã lưu trữ hoặc bản nháp bị bỏ. Không xóa dữ liệu. */
export async function archiveKnowledgeVersion(store: DataStore, actor: KnowledgeActor, id: string, expectedRevision: number, categoryId?: string): Promise<WorkflowResult<CategoryKnowledgeVersionRow>> {
  if (!can(actor, EDIT_PERMS)) return forbidden();
  const current = await load(store, id);
  if (current && categoryId && current.category_id !== categoryId) return { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  if (!current) return { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  if (current.state === "ARCHIVED" || current.state === "SUPERSEDED") return { ok: false, code: "bad_state", message: "Bản này đã được lưu trữ." };
  const r = await store.updateCategoryKnowledgeVersion(id, { state: "ARCHIVED", updated_by: actor.email }, expectedRevision);
  if (!r.ok) return r.reason === "stale" ? { ok: false, code: "stale", message: "Bản này vừa thay đổi. Tải lại trang." } : { ok: false, code: "not_found", message: "Không tìm thấy bản tri thức." };
  return { ok: true, value: r.row };
}

/**
 * Khôi phục một phiên bản cũ thành BẢN NHÁP MỚI để duyệt lại. Không ghi đè bản đang hoạt động.
 * Nếu đã có bản nháp hoặc bản chờ duyệt, workflow từ chối (open_exists): không làm mất bản đang mở.
 */
export async function restoreKnowledgeVersion(
  store: DataStore, actor: KnowledgeActor,
  input: { categoryId: string; sourceId: string; changeReason: string },
): Promise<WorkflowResult<CategoryKnowledgeVersionRow>> {
  if (!can(actor, EDIT_PERMS)) return forbidden();
  const source = await load(store, input.sourceId);
  if (!source || source.category_id !== input.categoryId) return { ok: false, code: "not_found", message: "Không tìm thấy phiên bản để khôi phục." };
  if (source.state === "DRAFT" || source.state === "PENDING_REVIEW") {
    return { ok: false, code: "bad_state", message: "Chỉ khôi phục từ phiên bản đã duyệt hoặc đã thay thế." };
  }
  const reason = `Khôi phục từ phiên bản ${source.version}${input.changeReason.trim() ? `: ${input.changeReason.trim()}` : ""}`;
  return createKnowledgeDraft(store, actor, { categoryId: input.categoryId, payload: source.payload, changeReason: reason });
}
