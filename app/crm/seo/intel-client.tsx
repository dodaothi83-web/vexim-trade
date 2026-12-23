"use client";

import { useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import type { CsvPreview } from "@/lib/seo-agent/keywords";
import type { GenerateResult } from "@/lib/seo-agent/brief-engine";

type Result<T = unknown> = { ok: boolean; message: string; data?: T };

function Message({ value }: { value: { ok: boolean; text: string } | null }) {
  if (!value) return null;
  return <p role="status" className={`mt-2 text-sm ${value.ok ? "text-emerald-700" : "text-red-700"}`}>{value.text}</p>;
}

/** Form gọi một server action nhận FormData; hiện kết quả ngay dưới form. */
export function ActionForm({ action, children, submitLabel, className, resetOnSuccess }: { action: (fd: FormData) => Promise<Result>; children: ReactNode; submitLabel: string; className?: string; resetOnSuccess?: boolean }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form className={className} onSubmit={(event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const fd = new FormData(form);
      setMessage(null);
      start(async () => {
        const result = await action(fd);
        setMessage({ ok: result.ok, text: result.message });
        if (result.ok) {
          if (resetOnSuccess) form.reset();
          router.refresh();
        }
      });
    }}>
      {children}
      <button type="submit" className="btn btn-primary mt-3" disabled={pending}>{pending ? "Đang xử lý…" : submitLabel}</button>
      <Message value={message} />
    </form>
  );
}

/** Nút gọi action không tham số, có bước xác nhận ngay trong trang (không dùng hộp thoại trình duyệt). */
export function ActionButton({ action, label, confirmText, tone = "btn-soft" }: { action: () => Promise<Result>; label: string; confirmText?: string; tone?: string }) {
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = () => start(async () => {
    const result = await action();
    setAsking(false);
    setMessage({ ok: result.ok, text: result.message });
    if (result.ok) router.refresh();
  });
  return (
    <div>
      {asking ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-sm">
          <span>{confirmText}</span>
          <button type="button" className="btn btn-primary" onClick={run} disabled={pending}>{pending ? "Đang xử lý…" : "Xác nhận"}</button>
          <button type="button" className="btn btn-ghost" onClick={() => setAsking(false)} disabled={pending}>Huỷ</button>
        </div>
      ) : (
        <button type="button" className={`btn ${tone}`} disabled={pending} onClick={() => (confirmText ? setAsking(true) : run())}>{pending ? "Đang xử lý…" : label}</button>
      )}
      <Message value={message} />
    </div>
  );
}

/* --------------------------------- CSV ----------------------------------- */

export function CsvImporter({ preview: previewAction, importRows }: {
  preview: (input: string) => Promise<Result<CsvPreview>>;
  importRows: (input: string, keys: string[]) => Promise<Result>;
}) {
  const [input, setInput] = useState<string | null>(null);
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const load = (value: string) => start(async () => {
    setMessage(null);
    const result = await previewAction(value);
    setInput(value);
    setPreview(result.data ?? null);
    setSelected(new Set());
    setMessage({ ok: result.ok, text: result.message });
  });

  const selectable = useMemo(() => preview?.rows.filter((r) => r.selectable) ?? [], [preview]);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-soft" disabled={pending} onClick={() => load("kb:03-Topics.csv")}>Xem trước 03-Topics.csv từ KB</button>
        <label className="btn btn-ghost cursor-pointer">
          Chọn file CSV…
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 500_000) {
              setMessage({ ok: false, text: "File quá lớn (tối đa 500 KB)." });
              return;
            }
            load(await file.text());
            if (fileRef.current) fileRef.current.value = "";
          }} />
        </label>
      </div>
      <p className="hint mt-2">Cột nhận: id, query, format, intent, language, country, buyer_question, required_evidence, cta, reference, priority, notes. Cột search volume, KD, CPC, traffic nếu có sẽ bị bỏ qua.</p>
      <Message value={message} />
      {preview && preview.rows.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
            <span><b>{preview.counts.total}</b> dòng · <b>{preview.counts.selectable}</b> nhập được · {preview.counts.duplicates} trùng · {preview.counts.errors} lỗi</span>
            {preview.ignoredColumns.length > 0 && <span className="text-amber-700">Bỏ qua cột: {preview.ignoredColumns.join(", ")}</span>}
            <button type="button" className="btn btn-ghost" onClick={() => setSelected(new Set(selectable.map((r) => r.key)))}>Chọn tất cả dòng hợp lệ</button>
            <button type="button" className="btn btn-ghost" onClick={() => setSelected(new Set())}>Bỏ chọn</button>
          </div>
          <div className="max-h-[480px] overflow-auto rounded-lg border border-ink-100">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-ink-50 text-left text-ink-500"><tr>
                <th scope="col" className="p-2">Chọn</th><th scope="col">Dòng</th><th scope="col">Mã</th><th scope="col">Truy vấn</th><th scope="col">Định dạng</th><th scope="col">Ý định</th><th scope="col">Danh mục</th><th scope="col">Ghi chú</th>
              </tr></thead>
              <tbody>{preview.rows.map((r) => (
                <tr key={r.key} className={`border-t border-ink-100 align-top ${r.selectable ? "" : "bg-ink-50 text-ink-500"}`}>
                  <td className="p-2"><input type="checkbox" aria-label={`Chọn dòng ${r.line}`} disabled={!r.selectable} checked={selected.has(r.key)} onChange={(e) => {
                    const next = new Set(selected);
                    if (e.target.checked) next.add(r.key); else next.delete(r.key);
                    setSelected(next);
                  }} /></td>
                  <td>{r.line}</td><td>{r.topic_id ?? "—"}</td>
                  <td className="min-w-[220px] pr-2"><span className="font-semibold text-ink-900">{r.query}</span>{r.buyer_question && <span className="block text-xs text-ink-500">{r.buyer_question}</span>}</td>
                  <td>{r.format}</td>
                  <td>{r.intent}{r.intent_suggested && <span className="block text-xs text-ink-500">(gợi ý)</span>}</td>
                  <td>{r.category_slug ?? "—"}{r.category_slug && !r.category_id && <span className="block text-xs text-amber-700">chưa ghép</span>}</td>
                  <td className="max-w-[320px] text-xs">
                    {r.duplicate && <span className="block text-amber-800">{r.duplicate.kind === "existing" ? `Đã có trong hệ thống (theo ${r.duplicate.by === "topic_id" ? "mã chủ đề" : "truy vấn"})` : `Trùng dòng ${r.duplicate.line}`}</span>}
                    {r.errors.map((e) => <span key={e} className="block text-red-700">{e}</span>)}
                    {r.warnings.map((w) => <span key={w} className="block text-ink-500">{w}</span>)}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <button type="button" className="btn btn-primary mt-3" disabled={pending || selected.size === 0 || !input} onClick={() => start(async () => {
            const result = await importRows(input!, [...selected]);
            setMessage({ ok: result.ok, text: result.message });
            if (result.ok) {
              setPreview(null);
              router.refresh();
            }
          })}>{pending ? "Đang nhập…" : `Nhập ${selected.size} dòng đã chọn (trạng thái Ứng viên)`}</button>
        </div>
      )}
    </div>
  );
}

