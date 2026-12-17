import { ConnectionOverview } from "@/components/public/connection-overview";
import Image from "next/image";
import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronRight,
  FileStack,
  Search,
  ChevronDown,
  LayoutGrid,
  SlidersHorizontal,
} from "lucide-react";

import { listPublishedNews } from "@/lib/blog/queries";
import { listPublicCategoryFamilyProducts, loadPublicProductCatalogSnapshot, type PublicCategoryFamilyProduct } from "@/lib/public/product-catalog";
import { balanceHomepageCategories, HOME_FEED_PER_SUPPLIER, homeRotationWindow, rotateForWindow } from "@/lib/public/supplier-product-order";
import { HomeProductFeed } from "@/components/home-product-feed";
import { HomeForYou } from "@/components/home-for-you";
import { buildPopularSearches } from "@/lib/public/popular-searches";
import { getCategoryTitle } from "@/lib/public/category-names";
import { HOME_HERO_LINE } from "@/lib/public/meta-copy";
import { PlatformLegalStrip } from "@/components/platform-legal-strip";
import { HomeBoardHeroLink, HomeBuyingRequests } from "@/components/public/home-buying-requests";
import type { Category } from "@/lib/types";

type HomeLocale = "en" | "vi";

/** Ảnh placeholder khi category chưa upload hero_image */
const FALLBACK_HERO = "/images/home/hero-cashew-texture.jpg";


// Giữ câu mô tả mô hình kết nối cho kiểm thử ngữ nghĩa:
// Câu mô tả lấy từ lib/public/meta-copy.ts, không viết lại tại đây.
// Browse products →

function i18n(
  m: Category["intro_i18n"] | Category["homepage_kicker_i18n"] | Category["name_i18n"] | null | undefined,
  lang: HomeLocale = "en",
  fallback = "",
): string {
  if (!m || typeof m !== "object") return fallback;
  const record = m as Record<string, string>;
  const v =
    lang === "vi"
      ? (record.vi ?? record.en ?? Object.values(record)[0])
      : (record.en ?? record.vi ?? Object.values(record)[0]);
  return typeof v === "string" ? v : fallback;
}

/**
 * Chỉ lấy các danh mục con thực tế được cấu hình trong CRM (parent_id === cat.id),
 * không dùng bất kỳ dữ liệu nhóm con demo cứng nào.
 */
/** Thẻ danh mục trang chủ hiện tối đa 3 dòng nhóm con để các thẻ cao bằng nhau. */
const HOME_CARD_CHILD_ROWS = 3;

/**
 * Chọn nhóm con hiện trên thẻ: ≤3 nhóm thì hiện hết; nhiều hơn thì hiện 2 nhóm đầu
 * và dòng thứ 3 là "+N nhóm khác" (dẫn về trang danh mục cha). Nhóm đã có sản phẩm
 * công khai được ưu tiên, giữ nguyên thứ tự CRM trong từng nhóm.
 */
function pickHomeCardChildren(children: Category[]): { shown: Category[]; hidden: number } {
  if (children.length <= HOME_CARD_CHILD_ROWS) return { shown: children, hidden: 0 };
  const ordered = [...children].sort((a, b) => Number(!!b.public_page_ready) - Number(!!a.public_page_ready));
  const shown = ordered.slice(0, HOME_CARD_CHILD_ROWS - 1);
  return { shown, hidden: children.length - shown.length };
}

function getChildCategories(cat: Category, allCategories: Category[]): Category[] {
  return allCategories
    .filter((c) => c.parent_id === cat.id)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.slug.localeCompare(b.slug));
}

