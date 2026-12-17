import type { QuoteTerms } from "@/lib/types";

type TermsCopy = { quantityFull: string; quantityFullAny: string; specFull: string; specPartial: string; specAlternative: string };

/** Điều kiện kèm báo giá thành chữ để hiện cho người mua. Bản báo giá cũ (quote_terms rỗng) trả null từng dòng. */
export function quoteTermsText(terms: QuoteTerms | null | undefined, copy: TermsCopy) {
  const t = terms ?? {};
  const quantity = !t.quantity ? null : t.quantity.mode === "full"
    ? (t.quantity.requested ? copy.quantityFull.replace("{qty}", t.quantity.requested) : copy.quantityFullAny)
    : t.quantity.value || null;
  const level = t.spec_match?.level;
  const spec = level === "full" ? copy.specFull : level === "partial" ? copy.specPartial : level === "alternative" ? copy.specAlternative : null;
  return { deliveryPlace: t.delivery_place || null, quantity, spec, specNote: level && level !== "full" ? t.spec_match?.note || null : null };
}
