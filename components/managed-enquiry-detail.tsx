import Link from "next/link";
import { Check } from "lucide-react";
import { Breadcrumbs } from "@/components/ui";
import type { Locale } from "@/lib/i18n/config";
import { accountLink } from "@/lib/buyer/account-lang";
import { MANAGED_STEPS, managedStage } from "@/lib/rfq/managed";
import { buyerManagedStage, managedBuyerCopy } from "@/lib/i18n/managed-rfq";
import { rfqProductParts } from "@/lib/rfq/product-text";
import type { Rfq } from "@/lib/types";
import { paymentTermLabel } from "@/lib/rfq/payment-terms";

/** Trang yêu cầu "Nhờ Vexim tìm" của người mua: giai đoạn hiện tại và nội dung đã gửi. Không hiện ghi chú nội bộ hay số tiền. */
export function ManagedEnquiryDetail({ rfq, locale, contactPrompt, sent = false }: { rfq: Rfq; locale: Locale; contactPrompt?: React.ReactNode; sent?: boolean }) {
  const t = managedBuyerCopy[locale === "vi" ? "vi" : "en"];
  const stage = buyerManagedStage(managedStage(rfq));
  const steps = [...new Set(MANAGED_STEPS.map(buyerManagedStage))];
  const review = rfq.status === "spam" || rfq.status === "needs_review";
  const info = review ? t.review : t.stages[stage];
  const at = steps.indexOf(stage);
  const product = rfqProductParts(rfq);
  const rows = [
    [t.product, product.product],
    ...(product.requirements ? [[t.requirements, product.requirements]] : []),
    [t.quantity, rfq.quantity && rfq.unit ? `${rfq.quantity} ${rfq.unit}` : t.empty],
    [t.destination, rfq.destination_country ?? t.empty],
    ...(typeof rfq.specs?.destination_port === "string" && rfq.specs.destination_port ? [[t.port, rfq.specs.destination_port]] : []),
    ["Incoterm", rfq.incoterm ?? t.empty],
    ...(paymentTermLabel(rfq.specs?.payment_terms, locale) ? [[locale === "vi" ? "Thanh toán mong muốn" : "Preferred payment terms", paymentTermLabel(rfq.specs?.payment_terms, locale)!]] : []),
  ];
  return (
    <div lang={locale} className="mx-auto max-w-3xl px-5 py-10 sm:px-6 lg:px-8">
      <Breadcrumbs items={[{ label: t.list, href: accountLink("/buyer/account?tab=vexim", locale) }, { label: rfq.code }]} />
      {sent && <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[14px] font-semibold text-emerald-900">
        {locale === "vi" ? "Đã gửi yêu cầu của bạn." : "Your request is sent."}</p>}
      {contactPrompt && <div className="mt-4">{contactPrompt}</div>}
      <div className="mt-6 rounded-2xl border border-ink-200 bg-white p-5 shadow-sm sm:p-7">
        <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-ink-500">{t.kind}</p>
        <h1 className="mt-1 font-mono text-[16px] font-bold text-ink-900">{rfq.code}</h1>
        <div className="mt-5 rounded-lg bg-ink-50 p-4" data-testid="managed-status">
          <p className="text-[15px] font-bold text-ink-900">{info.title}</p>
          <p className="mt-1 text-[14px] leading-relaxed text-ink-700">{info.body}</p>
        </div>
        {!review && stage !== "closed" && (
          <ol className="mt-5 space-y-2.5" aria-label={t.progress}>
            {steps.map((step, i) => (
              <li key={step} aria-current={i === at ? "step" : undefined} className="flex items-center gap-2.5 text-[13.5px]">
                <span aria-hidden="true" className={"flex h-5 w-5 shrink-0 items-center justify-center rounded-full border " +
                  (i <= at ? "border-brand-700 bg-brand-700 text-white" : "border-ink-300")}>{i <= at && <Check className="h-3 w-3" />}</span>
                <span className={i === at ? "font-semibold text-ink-900" : i < at ? "text-ink-700" : "text-ink-500"}>{t.stages[step].title}</span>
              </li>
            ))}
          </ol>
        )}
        <dl className="mt-6 grid gap-3 border-t border-ink-100 pt-5 sm:grid-cols-2">
          {rows.map(([label, value]) => <div key={label}>
            <dt className="text-[11px] uppercase tracking-[0.1em] text-ink-500">{label}</dt>
            <dd className="mt-0.5 whitespace-pre-wrap break-words text-[13.5px] font-medium text-ink-800">{value}</dd>
          </div>)}
        </dl>
        <div className="mt-6 border-t border-ink-100 pt-5">
          <Link href={accountLink("/buyer/account?tab=vexim", locale)} className="btn btn-soft">{t.all}</Link>
        </div>
      </div>
    </div>
  );
}
