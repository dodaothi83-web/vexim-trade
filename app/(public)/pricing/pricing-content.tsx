import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, Minus, Plus } from "lucide-react";

import { Breadcrumbs } from "@/components/ui";
import { COMPANY } from "@/lib/config";
import { PRICING_COPY, type PricingLang } from "@/lib/i18n/pricing";
import { pageTitle } from "@/lib/site";

/** Bảng giá dịch vụ cho người mua, công khai ở /pricing và ?lang=vi. Chữ và giá ở lib/i18n/pricing.ts.
 *  Bố cục theo trang mẫu chủ sàn chọn 29/12/2026 (saigonsourcing.com/pricing), màu giữ bảng màu Vexim. */
const PATH = "/pricing";
/** Bản minh họa hạt điều W320, chủ sàn duyệt đăng 01/01/2027. */
const SAMPLE_REPORT = "/sample-sourcing-report-cashew-w320.pdf";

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

const PILL = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border-2 border-brand-700 px-7 text-[15px] font-bold transition";
const PRIMARY = `${PILL} bg-brand-700 text-white hover:border-brand-800 hover:bg-brand-800`;
const SECONDARY = `${PILL} bg-white text-brand-700 hover:bg-brand-50`;
const CARD = "flex flex-col overflow-hidden rounded-2xl border-2 border-brand-700 bg-white shadow-[0_6px_20px_rgba(31,62,116,0.08)]";
const SUMMARY = "flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-[16px] font-bold text-brand-800 [&::-webkit-details-marker]:hidden";
const H2 = "text-center text-[24px] font-bold tracking-tight text-brand-800 sm:text-[28px]";