export default async function HomeContent({
  query = "",
  categoryFilter = "",
  lang = "en",
  heroSrc,
}: {
  query?: string;
  categoryFilter?: string;
  lang?: HomeLocale;
  /** Ảnh nền riêng trong public/images/home; không truyền thì dùng ảnh Pexels bên dưới. */
  heroSrc?: string | null;
} = {}) {
  const isVi = lang === "vi";
  // Dùng chung một snapshot catalogue (nhà cung cấp + sản phẩm + danh mục) cho CẢ danh
  // sách danh mục lẫn phần xếp hạng sản phẩm bên dưới, thay vì gọi store.listCategories()
  // và store.listSuppliers() riêng mỗi nơi: loadPublicProductCatalogSnapshot() đã được
  // cache 60 giây (unstable_cache, xem lib/public/product-catalog.ts) — gọi nhiều lần vẫn
  // chỉ liệt kê + xếp hạng một lần cho mỗi cửa sổ 60 giây, bất kể bao nhiêu request/khách
  // truy cập trong lúc đó. Đây chính là phần tốn CPU nhất trên trang chủ (diễn giải ở
  // app/(public)/page.tsx: trang này không ISR toàn trang được vì còn đọc searchParams).
  const snapshotAll = await loadPublicProductCatalogSnapshot();
  const allCategories = snapshotAll.categories.filter((c) => c.is_published);


  const activeCategories = allCategories
    .filter((c) => c.active_on_homepage)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

  // Nếu danh mục cha đã bật hiển thị trên trang chủ, các danh mục con thuộc cha đó
  // sẽ nằm gọn bên trong thẻ danh mục cha thay vì lặp thành một thẻ lớn riêng biệt.
  const activeParentIds = new Set(
    activeCategories.filter((c) => !c.parent_id).map((c) => c.id),
  );
  const homepageCardCategories = activeCategories.filter(
    (c) => !c.parent_id || !activeParentIds.has(c.parent_id),
  );

  const homeCategories = activeCategories.filter((c) => c.public_page_ready).slice(0, 8);
  // One server-only catalogue per request; do not re-read the entire catalogue
  // once for each homepage category. Ranking and per-supplier caps stay unchanged.
  const snapshot = homeCategories.length ? snapshotAll : null;
  // Bắt đầu tải sản phẩm của các danh mục trang chủ ngay, KHÔNG chờ: khối sản phẩm và nhãn
  // "Suppliers available" trên thẻ danh mục cùng dùng một lần tải này qua <Suspense>.
  const productGroupsPromise: Promise<HomeProductGroup[]> = snapshot
    ? loadHomeProductGroups(homeCategories, snapshot)
    : Promise.resolve([]);
  const heroOf = (c: Category) => c.hero_image || FALLBACK_HERO;

  // Lọc danh mục theo thanh tìm kiếm (chỉ dựa trên dữ liệu thực tế từ CRM)
  const normalizedQuery = query.trim().toLowerCase();
  const displayedCategories = homepageCardCategories.filter((c) => {
    const children = getChildCategories(c, allCategories);
    if (
      categoryFilter &&
      c.slug !== categoryFilter &&
      !children.some((ch) => ch.slug === categoryFilter)
    ) {
      return false;
    }
    if (!normalizedQuery) return true;
    const viName = getCategoryTitle(c, "vi").toLowerCase();
    const enName = getCategoryTitle(c, "en").toLowerCase();
    const introText = i18n(c.intro_i18n, lang, "").toLowerCase();
    const childNames = children
      .map((ch) => `${getCategoryTitle(ch, "en")} ${getCategoryTitle(ch, "vi")} ${ch.slug}`)
      .join(" ")
      .toLowerCase();
    return (
      viName.includes(normalizedQuery) ||
      enName.includes(normalizedQuery) ||
      c.slug.toLowerCase().includes(normalizedQuery) ||
      introText.includes(normalizedQuery) ||
      childNames.includes(normalizedQuery)
    );
  });
  const categoriesToRender = (
    displayedCategories.length > 0 ? displayedCategories : homepageCardCategories
  ).slice(0, 8);
  const popularKeywords = buildPopularSearches({
    categories: allCategories,
    lang,
    titleFor: (category) => getCategoryTitle(category as Category, lang),
  });

  // Khối sản phẩm nổi bật tốn nhất trang (ảnh, chứng nhận, bảng giá đã duyệt của 8 danh
  // mục, không cache): tải trong <Suspense> để hero, ô tìm kiếm và danh mục hiện ngay,
  // sản phẩm đổ vào sau. Trang chủ không có redirect/notFound nên streaming an toàn cho SEO.
  const productFeedSection = homeCategories.length ? (
    <Suspense fallback={<HomeFeedSkeleton isVi={isVi} />}>
      <HomeFeedSection productGroups={productGroupsPromise} isVi={isVi} />
    </Suspense>
  ) : null;

  return (
    <div lang={lang} className="bg-slate-50 text-ink-900">
      {/* =====================================================================
          SECTION 1: HERO + THANH TÌM KIẾM SẢN PHẨM
         ===================================================================== */}
      <section aria-labelledby="home-hero-title" className="relative isolate overflow-hidden bg-brand-900 text-white">
        {/* Nền theo nhận diện Vexim: navy chuyển dần, quầng sáng nhẹ và chữ V gốc (cắt từ
            logo-vexim-white-mark.png, không vẽ lại, giữ tỉ lệ) phóng to, mờ ở hai mép. */}
        <div aria-hidden="true" className="absolute inset-0 -z-20 bg-[linear-gradient(115deg,var(--color-brand-950)_0%,var(--color-brand-900)_38%,var(--color-brand-700)_100%)]" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_60%_70%_at_72%_35%,rgba(68,113,172,0.38),transparent_70%)]" />
        <div aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-40 -z-10 hidden w-[560px] max-w-none opacity-[0.06] md:block lg:w-[680px] aspect-[365/233] bg-[url(/brand/vexim-v-mark-white.png)] bg-contain bg-no-repeat select-none" />
        <div aria-hidden="true"
          className="pointer-events-none absolute -right-28 -top-10 -z-10 w-[300px] max-w-none opacity-[0.09] sm:w-[460px] lg:-right-20 lg:w-[620px] aspect-[365/233] bg-[url(/brand/vexim-v-mark-white.png)] bg-contain bg-no-repeat select-none" />
        <div aria-hidden="true"
          className="pointer-events-none absolute -z-10 hidden w-[220px] max-w-none opacity-[0.05] lg:bottom-10 lg:right-[28%] lg:block aspect-[365/233] bg-[url(/brand/vexim-v-mark-white.png)] bg-contain bg-no-repeat select-none" />
        <div className="mx-auto max-w-7xl px-5 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <h1 id="home-hero-title" className="max-w-[920px] text-3xl font-bold leading-[1.1] tracking-tight text-white sm:text-4xl lg:text-[48px]">
            {isVi
              ? "Tìm nguồn thực phẩm từ nhà cung cấp Việt Nam đã được kiểm tra."
              : "Source food from checked Vietnamese suppliers."}
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-white/80 sm:text-lg">
            {isVi
              ? "So sánh sản phẩm, gửi yêu cầu báo giá và kết nối trực tiếp với nhà cung cấp bạn chọn."
              : "Compare products, request quotes, and connect directly with the supplier you choose."}
          </p>

          <form action="/search" method="get" role="search" aria-label={isVi ? "Tìm sản phẩm" : "Search products"}
            className="mt-8 max-w-[1000px] overflow-hidden rounded-full border border-white/60 bg-white shadow-[0_24px_60px_-24px_rgba(0,0,0,0.55)] transition focus-within:ring-4 focus-within:ring-white/30 sm:overflow-visible sm:rounded-2xl sm:p-2">
            <input type="hidden" name="lang" value={lang} />
            <div className="flex items-center p-1 sm:grid sm:grid-cols-[230px_minmax(0,1fr)_auto] sm:items-center sm:gap-2 sm:p-0">
              <label className="sr-only" htmlFor="home-search-category">{isVi ? "Danh mục" : "Category"}</label>
              <div className="relative h-11 w-11 shrink-0 rounded-full focus-within:ring-2 focus-within:ring-inset focus-within:ring-brand-600 sm:h-14 sm:w-auto sm:rounded-xl sm:focus-within:ring-brand-300">
                <SlidersHorizontal aria-hidden="true" className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-brand-700 sm:hidden" />
                <LayoutGrid aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 hidden h-4.5 w-4.5 -translate-y-1/2 text-brand-700 sm:block" />
                <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 hidden h-4 w-4 -translate-y-1/2 text-ink-500 sm:block" />
              <select id="home-search-category" name="cat" defaultValue={categoryFilter}
                className="absolute inset-0 h-full w-full min-w-0 cursor-pointer appearance-none rounded-full border-0 bg-white px-4 text-base font-semibold text-ink-900 opacity-0 focus-visible:outline-offset-[-3px] sm:static sm:rounded-xl sm:bg-ink-50 sm:pl-11 sm:pr-9 sm:text-[14px] sm:opacity-100 sm:transition sm:hover:bg-ink-100">
                <option value="">{isVi ? "Tất cả danh mục" : "All categories"}</option>
                {activeCategories.map((c) => <option key={c.slug} value={c.slug}>{getCategoryTitle(c, lang)}</option>)}
              </select>
              </div>
              <label htmlFor="home-search-query" className="sr-only">{isVi ? "Sản phẩm hoặc quy cách" : "Product or grade"}</label>
              <div className="relative min-w-0 flex-1">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 hidden h-5 w-5 -translate-y-1/2 text-ink-400 sm:block" />
                <input id="home-search-query" type="search" name="q" maxLength={120} defaultValue={query}
                  placeholder={isVi ? "Tìm sản phẩm hoặc quy cách, ví dụ: W320, 550 g/l, quế" : "Search a product or grade, e.g. W320, 550 g/l, cassia"}
                  className="h-11 w-full min-w-0 flex-1 bg-white px-2 text-base text-ink-900 outline-none focus-visible:outline-none sm:h-14 sm:rounded-xl sm:pl-11 sm:pr-3 sm:text-[15px] placeholder:text-ink-500 sm:focus-visible:ring-2 sm:focus-visible:ring-inset sm:focus-visible:ring-brand-300" />
              </div>
              <button type="submit" className="inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-brand-700 px-3 sm:h-14 sm:w-auto sm:rounded-xl sm:px-8 text-sm font-bold text-white transition hover:bg-brand-800 sm:text-[15px] sm:shadow-[0_8px_20px_-10px_rgba(31,62,116,0.8)] focus-visible:outline-offset-[-3px]">
                <Search className="hidden h-4 w-4 sm:block" aria-hidden="true" /><span>{isVi ? "Tìm kiếm" : "Search"}</span>
              </button>
            </div>
          </form>
          {/* Desktop: hai lối tắt (người mua, nhà cung cấp) nằm cùng một hàng; điện thoại xếp dọc. */}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-8">
          <p className="text-sm text-white/75">
            {isVi ? "Chưa biết tìm gì? " : "Not sure what to search for? "}
            <Link href="/rfq" className="whitespace-nowrap font-semibold text-white underline decoration-white/40 underline-offset-4 hover:decoration-white">
              {isVi ? "Cho biết bạn cần gì" : "Tell us what you need"} <span aria-hidden="true">→</span>
            </Link>
          </p>
          {/* Lối tắt cho nhà cung cấp xuống khu yêu cầu mua hàng; tự ẩn khi có dưới 3 bài đang mở. */}
          <Suspense fallback={null}><HomeBoardHeroLink lang={lang} /></Suspense>
          </div>
          {homeCategories.length > 0 && <nav aria-label={isVi ? "Tìm nhiều" : "Popular searches"} className="mt-5 text-sm sm:mt-6 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
            <span className="block text-xs font-medium text-white/75 sm:mr-1 sm:inline sm:text-sm">{isVi ? "Tìm nhiều:" : "Popular searches:"}</span>
            {/* Mobile: một hàng chip gọn (cao 32px, chữ 12.5px), trượt ngang: không bẻ dòng, không rớt lẻ
                chip ở hàng cuối; mờ dần ở mép phải để biết còn chip. Desktop: xuống dòng như cũ. */}
            <div className="-mx-5 mt-2 flex snap-x scroll-px-5 gap-1.5 overflow-x-auto px-5 pb-1 [mask-image:linear-gradient(to_right,black_calc(100%-28px),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:mt-0 sm:contents">
              {homeCategories.slice(0, 5).map((category) => <Link key={category.id}
                href={`/search?cat=${encodeURIComponent(category.slug)}&lang=${lang}`}
                className="inline-flex h-8 shrink-0 snap-start items-center whitespace-nowrap rounded-full border border-white/25 bg-white/10 px-3 text-[12.5px] font-medium leading-none text-white backdrop-blur-sm transition hover:border-white hover:bg-white hover:text-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-11 sm:px-4 sm:text-sm">
                {getCategoryTitle(category, lang)}
              </Link>)}
              <span className="w-3 shrink-0 sm:hidden" aria-hidden="true" />
            </div>
          </nav>}
        </div>
      </section>

      {/* Người mua đã đăng nhập và có ngành quan tâm: khối riêng hiện trước, phía trình duyệt tự tải
          (trang vẫn là bản dựng sẵn chung). Khách không thấy gì. */}
      <HomeForYou isVi={isVi} />

      {/* Sản phẩm luôn đứng trên danh mục khi có dữ liệu. */}
      {productFeedSection}

      {/* Yêu cầu mua hàng mới: dải nhỏ dưới khu sản phẩm, tự ẩn khi có dưới 3 bài đang mở. */}
      <Suspense fallback={null}>
        <HomeBuyingRequests lang={lang} categoryName={(slug) => {
          const category = allCategories.find((c) => c.slug === slug);
          return category ? getCategoryTitle(category, lang) : null;
        }} />
      </Suspense>

      {/* =====================================================================
          SECTION 2: DANH MỤC SẢN PHẨM (4 CARD / HÀNG + TỐI ĐA 3 DÒNG NHÓM CON + XEM THÊM)
         ===================================================================== */}
      <section id="categories" className="py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-5 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <span className="inline-block rounded-md bg-brand-100 px-2.5 py-1 text-xs font-extrabold uppercase tracking-wider text-brand-900">
                {isVi ? "Danh mục nguồn hàng Vexim Trade" : "Vexim Trade Sourcing Directory"}
              </span>
              <h2 className="mt-2 text-2xl font-black tracking-tight text-ink-900 sm:text-3xl">
                {isVi
                  ? "Danh mục sản phẩm & nhóm nguồn hàng chủ lực"
                  : "Core Food & Agricultural Product Categories"}
              </h2>
              <p className="mt-1.5 text-sm text-ink-600">
                {isVi
                  ? "Chọn nhóm ngành hàng bên dưới để tra cứu chi tiết quy cách sản phẩm và danh sách nhà cung cấp tại Việt Nam."
                  : "Select a product category below to explore export specifications, key sub-groups, and verified suppliers in Vietnam."}
              </p>
            </div>
            <Link
              href="/rfq"
              className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-white px-4 py-2 text-xs font-bold text-brand-800 shadow-2xs transition hover:border-brand-400 hover:bg-brand-50"
            >
              {isVi ? "Đăng yêu cầu mua hàng" : "Post a buying request"}{" "}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {(query || categoryFilter) && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-300 bg-brand-50 px-4 py-3 text-sm text-brand-950">
              <span>
                {isVi ? (
                  <>
                    Kết quả tra cứu cho{" "}
                    {query ? <strong>“{query}”</strong> : <strong>danh mục đã chọn</strong>}:{" "}
                    {displayedCategories.length > 0
                      ? `tìm thấy ${displayedCategories.length} nhóm ngành hàng phù hợp.`
                      : "chưa có danh mục khớp chính xác — đang hiển thị toàn bộ danh mục chủ lực."}
                  </>
                ) : (
                  <>
                    Search results for{" "}
                    {query ? <strong>“{query}”</strong> : <strong>selected category</strong>}:{" "}
                    {displayedCategories.length > 0
                      ? `found ${displayedCategories.length} matching product categories.`
                      : "no exact category match — showing all core product categories."}
                  </>
                )}
              </span>
              <Link
                href={isVi ? "/?lang=vi" : "/"}
                className="text-xs font-bold text-brand-800 underline"
              >
                {isVi ? "Xóa bộ lọc" : "Clear filter"}
              </Link>
            </div>
          )}

          {/* Tối đa 8 danh mục: 2 cột ở màn nhỏ, 4 cột và 2 hàng trên desktop. */}
          <ul className="mt-8 grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
            {categoriesToRender.map((c) => {
              const href = `/products/${c.slug}`;
              const childCategories = getChildCategories(c, allCategories);
              const { shown: visibleChildren, hidden: hiddenChildCount } = pickHomeCardChildren(childCategories);
              // Readiness alone does not mean a supplier has a public offer.
              const categoryIds = new Set([c.id, ...childCategories.map((child) => child.id)]);
              const primaryTitle = getCategoryTitle(c, lang);
              const kicker = i18n(c.homepage_kicker_i18n, lang, "");
              const introText = i18n(c.intro_i18n, lang, "");

              return (
                <li key={c.slug} className="flex">
                  <div className="group flex w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-brand-400 hover:shadow-lg">
                    {/* Ảnh danh mục + Nhãn trạng thái */}
                    <Link href={href} className="relative aspect-[4/3] overflow-hidden bg-slate-100 sm:aspect-[16/9]">
                      <Image
                        src={heroOf(c)}
                        alt={primaryTitle}
                        fill
                        sizes="(max-width: 639px) calc(50vw - 26px), (max-width: 1023px) calc(50vw - 36px), (max-width: 1279px) calc(25vw - 32px), 280px"
                        className="object-cover transition duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-ink-950/75 via-ink-950/20 to-transparent" />
                      <Suspense fallback={null}>
                        <SuppliersAvailableBadge productGroups={productGroupsPromise} categoryIds={categoryIds} isVi={isVi} />
                      </Suspense>
                      <div className="absolute inset-x-3 bottom-3 text-white sm:inset-x-4">
                        {kicker && (
                          <p className="text-[9px] font-semibold uppercase tracking-wider text-brand-200 sm:text-[11px]">
                            {kicker}
                          </p>
                        )}
                        <h3 className="mt-0.5 text-sm font-black leading-snug text-white group-hover:text-brand-200 sm:text-lg">
                          {primaryTitle}
                        </h3>
                      </div>
                    </Link>

                    {/* Chỉ hiển thị danh mục con thực tế từ CRM (nếu có) hoặc mô tả thực tế từ CRM */}
                    <div className={visibleChildren.length > 0
                      ? "flex flex-1 flex-col justify-between p-3 sm:p-5"
                      : "hidden flex-1 flex-col justify-between p-5 sm:flex"}>
                      {visibleChildren.length > 0 ? (
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            {isVi
                              ? `Nhóm sản phẩm con (${childCategories.length})`
                              : `Product Sub-categories (${childCategories.length})`}
                          </p>
                          <ul className="mt-2.5 space-y-2">
                            {visibleChildren.map((child) => (
                              <li key={child.id}>
                                <Link
                                  href={`/products/${child.slug}`}
                                  className="flex items-start gap-2 rounded-lg px-1.5 py-1 text-[13.5px] leading-snug text-ink-700 transition hover:bg-brand-50 hover:text-brand-800"
                                >
                                  <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                                  <span className="line-clamp-1 font-medium">
                                    {getCategoryTitle(child, lang)}
                                  </span>
                                </Link>
                              </li>
                            ))}
                            {hiddenChildCount > 0 && (
                              <li>
                                <Link
                                  href={href}
                                  className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-[13px] font-semibold leading-snug text-brand-700 transition hover:bg-brand-50 hover:text-brand-900"
                                >
                                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-[13px] font-bold text-brand-600" aria-hidden="true">+</span>
                                  <span className="line-clamp-1">
                                    {isVi ? `${hiddenChildCount} nhóm khác` : `${hiddenChildCount} more`}
                                  </span>
                                </Link>
                              </li>
                            )}
                          </ul>
                        </div>
                      ) : introText ? (
                        <p className="hidden text-[13.5px] leading-relaxed text-ink-600 sm:line-clamp-3">
                          {introText}
                        </p>
                      ) : null}

                      {/* Dòng chữ cuối card */}
                      <div className="mt-5 hidden border-t border-slate-100 pt-3.5 sm:block">
                        <Link
                          href={href}
                          className="inline-flex w-full items-center justify-between text-[13px] font-bold text-brand-700 group-hover:text-brand-900"
                        >
                          <span>
                            {isVi ? "Xem thêm thông tin sản phẩm" : "Browse products →"}
                          </span>
                          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                        </Link>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* 3 bước kết nối: đặt ngay sau danh mục để người mua thấy cách hoạt động sớm,
          trước phần bài viết. (Trước đây khối này thay cho FAQ cũ.) */}
      <ConnectionOverview isVi={isVi} />

      {/* =====================================================================
          SECTION 3: DANH SÁCH BLOG (4 BÀI / HÀNG)
         ===================================================================== */}
      <section aria-labelledby="home-news-title" className="border-t border-slate-200 bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-5 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-brand-700">
                {isVi ? "Tin tức & Cẩm nang nguồn hàng" : "Market Insights & Sourcing Guides"}
              </p>
              <h2
                id="home-news-title"
                className="mt-1.5 text-2xl font-black tracking-tight text-ink-900 sm:text-3xl"
              >
                {isVi
                  ? "Bài viết & phân tích thị trường mới nhất"
                  : "Latest articles & market analysis"}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-600">
                {isVi
                  ? "Kiến thức thu mua nông sản thực phẩm, tiêu chuẩn xuất khẩu và cập nhật mùa vụ từ đội ngũ Vexim Trade."
                  : "Practical guides on Vietnamese agricultural harvests, export grading standards, and compliance from the Vexim Trade team."}
              </p>
            </div>
            <Link
              href="/blog"
              className="inline-flex items-center gap-1 text-sm font-bold text-brand-700 hover:text-brand-800"
            >
              {isVi ? "Xem tất cả bài viết" : "View all articles"} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <Suspense fallback={<HomeNewsSkeleton />}>
            <HomeNewsList isVi={isVi} lang={lang} />
          </Suspense>
        </div>
      </section>


      <PlatformLegalStrip variant="footer" />
    </div>
  );
}

function formatPostDate(iso: string, lang: HomeLocale): string {
  return new Date(iso).toLocaleDateString(lang === "vi" ? "vi-VN" : "en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    timeZone: "UTC",
  });
}

