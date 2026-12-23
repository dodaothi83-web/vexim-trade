/**
 * Logic của server action Kiến thức ngành hàng, tách khỏi "use server" để kiểm thử trực tiếp.
 * Mọi thao tác: đọc phiên ở máy chủ tại thời điểm gọi, kiểm quyền trước khi đọc/ghi payload,
 * đối chiếu categoryId với bản ghi trong DB, chỉ ghi audit khi thao tác thành công.
 * Client không gửi role, user id hay quyền; các giá trị đó bị bỏ qua.
 */
import type { DataStore } from "@/lib/db/types";
import { isMissingSchemaError } from "@/lib/content-studio/settings-core";
import {
  approveKnowledgeVersion,
  archiveKnowledgeVersion,
  canManageKnowledge,
  canReviewKnowledge,
  createKnowledgeDraft,
  rejectKnowledgeVersion,
  restoreKnowledgeVersion,
  submitKnowledgeDraft,
  updateKnowledgeDraft,
  type KnowledgeActor,
  type WorkflowResult,
} from "@/lib/content-knowledge/workflow";
import {
  EXPERIENCE_FIELDS, LIST_FIELDS, SOURCE_FIELDS, SPEC_FIELDS, parseRows, payloadFromValues,
  type EditorValues, type ListFieldKey,
} from "@/lib/content-knowledge/admin-view";
import { validatePayload, SECTION_KEYS, type ApprovalScope, type SectionKey } from "@/lib/content-knowledge/schema";

export type KnowledgeActionResult = {
  ok: boolean;
  message: string;
  /** Revision mới để form tiếp tục lưu đúng bản. */
  revision?: number;
  versionId?: string;
};

export interface KnowledgeDeps {
  /** Phiên hiện tại đọc từ máy chủ (đã kiểm tra tài khoản còn hoạt động). null = chưa đăng nhập hoặc đã bị khóa. */
  getActor(): Promise<KnowledgeActor | null>;
  store: DataStore;
  audit(entry: { action: string; entityId: string; actor: string; after: Record<string, unknown> }): Promise<void>;
  refresh(categoryId?: string): void;
}

export const SCHEMA_MESSAGE = "Chưa cập nhật cơ sở dữ liệu nên chưa lưu được kiến thức. Báo người phụ trách kỹ thuật.";
const FAILED = "Chưa lưu được. Vui lòng thử lại.";
const STALE = "Bản này vừa được người khác cập nhật. Nội dung bạn nhập vẫn còn trên màn hình. Tải lại trang để xem bản mới nhất trước khi lưu.";
const LOGIN = "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
const NO_CATEGORY = "Không tìm thấy ngành hàng. Tải lại trang.";
const NOT_ALLOWED = "Bạn không có quyền thực hiện thao tác này.";

function fromWorkflow(r: WorkflowResult<{ id?: string; revision?: number }>, okMessage: string): KnowledgeActionResult {
  if (r.ok) return { ok: true, message: okMessage, revision: r.value?.revision, versionId: r.value?.id };
  if (r.code === "stale") return { ok: false, message: STALE };
  return { ok: false, message: r.message };
}

/**
 * Đọc giá trị form. Nhóm hàng chỉ được ghi đè khi form có marker `<prefix>__present`,
 * để một form không hiển thị nhóm đó không làm mất dữ liệu của nhóm.
 */
