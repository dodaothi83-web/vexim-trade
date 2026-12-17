import type { ReactNode } from "react";
import { VeximOemIcon, VeximOdmIcon, VeximSamplesIcon } from "@/components/brand/vexim-icons";
import { productPageCopy, type ProductLang } from "@/lib/i18n/product-page";

/** Self-declared commercial capabilities, never styled as Vexim verification badges. */
export function ProductTradeLabels({ oem, odm, samples, compact = false, lang = "en" }: {
  oem?: boolean | null; odm?: boolean | null; samples?: boolean | null; compact?: boolean; lang?: ProductLang;
}) {
  const t = productPageCopy[lang].trade;
  const items: { label: string; title: string; icon: ReactNode }[] = [];
  if (compact && oem && odm) {
    items.push({
      label: "OEM/ODM",
      title: t.oemOdmTitle,
      icon: <VeximOemIcon strokeWidth={2.6} className="size-4 shrink-0" aria-hidden="true" />,
    });
  } else {
    if (oem) items.push({ label: "OEM", title: t.oemTitle, icon: <VeximOemIcon strokeWidth={2.6} className="size-4 shrink-0" aria-hidden="true" /> });
    if (odm) items.push({ label: "ODM", title: t.odmTitle, icon: <VeximOdmIcon strokeWidth={2.6} className="size-4 shrink-0" aria-hidden="true" /> });
  }
  if (samples) items.push({ label: compact ? t.samples : t.samplesAvailable, title: t.samplesTitle, icon: <VeximSamplesIcon strokeWidth={2.6} className="size-4 shrink-0" aria-hidden="true" /> });
  if (!items.length) return null;
  return <div className={`flex flex-wrap ${compact ? "gap-1" : "gap-1.5"}`} aria-label={t.group}>
    {items.map((item) => <span key={item.label} title={item.title} aria-label={`${item.label}: ${item.title}`}
      className={"inline-flex items-center gap-1 rounded-md border border-ink-200 bg-ink-50 font-semibold text-ink-700 " + (compact ? "px-1 py-0.5 text-[10px] leading-4" : "px-2 py-1 text-[11px]")}>
      {!compact && item.icon}{item.label}</span>)}
  </div>;
}
