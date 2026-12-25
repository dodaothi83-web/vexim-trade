import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { ArrowRight, ChevronDown, Clock } from "lucide-react";

import { Breadcrumbs } from "@/components/ui";
import { getStore } from "@/lib/db";
import { listOpenBoardPosts, type BoardFeedPost } from "@/lib/rfq/board-feed";
import { boardDaysLeft, boardQuantityLabelEn, redactBoardText } from "@/lib/rfq/board";
import { countryShortEn } from "@/lib/public/country";
import { FREQUENCY_VI } from "@/lib/rfq/buyer-labels";
import { CountryFlag } from "@/components/public/country-flag";
import { SlotStatus } from "@/components/public/slot-status";
import { MaskedBuyerLine } from "@/components/public/masked-buyer";
import { HideForViewer, SupplierAwareLink } from "@/components/public/supplier-aware-link";
import { isPrebuiltBoardRender } from "@/lib/public/board-render-mode";
import { TranslatedFields } from "@/components/public/translated-fields";
import { pickBoardTranslation } from "@/lib/rfq/board-translate-core";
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
    ? "Yêu cầu mua nông sản và thực phẩm Việt Nam từ nhà nhập khẩu, Vexim duyệt trước khi đăng. Nhà cung cấp đăng nhập để mở RFQ và báo giá."
    : "Requests from importers for Vietnamese food and agricultural products, reviewed by Vexim. Suppliers sign in to open an RFQ and quote.";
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
    sub: "Importers looking for Vietnamese products. Open an RFQ to see the buyer's contact and send your quote in the chat. Each RFQ can be opened by 8 suppliers.",
    supplierCta: "Supplier sign in", supplierBoard: "Go to your supplier board", registerCta: "Register as a supplier",
    buyerTitle: "Need to buy?", buyerText: "Post one request and get quotes from Vietnamese suppliers.", buyerCta: "Post a buying request",
    all: "All", filtersAria: "Filter by category",
    empty: "No open requests yet.", emptyText: "New requests show up here. Suppliers in the same category also get them by email.",
    noMatch: "No open requests in this category.", showAll: "Show all requests",
    unavailable: "Requests could not be loaded. Please try again in a few minutes.",
    buyerIn: (c: string) => `Buyer in ${c}`, buyer: "Buyer",
    quantity: "Quantity", terms: "Delivery terms", market: "Market", neededBy: "Needed by",
    targetPrice: "Target price", certificates: "Certificates", frequency: "Frequency", destinationPort: "Destination port", clarified: "Vexim note:", buyerContact: "Buyer contact, partly hidden",
    contactHidden: "Open the RFQ to see the full contact and chat with the buyer.",
    awaiting: "Collected by Vexim, buyer not confirmed yet", awaitingHint: "Suppliers can open this request after the buyer confirms it.",
    quote: "Sign in to open RFQ", openRfq: "Open RFQ", similar: "Post a similar request",
    notStated: "Not stated", more: "More details", less: "Hide details",
    slots: (left: number, total: number) => ({
      open: `${left} of ${total} quotes left`,
      few: left === 1 ? "Only 1 quote left" : `Only ${left} quotes left`,
      full: `Opened by ${total} suppliers`,
    }),
    daysLeft: (n: number) => n <= 1 ? "Last day" : `${n} days left`,
    posted: (d: number) => d <= 0 ? "Posted today" : d === 1 ? "Posted yesterday" : `Posted ${d} days ago`,
    month: (m: number, y: string) => new Date(Date.UTC(Number(y), m - 1, 1)).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }),
    order: "Newest first. Supplier plans and verification do not change the order.",
    translation: { auto: "Auto-translated", seeOriginal: "See original", seeTranslation: "See translation" },
  },
  vi: {
    home: "Trang chủ", crumb: "Yêu cầu mua hàng",
    h1: "Yêu cầu mua hàng từ nhà nhập khẩu",
    sub: "Nhà nhập khẩu đang tìm hàng Việt Nam. Mở RFQ để xem liên hệ người mua và gửi báo giá ngay trong chat. Mỗi RFQ chỉ 8 nhà cung cấp được mở.",
    supplierCta: "Đăng nhập nhà cung cấp", supplierBoard: "Vào bảng yêu cầu của bạn", registerCta: "Đăng ký nhà cung cấp",
    buyerTitle: "Bạn cần mua hàng?", buyerText: "Đăng một yêu cầu, nhận báo giá từ nhà cung cấp Việt Nam.", buyerCta: "Đăng yêu cầu mua hàng",
    all: "Tất cả", filtersAria: "Lọc theo ngành hàng",
    empty: "Chưa có yêu cầu nào đang mở.", emptyText: "Yêu cầu mới sẽ hiện ở đây. Nhà cung cấp cùng ngành hàng cũng nhận qua email.",
    noMatch: "Ngành này chưa có yêu cầu đang mở.", showAll: "Xem tất cả yêu cầu",
    unavailable: "Chưa tải được danh sách. Hãy thử lại sau ít phút.",
    buyerIn: (c: string) => `Người mua tại ${c}`, buyer: "Người mua",
    quantity: "Số lượng", terms: "Điều kiện giao", market: "Thị trường", neededBy: "Cần hàng",
    targetPrice: "Giá mục tiêu", certificates: "Chứng nhận", frequency: "Tần suất", destinationPort: "Cảng đến", clarified: "Ghi chú của Vexim:", buyerContact: "Liên hệ người mua, đã che một phần",
    contactHidden: "Mở RFQ để xem đầy đủ liên hệ và chat với người mua.",
    awaiting: "Vexim sưu tầm, người mua chưa xác nhận", awaitingHint: "Nhà cung cấp mở được yêu cầu này sau khi người mua xác nhận.",
    quote: "Đăng nhập để mở RFQ", openRfq: "Mở RFQ", similar: "Đăng yêu cầu tương tự",
    notStated: "Chưa ghi", more: "Xem thêm chi tiết", less: "Thu gọn",
    slots: (left: number, total: number) => ({
      open: `Còn ${left}/${total} lượt báo giá`,
      few: `Chỉ còn ${left} lượt báo giá`,
      full: `Đã đủ ${total} nhà cung cấp`,
    }),
    daysLeft: (n: number) => n <= 1 ? "Ngày cuối" : `Còn ${n} ngày`,
    posted: (d: number) => d <= 0 ? "Đăng hôm nay" : d === 1 ? "Đăng hôm qua" : `Đăng ${d} ngày trước`,
    month: (m: number, y: string) => `Tháng ${m}/${y}`,
    order: "Mới nhất ở trên. Gói dịch vụ hay xác thực của nhà cung cấp không đổi thứ tự.",
    translation: { auto: "Đã dịch tự động", seeOriginal: "Xem bản gốc", seeTranslation: "Xem bản dịch" },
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
          {/* Người mua đã đăng nhập không cần nút đăng nhập/đăng ký nhà cung cấp; ô "Bạn cần mua hàng?" bên cạnh vẫn giữ.
              Nhà cung cấp đã đăng nhập cũng không cần nút đăng ký. */}
          <HideForViewer hideFor={["buyer"]}><div className="mt-5 flex flex-wrap gap-2">
            <SupplierAwareLink guestHref={`/login?next=${encodeURIComponent("/supplier/portal/board")}`} guestLabel={t.supplierCta} supplierHref="/supplier/portal/board" supplierLabel={t.supplierBoard}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand-700 px-5 text-sm font-semibold text-white hover:bg-brand-800"><ArrowRight className="h-4 w-4" aria-hidden /></SupplierAwareLink>
            <HideForViewer hideFor={["supplier"]}><Link href="/supplier/register" className="inline-flex h-11 items-center rounded-lg border border-ink-200 bg-white px-5 text-sm font-semibold text-ink-800 hover:border-brand-300">{t.registerCta}</Link></HideForViewer>
          </div></HideForViewer>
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
          : <ul className="grid gap-3">{shown.map((post) => <li key={post.id}><PublicPostCard post={post} lang={lang} categoryName={post.category_slug ? catName(post.category_slug) : null} /></li>)}</ul>}
      </div>
      <p className="mt-6 text-[12.5px] text-ink-500">{t.order}</p>
    </div>
  );
}

