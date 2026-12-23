import { getAuthMessages, getLocale } from "@/lib/i18n/server";
import { buyerAuthMessages } from "@/lib/i18n/buyer-auth";
import { redirect } from "next/navigation";

import { AuthSplitShell } from "@/components/auth-split-shell";
import { AuthRoleTabs } from "@/components/auth-role-tabs";
import { BuyerSignInForm } from "@/components/buyer-sign-in-form";
import { UrlNextBuyerSignInForm, UrlNextRoleTabs } from "@/components/buyer-sign-in-url-next";
import { getBuyerSession } from "@/lib/auth/buyer-session";
import { safeNextPath } from "@/lib/buyer/next-path";
import { isPrebuiltBuyerSignInRender } from "@/lib/buyer/sign-in-render-mode";

/**
 * Bản động: chỉ còn cho lượt vào có cookie phiên người mua, ?error= hoặc ?oauth=. Lượt vào thông
 * thường (kể cả ?next=, ?lang=) được middleware viết lại sang bản dựng sẵn render/[lang], dùng CHUNG
 * mã với trang này (xem lib/buyer/sign-in-route.ts).
 */
export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const locale = await getLocale();
  return { title: `${buyerAuthMessages[locale].signIn} · Vexim Trade`, robots: { index: false, follow: false } };
}

export default async function BuyerSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; oauth?: string }>;
}) {
  const prebuilt = isPrebuiltBuyerSignInRender();
  const locale = await getLocale();
  const m = buyerAuthMessages[locale];
  const sp = await searchParams;
  const next = safeNextPath(sp.next);
  // Đã đăng nhập rồi thì không bắt đăng nhập lại. Bản dựng sẵn không đọc phiên: người có cookie phiên luôn đi bản động.
  if (!prebuilt && await getBuyerSession()) redirect(next ?? "/");

  const { m: authM } = await getAuthMessages();

  const error = sp.error && Object.hasOwn(m.linkErrors, sp.error) ? m.linkErrors[sp.error as keyof typeof m.linkErrors] : null;
  const oauthError = sp.oauth && Object.hasOwn(m.oauthErrors, sp.oauth) ? m.oauthErrors[sp.oauth as keyof typeof m.oauthErrors] : null;

  return (
    <AuthSplitShell
      caption={m.caption}
      lede={m.lede}
      points={m.points}
      note={m.note}
    >
      {prebuilt
        ? <UrlNextRoleTabs active="buyer" messages={authM.shell.roleTabs} />
        : <AuthRoleTabs active="buyer" messages={authM.shell.roleTabs} next={next} />}
      <h1 className="text-[18px] font-black text-ink-900">{m.title}</h1>
      <p className="mt-1 mb-5 text-[12.5px] leading-relaxed text-ink-500">
        {m.intro}
      </p>

      {prebuilt
        ? <UrlNextBuyerSignInForm messages={m} lang={locale} />
        : <BuyerSignInForm messages={m} lang={locale} next={next} initialError={error} initialOauthError={oauthError} />}
    </AuthSplitShell>
  );
}
