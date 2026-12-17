import type { Metadata } from "next";
import Link from "next/link";

import { IntroStopForm, IntroTokenForm, IntroUnsubscribeForm } from "@/components/buyer-introductions";
import { getStore } from "@/lib/db";
import { introFrequency, readIntroductions } from "@/lib/buyer/introductions";
import { introCategories, verifyIntroToken } from "@/lib/buyer/introductions-server";
import { getLocale } from "@/lib/i18n/server";
import { fill } from "@/lib/i18n/format";
import { buyerIntroMessages, introCategoryName } from "@/lib/i18n/buyer-introductions";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const m = buyerIntroMessages[await getLocale()];
  return { title: `${m.pageTitle} | Vexim Trade`, robots: { index: false, follow: false } };
}

/** Trang mở từ thư mời/thư chào mừng (link ký 30 ngày, không cần đăng nhập). */
export default async function BuyerIntroductionsPage({ searchParams }: { searchParams: Promise<{ t?: string; c?: string; stop?: string; unsubscribe?: string }> }) {
  const { t = "", c, stop, unsubscribe } = await searchParams;
  const locale = await getLocale();
  const m = buyerIntroMessages[locale];
  const email = verifyIntroToken(t);
  const account = email ? await getStore().getBuyerUserByEmail(email).catch(() => null) : null;
  const wrap = (children: React.ReactNode) => <main lang={locale} className="mx-auto max-w-2xl px-4 py-10 sm:py-14">{children}</main>;
  if (!account?.verified_at) return wrap(<>
    <h1 className="text-2xl font-bold text-ink-900">{m.expiredTitle}</h1>
    <p className="mt-2 text-sm leading-6 text-ink-600">{m.expiredBody}</p>
    <Link href="/buyer/sign-in?next=%2Fbuyer%2Faccount%3Ftab%3Dprofile" className="mt-5 inline-block rounded-lg bg-brand-700 px-5 py-2.5 text-sm font-bold text-white">{m.signIn}</Link>
  </>);
  if (unsubscribe) return wrap(<>
    <h1 className="text-2xl font-bold text-ink-900">{m.unsubscribeTitle}</h1>
    <p className="mb-5 mt-2 text-sm leading-6 text-ink-600">{fill(m.unsubscribeBody, { email: account.email })}</p>
    <IntroUnsubscribeForm token={t} locale={locale} />
  </>);
  if (stop) return wrap(<>
    <h1 className="text-2xl font-bold text-ink-900">{m.stopTitle}</h1>
    <p className="mb-5 mt-2 text-sm leading-6 text-ink-600">{fill(m.stopBody, { email: account.email })}</p>
    <IntroStopForm token={t} locale={locale} />
  </>);
  const categories = (await introCategories()).map((c) => ({ id: c.id, slug: c.slug, name: introCategoryName(c, locale) }));
  const chosen = readIntroductions(account.introductions).categories ?? [];
  const initial = [...new Set([...(account.marketing_opt_in ? chosen : []), ...(c && categories.some((x) => x.id === c) ? [c] : [])])];
  return wrap(<>
    <p className="text-sm text-ink-500">{account.email}</p>
    <h1 className="mt-1 text-2xl font-bold text-ink-900 sm:text-3xl">{m.onboardingTitle}</h1>
    <p className="mb-6 mt-2 text-sm leading-6 text-ink-600">{m.onboardingBody}</p>
    <IntroTokenForm token={t} locale={locale} categories={categories} initial={initial} frequency={introFrequency(readIntroductions(account.introductions))} />
  </>);
}
