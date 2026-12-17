import type { Metadata } from "next";

import { LANG_PAGE_LANGS, type LangPageLang } from "@/lib/public/lang-page-route";
import { AboutContent, aboutMetadata } from "../../about-content";

/**
 * Bản dựng sẵn của /about cho từng ngôn ngữ. Người dùng không bao giờ thấy URL này: middleware.ts
 * viết lại /about → /about/render/en và ?lang=vi → /about/render/vi.
 * Nội dung tĩnh hoàn toàn (không đọc CSDL hay phiên), nên dựng lúc build và chỉ đổi khi triển khai.
 */
export const dynamicParams = false;

export function generateStaticParams(): Array<{ lang: LangPageLang }> {
  return LANG_PAGE_LANGS.map((lang) => ({ lang }));
}

type Props = { params: Promise<{ lang: string }> };

const langOf = async (params: Props["params"]): Promise<LangPageLang> => ((await params).lang === "vi" ? "vi" : "en");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return aboutMetadata(await langOf(params));
}

export default async function StaticAboutPage({ params }: Props) {
  return <AboutContent lang={await langOf(params)} />;
}
