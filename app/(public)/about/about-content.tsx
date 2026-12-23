import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Building2, CheckCircle2, ExternalLink } from "lucide-react";

import { Breadcrumbs } from "@/components/ui";
import { COMPANY } from "@/lib/config";
import { ABOUT_COPY, type AboutLang } from "@/lib/i18n/about";
import { pageTitle } from "@/lib/site";

/**
 * Nội dung trang /about cho một ngôn ngữ. Hai bản được dựng sẵn ở app/(public)/about/render/[lang]
 * (lib/public/lang-page-route.ts); URL công khai là /about và /about?lang=vi.
 * Thông tin pháp nhân đọc từ COMPANY (lib/config.ts), không viết cứng lần hai.
 */
export function aboutMetadata(lang: AboutLang): Metadata {
  const t = ABOUT_COPY[lang];
  const canonical = lang === "vi" ? "/about?lang=vi" : "/about";
  return {
    title: pageTitle(t.metaTitle),
    description: t.metaDescription,
    alternates: { canonical, languages: { en: "/about", vi: "/about?lang=vi", "x-default": "/about" } },
    openGraph: { title: t.metaTitle, description: t.metaDescription, url: canonical, siteName: "Vexim Trade", type: "website",
      ...(lang === "vi" ? { locale: "vi_VN" } : {}) },
  };
}

/** Cổng thông tin quốc gia về đăng ký doanh nghiệp (Bộ Kế hoạch và Đầu tư), để người đọc tự tra mã số. */
const REGISTRY_URL = "https://dangkykinhdoanh.gov.vn";
const text = (parts: string[]) => parts.join(" ");

export function AboutContent({ lang }: { lang: AboutLang }) {
  const t = ABOUT_COPY[lang];
  const vi = lang === "vi";
  const rows: Array<[string, string]> = [
    [t.companyLabels.legalName, COMPANY.legalName],
    [t.companyLabels.taxCode, COMPANY.taxCode],
    [t.companyLabels.registered, COMPANY.registrationDate],
    [t.companyLabels.address, vi ? COMPANY.address : COMPANY.addressEn],
    [t.companyLabels.representative, COMPANY.legalRepresentative],
  ];
  return (
    <div className="mx-auto max-w-4xl px-5 py-10 sm:px-8 sm:py-14" lang={lang}>
      <Breadcrumbs items={[{ label: t.home, href: vi ? "/?lang=vi" : "/" }, { label: t.crumb }]} />

      <p className="mt-6 text-[12px] font-semibold uppercase tracking-[0.14em] text-brand-700">{t.eyebrow}</p>
      <h1 className="mt-2 max-w-3xl text-[32px] font-bold leading-tight tracking-tight text-ink-900 sm:text-[42px]">{t.h1}</h1>
      <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-ink-700">{text(t.intro)}</p>

      <div className="mt-10 grid gap-5 md:grid-cols-2">
        <section aria-labelledby="about-origin" className="rounded-xl border border-ink-200 bg-white p-6">
          <h2 id="about-origin" className="text-[19px] font-bold text-ink-900">{t.originTitle}</h2>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-700">{text(t.origin)}</p>
        </section>
        <section aria-labelledby="about-why" className="rounded-xl border border-ink-200 bg-white p-6">
          <h2 id="about-why" className="text-[19px] font-bold text-ink-900">{t.whyTitle}</h2>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-700">{text(t.why)}</p>
        </section>
      </div>

      <section aria-labelledby="about-how" className="mt-12">
        <h2 id="about-how" className="text-[22px] font-bold text-ink-900">{t.howTitle}</h2>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {t.how.map((item) => (
            <li key={item.title} className="flex gap-3 rounded-lg border border-ink-200 bg-white p-4">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <p className="text-[14.5px] leading-relaxed text-ink-700">
                <strong className="block font-semibold text-ink-900">{item.title}</strong>{text(item.body)}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="about-company" className="mt-12 rounded-xl border border-ink-200 bg-white p-6 sm:p-8">
        <h2 id="about-company" className="flex items-center gap-2 text-[19px] font-bold text-ink-900">
          <Building2 className="h-5 w-5 text-brand-700" aria-hidden="true" />{t.companyTitle}
        </h2>
        <dl className="mt-4 grid gap-x-6 gap-y-3 text-[14.5px] sm:grid-cols-[auto_1fr]">
          {rows.map(([label, value]) => <div key={label} className="contents">
            <dt className="text-ink-500">{label}</dt>
            <dd className="font-semibold text-ink-900">{value}</dd>
          </div>)}
          <dt className="text-ink-500">{t.companyLabels.phone}</dt>
          <dd><a href={`tel:${COMPANY.phone}`} className="font-semibold text-brand-700 hover:underline">{COMPANY.phoneDisplay}</a></dd>
          <dt className="text-ink-500">WhatsApp</dt>
          <dd><a href={COMPANY.whatsappUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 hover:underline">{COMPANY.whatsappDisplay}</a></dd>
          <dt className="text-ink-500">{t.companyLabels.email}</dt>
          <dd><a href={`mailto:${COMPANY.contactEmail}`} className="font-semibold text-brand-700 hover:underline">{COMPANY.contactEmail}</a></dd>
        </dl>
        <p className="mt-5 border-t border-ink-100 pt-4 text-[13.5px] text-ink-600">
          {t.lookup}{" "}
          <a href={REGISTRY_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
            {t.lookupLink}<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </p>
        <p className="mt-2 text-[13.5px]"><Link href="/thong-tin-chu-quan" className="font-semibold text-brand-700 hover:underline">{t.ownerLink}</Link></p>
      </section>

      <section aria-labelledby="about-cta" className="mt-12 rounded-xl bg-brand-900 p-6 text-white sm:p-8">
        <h2 id="about-cta" className="text-[20px] font-bold">{t.ctaTitle}</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link href="/register" prefetch={false} className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-[14px] font-semibold text-brand-900 hover:bg-brand-50">
            {t.ctaSupplier}<ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link href={vi ? "/?lang=vi" : "/"} className="inline-flex items-center gap-2 rounded-lg border border-white/40 px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-white/10">
            {t.ctaBuyer}
          </Link>
        </div>
      </section>
    </div>
  );
}