/** Khối "Sản phẩm nổi bật": đọc ảnh, chứng nhận và giá của các danh mục trang chủ. */
type HomeProductGroup = { category: Category; products: PublicCategoryFamilyProduct[] };

/** Một lần tải cho mỗi lượt xem trang; khối sản phẩm và nhãn danh mục dùng chung. */
function loadHomeProductGroups(homeCategories: Category[], snapshot: Awaited<ReturnType<typeof loadPublicProductCatalogSnapshot>>): Promise<HomeProductGroup[]> {
  // One server-only catalogue per request; do not re-read the entire catalogue
  // once for each homepage category. Ranking and per-supplier caps stay unchanged.
  return Promise.all(homeCategories.map(async (category) => ({
    category,
    // Danh mục lớn gồm cả sản phẩm của các nhóm nhỏ (thẻ trang chủ là thẻ của danh mục lớn).
    products: await listPublicCategoryFamilyProducts(category, { snapshot }),
  })));
}

/** Nhãn "Suppliers available": chỉ khi danh mục (hoặc nhóm con) có sản phẩm thật đang hiển thị. */
async function SuppliersAvailableBadge({ productGroups, categoryIds, isVi }: {
  productGroups: Promise<HomeProductGroup[]>; categoryIds: Set<string>; isVi: boolean;
}) {
  // Readiness alone does not mean a supplier has a public offer.
  const hasProducts = (await productGroups).some(({ category, products }) =>
    categoryIds.has(category.id) && products.some((product) => !product.isDemo));
  if (!hasProducts) return null;
  return (
    <span className="absolute left-3.5 top-3.5 hidden items-center gap-1.5 rounded-full bg-white/95 px-3 py-1 text-[11px] font-bold text-brand-700 shadow-sm sm:inline-flex">
      {isVi ? "Có nhà cung cấp" : "Suppliers available"}
    </span>
  );
}

