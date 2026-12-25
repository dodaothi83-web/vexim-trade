"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { Plus } from "lucide-react";
import { COMPOSER_ICON } from "@/components/chat/composer-input";
import { cx } from "@/components/ui";

export interface ComposerMenuItem { id: string; label: string; icon: ComponentType<{ className?: string }>; onSelect: () => void }

/**
 * Nút + cạnh ô nhập tin phía nhà cung cấp: gom báo giá và đính kèm tệp để ô nhập đủ rộng. Mở ra là các
 * biểu tượng kèm tên ngắn bên dưới. Bấm ra ngoài hoặc Esc thì đóng.
 */
export function ComposerMenu({ label, items }: { label: string; items: ComposerMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  return <div ref={root} className="relative shrink-0">
    <button ref={trigger} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={label} title={label} data-testid="chat-plus"
      className={COMPOSER_ICON}>
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-700 text-white">
        <Plus className={cx("h-4 w-4 transition-transform motion-reduce:transition-none", open && "rotate-45")} strokeWidth={2.75} aria-hidden="true" />
      </span>
    </button>
    {open && <div role="group" aria-label={label} className="absolute bottom-full left-0 z-20 mb-2 flex gap-1 rounded-xl border border-ink-200 bg-white p-1.5 shadow-lg">
      {items.map(({ id, label: name, icon: Icon, onSelect }) => <button key={id} type="button" data-testid={id} onClick={() => { setOpen(false); onSelect(); }}
        className="flex w-[84px] flex-col items-center gap-1 rounded-lg px-1 py-2 text-center text-[11.5px] font-medium leading-tight text-ink-700 transition hover:bg-brand-50 hover:text-brand-800">
        <Icon className="h-6 w-6 text-brand-700" aria-hidden="true" />{name}</button>)}
    </div>}
  </div>;
}
