"use server";

import { revalidatePath } from "next/cache";

import { getStore } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { isMissingSchemaError } from "@/lib/content-studio/settings-core";
import {
  approveKnowledgeVersion,
  archiveKnowledgeVersion,
  createKnowledgeDraft,
  rejectKnowledgeVersion,
  submitKnowledgeDraft,
  updateKnowledgeDraft,
  type WorkflowResult,
} from "@/lib/content-knowledge/workflow";
import { payloadFromValues, type EditorValues, LIST_FIELDS, type ListFieldKey } from "@/lib/content-knowledge/admin-view";
import { validatePayload, type ApprovalScope } from "@/lib/content-knowledge/schema";

export type KnowledgeActionResult = {
  ok: boolean;
  message: string;
  /** Revision mới để form tiếp tục lưu đúng bản. */
  revision?: number;
  versionId?: string;
};

const SCHEMA_MESSAGE = "Chưa cập nhật cơ sở dữ liệu nên chưa lưu được kiến thức. Báo người phụ trách kỹ thuật.";
const FAILED = "Chưa lưu được. Vui lòng thử lại.";
const STALE = "Bản này vừa được người khác cập nhật. Nội dung bạn nhập vẫn còn trên màn hình. Tải lại trang để xem bản mới nhất trước khi lưu.";

function fromWorkflow(r: WorkflowResult<{ id?: string; revision?: number }>, okMessage: string): KnowledgeActionResult {
  if (r.ok) return { ok: true, message: okMessage, revision: r.value?.revision, versionId: r.value?.id };
  if (r.code === "stale") return { ok: false, message: STALE };
  return { ok: false, message: r.message };
}

async function actor() {
  const session = await getSession();
  if (!session) return null;
  return { email: session.email, role: session.role };
}

function refresh(categoryId?: string) {
  revalidatePath("/crm/content-studio/settings");
  revalidatePath("/crm/content-studio/settings/knowledge");
  if (categoryId) revalidatePath(`/crm/content-studio/settings/knowledge/${categoryId}`);
}

async function audit(action: string, entityId: string, email: string | null, after: Record<string, unknown>) {
  await getStore().addAuditLog({ actor_email: email, entity: "category_knowledge", entity_id: entityId, action, after }).catch(() => undefined);
}

function readValues(formData: FormData): EditorValues {
  const lists = Object.fromEntries(LIST_FIELDS.map((f) => [f.key, String(formData.get(f.key) ?? "")])) as Record<ListFieldKey, string>;
  return {
    industry_overview: String(formData.get("industry_overview") ?? ""),
    terminology: String(formData.get("terminology") ?? ""),
    lists,
  };
}

/** Lưu bản nháp: tạo mới nếu chưa có, hoặc cập nhật đúng revision đang mở. */
export async function saveKnowledgeDraftAction(_prev: KnowledgeActionResult, formData: FormData): Promise<KnowledgeActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." };
  const categoryId = String(formData.get("categoryId") ?? "");
  const versionId = String(formData.get("versionId") ?? "");
  const changeReason = String(formData.get("change_reason") ?? "").trim();
  if (!categoryId) return { ok: false, message: "Thiếu ngành hàng. Tải lại trang." };
  if (!changeReason) return { ok: false, message: "Ghi lý do thay đổi để người duyệt hiểu bản này." };

  const values = readValues(formData);
  const store = getStore();
  try {
    const existing = versionId ? (await store.listCategoryKnowledgeVersions()).find((r) => r.id === versionId) : null;
    if (versionId && !existing) return { ok: false, message: "Không tìm thấy bản kiến thức. Tải lại trang." };
    // Payload lưu trong DB được kiểm lại trước khi ghép: không tin dữ liệu cũ mà không kiểm.
    const base = existing ? validatePayload(existing.payload) : null;
    if (existing && (!base || !base.ok)) return { ok: false, message: "Bản này có dữ liệu không đọc được. Báo người phụ trách kỹ thuật." };
    const built = payloadFromValues(base && base.ok ? base.value : null, values);
    if (!built.ok) return { ok: false, message: "Có mục chưa hợp lệ: " + built.errors.slice(0, 3).join(" ") };

    const result = versionId
      ? await updateKnowledgeDraft(store, who, { id: versionId, expectedRevision: Number(formData.get("revision")), payload: built.payload, changeReason })
      : await createKnowledgeDraft(store, who, { categoryId, payload: built.payload, changeReason });
    if (result.ok) await audit(versionId ? "knowledge.draft_updated" : "knowledge.draft_created", result.value.id, who.email, { category_id: categoryId });
    refresh(categoryId);
    return fromWorkflow(result, "Đã lưu bản nháp.");
  } catch (error) {
    if (isMissingSchemaError(error)) return { ok: false, message: SCHEMA_MESSAGE };
    console.error("[knowledge] lưu bản nháp thất bại");
    return { ok: false, message: FAILED };
  }
}

