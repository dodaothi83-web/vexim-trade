import type { QuoteTerms } from "@/lib/types";
import { isPaymentTerm } from "@/lib/rfq/payment-terms";

type TermsCopy = { quantityFull: string; quantityFullAny: string; specFull: string; specPartial: string; specAlternative: string };

/** Điều kiện kèm báo giá thành chữ để hiện cho người mua. Bản báo giá cũ (quote_terms rỗng) trả null từng dòng. */
export function quoteTermsText(terms: QuoteTerms | null | undefined, copy: TermsCopy) {
  const t = terms ?? {};
  const quantity = !t.quantity ? null : t.quantity.mode === "full"
    ? (t.quantity.requested ? copy.quantityFull.replace("{qty}", t.quantity.requested) : copy.quantityFullAny)
    : t.quantity.value || null;
  const level = t.spec_match?.level;
  const spec = level === "full" ? copy.specFull : level === "partial" ? copy.specPartial : level === "alternative" ? copy.specAlternative : null;
  const priceOptions = (Array.isArray(t.price_options) ? t.price_options : [])
    .filter((o) => o && typeof o.label === "string" && o.label && Number.isFinite(o.price) && o.price > 0).slice(0, 5);
  return { deliveryPlace: t.delivery_place || null, moq: typeof t.moq === "string" && t.moq ? t.moq : null, payment: isPaymentTerm(t.payment) ? t.payment : null, quantity, spec, specNote: level && level !== "full" ? t.spec_match?.note || null : null, priceOptions };
}