export function readValues(formData: FormData): EditorValues {
  const lists = Object.fromEntries(LIST_FIELDS.map((f) => [f.key, String(formData.get(f.key) ?? "")])) as Record<ListFieldKey, string>;
  const entries = Array.from(formData.entries()).map(([k, v]) => [k, typeof v === "string" ? v : ""] as [string, string]);
  const has = (prefix: string) => formData.has(`${prefix}__present`);
  const values: EditorValues = {
    industry_overview: String(formData.get("industry_overview") ?? ""),
    terminology: String(formData.get("terminology") ?? ""),
    lists,
  };
  if (has("spec")) values.specs = parseRows(entries, "spec", SPEC_FIELDS);
  if (has("src")) values.sources = parseRows(entries, "src", SOURCE_FIELDS);
  if (has("exp")) values.experiences = parseRows(entries, "exp", EXPERIENCE_FIELDS);
  // Quyền sử dụng: luôn có trên form (có mã "usage__present"), nên ô để trống nghĩa là chưa phân loại.
  if (formData.has("usage__present")) {
    values.usage = Object.fromEntries(SECTION_KEYS.map((k) => [k, String(formData.get(`usage__${k}`) ?? "")])) as Partial<Record<SectionKey, string>>;
  }
  return values;
}

/** Ngành hàng phải tồn tại trong DB; không tin categoryId chỉ vì client gửi lên. */
async function categoryExists(store: DataStore, categoryId: string): Promise<boolean> {
  if (!categoryId) return false;
  return (await store.listCategories()).some((c) => c.id === categoryId);
}

type Guarded =
  | { ok: true; actor: KnowledgeActor; categoryId: string; formData: FormData }
  | { ok: false; result: KnowledgeActionResult };

/** Chuỗi kiểm chung: phiên → quyền quản lý hoặc duyệt → ngành hàng tồn tại. */
async function guard(deps: KnowledgeDeps, formData: FormData, need: "manage" | "review"): Promise<Guarded> {
  const actor = await deps.getActor();
  if (!actor) return { ok: false, result: { ok: false, message: LOGIN } };
  const allowed = need === "manage" ? canManageKnowledge(actor) : canReviewKnowledge(actor);
  if (!allowed) return { ok: false, result: { ok: false, message: NOT_ALLOWED } };
  const categoryId = String(formData.get("categoryId") ?? "");
  if (!(await categoryExists(deps.store, categoryId))) return { ok: false, result: { ok: false, message: NO_CATEGORY } };
  return { ok: true, actor, categoryId, formData };
}

/** Lưu nháp: tạo mới hoặc cập nhật đúng revision đang mở. Không ghi đè bản đã gửi duyệt hoặc đã duyệt. */
export async function saveDraft(deps: KnowledgeDeps, formData: FormData): Promise<KnowledgeActionResult> {
  const g = await guard(deps, formData, "manage");
  if (!g.ok) return g.result;
  const { actor, categoryId } = g;
  const versionId = String(formData.get("versionId") ?? "");
  const changeReason = String(formData.get("change_reason") ?? "").trim();
  if (!changeReason) return { ok: false, message: "Ghi lý do thay đổi để người duyệt hiểu bản này." };
  const store = deps.store;
  try {
    const existing = versionId ? (await store.listCategoryKnowledgeVersions()).find((r) => r.id === versionId) : null;
    if (versionId && (!existing || existing.category_id !== categoryId)) return { ok: false, message: "Không tìm thấy bản kiến thức. Tải lại trang." };
    // Payload lưu trong DB được kiểm lại trước khi ghép: không tin dữ liệu cũ mà không kiểm.
    const base = existing ? validatePayload(existing.payload) : null;
    if (existing && (!base || !base.ok)) return { ok: false, message: "Bản này có dữ liệu không đọc được. Báo người phụ trách kỹ thuật." };
    const built = payloadFromValues(base && base.ok ? base.value : null, readValues(formData));
    if (!built.ok) return { ok: false, message: "Có mục chưa hợp lệ: " + built.errors.slice(0, 3).join(" ") };

    const result = versionId
      ? await updateKnowledgeDraft(store, actor, { id: versionId, categoryId, expectedRevision: Number(formData.get("revision")), payload: built.payload, changeReason })
      : await createKnowledgeDraft(store, actor, { categoryId, payload: built.payload, changeReason });
    if (result.ok) await deps.audit({ action: versionId ? "knowledge.draft_updated" : "knowledge.draft_created", entityId: result.value.id, actor: actor.email, after: { category_id: categoryId } });
    deps.refresh(categoryId);
    return fromWorkflow(result, "Đã lưu bản nháp.");
  } catch (error) {
    if (isMissingSchemaError(error)) return { ok: false, message: SCHEMA_MESSAGE };
    console.error("[knowledge] lưu bản nháp thất bại");
    return { ok: false, message: FAILED };
  }
}