export function PricingContent({ lang }: { lang: PricingLang }) {
  const t = PRICING_COPY[lang];
  const vi = lang === "vi";
  const quoteHref = vi ? "/rfq?route=vexim&lang=vi" : "/rfq?route=vexim";
  const postHref = vi ? "/rfq?lang=vi" : "/rfq";
  const rulesHref = `${vi ? "/quy-che-hoat-dong" : "/platform-rules"}#rules-conflicts`;
  const browseHref = vi ? "/?lang=vi#categories" : "/#categories";
  const chat = (topic: string) => `${COMPANY.whatsappUrl}?text=${encodeURIComponent(`Vexim Trade: ${topic}`)}`;
  const last = t.packages.length - 1;

  return (
    <div lang={lang} className="mx-auto max-w-6xl px-5 pb-6 pt-8 sm:px-8">
      <Breadcrumbs items={[{ label: t.home, href: vi ? "/?lang=vi" : "/" }, { label: t.crumb }]} />
      <header className="mx-auto mt-8 max-w-3xl text-center sm:mt-10">
        <p className="text-[14px] font-bold text-brand-600">{t.eyebrow}</p>
        <h1 className="mt-2 text-[30px] font-bold leading-tight tracking-tight text-brand-800 sm:text-[40px]">{t.h1}</h1>
        <p className="mt-4 text-[16px] leading-7 text-ink-700">{t.intro}</p>
      </header>

      <section aria-labelledby="free" className="mx-auto mt-12 max-w-[920px] rounded-2xl border-2 border-brand-200 bg-brand-50 px-6 py-7 sm:px-9">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="free" className="text-[22px] font-bold tracking-tight text-brand-800 sm:text-[26px]">{t.freeTitle}</h2>
          <p className="text-[30px] font-bold leading-tight text-brand-800">{t.freePrice}</p>
        </div>
        <p className="mt-2 text-[15.5px] leading-7 text-ink-800">{t.freeIntro}</p>
        <ul className="mt-4 grid gap-x-10 text-[14.5px] leading-6 text-ink-800 sm:grid-cols-2">
          {t.free.map((point) => <li key={point} className="flex gap-2.5 py-1.5"><Tick />{point}</li>)}
        </ul>
        <p className="mt-4 text-[14px] leading-6 text-ink-600">{t.freeNote}</p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <Link href={browseHref} prefetch={false} className={SECONDARY}>{t.freeBrowse}</Link>
          <Link href={postHref} prefetch={false} className={SECONDARY}>{t.freePost}</Link>
        </div>
      </section>

      <section aria-labelledby="needs" className="mt-16">
        <h2 id="needs" className={H2}>{t.needsTitle}</h2>
        <ul className="mt-7 grid gap-3 md:grid-cols-2 lg:gap-4">
          {t.needs.map(({ text, target }) => {
            const item = [...t.packages, ...t.services].find((entry) => entry.id === target);
            return item && <li key={target}>
              <a href={`#${target}`} className="group flex h-full items-center justify-between gap-4 rounded-xl border-[1.5px] border-ink-300 bg-white px-5 py-4 transition hover:border-brand-700 hover:bg-brand-50">
                <span>
                  <span className="block text-[16px] font-bold leading-6 text-brand-800">{text}</span>
                  <span className="mt-0.5 block text-[14px] leading-6 text-ink-700">{item.name}, {t.from.toLowerCase()} {item.price}</span>
                </span>
                <ArrowRight className="size-5 shrink-0 text-brand-600" aria-hidden="true" />
              </a>
            </li>;
          })}
        </ul>
      </section>

      <section aria-labelledby="packages" className="mt-16">
        <h2 id="packages" className={H2}>{t.packagesTitle}</h2>
        <p className="mt-2 text-center text-[16px] text-ink-700">{t.packagesIntro}</p>
        <div className="mt-7 grid gap-6 md:grid-cols-2 lg:gap-7">
          {t.packages.map((pack, i) => (
            <section key={pack.id} id={pack.id} aria-labelledby={`package-${pack.id}`} className={`${CARD} scroll-mt-32`}>
              <CardHead id={`package-${pack.id}`} title={pack.name} from={t.from} price={pack.price} unit={pack.unit} dark={i === last} />
              <div className="flex-1 px-6 pb-2 pt-5">
                <p className="text-[15px] font-bold leading-6 text-brand-800">{pack.who}</p>
                <ul className="mt-2 text-[14.5px] leading-6 text-ink-800">{pack.points.map((point) => <CheckItem key={point}>{point}</CheckItem>)}</ul>
                {pack.save && <p className="mt-2 text-[14.5px] font-semibold text-brand-700">{pack.save}</p>}
              </div>
              <div className="px-6 pb-6 pt-3">
                {/* Form yêu cầu chỉ có lựa chọn "Vexim tìm nhà cung cấp", nên khách đã có nhà cung cấp nhắn WhatsApp. */}
                {pack.id === "choose"
                  ? <a href={chat(pack.name)} target="_blank" rel="noopener noreferrer" aria-describedby={`package-${pack.id}`} className={`${SECONDARY} w-full`}>{pack.cta}</a>
                  : <Link href={quoteHref} prefetch={false} aria-describedby={`package-${pack.id}`} className={`${i === last ? PRIMARY : SECONDARY} w-full`}>{pack.cta}</Link>}
                {pack.id === "find" && <a href={SAMPLE_REPORT} target="_blank" rel="noopener" className="mt-2 flex min-h-11 items-center justify-center text-center text-[15px] font-bold text-brand-700 underline underline-offset-2 hover:text-brand-800">{t.reportSample}</a>}
              </div>
            </section>
          ))}
        </div>

        <details className="group mt-6 rounded-[10px] border-[1.5px] border-ink-300 bg-white open:border-brand-700">
          <summary className={SUMMARY}>{t.compareTitle}<Toggle /></summary>
          <div className="overflow-x-auto px-5 pb-5" tabIndex={0} role="region" aria-label={t.compareTitle}>
            <table className="w-full min-w-[760px] border-collapse text-[14px] leading-5">
              <thead><tr className="border-b-2 border-brand-700 text-brand-800">
                <th scope="col" className="w-[30%] py-3 pr-4 text-left font-bold">{t.scope}</th>
                {t.packages.map((pack) => <th key={pack.id} scope="col" className="px-2 py-3 text-center align-bottom font-bold">{pack.name}<span className="mt-1 block">{pack.price}</span></th>)}
              </tr></thead>
              <tbody>
                {t.rows.map((row) => <tr key={row.label} className="border-b border-ink-100">
                  <th scope="row" className="py-3 pr-4 text-left font-normal text-ink-800">{row.label}</th>
                  {row.cells.map((value, i) => <td key={t.packages[i].id} className={`px-2 py-3 text-center ${value ? "font-semibold text-ink-900" : "text-ink-500"}`}>{value ?? t.notIncluded}</td>)}
                </tr>)}
              </tbody>
            </table>
          </div>
        </details>
        <p className="mt-4 text-[14px] leading-6 text-ink-600">{t.sampleNote}</p>

        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <div className="rounded-xl bg-brand-50 p-6">
            <h3 className="text-[17px] font-bold text-brand-800">{t.upgradeTitle}</h3>
            <p className="mt-2 text-[15px] leading-7 text-ink-800">{t.upgrade}</p>
          </div>
          <div className="rounded-xl bg-brand-50 p-6">
            <h3 className="text-[17px] font-bold text-brand-800">{t.monthlyTitle}</h3>
            <p className="mt-2 text-[15px] leading-7 text-ink-800">{t.monthly}</p>
            <a href={chat(t.monthlyCta)} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-[15px] font-bold text-brand-700 underline underline-offset-2 hover:text-brand-800">{t.monthlyCta}</a>
          </div>
        </div>
      </section>

      <section aria-labelledby="services" className="mt-16">
        <h2 id="services" className={H2}>{t.servicesTitle}</h2>
        <p className="mt-2 text-center text-[16px] text-ink-700">{t.servicesIntro}</p>
        {t.groups.map((group) => {
          const cards = group.ids.flatMap((id) => t.services.filter((service) => service.id === id));
          return <div key={group.title} className="mt-9">
            <h3 className="border-l-[3px] border-brand-700 pl-3 text-[19px] font-bold text-brand-800">{group.title}</h3>
            <ul className={`mt-4 grid gap-6 lg:gap-7 ${cards.length === 3 ? "lg:grid-cols-3" : "md:grid-cols-2"}`}>
              {cards.map((service) => (
                <li key={service.id} id={service.id} className={`${CARD} scroll-mt-32`}>
                  <CardHead title={service.name} from={service.from} price={service.price} unit={service.unit} level="h4" />
                  <ul className="flex-1 px-6 pt-4 text-[14.5px] leading-6 text-ink-800">
                    {service.points.map((point) => <CheckItem key={point}>{point}</CheckItem>)}
                  </ul>
                  <a href={chat(service.name)} target="_blank" rel="noopener noreferrer" aria-label={`${t.whatsapp}: ${service.name}`}
                    className="mx-6 mb-5 mt-2 inline-flex min-h-11 items-center text-[15px] font-bold text-brand-700 underline underline-offset-2 hover:text-brand-800">{t.whatsapp}</a>
                </li>
              ))}
            </ul>
          </div>;
        })}
      </section>

      <div className="mt-8 space-y-2 rounded-md border-l-4 border-brand-700 bg-brand-50 px-6 py-5 text-[15px] leading-7 text-ink-800">
        <p><strong className="text-brand-800">{t.travelTitle}</strong> {t.travel}</p>
        <p><strong className="text-brand-800">{t.noteTitle}</strong> {t.note}</p>
      </div>

      <section aria-labelledby="selection" className="mt-14">
        <h2 id="selection" className={H2}>{t.selectionTitle}</h2>
        <div className="mx-auto mt-6 max-w-[820px] rounded-2xl border-2 border-brand-700 bg-white px-6 py-4">
          <ul className="text-[15.5px] leading-7 text-ink-800">
            {t.selection.map((point) => <CheckItem key={point}>{point}</CheckItem>)}
          </ul>
          <Link href={rulesHref} prefetch={false} className="mb-2 mt-2 inline-block text-[14.5px] font-semibold text-brand-700 underline underline-offset-2 hover:text-brand-800">{t.selectionLink}</Link>
        </div>
      </section>

      <section aria-labelledby="steps" className="mt-14">
        <h2 id="steps" className={H2}>{t.stepsTitle}</h2>
        <ol className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {t.steps.map((step, i) => <li key={step.title}>
            <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-full bg-brand-700 text-[16px] font-bold text-white">{i + 1}</span>
            <h3 className="mt-3 text-[16px] font-bold text-brand-800">{step.title}</h3>
            <p className="mt-1.5 text-[14.5px] leading-6 text-ink-700">{step.body}</p>
          </li>)}
        </ol>
      </section>

      <section aria-labelledby="payment" className="mt-14">
        <h2 id="payment" className={H2}>{t.paymentTitle}</h2>
        <div className="mt-7 grid gap-6 md:grid-cols-2">
          {t.payment.map((item) => <div key={item.title} className="rounded-xl bg-brand-50 p-6">
            <h3 className="border-l-[3px] border-brand-700 pl-2.5 text-[16px] font-bold text-brand-800">{item.title}</h3>
            <p className="mt-3 text-[14.5px] leading-6 text-ink-700">{item.body}</p>
          </div>)}
        </div>
      </section>

      <section aria-labelledby="pricing-faq" className="mx-auto mt-14 max-w-[820px]">
        <h2 id="pricing-faq" className={H2}>{t.faqTitle}</h2>
        <div className="mt-6 space-y-3">
          {t.faq.map((item) => <details key={item.q} className="group rounded-[10px] border-[1.5px] border-ink-300 bg-white open:border-brand-700">
            <summary className={SUMMARY}>{item.q}<Toggle /></summary>
            <p className="px-5 pb-5 text-[15px] leading-7 text-ink-700">{item.a}</p>
          </details>)}
        </div>
      </section>

      <div className="mt-12 border-t border-ink-200 pt-8 text-center">
        <p className="mb-5 text-[16px] text-ink-800">{t.closing}</p>
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link href={quoteHref} prefetch={false} className={PRIMARY}>{t.cta}<ArrowRight className="size-4" aria-hidden="true" /></Link>
          <a href={COMPANY.whatsappUrl} target="_blank" rel="noopener noreferrer" className={SECONDARY}>{t.whatsapp}</a>
        </div>
      </div>
    </div>
  );
}

