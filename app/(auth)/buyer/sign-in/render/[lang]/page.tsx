import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { buyerAuthMessages } from "@/lib/i18n/buyer-auth";
import { setRenderLocale } from "@/lib/i18n/server";
import { BUYER_SIGN_IN_RENDER_LANGS } from "@/lib/buyer/sign-in-route";
import { enablePrebuiltBuyerSignInRender } from "@/lib/buyer/sign-in-render-mode";
import type { Locale } from "@/lib/i18n/config";
import BuyerSignInPage from "../../page";

/**
 * Bản dựng sẵn của /buyer/sign-in cho từng ngôn ngữ. Người dùng không bao giờ thấy URL này:
 * middleware.ts viết lại /buyer/sign-in sang đây (xem lib/buyer/sign-in-route.ts). Dùng CHUNG mã
 * với app/(auth)/buyer/sign-in/page.tsx, chỉ khác là không đọc cookie, phiên hay searchParams;
 * đích quay lại (?next=) do form đọc từ URL trình duyệt.
 *
 * Trang chỉ có chữ cố định, không đọc CSDL, nên dựng sẵn lúc build và giữ đến lần deploy sau.
 */
export const dynamicParams = false;
export const revalidate = false;

export function generateStaticParams(): Array<{ lang: Locale }> {
  return BUYER_SIGN_IN_RENDER_LANGS.map((lang) => ({ lang }));
}

type Props = { params: Promise<{ lang: string }> };

async function localeFor(params: Props["params"]): Promise<Locale> {
  const { lang } = await params;
  if (!(BUYER_SIGN_IN_RENDER_LANGS as readonly string[]).includes(lang)) notFound();
  return lang as Locale;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await localeFor(params);
  return { title: `${buyerAuthMessages[locale].signIn} · Vexim Trade`, robots: { index: false, follow: false } };
}

export default async function StaticBuyerSignInPage({ params }: Props) {
  const locale = await localeFor(params);
  setRenderLocale(locale);
  enablePrebuiltBuyerSignInRender();
  return <BuyerSignInPage searchParams={Promise.resolve({})} />;
}
