import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, FileText, Globe2, Lock, ShieldCheck } from "lucide-react";

import { Breadcrumbs } from "@/components/ui";
import { FOR_SUPPLIERS_COPY, type ForSuppliersLang } from "@/lib/i18n/for-suppliers";
import { pageTitle } from "@/lib/site";

/**
 * Nội dung trang /for-suppliers cho một ngôn ngữ. Hai bản được dựng sẵn ở
 * app/(public)/for-suppliers/render/[lang] (lib/public/lang-page-route.ts); URL công khai là
 * /for-suppliers và /for-suppliers?lang=vi.
 */
export function forSuppliersMetadata(lang: ForSuppliersLang): Metadata {
  const t = FOR_SUPPLIERS_COPY[lang];
  const canonical = lang === "vi" ? "/for-suppliers?lang=vi" : "/for-suppliers";
  return {
    title: pageTitle(t.metaTitle),
    description: t.metaDescription,
    alternates: { canonical, languages: { en: "/for-suppliers", vi: "/for-suppliers?lang=vi", "x-default": "/for-suppliers" } },
    openGraph: { title: t.ogTitle, description: t.metaDescription, url: canonical, siteName: "Vexim Trade", type: "website",
      ...(lang === "vi" ? { locale: "vi_VN" } : {}) },
  };
}

const ICONS = [<Globe2 key="g" className="h-5 w-5" />, <ShieldCheck key="s" className="h-5 w-5" />, <Lock key="l" className="h-5 w-5" />];
const text = (parts: string[]) => parts.join(" ");

export function ForSuppliersContent({ lang }: { lang: ForSuppliersLang }) {
  const t = FOR_SUPPLIERS_COPY[lang];
  const vi = lang === "vi";
  return (
    <div className="mx-auto max-w-4xl px-5 py-10 sm:px-8 sm:py-14" lang={lang}>
      <Breadcrumbs items={[{ label: t.home, href: vi ? "/?lang=vi" : "/" }, { label: t.crumb }]} />

      <h1 className="mt-4 text-[38px] font-bold leading-tight tracking-tight text-ink-900 sm:text-[46px]">
        {t.h1}
      </h1>
      <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-ink-700">{text(t.intro)}</p>

      <div className="mt-10 grid gap-5 sm:grid-cols-3">
        {t.benefits.map((b, i) => <Benefit key={b.title} icon={ICONS[i]} title={b.title} body={text(b.body)} />)}
      </div>

      <section className="mt-14">
        <h2 className="text-[22px] font-bold text-ink-900">{t.howTitle}</h2>
        <ol className="mt-5 space-y-5 text-[15px] text-ink-700">
          {t.steps.map((step, i) => <StepItem key={step.title} n={String(i + 1)} title={step.title} body={text(step.body)} />)}
        </ol>
      </section>

      <section className="mt-14">
        <h2 className="text-[22px] font-bold text-ink-900">{t.plansTitle}</h2>
        <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-700">{t.plansText}</p>
        <Link href={vi ? "/for-suppliers/plans?lang=vi" : "/for-suppliers/plans"}
          className="mt-3 inline-flex items-center gap-1.5 text-[15px] font-semibold text-brand-800 underline underline-offset-4 hover:text-brand-900">
          {t.plansLink} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>

      <section className="mt-14 rounded-lg border border-ink-200 bg-white p-6 sm:p-8">
        <h3 className="flex items-center gap-2 text-[17px] font-bold text-ink-900">
          <FileText className="h-5 w-5 text-brand-700" />
          {t.needTitle}
        </h3>
        <ul className="mt-4 grid gap-2 text-[14px] text-ink-700 sm:grid-cols-2">
          {t.needs.map((it) => (
            <li key={it} className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-700" />
              {it}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-14 rounded-lg border border-ink-900 bg-ink-900 p-8 text-white">
        <p className="text-[13px] font-semibold uppercase tracking-[0.16em] text-white/70">{t.ctaEyebrow}</p>
        <h2 className="mt-2 text-[24px] font-bold leading-snug sm:text-[28px]">{t.ctaTitle}</h2>
        <p className="mt-2 max-w-2xl text-[14.5px] text-white/80">{text(t.ctaText)}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/register"
            className="inline-flex items-center gap-2 rounded-md bg-white px-5 py-2.5 text-[14px] font-semibold text-ink-900 hover:bg-ink-100"
          >
            {t.ctaCreate} <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/how-we-verify"
            className="inline-flex items-center gap-2 rounded-md border border-white/30 px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-white/10"
          >
            {t.ctaVerify}
          </Link>
        </div>
        <p className="mt-4 text-[12px] text-white/60">{text(t.ctaNote)}</p>
        <p className="mt-3 text-[13px] text-white/80">
          {t.haveAccount}{" "}
          <Link href="/login" prefetch={false} className="font-semibold text-white underline underline-offset-2 hover:text-white/80">
            {t.signIn}
          </Link>
        </p>
      </section>
    </div>
  );
}

function Benefit({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="rounded-lg border border-ink-200 bg-white p-5">
      <div className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-50 text-brand-700">
        {icon}
      </div>
      <p className="mt-4 text-[15px] font-bold text-ink-900">{title}</p>
      <p className="mt-1 text-[13.5px] leading-relaxed text-ink-600">{body}</p>
    </div>
  );
}

function StepItem({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <li className="grid grid-cols-[auto_1fr] gap-4">
      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-900 text-[13px] font-bold text-white">
        {n}
      </div>
      <div>
        <p className="text-[15px] font-semibold text-ink-900">{title}</p>
        <p className="mt-0.5 text-[14px] leading-relaxed text-ink-600">{body}</p>
      </div>
    </li>
  );
}
