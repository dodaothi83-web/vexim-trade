import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { ArrowRight, Clock } from "lucide-react";

import { Breadcrumbs } from "@/components/ui";
import { getStore } from "@/lib/db";
import { listOpenBoardPosts, type BoardFeedPost } from "@/lib/rfq/board-feed";
import { boardDaysLeft, redactBoardText } from "@/lib/rfq/board";
import { countryShortEn } from "@/lib/public/country";
import { CountryFlag } from "@/components/public/country-flag";
import { SlotStatus } from "@/components/public/slot-status";
import { MaskedBuyerLine } from "@/components/public/masked-buyer";
import { isPrebuiltBoardRender } from "@/lib/public/board-render-mode";
import type { Category } from "@/lib/types";

// Không còn "force-dynamic": lượt xem không lọc được middleware viết lại sang bản dựng sẵn
// app/(public)/buying-requests/render/[lang] (lib/public/board-route.ts). Trang này vẫn render động
// khi có ?cat= vì đọc searchParams.

type Lang = "en" | "vi";
type Params = { lang?: string; cat?: string };

/**
 * Trang công khai "Yêu cầu mua hàng" (15/12/2026). Chỉ hiện phần tóm tắt của bài Vexim đã duyệt:
 * ngành hàng, khoảng số lượng, thị trường, điều kiện giao, ngày đăng, hạn và số lượt quan tâm.
 * Từ 17/12/2026 hiện cả mô tả, giá mục tiêu, chứng nhận, tần suất và phần Vexim làm rõ để nhà cung cấp
 * thấy đủ thông tin mà muốn báo giá. Email, số điện thoại, đường link vẫn được lọc lại khi hiển thị
 * bằng *** (redactBoardText), phòng khi bản duyệt còn sót. Liên hệ người mua chỉ hiện bản đã che (buyer_masked). Không đọc liên hệ gốc của người mua; thứ tự chỉ theo ngày đăng.
 */
// cache(): metadata và trang dùng chung một lần đọc CSDL trong cùng request.
const loadBoard = cache(async () => {
  const store = getStore();
  // Bản dựng sẵn ném lỗi thay vì lưu trang "chưa tải được" vào cache: Next.js giữ bản cũ còn tốt.
  const prebuilt = isPrebuiltBoardRender();
  const [posts, categories] = await Promise.all([
    listOpenBoardPosts(store).catch((error) => {
      console.error("[buying-requests] feed unavailable", error);
      if (prebuilt) throw error;
      return null;
    }),
    store.listCategories({ publishedOnly: true }).catch((error) => {
      if (prebuilt) throw error;
      return [] as Category[];
    }),
  ]);
  return { posts, categories };
});

export async function generateMetadata({ searchParams }: { searchParams?: Promise<Params> }): Promise<Metadata> {
  const sp = searchParams ? await searchParams : undefined;
  const vi = sp?.lang === "vi";
  const { posts } = await loadBoard();
  const title = vi ? "Yêu cầu mua hàng từ nhà nhập khẩu | Vexim Trade" : "Buying requests from importers | Vexim Trade";
  const description = vi
    ? "Yêu cầu mua nông sản và thực phẩm Việt Nam do Vexim duyệt. Người mua ẩn danh; nhà cung cấp đăng nhập để mở RFQ."
    : "Live requests from importers for Vietnamese food and agricultural products, reviewed by Vexim. Buyers stay anonymous; suppliers sign in to open requests.";
  const canonical = vi ? "/buying-requests?lang=vi" : "/buying-requests";
  return {
    title: { absolute: title },
    description,
    alternates: { canonical, languages: { en: "/buying-requests", vi: "/buying-requests?lang=vi", "x-default": "/buying-requests" } },
    openGraph: { title, description, url: canonical, siteName: "Vexim Trade", type: "website" },
    // Không có bài đang mở thì trang mỏng: không cho lập chỉ mục cho tới khi có bài, và không lập chỉ mục trang đã lọc.
    robots: !posts?.length || sp?.cat ? { index: false, follow: true } : undefined,
  };
}

