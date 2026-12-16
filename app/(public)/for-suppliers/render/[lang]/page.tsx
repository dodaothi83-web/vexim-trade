import type { Metadata } from "next";

import { LANG_PAGE_LANGS, type LangPageLang } from "@/lib/public/lang-page-route";
import { ForSuppliersContent, forSuppliersMetadata } from "../../for-suppliers-content";

/**
 * Bản dựng sẵn của /for-suppliers cho từng ngôn ngữ. Người dùng không bao giờ thấy URL này: middleware.ts
 * viết lại /for-suppliers → /for-suppliers/render/en và ?lang=vi → /for-suppliers/render/vi.
 * Nội dung tĩnh hoàn toàn (không đọc CSDL hay phiên), nên dựng lúc build và chỉ đổi khi triển khai.
 */
export const dynamicParams = false;

export function generateStaticParams(): Array<{ lang: LangPageLang }> {
  return LANG_PAGE_LANGS.map((lang) => ({ lang }));
}

type Props = { params: Promise<{ lang: string }> };

const langOf = async (params: Props["params"]): Promise<LangPageLang> => ((await params).lang === "vi" ? "vi" : "en");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return forSuppliersMetadata(await langOf(params));
}

export default async function StaticForSuppliersPage({ params }: Props) {
  return <ForSuppliersContent lang={await langOf(params)} />;
}
