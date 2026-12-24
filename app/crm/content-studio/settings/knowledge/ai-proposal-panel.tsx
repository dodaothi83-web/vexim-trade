"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { AI_PROPOSAL_SECTIONS, BASIS_LABEL, REJECT_MESSAGE, type AiProposalSection } from "@/lib/content-knowledge/ai-proposal";
import type { JobView, ProposalFailure, ProposalResult } from "@/lib/content-knowledge/ai-proposal-service";
import { AI_SECTION_LABEL } from "@/lib/content-knowledge/ai-sections";

import { applyAiProposalAction, previewAiProposalAction, requestAiProposalAction } from "./actions";

type Scope = "overall" | "missing" | "group";

interface Preview {
  ok: true; categoryName: string; scope: Scope; group: string | null; sections: string[];
  estimateUsd: number; remainingUsd: number; limitUsd: number; sourceCount: number;
}

interface Props {
  categoryId: string;
  categoryName: string;
  jobs: JobView[];
  missingSchema: boolean;
  hasOpenDraft: boolean;
  /** Trạng thái kiến thức để chọn phạm vi mặc định: "none" | "inherited" | "own". */
  knowledgeState: "none" | "inherited" | "own";
}

const STATE_TEXT: Record<Props["knowledgeState"], string> = {
  none: "Chưa có kiến thức. Nên đề xuất tổng thể.",
  inherited: "Đang kế thừa kiến thức từ danh mục cha. Có thể bổ sung nhóm còn thiếu.",
  own: "Đã có kiến thức. Nên bổ sung nhóm còn thiếu.",
};

const GROUP_OPTIONS = AI_PROPOSAL_SECTIONS.map((k) => ({ key: k as AiProposalSection, label: AI_SECTION_LABEL[k] }));

function usd(n: number): string {
  return n < 0.01 ? "dưới 0,01 USD" : `${n.toFixed(2).replace(".", ",")} USD`;
}

function newRequestId(): string {
  return globalThis.crypto.randomUUID();
}

/**
 * Đề xuất tri thức bằng AI. Chỉ chạy khi người dùng bấm "Tạo đề xuất" trong hộp xác nhận.
 * Mở trang, làm mới hay chuyển tab không gọi AI. Mã yêu cầu tạo lúc mở hộp để chống gọi trùng.
 */
