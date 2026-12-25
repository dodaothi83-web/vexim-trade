import { MailCheck } from "lucide-react";
import { VeximDocumentCheckedIcon } from "@/components/brand/vexim-icons";
import type { PortalInvite } from "@/lib/supplier-portal/dashboard";
import type { RfqsMessages } from "@/lib/i18n/portal/rfqs";

/** The buyer's request in the order a B2B supplier quotes from: the buyer's own words first (most
 * buyers now send one inquiry message), who the buyer is, order terms, product requirements and
 * services. Every field comes from the allowlisted, sanitized projection, never from full RFQ specs.
 * Terms the buyer left empty stay visible as "Not specified" so the supplier knows to ask instead
 * of guessing; terms Vexim read out of the buyer's message say so, so nobody mistakes them for a
 * value the buyer picked. */
export function RequestDetails({ item, copy, className = "rounded-xl border border-brand-100 bg-brand-50/40 p-4 sm:p-5", contactOpen = false }: {
  item: PortalInvite; copy: RfqsMessages["request"]; className?: string;
  /** Nhà cung cấp đã mở RFQ và đang thấy liên hệ: bỏ câu "liên hệ được ẩn" cho khỏi mâu thuẫn. */
  contactOpen?: boolean;
}) {
  const fromLetter = new Set(item.request.fromLetter);
  // Mỗi dòng: nhãn, giá trị, chữ khi trống, các khoá dữ liệu tạo nên dòng đó.
  const groups: Array<[string, Array<[string, string | null, string | undefined, string[]]>]> = [
    [copy.terms, [[copy.quantity, item.quantity, undefined, ["quantity"]],
      [copy.targetPrice, item.request.targetPrice, copy.notShared, ["target_price"]],
      [copy.frequency, item.request.frequency, undefined, ["frequency"]], [copy.incoterm, item.request.incoterm, undefined, ["incoterm"]],
      [copy.destination, item.destination, undefined, ["destination_country", "destination_port"]],
      [copy.delivery, item.request.delivery, undefined, ["needed_by"]],
      [copy.shippingMethod, item.request.shippingMethod, undefined, ["shipping_method"]],
      [copy.paymentTerms, item.request.paymentTerms, undefined, ["payment_terms"]]]],
    [copy.specs, [[copy.grade, item.request.grade, undefined, ["grade"]], [copy.packaging, item.request.packaging, undefined, ["packaging"]],
      [copy.certifications, item.request.certifications, undefined, ["certifications"]]]],
  ];
  const extras = ([
    [item.request.wantsSamples, copy.samples, "wants_samples"],
    [item.request.wantsInspection, copy.inspection, "wants_inspection"],
    [item.request.wantsVideoCall, copy.video, "wants_video_call"],
  ] as const).filter(([on]) => on).map(([, label, key]) => fromLetter.has(key) ? `${label} (${copy.fromLetter})` : label);
  const facts = item.buyerFacts;
  const hasFacts = !!facts && (!!facts.businessType || facts.emailVerified || facts.companyChecked);
  return <div className={className}>
    <h3 className="text-sm font-bold text-brand-900">{copy.title}</h3>
    {!item.linkedProduct && <p className="mt-2 text-[13px] leading-5 text-ink-600">{copy.noLinkedProduct}</p>}
    {item.request.note && <section className="mt-3 rounded-lg border border-brand-100 bg-white p-3">
      <h4 className="text-[12px] font-bold uppercase tracking-wide text-ink-600">{copy.note}</h4>
      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6 text-ink-900">{item.request.note}</p>
    </section>}
    {hasFacts && <section className="mt-4">
      <h4 className="text-[12px] font-bold uppercase tracking-wide text-ink-600">{copy.buyerTitle}</h4>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-900">
        {facts.businessType && <li><span className="text-ink-600">{copy.buyerType}: </span><span className="font-semibold">{facts.businessType}</span>
          <span className="text-[12px] text-ink-500"> ({copy.selfDeclared})</span></li>}
        {facts.emailVerified && <li className="inline-flex items-center gap-1.5 font-semibold"><MailCheck className="h-4 w-4 text-brand-700" aria-hidden="true" />{copy.emailVerified}</li>}
        {facts.companyChecked && <li className="inline-flex items-center gap-1.5 font-semibold"><VeximDocumentCheckedIcon className="h-4 w-4" aria-hidden="true" />{copy.companyChecked}</li>}
      </ul>
      {!item.buyerContact && !contactOpen && <p className="mt-2 text-[12.5px] leading-5 text-ink-600">{copy.buyerAnonymous}</p>}
    </section>}
    {groups.map(([heading, facts]) => <section key={heading} className="mt-4">
      <h4 className="text-[12px] font-bold uppercase tracking-wide text-ink-600">{heading}</h4>
      <dl className="mt-2 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {facts.map(([label, value, empty, keys]) => <div key={label} className="min-w-0">
          <dt className="text-[13px] text-ink-600">{label}</dt>
          <dd className={`mt-0.5 break-words text-sm ${value ? "font-semibold text-ink-900" : "text-ink-500"}`}>{value || empty || copy.notStated}</dd>
          {value && keys.some((key) => fromLetter.has(key)) && <dd className="text-[12px] text-ink-500">{copy.fromLetter}</dd>}
        </div>)}
      </dl>
    </section>)}
    {extras.length > 0 && <p className="mt-4 border-t border-brand-100 pt-3 text-sm text-ink-700">
      <span className="font-semibold">{copy.extras}</span> {extras.join(" · ")}
    </p>}
  </div>;
}