async function run(
  deps: KnowledgeDeps, formData: FormData, need: "manage" | "review",
  op: (actor: KnowledgeActor, categoryId: string) => Promise<WorkflowResult<{ id: string; revision?: number }>>,
  audit: { action: string; extra?: Record<string, unknown> }, okMessage: string,
): Promise<KnowledgeActionResult> {
  const g = await guard(deps, formData, need);
  if (!g.ok) return g.result;
  try {
    const r = await op(g.actor, g.categoryId);
    if (r.ok) await deps.audit({ action: audit.action, entityId: r.value.id, actor: g.actor.email, after: { category_id: g.categoryId, ...(audit.extra ?? {}) } });
    deps.refresh(g.categoryId);
    return fromWorkflow(r, okMessage);
  } catch (error) {
    if (isMissingSchemaError(error)) return { ok: false, message: SCHEMA_MESSAGE };
    return { ok: false, message: FAILED };
  }
}

export function submitDraft(deps: KnowledgeDeps, formData: FormData) {
  return run(deps, formData, "manage",
    (actor, categoryId) => submitKnowledgeDraft(deps.store, actor, String(formData.get("versionId") ?? ""), Number(formData.get("revision")), categoryId),
    { action: "knowledge.submitted" }, "Đã gửi duyệt. Người có quyền duyệt sẽ xem bản này.");
}

export function approveDraft(deps: KnowledgeDeps, formData: FormData) {
  const scope: ApprovalScope = formData.get("scope") === "specialist" ? "specialist" : "general";
  return run(deps, formData, "review",
    (actor, categoryId) => approveKnowledgeVersion(deps.store, actor, {
      id: String(formData.get("versionId") ?? ""), expectedRevision: Number(formData.get("revision")), scope, categoryId,
    }),
    { action: "knowledge.approved", extra: { scope } }, "Đã duyệt kiến thức. Bản trước đó được thay thế.");
}

export function rejectDraft(deps: KnowledgeDeps, formData: FormData) {
  return run(deps, formData, "review",
    (actor, categoryId) => rejectKnowledgeVersion(deps.store, actor, String(formData.get("versionId") ?? ""), Number(formData.get("revision")), String(formData.get("reason") ?? ""), categoryId),
    { action: "knowledge.rejected" }, "Đã từ chối. Người viết có thể sửa và gửi lại.");
}

export function archiveVersion(deps: KnowledgeDeps, formData: FormData) {
  return run(deps, formData, "manage",
    (actor, categoryId) => archiveKnowledgeVersion(deps.store, actor, String(formData.get("versionId") ?? ""), Number(formData.get("revision")), categoryId),
    { action: "knowledge.archived" }, "Đã lưu trữ bản này.");
}

/** Khôi phục phiên bản cũ thành bản nháp. Ghi nguồn khôi phục trong audit. */
export function restoreVersion(deps: KnowledgeDeps, formData: FormData) {
  const sourceId = String(formData.get("sourceVersionId") ?? "");
  return run(deps, formData, "manage",
    (actor, categoryId) => restoreKnowledgeVersion(deps.store, actor, { categoryId, sourceId, changeReason: String(formData.get("change_reason") ?? "") }),
    { action: "knowledge.restored", extra: { restored_from: sourceId } }, "Đã tạo bản nháp từ phiên bản cũ. Bản đang dùng không đổi cho đến khi bản mới được duyệt.");
}
