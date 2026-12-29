import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, Minus } from "lucide-react";

import { VeximIcon } from "@/components/brand/vexim-icons";
import { Breadcrumbs } from "@/components/ui";
import { COMPANY } from "@/lib/config";
import { PRICING_COPY, type PricingLang } from "@/lib/i18n/pricing";
import { pageTitle } from "@/lib/site";

/** Bảng giá dịch vụ cho người mua, công khai ở /pricing và ?lang=vi. Chữ và giá ở lib/i18n/pricing.ts. */
const PATH = "/pricing";

export function pricingMetadata(lang: PricingLang): Metadata {
  const t = PRICING_COPY[lang];
  const canonical = lang === "vi" ? `${PATH}?lang=vi` : PATH;
  return {
    title: pageTitle(t.metaTitle),
    description: t.metaDescription,
    alternates: { canonical, languages: { en: PATH, vi: `${PATH}?lang=vi`, "x-default": PATH } },
    openGraph: { title: t.metaTitle, description: t.metaDescription, url: canonical, siteName: "Vexim Trade", type: "website",
      ...(lang === "vi" ? { locale: "vi_VN" } : {}) },
  };
}

const PRIMARY = "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-brand-700 px-6 text-[15px] font-semibold text-white transition hover:bg-brand-800";
const SECONDARY = "inline-flex min-h-12 items-center justify-center rounded-lg border border-ink-300 bg-white px-6 text-[15px] font-semibold text-ink-900 transition hover:bg-ink-50";
const H2 = "text-[26px] font-semibold tracking-tight text-ink-900 sm:text-[32px]";