export function AiProposalPanel({ categoryId, categoryName, jobs, missingSchema, hasOpenDraft, knowledgeState }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<Scope>(knowledgeState === "none" ? "overall" : "missing");
  const [editing, setEditing] = useState<Record<string, { title: string; text: string }>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [group, setGroup] = useState<AiProposalSection>("overview");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [requestId, setRequestId] = useState<string>("");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [job, setJob] = useState<JobView | null>(jobs[0] ?? null);

  useEffect(() => { setJob(jobs[0] ?? null); }, [jobs]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setPreview(null);
    setPreviewError(null);
    previewAiProposalAction(categoryId, scope, scope === "group" ? group : null).then((res) => {
      if (!alive) return;
      if (res.ok) setPreview(res as Preview);
      else setPreviewError(res.message);
    });
    return () => { alive = false; };
  }, [open, scope, group, categoryId]);

  const result: ProposalResult | null = job?.result ?? null;
  const applied = useMemo(() => new Set(job?.appliedIds ?? []), [job]);
  const visibleItems = (result?.items ?? []).filter((i) => !hidden.has(i.id));
  const grouped = useMemo(() => {
    const map = new Map<string, typeof visibleItems>();
    for (const it of visibleItems) {
      const list = map.get(it.section) ?? [];
      list.push(it);
      map.set(it.section, list);
    }
    return [...map.entries()];
  }, [visibleItems]);

  const running = job?.status === "queued" || job?.status === "running";
  const canApply = job?.status === "succeeded" && !job.stale && !hasOpenDraft && !missingSchema;

  function openDialog() {
    setScope(knowledgeState === "none" ? "overall" : "missing");
    setRequestId(newRequestId());
    setMessage(null);
    setOpen(true);
  }

  function create() {
    if (!preview || pending) return;
    startTransition(async () => {
      const res = await requestAiProposalAction(categoryId, scope, scope === "group" ? group : null, requestId);
      if (res.ok) {
        setJob(res.job);
        setPicked(new Set());
        setHidden(new Set());
        setOpen(false);
        setMessage({ tone: "ok", text: res.job.status === "succeeded" ? "Đề xuất đã sẵn sàng. Chọn mục muốn đưa vào bản nháp." : res.job.errorMessage ?? "Đề xuất chưa hoàn tất." });
      } else {
        setMessage({ tone: "error", text: (res as ProposalFailure).message });
      }
      router.refresh();
    });
  }

  function apply() {
    if (!job || picked.size === 0 || pending) return;
    startTransition(async () => {
      const edits: Record<string, { title: string; text: string }> = {};
      for (const id of picked) if (editing[id]) edits[id] = editing[id];
      const res = await applyAiProposalAction(categoryId, job.id, [...picked], edits);
      if (res.ok) {
        setMessage({ tone: "ok", text: `Đã đưa ${res.applied} mục vào bản nháp. Bản nháp cần được gửi duyệt trước khi dùng.` });
        setPicked(new Set());
        setEditing({});
        setEditingId(null);
        router.refresh();
      } else {
        setMessage({ tone: "error", text: res.message });
      }
    });
  }

  if (missingSchema) {
    return (
      <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Tính năng đề xuất bằng AI chưa được bật trong cơ sở dữ liệu. Báo người phụ trách kỹ thuật áp dụng cập nhật.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-2xl space-y-1 text-sm text-ink-600">
          <p>{STATE_TEXT[knowledgeState]}</p>
          <p>AI chỉ đề xuất nội dung để bạn kiểm tra. Nội dung không tự được duyệt, xác nhận hay công bố.</p>
        </div>
        {!open && (
          <button type="button" className="btn-secondary" onClick={openDialog} disabled={running}>
            Đề xuất bằng AI
          </button>
        )}
      </div>

      {message && (
        <p role="status" className={`rounded-md border px-3 py-2 text-sm ${message.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-800"}`}>
          {message.text}
        </p>
      )}

      {open && (
        <div className="rounded-md border border-ink-200 bg-ink-50 p-4 space-y-4" aria-label="Xác nhận đề xuất bằng AI">
          <h3 className="text-sm font-semibold text-ink-900">Xác nhận trước khi đề xuất</h3>
          <p className="text-sm text-ink-700">Ngành: <span className="font-medium">{categoryName}</span></p>
          <fieldset className="space-y-2 text-sm">
            <legend className="mb-1 font-medium text-ink-800">Phạm vi</legend>
            <label className="flex items-center gap-2"><input type="radio" name="ai-scope" checked={scope === "missing"} onChange={() => setScope("missing")} /> Chỉ nhóm còn thiếu</label>
            <label className="flex items-center gap-2"><input type="radio" name="ai-scope" checked={scope === "overall"} onChange={() => setScope("overall")} /> Tổng thể (tất cả nhóm)</label>
            <label className="flex items-center gap-2"><input type="radio" name="ai-scope" checked={scope === "group"} onChange={() => setScope("group")} /> Một nhóm
              {scope === "group" && (
                <select aria-label="Chọn nhóm" className="input ml-2 py-1" value={group} onChange={(e) => setGroup(e.target.value as AiProposalSection)}>
                  {GROUP_OPTIONS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
                </select>
              )}
            </label>
          </fieldset>

          {previewError && <p className="text-sm text-red-700">{previewError}</p>}
          {!preview && !previewError && <p className="text-sm text-ink-500">Đang tính chi phí…</p>}
          {preview && (
            <div className="space-y-1 text-sm text-ink-700">
              <p>Số nhóm sẽ đề xuất: <span className="font-medium">{preview.sections.length}</span>. Nguồn công khai đã xác minh: {preview.sourceCount}.</p>
              <p>Chi phí tối đa: <span className="font-medium">{usd(preview.estimateUsd)}</span> (còn lại trong ngân sách AI tháng: {usd(preview.remainingUsd)}).</p>
              <p className="text-amber-800">AI không xác nhận giá, MOQ, chứng nhận, số liệu thị trường hay kinh nghiệm của công ty. Mục cần kiểm chứng sẽ được đánh dấu.</p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" onClick={create} disabled={!preview || pending}>
              {pending ? "Đang đề xuất…" : "Tạo đề xuất"}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)} disabled={pending}>Hủy</button>
          </div>
        </div>
      )}

      {running && (
        <p className="text-sm text-ink-600">Đang có một lần đề xuất chạy. Tải lại trang sau ít phút để xem kết quả.</p>
      )}

      {job && (job.status === "failed" || job.status === "blocked") && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {job.errorMessage ?? "Lần đề xuất gần nhất chưa hoàn tất."}
        </p>
      )}

      {job?.status === "succeeded" && result && (
        <div className="space-y-4">
          {job.stale && (
            <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Dữ liệu ngành đã thay đổi sau khi AI chạy. Hãy đề xuất lại trước khi đưa mục nào vào bản nháp.
            </p>
          )}
          {hasOpenDraft && !job.stale && (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Đang có bản nháp hoặc bản chờ duyệt. Hoàn tất bản đó trước khi đưa đề xuất vào bản nháp mới.
            </p>
          )}
          {result.rejected.length > 0 && (
            <p className="text-xs text-ink-500">
              Đã loại {result.rejected.reduce((s, r) => s + r.count, 0)} mục không đạt kiểm tra:{" "}
              {result.rejected.map((r) => `${REJECT_MESSAGE[r.reason as keyof typeof REJECT_MESSAGE] ?? "Không đạt"} (${r.count})`).join("; ")}.
            </p>
          )}
          {result.emptyReason === "none_valid" && (
            <p className="text-sm text-ink-600">Không có mục nào đạt kiểm tra. Thử lại với phạm vi khác.</p>
          )}

          {grouped.map(([section, items]) => (
            <details key={section} open className="rounded-md border border-ink-100 bg-white">
              <summary className="cursor-pointer px-4 py-2 text-sm font-semibold text-ink-900">
                {AI_SECTION_LABEL[section as AiProposalSection] ?? "Nhóm"} <span className="font-normal text-ink-500">({items.length})</span>
              </summary>
              <ul className="divide-y divide-ink-100">
                {items.map((it) => {
                  const done = applied.has(it.id);
                  return (
                    <li key={it.id} className="space-y-1 px-4 py-3 text-sm">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          className="mt-1"
                          aria-label={`Chọn mục ${it.title || it.text.slice(0, 40)}`}
                          disabled={done || it.duplicate || !canApply}
                          checked={picked.has(it.id)}
                          onChange={(e) => setPicked((prev) => { const n = new Set(prev); if (e.target.checked) n.add(it.id); else n.delete(it.id); return n; })}
                        />
                        <div className="min-w-0 flex-1">
                          {it.title && <p className="font-medium text-ink-900">{it.title}</p>}
                          <p className="text-ink-800">{it.text}</p>
                          <p className="mt-1 flex flex-wrap gap-2 text-xs text-ink-500">
                            <span className="rounded bg-ink-100 px-2 py-0.5">{BASIS_LABEL[it.basis]}</span>
                            {it.source && <span>Nguồn: {it.source.title} · {it.source.publisher}</span>}
                            {it.duplicate && <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-900">Có thể trùng nội dung hiện có</span>}
                            {done && <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-900">Đã đưa vào bản nháp</span>}
                          </p>
                          {it.verifyNote && <p className="text-xs text-ink-500">{it.verifyNote}</p>}
                          {!done && (
                            editingId === it.id ? (
                              <div className="mt-2 space-y-2">
                                {it.title && (
                                  <input className="input w-full" aria-label="Tiêu đề mục" value={editing[it.id]?.title ?? it.title}
                                    onChange={(e) => setEditing((prev) => ({ ...prev, [it.id]: { title: e.target.value, text: prev[it.id]?.text ?? it.text } }))} />
                                )}
                                <textarea className="input w-full" rows={3} aria-label="Nội dung mục" value={editing[it.id]?.text ?? it.text}
                                  onChange={(e) => setEditing((prev) => ({ ...prev, [it.id]: { title: prev[it.id]?.title ?? it.title, text: e.target.value } }))} />
                                <button type="button" className="text-xs text-ink-600 underline" onClick={() => setEditingId(null)}>Xong sửa</button>
                              </div>
                            ) : (
                              <button type="button" className="mt-1 text-xs text-ink-600 underline" onClick={() => { setEditingId(it.id); setPicked((p) => new Set(p).add(it.id)); }}>
                                {editing[it.id] ? "Sửa tiếp" : "Sửa"}
                              </button>
                            )
                          )}
                        </div>
                        {!done && (
                          <button type="button" className="text-xs text-ink-500 underline" onClick={() => setHidden((h) => new Set(h).add(it.id))}>
                            Bỏ qua
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </details>
          ))}

          {canApply && (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="btn-primary" onClick={apply} disabled={picked.size === 0 || pending}>
                {pending ? "Đang đưa vào bản nháp…" : picked.size > 0 ? `Đưa ${picked.size} mục vào bản nháp` : "Chọn mục để đưa vào bản nháp"}
              </button>
              <p className="text-xs text-ink-500">Nội dung sẽ vào bản nháp mới, không thay nội dung đang dùng.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