async function HomeFeedSection({ productGroups: productGroupsPromise, isVi }: {
  productGroups: Promise<HomeProductGroup[]>;
  isVi: boolean;
}) {
  const productGroups = await productGroupsPromise;
  // One offer per category per round; retain category-local ranking and public gates.
  // Enforce the supplier cap during selection so earlier categories cannot take
  // all available slots before other industries get a turn.
  // Luân phiên theo giờ: danh mục mở đầu và thứ tự sản phẩm đổi mỗi cửa sổ (so le, xác thực
  // không được ưu tiên từ 12/2026); trần mỗi nhà cung cấp giữ nguyên.
  const rotationWindow = homeRotationWindow(Date.now());
  const arrangedOffers = balanceHomepageCategories(
    rotateForWindow(productGroups, ({ category }) => category.slug, rotationWindow).map(({ category, products }) =>
      rotateForWindow(products, (product) => product.id, rotationWindow)
      .filter((product) => !product.isDemo)
      .map((product) => ({ ...product, categorySlug: product.categorySlug || category.slug }))),
    HOME_FEED_PER_SUPPLIER,
  );
  // Điều kiện duy nhất để hiện khối: có ít nhất một sản phẩm. Số thẻ mỗi trang do
  // HomeProductFeed tự tính theo bề rộng màn hình.
  const hasFeedProducts = arrangedOffers.length > 0;
  if (!arrangedOffers.length) return null;
  return (
    <section aria-labelledby="home-products-title" className="border-t border-slate-200 bg-white py-14">
      <div className="mx-auto max-w-7xl px-5 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-brand-700">
              {isVi ? "Sản phẩm nổi bật trên sàn" : "Featured Marketplace Offers"}
            </p>
            <h2 id="home-products-title" className="mt-1.5 text-2xl font-black text-ink-900 sm:text-3xl">
              {isVi
                ? "Nguồn hàng thực phẩm sẵn sàng báo giá"
                : "Export-Ready Food Products from Verified Suppliers"}
            </h2>
            <p className="mt-1.5 text-sm text-ink-600">
              {isVi
                ? "Sản phẩm thực tế từ các nhà cung cấp đã được kiểm duyệt hồ sơ trên hệ thống."
                : "Direct product offers from Vietnamese suppliers with reviewed documentation and capabilities."}
            </p>
          </div>
          <a href="#categories" className="text-sm font-semibold text-brand-700 hover:underline">
            {isVi ? "Xem tất cả danh mục →" : "Browse all categories →"}
          </a>
        </div>
        <HomeProductFeed items={arrangedOffers} isVi={isVi} />
      </div>
    </section>
  );
}

