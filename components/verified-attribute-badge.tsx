"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Check, X } from "lucide-react";

import type { VerificationLevel } from "@/lib/types";
import type { PublicL2Scope } from "@/lib/verification-status";
import { isBusinessVerified, verifiedAttributes } from "@/lib/verification-attributes";

/**
 * Nhãn "Verified ✓" trên thẻ sản phẩm và khối nhà cung cấp (xác thực theo thuộc tính, 12/2026;
 * thay "Verified L1/L2/L3"). Chỉ hiện khi giấy tờ doanh nghiệp đã duyệt. Bảng nổi chỉ liệt kê
 * điều đã xác thực; danh sách đủ (kể cả chưa xác thực) nằm ở trang nhà cung cấp.
 * Desktop: di chuột hoặc focus để xem. Điện thoại: chạm để mở, chạm ra ngoài, Esc hoặc X để đóng.
 * Màu: xanh thành công nhạt (semantic success), không đổi theo số thuộc tính.
 */
export function VerifiedAttributeBadge({ levels, l2Scope, certificates, align = "right", size = "card" }: {
  levels: readonly VerificationLevel[];
  l2Scope?: PublicL2Scope;
  /** Chứng nhận đã công khai của sản phẩm (tên ngắn). */
  certificates?: readonly string[];
  /** "right": bảng mở sang trái (nhãn sát mép phải thẻ). "left": bảng mở sang phải và xuống dưới. */
  align?: "left" | "right";
  size?: "card" | "header";
}) {
  const [open, setOpen] = useState(false);
  const [below, setBelow] = useState(false);
  const wrapper = useRef<HTMLSpanElement>(null);
  const panelId = useId();
  const place = () => setBelow((wrapper.current?.getBoundingClientRect().top ?? 1000) < 320);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!wrapper.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  if (!isBusinessVerified(levels)) return null;
  const rows = verifiedAttributes({ levels, l2Scope, certificates });
  const accessibleName = `Verified by Vexim: ${rows.map((row) => row.label).join(", ")}`;
  const header = size === "header";

  return (
    <span ref={wrapper} className="group/vb relative inline-flex" onPointerEnter={place} onFocus={place}>
      <button
        type="button"
        aria-label={accessibleName}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => { place(); setOpen((value) => !value); }}
        className={`inline-flex cursor-help items-center rounded-full border border-emerald-300 bg-emerald-50 font-semibold text-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${header
          ? "gap-1.5 py-1 pl-3 pr-1.5 text-[13px] leading-5"
          : "gap-1 py-px pl-1.5 pr-[3px] text-[10.5px] leading-4 sm:pl-2 sm:text-[11px]"}`}
      >
        <span>Verified</span>
        <span className={`inline-flex shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white ${header ? "h-5 w-5" : "h-3.5 w-3.5 sm:h-4 sm:w-4"}`} aria-hidden="true">
          <Check className={header ? "h-3.5 w-3.5" : "h-2.5 w-2.5"} strokeWidth={3.5} />
        </span>
      </button>
      {/* pb-2/pt-2 thay cho margin để con trỏ đi từ nhãn sang bảng không bị mất hover. */}
      <span
        id={panelId}
        role="tooltip"
        className={`absolute ${align === "left" ? "left-0" : "right-0"} z-40 w-64 max-w-[calc(100vw-2rem)] ${below || align === "left" ? "top-full pt-2" : "bottom-full pb-2"} ${
          open ? "block" : "hidden group-hover/vb:block group-focus-within/vb:block"}`}
      >
        <span className="block rounded-lg border border-ink-200 bg-white p-3 text-left font-normal shadow-xl">
          <span className="flex items-start justify-between gap-2">
            <strong className="block text-[12.5px] font-semibold leading-5 text-ink-900">Verified by Vexim</strong>
            {open && <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="-m-1 rounded p-1 text-ink-400 hover:text-ink-700">
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>}
          </span>
          <span className="mt-2 block space-y-1.5">
            {rows.map((row) => (
              <span key={row.key} className="flex items-start gap-2">
                <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white" aria-hidden="true">
                  <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold leading-4 text-ink-900">{row.label}</span>
                  <span className="block text-[11px] leading-4 text-ink-500">{row.detail}</span>
                </span>
              </span>
            ))}
          </span>
          <Link href="/how-we-verify" className="mt-2.5 inline-block text-[11.5px] font-semibold text-brand-700 hover:underline">
            How we verify
          </Link>
        </span>
      </span>
    </span>
  );
}