export function PricingContent({ lang }: { lang: PricingLang }) {
  const t = PRICING_COPY[lang];
  const vi = lang === "vi";
  const quoteHref = vi ? "/rfq?route=vexim&lang=vi" : "/rfq?route=vexim";
  const last = t.packages.length - 1;
  const actions = (
    <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
      <Link href={quoteHref} prefetch={false} className={PRIMARY}>{t.cta}<ArrowRight className="size-4" aria-hidden="true" /></Link>
      <a href={COMPANY.whatsappUrl} target="_blank" rel="noopener noreferrer" className={SECONDARY}>{t.whatsapp}</a>
    </div>
  );

  return (
    <div lang={lang}>
      <header className="border-b border-ink-200 bg-brand-50/60">
        <div className="mx-auto max-w-6xl px-5 pb-12 pt-8 sm:px-8 sm:pb-16">
          <Breadcrumbs items={[{ label: t.home, href: vi ? "/?lang=vi" : "/" }, { label: t.crumb }]} />
          <div className="mx-auto mt-8 max-w-3xl text-center sm:mt-10">
            <h1 className="text-balance text-[34px] font-bold leading-tight tracking-tight text-ink-900 sm:text-[48px]">{t.h1}</h1>
            <p className="mx-auto mb-8 mt-4 max-w-2xl text-[16px] leading-relaxed text-ink-700 sm:text-[17px]">{t.intro}</p>
            {actions}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <section aria-labelledby="services" className="pt-14 sm:pt-20">
          <h2 id="services" className={`${H2} text-center`}>{t.servicesTitle}</h2>
          <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {t.services.map((service) => (
              <li key={service.id} className="flex flex-col rounded-2xl border border-ink-200 bg-white p-6">
                <VeximIcon name={service.icon} className="size-9 text-brand-700" aria-hidden="true" />
                <h3 className="mt-4 text-[18px] font-semibold text-ink-900">{service.name}</h3>
                <Price from={service.from} price={service.price} unit={service.unit} />
                <ul className="mt-5 space-y-2.5 border-t border-ink-100 pt-5 text-[14.5px] leading-6 text-ink-700">
                  {service.points.map((point) => <li key={point} className="flex gap-2.5">
                    <Check className="mt-1 size-4 shrink-0 text-brand-600" aria-hidden="true" />{point}
                  </li>)}
                </ul>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="packages" className="pt-16 sm:pt-24">
          <h2 id="packages" className={`${H2} text-center`}>{t.packagesTitle}</h2>
          <p className="mt-3 text-center text-[16px] text-ink-700">{t.packagesIntro}</p>
          <div className="mt-8 grid items-start gap-5 lg:grid-cols-3">
            {t.packages.map((pack, i) => (
              <section key={pack.id} aria-labelledby={`package-${pack.id}`}
                className={`rounded-2xl bg-white p-6 ${i === last ? "border-2 border-brand-700" : "border border-ink-200"}`}>
                <div className="flex min-h-7 items-center justify-between gap-3">
                  <h3 id={`package-${pack.id}`} className="text-[20px] font-semibold text-ink-900">{pack.name}</h3>
                  {i === last && <span className="rounded-full bg-brand-700 px-3 py-1 text-[12.5px] font-semibold text-white">{t.fullest}</span>}
                </div>
                <Price from={t.from} price={pack.price} unit={t.perPackage} />
                <Link href={quoteHref} prefetch={false} aria-describedby={`package-${pack.id}`} className={`${i === last ? PRIMARY : SECONDARY} mt-5 w-full`}>{t.choose}</Link>
                <ul aria-label={t.scope} className="mt-6 space-y-3 border-t border-ink-100 pt-5 text-[14.5px] leading-6">
                  {t.rows.map((row) => {
                    const value = row.cells[i];
                    const Icon = value ? Check : Minus;
                    return <li key={row.label} className={`flex gap-2.5 ${value ? "text-ink-900" : "text-ink-500"}`}>
                      <Icon className={`mt-1 size-4 shrink-0 ${value ? "text-brand-600" : "text-ink-400"}`} aria-hidden="true" />
                      <span className="flex-1">{row.label}</span>
                      <span className={`shrink-0 text-right ${value ? "font-semibold" : ""}`}>{value ?? t.notIncluded}</span>
                    </li>;
                  })}
                </ul>
              </section>
            ))}
          </div>
          <p className="mt-4 text-[14px] text-ink-600">{t.sampleNote}</p>
        </section>

        <section aria-labelledby="payment" className="pt-16 sm:pt-24">
          <h2 id="payment" className={`${H2} text-center`}>{t.paymentTitle}</h2>
          <div className="mt-8 grid gap-8 md:grid-cols-3">
            {t.payment.map((item) => <div key={item.title} className="border-t-2 border-brand-700 pt-5">
              <h3 className="text-[18px] font-semibold text-ink-900">{item.title}</h3>
              <p className="mt-2 text-[15px] leading-7 text-ink-700">{item.body}</p>
            </div>)}
          </div>
        </section>

        <section aria-labelledby="pricing-faq" className="mx-auto max-w-3xl pt-16 sm:pt-24">
          <h2 id="pricing-faq" className={`${H2} text-center`}>{t.faqTitle}</h2>
          <dl className="mt-6 divide-y divide-ink-200">
            {t.faq.map((item) => <div key={item.q} className="py-6">
              <dt className="text-[17px] font-semibold text-ink-900">{item.q}</dt>
              <dd className="mt-2 text-[15px] leading-7 text-ink-700">{item.a}</dd>
            </div>)}
          </dl>
        </section>

        <section aria-labelledby="pricing-quote" className="mt-14 rounded-2xl bg-brand-50 px-6 py-12 text-center sm:mt-20 sm:py-16">
          <h2 id="pricing-quote" className={H2}>{t.closingTitle}</h2>
          <p className="mx-auto mb-7 mt-3 max-w-xl text-[16px] leading-relaxed text-ink-700">{t.closingBody}</p>
          {actions}
        </section>
      </div>
    </div>
  );
}

function Price({ from, price, unit }: { from: string; price: string; unit: string }) {
  return <p className="mt-3 text-ink-600">
    {from && <span className="text-[15px]">{from} </span>}
    <span className="text-[34px] font-bold leading-tight tracking-tight text-ink-900">{price}</span>
    <span className="block text-[14.5px] leading-6">{unit}</span>
  </p>;
}
