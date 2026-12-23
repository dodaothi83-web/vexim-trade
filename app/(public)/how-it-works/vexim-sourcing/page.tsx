import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";

import { Breadcrumbs } from "@/components/ui";
import { hasPermission } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import { normalizeBlocksFromStorage } from "@/lib/blog/blocks-from-storage";
import { blocksToHTML } from "@/lib/blocks-to-html";
import { managedGuideHref, type BuyerGuideLang } from "@/lib/guides/buyer-pages";
import { readManagedGuide } from "@/lib/guides/buyer-page-server";
import { managedSourcingEnabled } from "@/lib/rfq/managed";
import { pageTitle } from "@/lib/site";

export const dynamic = "force-dynamic";

type Props = { searchParams?: Promise<{ lang?: string }> };
const langOf = async (searchParams: Props["searchParams"]): Promise<BuyerGuideLang> => (await searchParams)?.lang === "vi" ? "vi" : "en";

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  // Chưa mở dịch vụ thì khách nhận 404, nên tiêu đề cũng không được lộ.
  if (!managedSourcingEnabled()) return { robots: { index: false, follow: false } };
  const lang = await langOf(searchParams);
  const guide = await readManagedGuide(lang);
  const canonical = managedGuideHref(lang);
  const description = guide.summary ?? undefined;
  return {
    title: pageTitle(guide.title), description,
    alternates: { canonical, languages: { en: managedGuideHref("en"), vi: managedGuideHref("vi"), "x-default": managedGuideHref("en") } },
    openGraph: { title: guide.title, description, url: canonical, siteName: "Vexim Trade", type: "website", locale: lang === "vi" ? "vi_VN" : "en_US" },
  };
}

/** Trang lợi ích của "Nhờ Vexim tìm". Nội dung sửa ở CRM, mục Hướng dẫn (lib/guides/buyer-pages.ts). */
export default async function ManagedSourcingGuidePage({ searchParams }: Props) {
  const open = managedSourcingEnabled();
  // Dịch vụ chưa mở: chỉ nhân viên có quyền sửa nội dung xem trước được.
  if (!open) {
    const session = await getSession();
    if (!session || !hasPermission(session.role, "blog.manage")) notFound();
  }
  const lang = await langOf(searchParams);
  const vi = lang === "vi";
  const guide = await readManagedGuide(lang);
  const html = blocksToHTML(normalizeBlocksFromStorage(guide.content), lang);
  const requestHref = vi ? "/rfq?route=vexim&lang=vi" : "/rfq?route=vexim";
  const cta = (
    <Link href={requestHref} prefetch={false} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-800">
      {vi ? "Gửi yêu cầu" : "Send a request"}<ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  );

  return (
    <div lang={lang} className="mx-auto max-w-5xl px-5 py-10 sm:px-6 lg:px-8">
      <Breadcrumbs items={[
        { label: vi ? "Trang chủ" : "Home", href: vi ? "/?lang=vi" : "/" },
        { label: vi ? "Cách hoạt động" : "How it works", href: vi ? "/how-it-works?lang=vi" : "/how-it-works" },
        { label: guide.title },
      ]} />
      {!open && <p role="status" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
        {vi ? "Bản xem trước cho nhân viên. Người mua chưa mở được trang này." : "Staff preview. Buyers cannot open this page yet."}
      </p>}
      <header className="mt-6 max-w-3xl">
        <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-ink-900 sm:text-4xl">{guide.title}</h1>
        {guide.summary && <p className="mt-3 text-[16px] leading-relaxed text-ink-600">{guide.summary}</p>}
        <div className="mt-6">{cta}</div>
      </header>
      {/* Danh sách dấu chấm hiện thành ô lợi ích; phần in đậm đầu mỗi dòng là tên lợi ích. */}
      <div className="mt-10 text-ink-700 [&_h2]:!mb-4 [&_h2]:!mt-10 [&_h2]:!text-2xl [&_h2]:!text-ink-900 [&_h2:first-child]:!mt-0 [&_h3]:!text-xl [&_table]:text-[14px]
        [&_ul]:!my-0 [&_ul]:grid [&_ul]:!list-none [&_ul]:gap-3 [&_ul]:!space-y-0 sm:[&_ul]:grid-cols-2 lg:[&_ul]:grid-cols-3
        [&_ul>li]:!mb-0 [&_ul>li]:rounded-xl [&_ul>li]:border [&_ul>li]:border-ink-200 [&_ul>li]:bg-white [&_ul>li]:p-5 [&_ul>li]:text-[14px] [&_ul>li]:leading-relaxed
        [&_ul>li>strong:first-child]:mb-1 [&_ul>li>strong:first-child]:block [&_ul>li>strong:first-child]:text-[16px] [&_ul>li>strong:first-child]:text-ink-900"
        dangerouslySetInnerHTML={{ __html: html }} />
      <div className="mt-10">{cta}</div>
    </div>
  );
}