export async function submitKnowledgeAction(_prev: KnowledgeActionResult, formData: FormData): Promise<KnowledgeActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." };
  const categoryId = String(formData.get("categoryId") ?? "");
  try {
    const r = await submitKnowledgeDraft(getStore(), who, String(formData.get("versionId") ?? ""), Number(formData.get("revision")));
    if (r.ok) await audit("knowledge.submitted", r.value.id, who.email, { category_id: categoryId });
    refresh(categoryId);
    return fromWorkflow(r, "Đã gửi duyệt. Người có quyền duyệt sẽ xem bản này.");
  } catch (error) {
    if (isMissingSchemaError(error)) return { ok: false, message: SCHEMA_MESSAGE };
    return { ok: false, message: FAILED };
  }
}

export async function approveKnowledgeAction(_prev: KnowledgeActionResult, formData: FormData): Promise<KnowledgeActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." };
  const categoryId = String(formData.get("categoryId") ?? "");
  const scope: ApprovalScope = formData.get("scope") === "specialist" ? "specialist" : "general";
  try {
    const r = await approveKnowledgeVersion(getStore(), who, {
      id: String(formData.get("versionId") ?? ""), expectedRevision: Number(formData.get("revision")), scope,
    });
    if (r.ok) await audit("knowledge.approved", r.value.id, who.email, { category_id: categoryId, scope });
    refresh(categoryId);
    return fromWorkflow(r, "Đã duyệt kiến thức. Bản trước đó được thay thế.");
  } catch (error) {
    if (isMissingSchemaError(error)) return { ok: false, message: SCHEMA_MESSAGE };
    return { ok: false, message: FAILED };
  }
}

export async function rejectKnowledgeAction(_prev: KnowledgeActionResult, formData: FormData): Promise<KnowledgeActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." };
  const categoryId = String(formData.get("categoryId") ?? "");
  try {
    const r = await rejectKnowledgeVersion(getStore(), who, String(formData.get("versionId") ?? ""), Number(formData.get("revision")), String(formData.get("reason") ?? ""));
    if (r.ok) await audit("knowledge.rejected", r.value.id, who.email, { category_id: categoryId });
    refresh(categoryId);
    return fromWorkflow(r, "Đã từ chối. Người viết có thể sửa và gửi lại.");
  } catch (error) {
    if (isMissingSchemaError(error)) return { ok: false, message: SCHEMA_MESSAGE };
    return { ok: false, message: FAILED };
  }
}

export async function archiveKnowledgeAction(_prev: KnowledgeActionResult, formData: FormData): Promise<KnowledgeActionResult> {
  const who = await actor();
  if (!who) return { ok: false, message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." };
  const categoryId = String(formData.get("categoryId") ?? "");
  try {
    const r = await archiveKnowledgeVersion(getStore(), who, String(formData.get("versionId") ?? ""), Number(formData.get("revision")));
    if (r.ok) await audit("knowledge.archived", r.value.id, who.email, { category_id: categoryId });
    refresh(categoryId);
    return fromWorkflow(r, "Đã lưu trữ bản này.");
  } catch (error) {
    if (isMissingSchemaError(error)) return { ok: false, message: SCHEMA_MESSAGE };
    return { ok: false, message: FAILED };
  }
}