/** Khung giữ chỗ cùng kích thước khối sản phẩm, để trang không nhảy khi dữ liệu về. */
function HomeFeedSkeleton({ isVi }: { isVi: boolean }) {
  return (
    <section aria-busy="true" aria-label={isVi ? "Đang tải sản phẩm" : "Loading products"} className="border-t border-slate-200 bg-white py-14">
      <div className="mx-auto max-w-7xl px-5 sm:px-6 lg:px-8">
        <div className="h-3 w-40 rounded bg-slate-200" />
        <div className="mt-3 h-7 w-full max-w-md rounded bg-slate-200" />
        <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className={`animate-pulse overflow-hidden rounded-xl border border-slate-200 ${index > 1 ? "hidden md:block" : ""} ${index > 2 ? "md:hidden lg:block" : ""}`}>
              <div className="aspect-[4/3] bg-slate-100" />
              <div className="space-y-2 p-3">
                <div className="h-4 w-4/5 rounded bg-slate-200" />
                <div className="h-3 w-1/2 rounded bg-slate-200" />
                <div className="h-5 w-2/3 rounded bg-slate-200" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** 4 bài viết mới nhất; tải riêng để không chặn phần đầu trang. */
async function HomeNewsList({ isVi, lang }: { isVi: boolean; lang: HomeLocale }) {
  const latestPosts = (
    await listPublishedNews().catch((error) => {
      console.error("[home] could not load published news", error);
      return [];
    })
  ).slice(0, 4);
  return latestPosts.length ? (
            <ul className="mt-6 grid grid-cols-1 gap-3 sm:mt-8 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
              {latestPosts.map((post) => (
                <li key={post.id} className="min-w-0">
                  <article className="h-full">
                    <Link
                      href={`/blog/${post.slug}`}
                      className="group flex h-full flex-row overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:border-brand-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 sm:flex-col"
                    >
                      <div className="relative min-h-[112px] w-[34%] shrink-0 overflow-hidden bg-brand-50 sm:aspect-[4/3] sm:min-h-0 sm:w-full">
                        {post.featured_image ? (
                          /^\/blog-media\/blog\/[\w-]+\.(?:jpe?g|png|webp|avif)$/i.test(post.featured_image) ? (
                            <Image
                              src={post.featured_image}
                              alt={post.featured_image_alt || post.title}
                              fill
                              sizes="(max-width: 639px) calc(34vw - 14px), (max-width: 1023px) calc(50vw - 36px), (max-width: 1279px) calc(25vw - 32px), 320px"
                              className="object-cover transition duration-500 group-hover:scale-105"
                            />
                          ) : (
                            <img
                              src={post.featured_image}
                              alt={post.featured_image_alt || post.title}
                              loading="lazy"
                              className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105"
                            />
                          )
                        ) : (
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-2 text-center text-brand-700 sm:gap-2">
                            <FileStack className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
                            <span className="text-[9px] font-bold uppercase tracking-[0.12em] sm:text-[11px] sm:tracking-[0.18em]">
                              Vexim Trade · Blog
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col justify-center p-3 sm:justify-start sm:p-4">
                        {post.published_at && (
                          <time
                            dateTime={post.published_at}
                            className="text-[10px] font-bold uppercase tracking-wide text-brand-700 sm:text-[11px]"
                          >
                            {formatPostDate(post.published_at, lang)}
                          </time>
                        )}
                        <h3 className="mt-1 line-clamp-2 text-[14px] font-bold leading-5 text-ink-900 group-hover:text-brand-700 sm:mt-1.5 sm:text-[15.5px] sm:leading-snug">
                          {post.title}
                        </h3>
                        {post.excerpt && (
                          <p className="mt-2 hidden text-[13px] leading-relaxed text-ink-600 sm:line-clamp-3">
                            {post.excerpt}
                          </p>
                        )}
                        <span className="mt-auto hidden items-center gap-1 pt-4 text-xs font-bold text-brand-700 sm:inline-flex">
                          {isVi ? "Đọc bài viết" : "Read article"}{" "}
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      </div>
                    </Link>
                  </article>
                </li>
              ))}
            </ul>
          ) : (
            <div
              className="mt-8 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-ink-600"
              role="status"
            >
              {isVi
                ? "Chưa có bài viết nào được xuất bản (No articles published yet)."
                : "No articles published yet."}{" "}
              <Link href="/blog" className="font-semibold text-brand-700 underline hover:text-brand-800">
                Visit our news page
              </Link>
              .
            </div>
          );
}

function HomeNewsSkeleton() {
  return (
    <ul aria-busy="true" className="mt-6 grid grid-cols-1 gap-3 sm:mt-8 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
      {Array.from({ length: 4 }, (_, index) => (
        <li key={index} className="flex h-28 animate-pulse overflow-hidden rounded-xl border border-slate-200 bg-white sm:block sm:h-auto">
          <div className="w-[34%] shrink-0 bg-slate-100 sm:aspect-[4/3] sm:w-full" />
          <div className="flex-1 space-y-2 p-3 sm:p-4">
            <div className="h-3 w-1/3 rounded bg-slate-200" />
            <div className="h-4 w-full rounded bg-slate-200" />
            <div className="h-4 w-2/3 rounded bg-slate-200" />
          </div>
        </li>
      ))}
    </ul>
  );
}