const COPY = {
  en: {
    home: "Home", crumb: "Buying requests",
    h1: "Buying requests from importers",
    sub: "Real requests for Vietnamese products, reviewed by Vexim before they appear. Buyers stay anonymous. Up to 8 suppliers can open each request to see the buyer's contact details and chat.",
    supplierCta: "Supplier sign in", registerCta: "Register as a supplier",
    buyerTitle: "Buying from Vietnam?", buyerText: "Post your request. Vexim reviews it, then up to 8 suppliers in your product category can open it and contact you directly.", buyerCta: "Post a buying request",
    all: "All", filtersAria: "Filter by category",
    empty: "No open buying requests right now.", emptyText: "New requests appear here after Vexim reviews them. Suppliers get them by email in their categories.",
    noMatch: "No open request in this category.", showAll: "Show all requests",
    unavailable: "Buying requests cannot be loaded right now. Please try again later.",
    buyerIn: (c: string) => `Buyer in ${c}`, buyer: "Buyer",
    quantity: "Quantity", terms: "Delivery terms", market: "Market", neededBy: "Needed by",
    targetPrice: "Target price", certificates: "Certificates", frequency: "Frequency", clarified: "Vexim clarified:", buyerContact: "Buyer contact (partly hidden)",
    contactHidden: "Buyer contact details are partly hidden until a supplier opens the request.",
    quote: "Sign in to open RFQ",
    slots: (left: number, total: number) => ({
      open: `${left} of ${total} opens left`,
      few: left === 1 ? "Only 1 open left" : `Only ${left} opens left`,
      full: `Opened by ${total} suppliers`,
    }),
    daysLeft: (n: number) => n <= 1 ? "Last day" : `${n} days left`,
    posted: (d: number) => d <= 0 ? "Posted today" : d === 1 ? "Posted yesterday" : `Posted ${d} days ago`,
    month: (m: number, y: string) => new Date(Date.UTC(Number(y), m - 1, 1)).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }),
    order: "Listed by date posted. Supplier plans and verification do not change the order.",
    original: "Original request (Vietnamese)",
  },
  vi: {
    home: "Trang chủ", crumb: "Yêu cầu mua hàng",
    h1: "Yêu cầu mua hàng từ nhà nhập khẩu",
    sub: "Yêu cầu có thật cho hàng Việt Nam, Vexim duyệt trước khi hiện. Người mua ẩn danh. Tối đa 8 nhà cung cấp mở được mỗi yêu cầu để xem liên hệ và chat với người mua.",
    supplierCta: "Đăng nhập nhà cung cấp", registerCta: "Đăng ký nhà cung cấp",
    buyerTitle: "Bạn cần mua hàng Việt Nam?", buyerText: "Đăng yêu cầu. Vexim duyệt, sau đó tối đa 8 nhà cung cấp cùng ngành hàng mở yêu cầu và liên hệ trực tiếp với bạn.", buyerCta: "Đăng yêu cầu mua hàng",
    all: "Tất cả", filtersAria: "Lọc theo ngành hàng",
    empty: "Hiện chưa có yêu cầu mua hàng đang mở.", emptyText: "Yêu cầu mới hiện ở đây sau khi Vexim duyệt. Nhà cung cấp nhận email theo ngành hàng của mình.",
    noMatch: "Không có yêu cầu đang mở trong ngành này.", showAll: "Xem tất cả yêu cầu",
    unavailable: "Chưa tải được yêu cầu mua hàng. Vui lòng thử lại sau.",
    buyerIn: (c: string) => `Người mua tại ${c}`, buyer: "Người mua",
    quantity: "Số lượng", terms: "Điều kiện giao", market: "Thị trường", neededBy: "Cần hàng",
    targetPrice: "Giá mục tiêu", certificates: "Chứng nhận", frequency: "Tần suất", clarified: "Vexim làm rõ:", buyerContact: "Liên hệ người mua (đã che một phần)",
    contactHidden: "Liên hệ của người mua được che một phần cho tới khi nhà cung cấp mở yêu cầu.",
    quote: "Đăng nhập để mở RFQ",
    slots: (left: number, total: number) => ({
      open: `Còn ${left}/${total} lượt mở`,
      few: `Chỉ còn ${left} lượt mở`,
      full: `Đã đủ ${total} nhà cung cấp mở`,
    }),
    daysLeft: (n: number) => n <= 1 ? "Ngày cuối" : `Còn ${n} ngày`,
    posted: (d: number) => d <= 0 ? "Đăng hôm nay" : d === 1 ? "Đăng hôm qua" : `Đăng ${d} ngày trước`,
    month: (m: number, y: string) => `Tháng ${m}/${y}`,
    order: "Bài xếp theo ngày đăng. Gói dịch vụ và xác thực của nhà cung cấp không ảnh hưởng thứ tự.",
    original: "Yêu cầu gốc",
  },
} as const;

