"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { LIST_FIELDS, type EditorValues } from "@/lib/content-knowledge/admin-view";
import {
  approveKnowledgeAction,
  archiveKnowledgeAction,
  rejectKnowledgeAction,
  saveKnowledgeDraftAction,
  submitKnowledgeAction,
  type KnowledgeActionResult,
} from "./actions";

const initial: KnowledgeActionResult = { ok: false, message: "" };

function Message({ result }: { result: KnowledgeActionResult }) {
  if (!result.message) return null;
  return (
    <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-sm font-medium text-emerald-700" : "text-sm font-medium text-rose-700"}>
      {result.message}
    </p>
  );
}

/**
 * Trình biên tập bản nháp. Không hiện JSON hay Markdown.
 * Giữ nội dung đang nhập khi lưu lỗi hoặc có xung đột; chỉ đổi mốc khi máy chủ xác nhận đã lưu.
 */
export function KnowledgeEditor(props: {
  categoryId: string;
  categoryName: string;
  versionId: string;
  revision: number;
  initialValues: EditorValues;
  changeReasonDefault: string;
  readOnlyNote?: string;
}) {
  const [result, action, pending] = useActionState(saveKnowledgeDraftAction, initial);
  // Mốc lưu hiện tại: cập nhật từ kết quả máy chủ, không từ việc làm mới trang.
  const [versionId, setVersionId] = useState(props.versionId);
  const [revision, setRevision] = useState(props.revision);
  const [dirty, setDirty] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (result.ok && result.versionId) setVersionId(result.versionId);
    if (result.ok && typeof result.revision === "number") setRevision(result.revision);
    if (result.ok) setDirty(false);
  }, [result]);

  // Cảnh báo khi rời trang mà chưa lưu.
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  return (
    <form ref={formRef} action={action} onChange={() => setDirty(true)} className="space-y-6" aria-busy={pending}>
      <input type="hidden" name="categoryId" value={props.categoryId} />
      <input type="hidden" name="versionId" value={versionId} />
      <input type="hidden" name="revision" value={revision} />

      {props.readOnlyNote && <p className="rounded-md bg-ink-50 p-3 text-sm text-ink-700">{props.readOnlyNote}</p>}

      <div>
        <label htmlFor="industry_overview" className="label">Tổng quan ngành hàng</label>
        <p className="mb-1 text-sm text-ink-600">Sản phẩm là gì, dùng để làm gì, ai thường mua.</p>
        <textarea id="industry_overview" name="industry_overview" rows={4} defaultValue={props.initialValues.industry_overview} className="input" />
      </div>

      <div>
        <label htmlFor="terminology" className="label">Thuật ngữ chuyên ngành</label>
        <p className="mb-1 text-sm text-ink-600">Mỗi dòng một thuật ngữ. Viết theo dạng “Thuật ngữ | Giải thích”.</p>
        <textarea id="terminology" name="terminology" rows={4} defaultValue={props.initialValues.terminology} className="input" />
      </div>

      {LIST_FIELDS.map((f) => (
        <div key={f.key}>
          <label htmlFor={f.key} className="label">{f.label}</label>
          <p className="mb-1 text-sm text-ink-600">{f.hint}</p>
          <textarea id={f.key} name={f.key} rows={3} defaultValue={props.initialValues.lists[f.key]} className="input" />
        </div>
      ))}

      <div>
        <label htmlFor="change_reason" className="label">Lý do thay đổi</label>
        <p className="mb-1 text-sm text-ink-600">Người duyệt sẽ đọc phần này.</p>
        <input id="change_reason" name="change_reason" required maxLength={300} defaultValue={props.changeReasonDefault} className="input" />
      </div>

      <Message result={result} />

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? "Đang lưu…" : "Lưu bản nháp"}
        </button>
        {dirty && !pending && <span className="text-sm text-amber-700">Có thay đổi chưa lưu.</span>}
      </div>

      <SubmitForReview categoryId={props.categoryId} versionId={versionId} revision={revision} disabled={dirty || pending} />
    </form>
  );
}

