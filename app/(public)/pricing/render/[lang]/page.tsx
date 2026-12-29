import type { Metadata } from "next";

import { LANG_PAGE_LANGS, type LangPageLang } from "@/lib/public/lang-page-route";
import { PricingContent, pricingMetadata } from "../../pricing-content";

/**
 * Bản dựng sẵn của /pricing cho từng ngôn ngữ. Người dùng không bao giờ thấy URL này: middleware.ts
 * viết lại /pricing → /pricing/render/en và ?lang=vi → /pricing/render/vi.
 * Nội dung tĩnh hoàn toàn (không đọc CSDL hay phiên), nên dựng lúc build và chỉ đổi khi triển khai.
 */
export const dynamicParams = false;

export function generateStaticParams(): Array<{ lang: LangPageLang }> {
  return LANG_PAGE_LANGS.map((lang) => ({ lang }));
}

type Props = { params: Promise<{ lang: string }> };

const langOf = async (params: Props["params"]): Promise<LangPageLang> => ((await params).lang === "vi" ? "vi" : "en");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return pricingMetadata(await langOf(params));
}

export default async function StaticPricingPage({ params }: Props) {
  return <PricingContent lang={await langOf(params)} />;
}