/* --------------------------------- Brief ---------------------------------- */

type Estimate = { maxUsd: number | null; remainingUsd: number; model: string; sources: number; isolated: number; duplicate: unknown };

export function BriefGenerator({ keywordId, estimate, generate }: {
  keywordId: string;
  estimate: (id: string) => Promise<Result<Estimate>>;
  generate: (id: string, key: string) => Promise<Result<GenerateResult>>;
}) {
  const [est, setEst] = useState<Estimate | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const keyRef = useRef<string | null>(null);
  const router = useRouter();
  const enough = est?.maxUsd !== null && est !== null && (est.maxUsd ?? Infinity) <= est.remainingUsd;
  return (
    <div>
      {!est ? (
        <button type="button" className="btn btn-soft" disabled={pending} onClick={() => start(async () => {
          const r = await estimate(keywordId);
          setMessage(r.ok ? null : { ok: false, text: r.message });
          if (r.ok && r.data) {
            setEst(r.data);
            keyRef.current = `brief-${keywordId.slice(0, 8)}-${crypto.randomUUID()}`;
          }
        })}>{pending ? "Đang ước tính…" : "Tạo brief…"}</button>
      ) : (
        <div className="rounded-lg border border-ink-200 bg-ink-50 p-3 text-sm">
          <p>Model <b>{est.model}</b> · {est.sources} nguồn công khai{est.isolated ? ` · ${est.isolated} nguồn bị cách ly` : ""}.</p>
          <p>Chi phí tối đa sẽ giữ chỗ: <b>{est.maxUsd === null ? "model chưa có giá" : `${est.maxUsd.toFixed(4)} USD`}</b> · Ngân sách còn: <b>{est.remainingUsd.toFixed(2)} USD</b>.</p>
          <p className="hint">Một lần gọi, không web search. Kết quả là brief để người duyệt, không tạo bài viết.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn btn-primary" disabled={pending || !enough} onClick={() => start(async () => {
              const r = await generate(keywordId, keyRef.current!);
              setMessage({ ok: r.ok, text: r.message });
              setEst(null);
              router.refresh();
            })}>{pending ? "Đang tạo brief…" : "Xác nhận tạo brief"}</button>
            <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => setEst(null)}>Huỷ</button>
          </div>
          {!enough && <p className="mt-2 text-red-700">Không đủ ngân sách hoặc model chưa có giá.</p>}
        </div>
      )}
      <Message value={message} />
    </div>
  );
}

export function ReviewControls({ id, state, canApprove, submit, review }: {
  id: string;
  state: "draft" | "submitted" | "approved" | "rejected";
  canApprove: boolean;
  submit: (id: string) => Promise<Result>;
  review: (id: string, decision: "approved" | "rejected", note: string) => Promise<Result>;
}) {
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<Result>) => start(async () => {
    const r = await fn();
    setMessage({ ok: r.ok, text: r.message });
    if (r.ok) router.refresh();
  });
  return (
    <div>
      {state === "draft" && <button type="button" className="btn btn-primary" disabled={pending} onClick={() => run(() => submit(id))}>Gửi duyệt</button>}
      {state === "submitted" && (
        <div className="space-y-2">
          <label className="block"><span className="label">Ghi chú của người duyệt</span>
            <textarea className="input" rows={3} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} /></label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" disabled={pending || !canApprove} onClick={() => run(() => review(id, "approved", note))}>Duyệt revision này</button>
            <button type="button" className="btn btn-danger" disabled={pending} onClick={() => run(() => review(id, "rejected", note))}>Từ chối</button>
          </div>
          {!canApprove && <p className="hint">Brief HOLD không duyệt được. Xử lý blockers rồi tạo revision mới.</p>}
        </div>
      )}
      <Message value={message} />
    </div>
  );
}
