import { Check, Circle } from "lucide-react";

import { REQUIREMENT_COPY, rfqExample } from "@/lib/i18n/rfq-examples";
import type { Locale } from "@/lib/i18n/config";
import { REQUIREMENT_KEYS, type RequirementKey } from "@/lib/rfq/requirement-check";

/** Danh sách tự đánh dấu dưới ô yêu cầu, dùng chung cho form công khai và form CRM. Không chặn gửi. */
export function RequirementCheck({ covered, locale, title, done }: {
  covered: Record<RequirementKey, boolean>; locale: Locale; title?: string; done?: string;
}) {
  const t = REQUIREMENT_COPY[locale === "vi" ? "vi" : "en"];
  const complete = REQUIREMENT_KEYS.every((key) => covered[key]);
  return <div data-testid="requirement-check" className="mt-2">
    <p className={`text-[12px] ${complete ? "font-semibold text-emerald-700" : "text-ink-600"}`}>{complete ? done ?? t.done : title ?? t.title}</p>
    <ul className="mt-1.5 flex flex-wrap gap-1.5">
      {REQUIREMENT_KEYS.map((key) => <li key={key} data-covered={covered[key]}
        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium ${covered[key] ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-ink-200 bg-white text-ink-700"}`}>
        {covered[key] ? <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <Circle className="h-3 w-3 shrink-0 text-ink-400" aria-hidden="true" />}
        {t[key]}<span className="sr-only"> ({covered[key] ? t.added : t.missing})</span>
      </li>)}
    </ul>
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
