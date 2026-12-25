"use client";

import { useLayoutEffect, useRef, type ComponentProps, type RefObject } from "react";
import { cx } from "@/components/ui";

/** Biểu tượng đứng cạnh ô nhập tin: cao bằng ô nhập, nhưng hẹp để ô nhập được dài. */
export const COMPOSER_ICON = "flex h-11 w-9 shrink-0 items-center justify-center rounded-full text-brand-700 transition hover:bg-brand-50 disabled:opacity-40";

/** Ô nhập tin một dòng, tự cao thêm khi nội dung dài rồi cuộn bên trong. */
export function ComposerInput({ value, inputRef, className, ...props }: Omit<ComponentProps<"textarea">, "value" | "ref" | "rows"> & { value: string; inputRef?: RefObject<HTMLTextAreaElement | null> }) {
  const own = useRef<HTMLTextAreaElement>(null);
  const ref = inputRef ?? own;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    // Ô đang ẩn thì scrollHeight bằng 0: để chiều cao mặc định. Cộng 2px viền trên dưới.
    if (el.scrollHeight) el.style.height = `${el.scrollHeight + 2}px`;
  }, [ref, value]);
  return <textarea ref={ref} rows={1} value={value} {...props}
    className={cx("input block max-h-36 min-h-11 min-w-0 flex-1 resize-none rounded-[22px] bg-ink-50 px-4 py-[9px] text-[14px] leading-6", className)} />;
}
