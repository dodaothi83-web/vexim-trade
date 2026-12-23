import type { Metadata } from "next";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { Check, Minus } from "lucide-react";

import { Breadcrumbs } from "@/components/ui";
import { chatQuotaBytes } from "@/lib/chat/attachments-core";
import { fill } from "@/lib/i18n/format";
import { PLANS_PAGE_COPY, type PlansPageLang } from "@/lib/i18n/plans-page";
import { pageTitle } from "@/lib/site";
import { loadPlanCatalog } from "@/lib/supplier-plan-catalog";
import { formatVnd, isExcludedPlanFeature, SUPPLIER_PLAN_RULES, SUPPLIER_PLANS, type SupplierPlan, type SupplierPlanCatalogEntry } from "@/lib/supplier-plans";
import aplusBasic from "@/public/images/plans/aplus-basic.webp";
import aplusPaid from "@/public/images/plans/aplus-premium.webp";
import rfqEmail from "@/public/images/plans/rfq-email.webp";
import storefrontBasic from "@/public/images/plans/storefront-basic.webp";
import storefrontPaid from "@/public/images/plans/storefront-premium.webp";
import weeklyEmail from "@/public/images/plans/weekly-email.webp";

/**
 * Trang so sánh gói nhà cung cấp, công khai ở /for-suppliers/plans và ?lang=vi. Bản dựng sẵn nằm ở
 * plans/render/[lang] (lib/public/lang-page-route.ts). Giá, số lượng và danh sách quyền lợi đọc từ bảng
 * gói trong CRM; sửa ở /crm/plans/catalog là trang này đổi theo (app/crm/plans/actions.ts).
 */
const PATH = "/for-suppliers/plans";
/** Mở thẳng bảng chọn gói trong cổng nhà cung cấp (components/supplier-portal/storefront-owner.tsx). */
const CHOOSE_HREF = "/supplier/portal/services#plans";

export function plansMetadata(lang: PlansPageLang): Metadata {
  const t = PLANS_PAGE_COPY[lang];
  const canonical = lang === "vi" ? `${PATH}?lang=vi` : PATH;
  return {
    title: pageTitle(t.metaTitle),
    description: t.metaDescription,
    alternates: { canonical, languages: { en: PATH, vi: `${PATH}?lang=vi`, "x-default": PATH } },
    openGraph: { title: t.metaTitle, description: t.metaDescription, url: canonical, siteName: "Vexim Trade", type: "website",
      ...(lang === "vi" ? { locale: "vi_VN" } : {}) },
  };
}