/** Gửi duyệt là form riêng, không lưu lại các trường đang sửa. Chỉ bật khi đã lưu hết thay đổi. */
function SubmitForReview({ categoryId, versionId, revision, disabled }: { categoryId: string; versionId: string; revision: number; disabled: boolean }) {
  const [result, action, pending] = useActionState(submitKnowledgeAction, initial);
  return (
    <div className="rounded-md border border-ink-100 p-4">
      <p className="text-sm text-ink-700">Gửi duyệt khi nội dung đã đầy đủ. Sau khi gửi, bạn không sửa được bản này.</p>
      <form action={action} className="mt-3 flex flex-wrap items-center gap-3">
        <input type="hidden" name="categoryId" value={categoryId} />
        <input type="hidden" name="versionId" value={versionId} />
        <input type="hidden" name="revision" value={revision} />
        <button type="submit" className="btn-secondary" disabled={disabled || pending || !versionId}>
          {pending ? "Đang gửi…" : "Gửi duyệt"}
        </button>
        <Message result={result} />
      </form>
    </div>
  );
}

/** Duyệt hoặc từ chối một bản đang chờ. Người gửi không tự duyệt được (máy chủ kiểm). */
export function ReviewPanel({ categoryId, versionId, revision, submittedBy }: { categoryId: string; versionId: string; revision: number; submittedBy: string | null }) {
  const [approve, approveAction, approving] = useActionState(approveKnowledgeAction, initial);
  const [reject, rejectAction, rejecting] = useActionState(rejectKnowledgeAction, initial);
  const [showReject, setShowReject] = useState(false);
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-700">Gửi bởi {submittedBy ?? "không rõ"}. Duyệt sẽ thay bản đang dùng bằng bản này.</p>
      <form action={approveAction} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="categoryId" value={categoryId} />
        <input type="hidden" name="versionId" value={versionId} />
        <input type="hidden" name="revision" value={revision} />
        <div>
          <label htmlFor="scope" className="label">Phạm vi duyệt</label>
          <select id="scope" name="scope" className="input" defaultValue="general">
            <option value="general">Kiến thức thương mại chung</option>
            <option value="specialist">Đã có xác nhận chuyên môn</option>
          </select>
        </div>
        <button type="submit" className="btn-primary" disabled={approving || rejecting}>{approving ? "Đang duyệt…" : "Duyệt kiến thức"}</button>
        <Message result={approve} />
      </form>
      {!showReject ? (
        <button type="button" className="btn-secondary" onClick={() => setShowReject(true)}>Từ chối…</button>
      ) : (
        <form action={rejectAction} className="space-y-3">
          <input type="hidden" name="categoryId" value={categoryId} />
          <input type="hidden" name="versionId" value={versionId} />
          <input type="hidden" name="revision" value={revision} />
          <div>
            <label htmlFor="reason" className="label">Lý do từ chối</label>
            <textarea id="reason" name="reason" rows={3} required maxLength={500} className="input" placeholder="Nêu điều cần sửa, ví dụ: thiếu nguồn cho con số." />
          </div>
          <div className="flex gap-3">
            <button type="submit" className="btn-danger" disabled={rejecting || approving}>{rejecting ? "Đang gửi…" : "Từ chối bản này"}</button>
            <button type="button" className="btn-secondary" onClick={() => setShowReject(false)}>Hủy</button>
          </div>
          <Message result={reject} />
        </form>
      )}
    </div>
  );
}

/** Lưu trữ bản đang dùng. Không xóa lịch sử; bản lưu trữ không đưa vào AI. */
export function ArchivePanel({ categoryId, versionId, revision }: { categoryId: string; versionId: string; revision: number }) {
  const [result, action, pending] = useActionState(archiveKnowledgeAction, initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="categoryId" value={categoryId} />
      <input type="hidden" name="versionId" value={versionId} />
      <input type="hidden" name="revision" value={revision} />
      <button type="submit" className="btn-secondary" disabled={pending}>{pending ? "Đang lưu trữ…" : "Lưu trữ kiến thức"}</button>
      <p className="text-xs text-ink-500">Lịch sử vẫn được giữ. Kiến thức lưu trữ không còn được dùng khi viết đề cương.</p>
      <Message result={result} />
    </form>
  );
}