export default async function BuyingRequestsPage({ searchParams }: { searchParams?: Promise<Params> }) {
  const sp = searchParams ? await searchParams : undefined;
  const lang: Lang = sp?.lang === "vi" ? "vi" : "en";
  const t = COPY[lang];
  const { posts, categories } = await loadBoard();
  const catName = (slug: string) => {
    const c = categories.find((item) => item.slug === slug);
    return (lang === "vi" ? c?.name_i18n?.vi || c?.name_i18n?.en : c?.name_i18n?.en || c?.name_i18n?.vi) || slug;
  };
  const slugs = [...new Set((posts ?? []).map((p) => p.category_slug).filter((s): s is string => !!s))];
  const cat = sp?.cat && slugs.includes(sp.cat) ? sp.cat : null;
  const shown = (posts ?? []).filter((p) => !cat || p.category_slug === cat).slice(0, 60);
  const href = (slug: string | null) => {
    const q = new URLSearchParams();
    if (lang === "vi") q.set("lang", "vi");
    if (slug) q.set("cat", slug);
    const s = q.toString();
    return `/buying-requests${s ? `?${s}` : ""}`;
  };
  const rfqHref = lang === "vi" ? "/rfq?lang=vi" : "/rfq";

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-12" lang={lang}>
      <Breadcrumbs items={[{ label: t.home, href: lang === "vi" ? "/?lang=vi" : "/" }, { label: t.crumb }]} />
      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-end">
        <div>
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-ink-900 sm:text-[38px]">{t.h1}</h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-700">{t.sub}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href="/login" className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand-700 px-5 text-sm font-semibold text-white hover:bg-brand-800">{t.supplierCta}<ArrowRight className="h-4 w-4" aria-hidden /></Link>
            <Link href="/supplier/register" className="inline-flex h-11 items-center rounded-lg border border-ink-200 bg-white px-5 text-sm font-semibold text-ink-800 hover:border-brand-300">{t.registerCta}</Link>
          </div>
        </div>
        <aside className="rounded-xl border border-brand-100 bg-brand-50 p-4">
          <p className="text-[15px] font-semibold text-ink-900">{t.buyerTitle}</p>
          <p className="mt-1 text-[13px] leading-5 text-ink-700">{t.buyerText}</p>
          <Link href={rfqHref} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">{t.buyerCta}<ArrowRight className="h-4 w-4" aria-hidden /></Link>
        </aside>
      </div>

      {slugs.length > 1 && <nav aria-label={t.filtersAria} className="-mx-1 mt-8 flex gap-2 overflow-x-auto px-1 pb-1">
        {[null, ...slugs].map((slug) => <Link key={slug ?? "all"} href={href(slug)} aria-current={cat === slug ? "page" : undefined}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-[13px] font-semibold ${cat === slug ? "border-brand-700 bg-brand-700 text-white" : "border-ink-200 bg-white text-ink-700 hover:border-brand-300"}`}>
          {slug ? catName(slug) : t.all}</Link>)}
      </nav>}

      <div className="mt-6">
        {posts === null ? <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{t.unavailable}</p>
          : posts.length === 0 ? <div className="rounded-xl border border-ink-200 bg-white p-8 text-center">
            <p className="font-semibold text-ink-900">{t.empty}</p>
            <p className="mx-auto mt-1 max-w-lg text-sm text-ink-600">{t.emptyText}</p>
          </div>
          : shown.length === 0 ? <div className="rounded-xl border border-ink-200 bg-white p-6 text-center text-sm text-ink-600">
            <p>{t.noMatch}</p><Link href={href(null)} className="mt-2 inline-block font-semibold text-brand-700 hover:underline">{t.showAll}</Link>
          </div>
          : <ul className="grid gap-4 md:grid-cols-2">{shown.map((post) => <li key={post.id}><PublicPostCard post={post} lang={lang} categoryName={post.category_slug ? catName(post.category_slug) : null} /></li>)}</ul>}
      </div>
      <p className="mt-6 text-[12.5px] text-ink-500">{t.order}</p>
    </div>
  );
}

function PublicPostCard({ post, lang, categoryName }: { post: BoardFeedPost; lang: Lang; categoryName: string | null }) {
  const t = COPY[lang];
  const country = post.destination_country ? countryShortEn(post.destination_country) : null;
  const month = /^(\d{4})-(\d{2})$/.exec(post.shipment_month ?? "");
  // Che lại email, số điện thoại, đường link bằng *** ngay lúc hiển thị, phòng khi bản duyệt còn sót.
  const clean = (text: string | null) => text?.trim() ? redactBoardText(text) : null;
  const posted = post.published_at ? Math.floor((Date.now() - Date.parse(post.published_at)) / 86_400_000) : 0;
  const facts: Array<[string, string | null]> = [
    [t.quantity, post.quantity_label],
    [t.terms, post.incoterm],
    [t.market, country],
    [t.neededBy, month ? t.month(Number(month[2]), month[1]) : null],
    [t.targetPrice, clean(post.target_price_label)],
    [t.certificates, clean(post.certifications)],
    [t.frequency, clean(post.frequency)],
  ];
  const description = clean(post.description);
  const clarification = clean(post.clarification);
  // Tiêu đề chính dựng từ dữ liệu có cấu trúc để đọc được ở cả hai ngôn ngữ; tiêu đề Vexim viết (tiếng Việt) để bên dưới.
  const headline = [categoryName, post.quantity_label, country].filter(Boolean).join(" · ") || post.title;
  return (
    <article className="flex h-full flex-col rounded-xl border border-ink-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-500">
        <CountryFlag country={post.destination_country} />
        <span className="font-semibold text-ink-800">{lang === "vi" ? post.buyer_label : country ? t.buyerIn(country) : t.buyer}</span>
        <span aria-hidden>·</span><span>{t.posted(posted)}</span>
      </div>
      <MaskedBuyerLine buyer={post.buyer_masked} label={t.buyerContact} />
      <h2 className="mt-2 text-[16px] font-semibold leading-6 text-ink-900">{headline}</h2>
      {lang === "en" && <p className="mt-0.5 text-[13px] text-ink-600"><span className="sr-only">{t.original}: </span><span lang="vi">{post.title}</span></p>}
      {lang === "vi" && headline !== post.title && <p className="mt-0.5 text-[13px] text-ink-600">{post.title}</p>}
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
        {facts.filter(([, v]) => v).map(([label, value]) => <div key={label} className="min-w-0">
          <dt className="text-[11px] text-ink-500">{label}</dt><dd className="break-words text-[13px] font-semibold text-ink-900">{value}</dd>
        </div>)}
      </dl>
      {description && <p className="mt-3 whitespace-pre-line text-[13.5px] leading-6 text-ink-700">{description}</p>}
      {clarification && <p className="mt-3 rounded-lg border border-brand-100 bg-brand-50 p-3 text-[13px] leading-5 text-ink-800">
        <b className="font-semibold text-brand-800">{t.clarified}</b> {clarification}</p>}
      <p className="mt-3 text-[12px] leading-5 text-ink-500">{t.contactHidden}</p>
      <div className="mt-auto flex flex-wrap items-center gap-3 border-t border-ink-100 pt-3">
        <span className="flex flex-wrap items-start gap-x-3 gap-y-1">
        <SlotStatus left={post.slots.left} total={post.slots.total} labels={t.slots(post.slots.left, post.slots.total)} meter />
        <span className="inline-flex items-center gap-1 text-[12px] text-ink-600"><Clock className="h-3.5 w-3.5" aria-hidden />{t.daysLeft(boardDaysLeft(post.expires_at))}</span></span>
        <Link href="/login" className="ml-auto rounded-lg bg-brand-700 px-3 py-2 text-[13px] font-semibold text-white hover:bg-brand-800">{t.quote}</Link>
      </div>
    </article>
  );
}
