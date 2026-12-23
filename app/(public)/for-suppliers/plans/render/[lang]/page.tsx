import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LANG_PAGE_LANGS, type LangPageLang } from "@/lib/public/lang-page-route";
import { PlansContent, plansMetadata } from "../../plans-content";

/**
 * Bản dựng sẵn (ISR) của trang so sánh gói. Người dùng không thấy URL này: middleware.ts viết lại
 * /for-suppliers/plans và ?lang=vi sang đây. CRM lưu bảng gói thì trang được làm mới ngay.
 */
export const revalidate = 3600;

/** Không dựng lúc build (cần bảng gói trong CSDL); dựng ở lượt xem đầu rồi cache. */
export function generateStaticParams(): Array<{ lang: LangPageLang }> {
  return [];
}

type Props = { params: Promise<{ lang: string }> };

async function langOf(params: Props["params"]): Promise<LangPageLang> {
  const { lang } = await params;
  if (!(LANG_PAGE_LANGS as readonly string[]).includes(lang)) notFound();
  return lang as LangPageLang;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return plansMetadata(await langOf(params));
}

export default async function StaticPlansPage({ params }: Props) {
  return <PlansContent lang={await langOf(params)} />;
}
