import type { PublicQuantityOffer } from "@/lib/products/quantity-public-projection";
import { fillText, productPageCopy, type ProductLang } from "@/lib/i18n/product-page";

/** Buyer-facing detail view for an approved quantity offer. */
export function QuantityPriceTable({ offer, lang = "en" }: { offer: PublicQuantityOffer; lang?: ProductLang }) {
  const t = productPageCopy[lang].quantity;
  const date = offer.updatedAt ? new Date(offer.updatedAt) : null;
  const validDate = date && Number.isFinite(date.getTime()) ? date : null;
  const updated = validDate ? new Intl.DateTimeFormat(lang === "vi" ? "vi-VN" : "en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Ho_Chi_Minh",
  }).format(validDate) : null;
  return <section id="reference-price" className="mt-5 overflow-hidden rounded-xl border border-ink-200 bg-white shadow-sm">
    <div className="border-b border-ink-100 bg-ink-50/70 px-5 py-3">
      <h2 className="text-sm font-bold text-ink-900">{t.title}</h2>
      <p className="mt-1 text-xs text-ink-500">{fillText(t.summary, { grade: offer.grade, incoterm: offer.incoterm, moq: offer.moq })}</p>
    </div>
    {!offer.price ? <p className="px-5 py-4 text-sm font-medium text-ink-500">{t.priceOnRequest}</p> : <>
      <div className="overflow-x-auto"><table className="min-w-full border-collapse text-left text-sm">
        <thead className="border-b border-ink-100 bg-ink-50/40 text-[11px] font-bold uppercase tracking-wider text-ink-500">
          <tr><th className="px-5 py-2.5">{t.from}</th><th className="px-4 py-2.5">{t.to}</th><th className="px-5 py-2.5">{t.price}</th></tr>
        </thead>
        <tbody className="divide-y divide-ink-100">{offer.tiers.map((tier, index) => <tr key={index}>
          <td className="px-5 py-3 text-ink-800">{tier.from}</td><td className="px-4 py-3 text-ink-800">{tier.to ?? t.andAbove}</td>
          <td className="whitespace-nowrap px-5 py-3 font-bold tabular-nums tracking-tight text-brand-800">{tier.price}</td>
        </tr>)}</tbody>
      </table></div>
      <div className="border-t border-ink-100 px-5 py-3 text-xs text-ink-500">
        {updated && <p>{fillText(t.updated, { date: updated })}</p>}
      </div>
    </>}
  </section>;
}