export async function PlansContent({ lang }: { lang: PlansPageLang }) {
  const t = PLANS_PAGE_COPY[lang];
  const vi = lang === "vi";
  // Đọc lỗi thì ném ra để giữ bản trang đang có, không lưu một trang ghi giá mặc định đã cũ.
  const catalog = await loadPlanCatalog();
  const plans = SUPPLIER_PLANS.map((plan) => catalog[plan]);
  const number = (n: number) => n.toLocaleString(vi ? "vi-VN" : "en-GB");
  const storage = (bytes: number) => bytes >= 1024 ** 3 ? `${number(Math.round(bytes / 1024 ** 3))} GB` : `${number(Math.round(bytes / 1024 ** 2))} MB`;
  const v = t.values;

  type Cell = string | boolean;
  const row = (label: string, value: (entry: SupplierPlanCatalogEntry, plan: SupplierPlan) => Cell) =>
    ({ label, cells: plans.map((entry) => value(entry, entry.plan)) });
  const groups = [
    { title: t.groups.reach, rows: [
      row(t.rows.instant, (e) => e.instantAlertsPerDay > 0 ? fill(v.perDay, { n: number(e.instantAlertsPerDay) }) : false),
      row(t.rows.daily, () => true),
      row(t.rows.rfqOpens, (e) => typeof e.quoteSlotsPerMonth === "number" ? fill(v.perMonth, { n: number(e.quoteSlotsPerMonth) }) : v.unlimited),
      row(t.rows.chatStorage, (_, plan) => storage(chatQuotaBytes(plan))),
    ] },
    { title: t.groups.trust, rows: [
      row(t.rows.storefront, (_, plan) => SUPPLIER_PLAN_RULES[plan].premiumStorefront),
      row(t.rows.aplus, (e) => e.richContent),
      row(t.rows.video, (e) => !e.richContent || e.videoMinutes === 0 ? false : e.videoMinutes === null ? v.unlimited : fill(v.minutes, { n: number(e.videoMinutes) })),
    ] },
    { title: t.groups.found, rows: [
      row(t.rows.products, (e) => e.maxProducts === null ? v.unlimited : number(e.maxProducts)),
      row(t.rows.weekly, (_, plan) => v.weekly[plan]),
      row(t.rows.featured, (_, plan) => plan === "pro"),
    ] },
  ];

  return (
    <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14" lang={lang}>
      <Breadcrumbs items={[{ label: t.home, href: vi ? "/?lang=vi" : "/" }, { label: t.parent, href: vi ? "/for-suppliers?lang=vi" : "/for-suppliers" }, { label: t.crumb }]} />
      <h1 className="mt-4 text-[32px] font-semibold leading-tight tracking-tight text-ink-900 sm:text-[42px]">{t.h1}</h1>
      <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-ink-700">{t.intro}</p>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {plans.map((entry) => (
          <section key={entry.plan} aria-label={entry.name} className="flex flex-col rounded-xl border border-ink-200 bg-white p-5">
            <h2 className="text-[19px] font-semibold text-ink-900">{entry.name}</h2>
            <p className="mt-1 text-[13.5px] leading-5 text-ink-600 md:min-h-10">{t.fit[entry.plan]}</p>
            <div className="mt-4 space-y-1 md:min-h-16">
              {entry.prices.length === 0
                ? <p className="text-[24px] font-semibold text-ink-900">{t.free}</p>
                : entry.prices.map((price) => <p key={price.months} className="flex items-baseline justify-between gap-2">
                  <span className="text-[13.5px] text-ink-600">{fill(t.months, { n: price.months })}</span>
                  <span className="text-[19px] font-semibold tabular-nums text-ink-900">{formatVnd(price.price_vnd)}</span>
                </p>)}
            </div>
            <Link href={entry.plan === "basic" ? "/register" : CHOOSE_HREF} prefetch={false}
              className={`mt-4 inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-[14px] font-semibold ${entry.plan === "basic"
                ? "border border-ink-300 text-ink-900 hover:bg-ink-50" : "bg-brand-800 text-white hover:bg-brand-900"}`}>
              {entry.plan === "basic" ? t.createAccount : fill(t.choose, { plan: entry.name })}
            </Link>
            <ul lang="vi" className="mt-5 space-y-2 border-t border-ink-100 pt-4 text-[13.5px] leading-5 text-ink-700">
              {entry.features.map((item) => {
                const excluded = isExcludedPlanFeature(item);
                const Icon = excluded ? Minus : Check;
                return <li key={item} className={`flex gap-2 ${excluded ? "text-ink-500" : ""}`}>
                  <Icon className={`mt-0.5 size-4 shrink-0 ${excluded ? "text-ink-400" : "text-emerald-700"}`} aria-hidden="true" />{item}
                </li>;
              })}
            </ul>
          </section>
        ))}
      </div>
      {t.featureNote && <p className="mt-3 text-[13px] text-ink-600">{t.featureNote}</p>}

      <h2 className="mt-14 text-[24px] font-semibold text-ink-900">{t.benefitsTitle}</h2>
      <p className="mt-1 text-[13.5px] text-ink-600">{t.sampleNote}</p>
      <div className="mt-6 space-y-12">
        <Benefit title={t.benefits.page.title} body={t.benefits.page.body}>
          <Shot src={storefrontBasic} {...t.benefits.page.basic} />
          <Shot src={storefrontPaid} {...t.benefits.page.paid} />
        </Benefit>
        <Benefit title={t.benefits.aplus.title} body={t.benefits.aplus.body}>
          <Shot src={aplusBasic} {...t.benefits.aplus.basic} />
          <Shot src={aplusPaid} {...t.benefits.aplus.paid} />
        </Benefit>
        <div className="grid items-start gap-x-6 gap-y-12 md:grid-cols-2">
          <Benefit title={t.benefits.reach.title} body={t.benefits.reach.body} single><Shot src={rfqEmail} {...t.benefits.reach.shot} /></Benefit>
          <Benefit title={t.benefits.found.title} body={t.benefits.found.body} single><Shot src={weeklyEmail} {...t.benefits.found.shot} /></Benefit>
        </div>
      </div>

      <h2 id="compare" className="mt-14 scroll-mt-24 text-[24px] font-semibold text-ink-900">{t.tableTitle}</h2>
      <div className="relative mt-5 overflow-x-auto rounded-xl border border-ink-200 bg-white">
        <table className="w-full min-w-[620px] border-collapse text-left text-[14px]">
          <caption className="sr-only">{t.h1}</caption>
          <thead>
            <tr className="border-b border-ink-200">
              <th scope="col" className="w-[34%] px-4 py-3 font-semibold text-ink-900">{t.tableFeature}</th>
              {plans.map((entry) => <th key={entry.plan} scope="col" className="px-4 py-3 font-semibold text-ink-900">{entry.name}</th>)}
            </tr>
          </thead>
          {groups.map((group) => (
            <tbody key={group.title}>
              <tr className="bg-ink-50"><th scope="colgroup" colSpan={4} className="px-4 py-2 text-[13px] font-semibold text-ink-700">{group.title}</th></tr>
              {group.rows.map((item) => (
                <tr key={item.label} className="border-t border-ink-100">
                  <th scope="row" className="px-4 py-3 font-normal text-ink-700">{item.label}</th>
                  {item.cells.map((cell, i) => <td key={plans[i].plan} className="px-4 py-3 text-ink-900">
                    {typeof cell === "string" ? cell : cell
                      ? <><Check className="size-4 text-emerald-700" aria-hidden="true" /><span className="sr-only">{v.yes}</span></>
                      : <><Minus className="size-4 text-ink-400" aria-hidden="true" /><span className="sr-only">{v.no}</span></>}
                  </td>)}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>

      <section className="mt-10 rounded-xl bg-ink-50 p-5 sm:p-6">
        <h2 className="text-[17px] font-semibold text-ink-900">{t.notesTitle}</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[14px] leading-6 text-ink-700">
          {t.notes.map((note) => <li key={note}>{note}</li>)}
        </ul>
        <p className="mt-4 text-[14px] text-ink-700">{t.noAccount}{" "}
          <Link href="/register" className="font-semibold text-brand-800 underline underline-offset-2">{t.createAccount}</Link></p>
      </section>
    </div>
  );
}

function Benefit({ title, body, single = false, children }: { title: string; body: string; single?: boolean; children: React.ReactNode }) {
  return <section>
    <h3 className="text-[18px] font-semibold text-ink-900">{title}</h3>
    <p className="mt-1 max-w-2xl text-[14.5px] leading-6 text-ink-700">{body}</p>
    {single ? <div className="mt-4">{children}</div> : <div className="mt-4 grid items-start gap-5 md:grid-cols-2">{children}</div>}
  </section>;
}

function Shot({ src, alt, caption }: { src: StaticImageData; alt: string; caption: string }) {
  return <figure>
    <figcaption className="mb-2 text-[13px] font-semibold text-ink-700">{caption}</figcaption>
    <Image src={src} alt={alt} sizes="(min-width: 768px) 540px, 100vw" className="h-auto w-full rounded-lg border border-ink-200" />
  </figure>;
}
