"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** Nút sao chép chỉ có biểu tượng, đặt cạnh giá trị được chép; nhãn dành cho trình đọc màn hình và tooltip. */
export function CopyButton({ text, label = "Copy", doneLabel = "Đã copy" }: { text: string; label?: string; doneLabel?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={done ? doneLabel : label}
      title={done ? doneLabel : label}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${done ? "text-emerald-700" : "text-ink-500 hover:text-brand-700"}`}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      {done ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
    </button>
  );
}
