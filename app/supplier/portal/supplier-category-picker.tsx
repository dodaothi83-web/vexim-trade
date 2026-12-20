"use client";

import { useEffect, useRef, useState } from "react";
import { registrationCategoryOptions, type CategoryProposalOption } from "@/lib/supplier-portal/category-proposals";
import type { CategoryRequestView } from "@/lib/supplier-portal/requested-category";
import { fill } from "@/lib/i18n/format";
import type { OnboardingMessages } from "@/lib/i18n/portal/onboarding";

/**
 * Một dropdown do Vexim kiểm soát + một ô "ngành của tôi chưa có".
 *
 * Vì sao có ô thứ hai: phạm vi bán hàng chỉ gồm danh mục Vexim đã mở, nhưng ngành của NCC có
 * thể chưa mở. Trước đây họ không chọn được gì và hồ sơ treo lại ở bước 1. Nay họ ghi ngành
 * bằng chữ, hệ thống ghi thành YÊU CẦU (không phải phạm vi) và Vexim báo kết quả qua email. Câu hứa đó in nguyên văn ngay dưới ô, không diễn giải lại.
 */
export function SupplierCategoryPicker({ categories, initial = [], other = "", requests = [], messages: m, title, intro = [] }: {
  title: string;
  intro: readonly string[];
  categories: CategoryProposalOption[];
  initial?: string[];
  /** Ngành NCC đã ghi bằng chữ ở lần gửi trước (chưa mở danh mục). */
  other?: string;
  /** Các yêu cầu đã gửi, để NCC thấy Vexim đã trả lời tới đâu. */
  requests?: CategoryRequestView[];
  messages: OnboardingMessages["picker"];
}) {
  const [selected, setSelected] = useState(() => initial.filter((slug) => categories.some((c) => c.slug === slug)));
  // Chỉ ngành chính là lựa chọn (nhóm con đi theo ngành cha, không tính vào trần 5).
  const choices = registrationCategoryOptions(categories, initial);
  const [note, setNote] = useState(other);
  const atLimit = selected.length >= 5;
  // Dropdown danh mục: bấm ra ngoài hoặc nhấn Esc thì đóng lại.
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent | TouchEvent) {
      if (detailsRef.current && !detailsRef.current.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  // Ô tick hiện mọi ngành đang chọn, kể cả khi ngành đó không còn trong danh sách lựa chọn.
  const rows = [...choices, ...categories.filter((c) => selected.includes(c.slug) && !choices.some((x) => x.slug === c.slug))];
  function toggle(slug: string, on: boolean) {
    setSelected((old) => {
      if (!on) return old.filter((item) => item !== slug);
      if (old.includes(slug) || old.length >= 5) return old;
      return [...old, slug];
    });
  }
  return <div className="space-y-3">
    <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2">
    <fieldset>
    <legend className="mb-1 block text-sm font-semibold">{title}</legend>
    <details ref={detailsRef} open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="group relative">
      <summary className="input flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <span className={selected.length ? "" : "text-ink-500"}>{selected.length ? fill(m.counter, { count: selected.length }) : m.choose}</span>
        <span aria-hidden="true" className="text-ink-500 transition-transform group-open:rotate-180">▾</span>
      </summary>
      <div role="group" aria-label={m.aria} className="absolute left-0 right-0 z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border border-ink-200 bg-white p-2 shadow-lg">
        {rows.map((c) => {
          const checked = selected.includes(c.slug);
          return <label key={c.id} className={`flex items-start gap-2 rounded px-2 py-1.5 text-sm ${checked || !atLimit ? "cursor-pointer hover:bg-ink-50" : "cursor-not-allowed text-ink-400"}`}>
            <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={checked} disabled={!checked && atLimit}
              onChange={(event) => toggle(c.slug, event.target.checked)} />
            <span>{c.group ? `${c.group} · ` : ""}{c.label}</span>
          </label>;
        })}
      </div>
    </details>
    {selected.length > 0 && <div className="mt-2 flex flex-wrap gap-2">
      {selected.map((slug) => <span key={slug} className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-900">
        {categories.find((c) => c.slug === slug)?.label ?? slug}
        <button type="button" aria-label={fill(m.remove, { slug })} className="text-rose-700 hover:underline" onClick={() => toggle(slug, false)}>×</button>
      </span>)}
    </div>}
    {selected.map((slug) => <input key={slug} type="hidden" name="requested_category_slugs" value={slug} />)}

    <p className="mt-2 text-xs text-ink-500">{m.hint}</p>
    {intro.map((line) => <p key={line} className="mt-1 text-xs text-ink-500">{line}</p>)}
    </fieldset>
    <label className="block text-sm">
      <span className="mb-1 block font-semibold">{m.otherLabel}</span>
      <input name="requested_category_other" type="text" maxLength={260} value={note}
        onChange={(event) => setNote(event.target.value)} className="input"
        placeholder={m.otherPlaceholder} aria-describedby="requested-category-other-hint" />
      <span id="requested-category-other-hint" className="mt-1 block text-[11.5px] font-normal leading-snug text-ink-500">{m.otherHint}</span>
      <span className="mt-1 block rounded-lg bg-brand-50 px-3 py-2 text-[12px] font-medium leading-snug text-brand-900">{m.otherPromise}</span>
    </label>
    </div>

    {requests.length > 0 && <div className="max-w-xl rounded-lg border border-ink-200 bg-white p-3">
      <p className="text-[12.5px] font-bold text-ink-900">{m.requestsTitle}</p>
      <ul className="mt-2 space-y-1.5 text-[12px] leading-snug">
        {requests.map((request) => <li key={`${request.label}-${request.status}`} className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold text-ink-800">{request.label}</span>
          <span className={request.status === "opened" ? "font-semibold text-emerald-700"
            : request.status === "rejected" ? "font-semibold text-rose-700" : "font-semibold text-amber-700"}>
            {m.requestStatus[request.status]}
          </span>
          {request.status === "opened" && request.categorySlug &&
            <span className="text-ink-600">{fill(m.requestOpenedIn, { category: request.categorySlug })}</span>}
          {request.status === "rejected" && request.note &&
            <span className="text-ink-600">{fill(m.requestNote, { note: request.note })}</span>}
        </li>)}
      </ul>
    </div>}


  </div>;
}
