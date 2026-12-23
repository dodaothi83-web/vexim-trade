import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, LOCALE_COOKIE, intlLocale, resolveLocale, type Locale } from "./config";
import { authMessages, type AuthMessages } from "./auth";
import { portalMessages, type PortalMessages } from "./portal";

/**
 * Ngôn ngữ cố định cho lượt render này, dùng cho bản dựng sẵn (vd. /buyer/sign-in/render/<lang>):
 * ngôn ngữ đã nằm trong đường dẫn, và đọc cookies() sẽ buộc Next.js render động mỗi lượt xem.
 */
const renderLocale = cache((): { value: Locale | null } => ({ value: null }));

export function setRenderLocale(locale: Locale): void {
  renderLocale().value = locale;
}

/** Locale của người dùng lấy từ cookie; không có hoặc sai thì dùng mặc định (tiếng Anh). */
export async function getLocale(): Promise<Locale> {
  const fixed = renderLocale().value;
  if (fixed) return fixed;
  const store = await cookies();
  return resolveLocale(store.get(LOCALE_COOKIE)?.value) ?? DEFAULT_LOCALE;
}

/** Từ điển cổng nhà cung cấp (giai đoạn 2); cùng cơ chế cookie với khu vực tài khoản. */
export async function getPortalMessages(): Promise<{
  locale: Locale;
  intl: string;
  m: PortalMessages;
}> {
  const locale = await getLocale();
  return { locale, intl: intlLocale(locale), m: portalMessages[locale] };
}

/** Từ điển kèm locale để trang truyền xuống client component và đặt đúng thuộc tính lang. */
export async function getAuthMessages(): Promise<{ locale: Locale; m: AuthMessages }> {
  const locale = await getLocale();
  return { locale, m: authMessages[locale] };
}
