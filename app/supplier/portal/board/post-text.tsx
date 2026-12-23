"use client";

import { useState } from "react";

export interface BoardPostTexts { title: string; description: string | null; clarification: string | null }

/**
 * Tiêu đề, mô tả và ghi chú của bài. Khi có bản dịch tự động, hiện bản dịch kèm một dòng nhỏ để xem bản gốc.
 * Bản gốc luôn là nguồn chính thức (con số, điều kiện thương mại).
 */
export function BoardPostText({ original, translated, labels }: {
  original: BoardPostTexts;
  translated: BoardPostTexts | null;
  labels: { clarified: string; auto: string; seeOriginal: string; seeTranslation: string };
}) {
  const [showOriginal, setShowOriginal] = useState(false);
  const text = translated && !showOriginal ? translated : original;
  return <>
    <h2 className="mt-2 text-[16px] font-semibold leading-6 text-ink-900">{text.title}</h2>
    {text.description && <p className="mt-1 whitespace-pre-line text-[13.5px] leading-6 text-ink-700">{text.description}</p>}
    {text.clarification && <p className="mt-3 rounded-lg border border-brand-100 bg-brand-50 p-3 text-[13px] leading-5 text-ink-800">
      <b className="font-semibold text-brand-800">{labels.clarified}</b> {text.clarification}
    </p>}
    {translated && <p className="mt-1 text-[11.5px] text-ink-500">
      {labels.auto} · <button type="button" onClick={() => setShowOriginal((v) => !v)} className="font-semibold text-brand-700 underline">
        {showOriginal ? labels.seeTranslation : labels.seeOriginal}
      </button>
    </p>}
  </>;
}