/** Tần suất trên bài lưu bằng tiếng Việt; trang tiếng Anh đổi lại cho người đọc. */
const FREQUENCY_EN: Record<string, string> = Object.fromEntries(Object.entries(FREQUENCY_VI).map(([en, vi]) => [vi, en]));
function frequencyEn(value: string | null): string | null {
  return value ? FREQUENCY_EN[value] ?? value : null;
}

/**
 * Mô tả trên thẻ: bỏ dòng đầu khi trùng tiêu đề (tiêu đề đã hiện ngay trên), và trên trang tiếng Anh
 * đổi nhãn "Quy cách:", "Đóng gói:" do bản nháp thêm vào.
 */
function boardDescription(text: string | null, title: string, lang: Lang): string | null {
  if (!text) return null;
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines[0]?.trim() === title.trim()) lines.shift();
  const out = lang === "en" ? lines.map((l) => l.replace(/^Quy cách:/, "Specification:").replace(/^Đóng gói:/, "Packaging:")) : lines;
  return out.join("\n").trim() || null;
}

/** Form RFQ điền sẵn theo bài đang xem (ngành, sản phẩm, khối lượng, điều kiện giao, chứng nhận), cho người mua muốn đăng nhu cầu tương tự. */
function similarRfqHref(postId: string, slug: string | null, lang: Lang): string {
  const q = new URLSearchParams({ similar: postId });
  if (slug) q.set("category", slug);
  if (lang === "vi") q.set("lang", "vi");
  return `/rfq${q.size ? `?${q}` : ""}`;
}

