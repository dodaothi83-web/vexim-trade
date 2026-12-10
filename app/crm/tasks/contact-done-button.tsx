"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";

import { markContactRequestDoneAction } from "./actions";

/**
 * Nút "Đã liên hệ" cho yêu cầu "Nhờ Vexim liên hệ". Bấm mở một dòng ghi chú (không bắt buộc);
 * lưu xong việc rời danh sách. Dùng ở trang Việc cần làm và trang nhà cung cấp.
 */
export function ContactDoneButton({ supplierId, level, className = "" }: { supplierId: string; level: 2 | 3; className?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save() {
    setError(null);
    const fd = new FormData();
    fd.set("supplier_id", supplierId);
    fd.set("level", String(level));
    fd.set("note", note);
    start(async () => {
      const result = await markContactRequestDoneAction(fd);
      if (!result.ok) { setError(result.message); return; }
      setOpen(false);
      router.refresh();
    });
  }

  if (!open) return <button type="button" onClick={() => setOpen(true)}
    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-3 py-1.5 text-[13px] font-semibold text-ink-700 hover:border-brand-300 hover:text-brand-800 ${className}`}>
    <Check className="size-4" aria-hidden="true" />Đã liên hệ
  </button>;

  return <div className={`w-full rounded-xl border border-brand-200 bg-brand-50/50 p-3 ${className}`}>
    <label className="block text-xs font-semibold text-ink-700" htmlFor={`contact-note-${supplierId}-${level}`}>Ghi chú cuộc gọi (không bắt buộc)</label>
    <input id={`contact-note-${supplierId}-${level}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} autoFocus
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } if (e.key === "Escape") setOpen(false); }}
      placeholder="Ví dụ: hẹn gửi chứng từ tuần sau"
      className="mt-1.5 w-full rounded-lg border border-ink-200 bg-white px-3 py-2 text-sm text-ink-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100" />
    {error && <p role="alert" className="mt-1.5 text-xs text-rose-700">{error}</p>}
    <div className="mt-2 flex gap-2">
      <button type="button" onClick={save} disabled={pending} className="btn btn-primary btn-sm disabled:opacity-60">
        {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Check className="size-3.5" aria-hidden="true" />}Lưu
      </button>
      <button type="button" onClick={() => { setOpen(false); setError(null); }} disabled={pending} className="btn btn-soft btn-sm">Huỷ</button>
    </div>
  </div>;
}
