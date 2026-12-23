"use client";

import { useState, type ReactNode } from "react";

/**
 * Nội dung bài có bản dịch tự động: hiện bản dịch, kèm dòng nhỏ để xem bản gốc.
 * Nhận cả hai bản dưới dạng node do máy chủ dựng sẵn, nên bố cục thẻ không đổi.
 */
export function TranslatedFields({ translated, original, labels }: {
  translated: ReactNode | null;
  original: ReactNode;
  labels: { auto: string; seeOriginal: string; seeTranslation: string };
}) {
  const [showOriginal, setShowOriginal] = useState(false);
  if (!translated) return <>{original}</>;
  return <>
    {showOriginal ? original : translated}
    <p className="mt-1 text-[11.5px] text-ink-500">
      {labels.auto} · <button type="button" onClick={() => setShowOriginal((v) => !v)} className="font-semibold text-brand-700 underline">
        {showOriginal ? labels.seeTranslation : labels.seeOriginal}
      </button>
    </p>
  </>;
}