function Tick() {
  return <Check className="mt-1 size-4 shrink-0 text-brand-600" strokeWidth={2.6} aria-hidden="true" />;
}

function Toggle() {
  return <>
    <Plus className="size-5 shrink-0 text-brand-600 group-open:hidden" aria-hidden="true" />
    <Minus className="hidden size-5 shrink-0 text-brand-600 group-open:block" aria-hidden="true" />
  </>;
}

function CheckItem({ children }: { children: string }) {
  return <li className="flex gap-2.5 border-b border-ink-100 py-2.5 last:border-b-0">
    <Tick />{children}
  </li>;
}

function CardHead({ id, title, from, price, unit, dark = false, level: Heading = "h3" }: { id?: string; title: string; from: string; price: string; unit?: string; dark?: boolean; level?: "h3" | "h4" }) {
  return <div className={`border-b-2 border-brand-700 px-5 pb-5 pt-7 text-center ${dark ? "bg-brand-700 text-white" : "bg-brand-50 text-brand-800"}`}>
    <Heading id={id} className="text-[18px] font-bold">{title}</Heading>
    <p className="mt-2">
      <span className="block text-[30px] font-bold leading-tight tracking-tight">{from ? `${from} ${price}` : price}</span>
      {unit && <span className="mt-1.5 block text-[14px] font-semibold leading-5">{unit}</span>}
    </p>
  </div>;
}
