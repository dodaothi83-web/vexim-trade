import type { Metadata } from "next";

import { LANG_PAGE_LANGS, type LangPageLang } from "@/lib/public/lang-page-route";
import { HowWeVerifyContent, howWeVerifyMetadata } from "../../how-we-verify-content";

/**
 * Bản dựng sẵn của /how-we-verify cho từng ngôn ngữ. Người dùng không thấy URL này: middleware.ts
 * viết lại /how-we-verify → /how-we-verify/render/en và ?lang=vi → /how-we-verify/render/vi.
 */
export const dynamicParams = false;

export function generateStaticParams(): Array<{ lang: LangPageLang }> {
  return LANG_PAGE_LANGS.map((lang) => ({ lang }));
}

type Props = { params: Promise<{ lang: string }> };

const langOf = async (params: Props["params"]): Promise<LangPageLang> => ((await params).lang === "vi" ? "vi" : "en");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return howWeVerifyMetadata(await langOf(params));
}

export default async function StaticHowWeVerifyPage({ params }: Props) {
  return <HowWeVerifyContent lang={await langOf(params)} />;
}
