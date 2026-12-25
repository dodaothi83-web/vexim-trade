import { Check, Plus } from "lucide-react";

import { REQUIREMENT_COPY, rfqExample } from "@/lib/i18n/rfq-examples";
import type { Locale } from "@/lib/i18n/config";
import { REQUIREMENT_KEYS, type RequirementKey } from "@/lib/rfq/requirement-check";

/**
 * Gợi ý dưới ô yêu cầu, không chặn gửi. Mục đã nêu tự hiện dấu ✓. Có `onAdd` (form công khai) thì mục còn
 * thiếu là nút thêm dòng vào ô yêu cầu; form CRM không có nút, vì nhân viên chỉ dán đúng lời người mua.
 */
export function RequirementCheck({ covered, locale, title, done, onAdd }: {
  covered: Record<RequirementKey, boolean>; locale: Locale; title?: string; done?: string; onAdd?: (label: string) => void;
}) {
  const t = REQUIREMENT_COPY[locale === "vi" ? "vi" : "en"];
  const complete = REQUIREMENT_KEYS.every((key) => covered[key]);
  const chip = "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium";
  const keys = REQUIREMENT_KEYS.filter((key) => covered[key] || onAdd);
  return <div data-testid="requirement-check" className="mt-2">
    <p className={`text-[12px] ${complete ? "font-semibold text-emerald-700" : "text-ink-600"}`}>{complete ? done ?? t.done : title ?? t.title}</p>
    {keys.length > 0 && <ul className="mt-1.5 flex flex-wrap gap-1.5">
      {keys.map((key) => <li key={key} data-covered={covered[key]}>
        {covered[key]
          ? <span className={`${chip} border-emerald-200 bg-emerald-50 text-emerald-800`}><Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{t[key]}<span className="sr-only"> ({t.added})</span></span>
          : <button type="button" onClick={() => onAdd?.(t[key])} aria-label={t.add.replace("{item}", t[key].toLowerCase())}
            className={`${chip} border-brand-200 bg-white text-brand-700 hover:border-brand-300 hover:bg-brand-50`}><Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{t[key]}</button>}
      </li>)}
    </ul>}
  </div>;
}

/** Yêu cầu mẫu đúng ngành hàng đang nhập, chỉ để xem. */
export function RfqExamplePanel({ id, family, locale }: { id: string; family: string | null; locale: Locale }) {
  const t = REQUIREMENT_COPY[locale === "vi" ? "vi" : "en"];
  const example = rfqExample(family, locale);
  const rows: Array<[string, string]> = [[t.product, example.product], ...REQUIREMENT_KEYS.map((key): [string, string] => [t[key], example[key]])];
  return <div id={id} role="region" aria-label={t.exampleTitle} className="mb-2 rounded-lg border border-brand-200 bg-brand-50/50 px-3.5 py-3">
    <p className="text-[12.5px] font-bold text-ink-900">{t.exampleTitle}</p>
    <dl className="mt-1.5 space-y-1 text-[12.5px] leading-5">
      {rows.map(([label, value]) => <div key={label}><dt className="inline font-semibold text-ink-700">{label}: </dt><dd className="inline text-ink-800">{value}</dd></div>)}
    </dl>
    <p className="mt-2 text-[12px] text-ink-600">{t.exampleNote}</p>
  </div>;
}