function PublicPostCard({ post, lang, categoryName }: { post: BoardFeedPost; lang: Lang; categoryName: string | null }) {
  const t = COPY[lang];
  const country = post.destination_country ? countryShortEn(post.destination_country) : null;
  const month = /^(\d{4})-(\d{2})$/.exec(post.shipment_month ?? "");
  // Che lại email, số điện thoại, đường link bằng *** ngay lúc hiển thị, phòng khi bản duyệt còn sót.
  const clean = (text: string | null) => text?.trim() ? redactBoardText(text) : null;
  const posted = post.published_at ? Math.floor((Date.now() - Date.parse(post.published_at)) / 86_400_000) : 0;
  // 4 thông số chính luôn đủ 4 ô (thiếu thì ghi "chưa ghi") để các thẻ thẳng cột, dễ so sánh khi lướt.
  const keyFacts: Array<[string, string | null]> = [
    [t.targetPrice, clean(post.target_price_label)],
    [t.terms, post.incoterm],
    [t.neededBy, month ? t.month(Number(month[2]), month[1]) : null],
    [t.certificates, clean(post.certifications)],
  ];
  // Cảng đến và tần suất nằm hàng dưới, chỉ hiện khi người mua cho biết; 4 cột của hàng trên không xê dịch.
  const extraFacts: Array<[string, string | null]> = [
    [t.destinationPort, clean(post.destination_port ?? null)],
    [t.frequency, lang === "en" ? frequencyEn(clean(post.frequency)) : clean(post.frequency)],
  ];
  // Phần ít dùng khi lướt, chỉ hiện khi mở "Xem thêm".
  const moreFacts: Array<[string, string | null]> = [
    [t.quantity, lang === "en" ? boardQuantityLabelEn(post.quantity_label) : post.quantity_label],
    [t.market, country],
  ];
  const description = boardDescription(clean(post.description), post.title, lang);
  const clarification = clean(post.clarification);
  // Tiêu đề chính dựng từ dữ liệu có cấu trúc để đọc được ở cả hai ngôn ngữ; tiêu đề Vexim viết (tiếng Việt) để bên dưới.
  const headline = [categoryName, lang === "en" ? boardQuantityLabelEn(post.quantity_label) : post.quantity_label, country].filter(Boolean).join(" · ") || post.title;
  // Thân thẻ (tiêu đề phụ, mô tả, khối "Xem thêm"), dựng cho bản gốc và bản dịch.
  const bodyFor = (title: string, desc: string | null, clar: string | null) => <>
          {headline !== post.title && <p className="mt-0.5 text-[13px] text-ink-600">{title}</p>}
          {desc && <p className="mt-2 line-clamp-2 whitespace-pre-line text-[13.5px] leading-6 text-ink-700 group-has-[details[open]]/row:line-clamp-none">{desc}</p>}
          <details className="group mt-2">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded text-[12.5px] font-semibold text-brand-700 hover:underline [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">{t.more}</span><span className="hidden group-open:inline">{t.less}</span>
              <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="mt-2 grid gap-3">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                {moreFacts.filter(([, v]) => v).map(([label, value]) => <div key={label} className="min-w-0">
                  <dt className="text-[11px] text-ink-500">{label}</dt><dd className="break-words text-[13px] font-semibold text-ink-900">{value}</dd>
                </div>)}
              </dl>
              <MaskedBuyerLine buyer={post.buyer_masked} label={t.buyerContact} />
              {clar && <p className="rounded-lg border border-brand-100 bg-brand-50 p-3 text-[13px] leading-5 text-ink-800">
                <b className="font-semibold text-brand-800">{t.clarified}</b> {clar}</p>}
              <p className="text-[12px] leading-5 text-ink-500">{post.awaiting_buyer ? t.awaitingHint : t.contactHidden}</p>
            </div>
          </details>
  </>;
  const translation = pickBoardTranslation(post, lang);
  const translated = translation ? bodyFor(translation.title, boardDescription(clean(translation.description), translation.title, lang), clean(translation.clarification)) : null;
  return (
    <article data-testid="board-row" className="group/row rounded-xl border border-ink-200 bg-white p-4 shadow-sm transition-colors hover:border-brand-200 sm:p-5">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px_200px] lg:gap-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-500">
            <CountryFlag country={post.destination_country} />
            <span className="font-semibold text-ink-800">{lang === "vi" ? post.buyer_label : country ? t.buyerIn(country) : t.buyer}</span>
            <span aria-hidden>·</span><span>{t.posted(posted)}</span>
            {post.awaiting_buyer && <span data-testid="awaiting-buyer" className="rounded-full bg-amber-50 px-2 py-0.5 text-[11.5px] font-semibold text-amber-900 ring-1 ring-amber-200">{t.awaiting}</span>}
          </div>
          <h2 className="mt-1.5 text-[16px] font-semibold leading-6 text-ink-900">{headline}</h2>
          <TranslatedFields translated={translated} original={bodyFor(post.title, description, clarification)} labels={t.translation} />
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 self-start sm:grid-cols-4 lg:pt-6">
          {[...keyFacts, ...extraFacts.filter(([, v]) => v)].map(([label, value]) => <div key={label} className="min-w-0">
            <dt className="text-[11px] text-ink-500">{label}</dt>
            <dd className={`break-words text-[13px] ${value ? "font-semibold text-ink-900" : "text-ink-400"}`}>{value ?? t.notStated}</dd>
          </div>)}
        </dl>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-ink-100 pt-3 lg:flex-col lg:items-stretch lg:border-t-0 lg:border-l lg:pl-5 lg:pt-0">
          {!post.awaiting_buyer && <SupplierAwareLink guestHref={`/login?next=${encodeURIComponent(`/supplier/portal/board#post-${post.id}`)}`} guestLabel={t.quote} supplierHref={`/supplier/portal/board#post-${post.id}`} supplierLabel={t.openRfq}
            buyerHref={similarRfqHref(post.id, post.category_slug, lang)} buyerLabel={t.similar}
            className="order-last ml-auto whitespace-nowrap rounded-lg bg-brand-700 px-3 py-2 text-center text-[13px] font-semibold text-white hover:bg-brand-800 lg:order-none lg:ml-0" />}
          {post.awaiting_buyer
            ? <span className="text-[12.5px] leading-5 text-ink-700">{t.awaitingHint}</span>
            : <SlotStatus left={post.slots.left} total={post.slots.total} labels={t.slots(post.slots.left, post.slots.total)} meter />}
          <span className="inline-flex items-center gap-1 text-[12px] text-ink-600"><Clock className="h-3.5 w-3.5" aria-hidden />{t.daysLeft(boardDaysLeft(post.expires_at))}</span>
        </div>
      </div>
    </article>
  );
}
