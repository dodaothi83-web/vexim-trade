"use client";

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Check, X } from "lucide-react";

import type { VerificationLevel } from "@/lib/types";
import type { PublicL2Scope } from "@/lib/verification-status";
import { isBusinessVerified, verifiedAttributes } from "@/lib/verification-attributes";
import { attributeDetail, attributeLabel, supplierProfileCopy, type SupplierLang } from "@/lib/i18n/supplier-profile";

/**
 * Nhãn "Verified ✓" trên thẻ sản phẩm và khối nhà cung cấp (xác thực theo thuộc tính, 12/2026;
 * thay "Verified L1/L2/L3"). Chỉ hiện khi giấy tờ doanh nghiệp đã duyệt. Bảng nổi chỉ liệt kê
 * điều đã xác thực; danh sách đủ (kể cả chưa xác thực) nằm ở trang nhà cung cấp.
 * Desktop: di chuột hoặc focus để xem. Điện thoại: chạm để mở, chạm ra ngoài, Esc hoặc X để đóng.
 * Màu: xanh thành công nhạt (semantic success), không đổi theo số thuộc tính.
 *
 * Bảng nổi được vẽ ở cuối <body> với vị trí cố định theo nhãn, nên không bị cắt bởi cột,
 * thẻ hay dải cuộn ngang (ví dụ dải sản phẩm trên trang nhà cung cấp). Bảng luôn nằm trọn
 * trong màn hình và đi theo nhãn khi cuộn.
 */
export function VerifiedAttributeBadge({ levels, l2Scope, certificates, align = "right", size = "card", lang = "en" }: {
  /** Ngôn ngữ nhãn (trang nhà cung cấp ?lang=vi); thẻ sản phẩm không truyền nên giữ tiếng Anh. */
  lang?: SupplierLang;
  levels: readonly VerificationLevel[];
  l2Scope?: PublicL2Scope;
  /** Chứng nhận đã công khai của sản phẩm (tên ngắn). */
  certificates?: readonly string[];
  /** "right": bảng mở sang trái (nhãn sát mép phải thẻ). "left": bảng mở sang phải và xuống dưới. */
  align?: "left" | "right";
  size?: "card" | "header";
}) {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [style, setStyle] = useState<CSSProperties | null>(null);
  const wrapper = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLSpanElement>(null);
  const closeTimer = useRef<number | null>(null);
  const panelId = useId();
  const visible = open || hovered || focused;

  // Đặt bảng theo nhãn: mở lên trên, trừ khi gần mép trên màn hình hoặc align="left";
  // canh trong màn hình với lề 16px.
  const place = useCallback(() => {
    const rect = button.current?.getBoundingClientRect();
    if (!rect) return;
    const vw = window.innerWidth, vh = window.innerHeight, gutter = 16;
    const width = Math.min(256, vw - gutter * 2);
    const preferred = align === "left" ? rect.left : rect.right - width;
    const left = Math.max(gutter, Math.min(preferred, vw - width - gutter));
    const below = align === "left" || rect.top < 320;
    setStyle(below ? { left, width, top: rect.bottom + 8 } : { left, width, bottom: vh - rect.top + 8 });
  }, [align]);

  const cancelClose = () => { if (closeTimer.current != null) { window.clearTimeout(closeTimer.current); closeTimer.current = null; } };
  // Trễ một chút để con trỏ đi từ nhãn sang bảng không làm bảng đóng.
  const scheduleClose = () => { cancelClose(); closeTimer.current = window.setTimeout(() => setHovered(false), 120); };
  const show = () => { cancelClose(); place(); setHovered(true); };
  useEffect(() => cancelClose, []);

  useEffect(() => {
    if (!visible) return;
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [visible, place]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!wrapper.current?.contains(target) && !panel.current?.contains(target)) setOpen(false);
    };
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
  const chipCopy = supplierProfileCopy[lang].chips;
  const accessibleName = `${chipCopy.label}: ${rows.map((row) => attributeLabel(row.label, lang)).join(", ")}`;
  const header = size === "header";
  const leaveFocus = (event: React.FocusEvent) => {
    const next = event.relatedTarget as Node | null;
    if (!next || (!wrapper.current?.contains(next) && !panel.current?.contains(next))) setFocused(false);
  };

  const tooltip = visible && style ? createPortal(
    <span
      ref={panel}
      id={panelId}
      role="tooltip"
      style={{ position: "fixed", ...style }}
      className="z-[70] block"
      onPointerEnter={cancelClose}
      onPointerLeave={scheduleClose}
      onFocus={() => setFocused(true)}
      onBlur={leaveFocus}
    >
      <span className="block rounded-lg border border-ink-200 bg-white p-3 text-left font-normal shadow-xl">
        <span className="flex items-start justify-between gap-2">
          <strong className="block text-[12.5px] font-semibold leading-5 text-ink-900">{chipCopy.label}</strong>
          {open && <button type="button" aria-label={lang === "vi" ? "Đóng" : "Close"} onClick={() => setOpen(false)} className="-m-1 rounded p-1 text-ink-400 hover:text-ink-700">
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
                <span className="block text-[12px] font-semibold leading-4 text-ink-900">{attributeLabel(row.label, lang)}</span>
                <span className="block text-[11px] leading-4 text-ink-500">{attributeDetail(row.detail, lang)}</span>
              </span>
            </span>
          ))}
        </span>
        <Link href="/how-we-verify" className="mt-2.5 inline-block text-[11.5px] font-semibold text-brand-700 hover:underline">
          How we verify
        </Link>
      </span>
    </span>,
    document.body,
  ) : null;

  return (
    <span ref={wrapper} className="relative inline-flex" onPointerEnter={show} onPointerLeave={scheduleClose}
      onFocus={() => { place(); setFocused(true); }} onBlur={leaveFocus}>
      <button
        ref={button}
        type="button"
        aria-label={accessibleName}
        aria-expanded={open}
        aria-controls={visible ? panelId : undefined}
        onClick={() => { place(); setOpen((value) => !value); }}
        className={`inline-flex cursor-help items-center rounded-full border border-emerald-300 bg-emerald-50 font-semibold text-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${header
          ? "gap-1.5 py-1 pl-3 pr-1.5 text-[13px] leading-5"
          : "gap-1 py-px pl-1.5 pr-[3px] text-[10.5px] leading-4 sm:pl-2 sm:text-[11px]"}`}
      >
        <span>{lang === "vi" ? "Đã xác thực" : "Verified"}</span>
        <span className={`inline-flex shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white ${header ? "h-5 w-5" : "h-3.5 w-3.5 sm:h-4 sm:w-4"}`} aria-hidden="true">
          <Check className={header ? "h-3.5 w-3.5" : "h-2.5 w-2.5"} strokeWidth={3.5} />
        </span>
      </button>
      {tooltip}
    </span>
  );
}
