import Link from "next/link";
import { cache } from "react";
import { ArrowRight, Clock } from "lucide-react";

import { getStore } from "@/lib/db";
import { listOpenBoardPosts, type BoardFeedPost } from "@/lib/rfq/board-feed";
import { boardDaysLeft, boardQuantityLabelEn, redactBoardText } from "@/lib/rfq/board";
import { countryShortEn } from "@/lib/public/country";
import { CountryFlag } from "@/components/public/country-flag";
import { SlotStatus } from "@/components/public/slot-status";
import { HomeBoardCards } from "@/components/public/home-board-cards";
import { HideForViewer } from "@/components/public/supplier-aware-link";

/** Ít hơn số bài này thì ẩn cả khu: vài bài lẻ làm sàn trông vắng. */
export const HOME_BOARD_MIN_POSTS = 3;
export const HOME_BOARD_MAX_POSTS = 4;
/** Số bài gửi sẵn xuống trình duyệt để nhà cung cấp đã đăng nhập thấy bài đúng ngành mình trước. */
export const HOME_BOARD_POOL = 16;

type Lang = "en" | "vi";

const COPY = {
  en: {
    eyebrow: "Buying requests",
    title: "Latest buying requests",
    sub: "Review buyer requests, connect with potential buyers, and submit your quotation directly in the chat.",
    all: "View all requests",
    post: "Post a buying request",
    buyerIn: (c: string) => `Buyer in ${c}`,
    buyer: "Buyer",
    slots: (left: number, total: number) => ({
      open: `${left} of ${total} quotes left`,
      few: left === 1 ? "Only 1 quote left" : `Only ${left} quotes left`,
      full: `Opened by ${total} suppliers`,
    }),
    daysLeft: (n: number) => (n <= 1 ? "Last day" : `${n} days left`),
    posted: (d: number) => (d <= 0 ? "Posted today" : d === 1 ? "Posted yesterday" : `Posted ${d} days ago`),
    neededBy: (m: number, y: string) => `by ${new Date(Date.UTC(Number(y), m - 1, 1)).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })}`,
    heroWeek: (n: number) => `${n} new buying requests this week`,
    heroOpen: (n: number) => `${n} open buying requests`,
    heroLead: "Supplier? ",
    mine: "Your category",
  },
  vi: {
    eyebrow: "Yêu cầu mua hàng",
    title: "Yêu cầu mua hàng mới",
    sub: "Xem yêu cầu của người mua, kết nối với người mua tiềm năng và gửi báo giá ngay trong chat.",
    all: "Xem tất cả yêu cầu",
    post: "Đăng yêu cầu mua hàng",
    buyerIn: (c: string) => `Người mua tại ${c}`,
    buyer: "Người mua",
    slots: (left: number, total: number) => ({
      open: `Còn ${left}/${total} lượt báo giá`,
      few: `Chỉ còn ${left} lượt báo giá`,
      full: `Đã đủ ${total} nhà cung cấp`,
    }),
    daysLeft: (n: number) => (n <= 1 ? "Ngày cuối" : `Còn ${n} ngày`),
    posted: (d: number) => (d <= 0 ? "Đăng hôm nay" : d === 1 ? "Đăng hôm qua" : `Đăng ${d} ngày trước`),
    neededBy: (m: number, y: string) => `trước ${m}/${y}`,
    heroWeek: (n: number) => `${n} yêu cầu mua hàng mới tuần này`,
    heroOpen: (n: number) => `${n} yêu cầu mua hàng đang mở`,
    heroLead: "Bạn là nhà cung cấp? ",
    mine: "Ngành của bạn",
  },
} as const;

/**
 * Bài đưa lên trang chủ: bài đang mở, còn suất báo giá, mới đăng trước. Dưới 3 bài thì ẩn cả khu.
 * Trả tối đa HOME_BOARD_POOL bài; trình duyệt chọn HOME_BOARD_MAX_POSTS thẻ (xem HomeBoardCards).
 * Thứ tự gốc chỉ theo ngày đăng như trang /buying-requests; gói và xác thực không ảnh hưởng.
 */
export function pickHomeBoardPosts(posts: BoardFeedPost[]): BoardFeedPost[] {
  const shown = posts.filter((post) => post.slots.left > 0);
  return shown.length < HOME_BOARD_MIN_POSTS ? [] : shown.slice(0, HOME_BOARD_POOL);
}

/** Banner và khu bên dưới dùng chung một lần đọc bảng trong cùng lượt dựng trang. */
/** Trang chủ chỉ đếm và hiện yêu cầu đã xác thực người mua; yêu cầu đang xác thực nằm ở /buying-requests. */
const loadHomeBoard = cache(() => listOpenBoardPosts(getStore()).then((posts) => posts.filter((post) => !post.awaiting_buyer)).catch((error) => {
  console.error("[home] buying requests unavailable", error);
  return [] as BoardFeedPost[];
}));

/**
 * Đoạn nhu cầu ngắn trên thẻ trang chủ: bỏ dòng đầu trùng tiêu đề, gộp thành một đoạn để cắt 2 dòng.
 * Luôn lọc email, số điện thoại, link bằng *** như trang /buying-requests.
 */
function homeTeaser(text: string | null, title: string): string | null {
  if (!text?.trim()) return null;
  const lines = redactBoardText(text).replace(/\r\n/g, "\n").split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines[0] === title.trim()) lines.shift();
  return lines.join(" ") || null;
}

/** Số bài cho dòng nhỏ trong banner: ưu tiên "mới tuần này", ít quá thì đếm bài đang mở; dưới 3 thì ẩn. */
export function homeBoardCount(posts: BoardFeedPost[], now = Date.now()): { kind: "week" | "open"; n: number } | null {
  const open = posts.filter((post) => post.slots.left > 0);
  const week = open.filter((post) => post.published_at && now - Date.parse(post.published_at) <= 7 * 86_400_000).length;
  if (week >= HOME_BOARD_MIN_POSTS) return { kind: "week", n: week };
  return open.length >= HOME_BOARD_MIN_POSTS ? { kind: "open", n: open.length } : null;
}

/** Dòng "Bạn là nhà cung cấp? N yêu cầu mua hàng mới tuần này →" trong banner, dẫn xuống khu yêu cầu. */
export async function HomeBoardHeroLink({ lang }: { lang: Lang }) {
  const count = homeBoardCount(await loadHomeBoard());
  if (!count) return null;
  const t = COPY[lang];
  // Lời mời dành cho nhà cung cấp: người mua đã đăng nhập không thấy dòng này.
  return (
    <HideForViewer hideFor={["buyer"]}><p className="text-sm text-white/75">
      {t.heroLead}
      <a href="/buying-requests" className="whitespace-nowrap font-semibold text-white underline decoration-white/40 underline-offset-4 hover:decoration-white">
        {count.kind === "week" ? t.heroWeek(count.n) : t.heroOpen(count.n)} <span aria-hidden="true">→</span>
      </a>
    </p></HideForViewer>
  );
}

/**
 * Khu "Yêu cầu mua hàng mới" trên trang chủ (12/2026). Chỉ hiện phần đã có trên trang công khai
 * /buying-requests: ngành hàng, số lượng, thị trường, điều kiện giao, giá mục tiêu, tháng cần hàng,
 * 2 dòng đầu của mô tả (đã lọc liên hệ), số suất còn lại và ngày đăng. Bấm thẻ mở bảng đã lọc đúng ngành.
 * Không đọc liên hệ hay chi tiết riêng của người mua. Trang chủ dựng sẵn nên khu này làm mới
 * theo chu kỳ của trang, và ngay khi Vexim đăng hoặc đóng một bài.
 */
export async function HomeBuyingRequests({ lang, categoryName }: { lang: Lang; categoryName: (slug: string) => string | null }) {
  const posts = await loadHomeBoard();
  const shown = pickHomeBoardPosts(posts);
  if (!shown.length) return null;
  const t = COPY[lang];
  const vi = lang === "vi";
  const now = Date.now();
  return (
    <section id="home-requests" aria-labelledby="home-requests-title" className="scroll-mt-24 border-t border-slate-200 bg-slate-50 py-14">
      <div className="mx-auto max-w-7xl px-5 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-brand-700">{t.eyebrow}</p>
            <h2 id="home-requests-title" className="mt-1.5 text-2xl font-black text-ink-900 sm:text-3xl">{t.title}</h2>
            <p className="mt-1.5 text-sm text-ink-600">{t.sub}</p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href={vi ? "/rfq?lang=vi" : "/rfq"} className="text-sm font-semibold text-ink-700 hover:text-brand-700 hover:underline">{t.post}</Link>
            <Link href={vi ? "/buying-requests?lang=vi" : "/buying-requests"} className="inline-flex items-center gap-1 text-sm font-bold text-brand-700 hover:text-brand-800">
              {t.all} <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </div>
        {/* Điện thoại: thanh trượt ngang, mỗi thẻ ~85% bề rộng để thẻ sau ló ra; từ sm trở lên là lưới. */}
        <HomeBoardCards max={HOME_BOARD_MAX_POSTS} mineLabel={t.mine}
          className="-mx-5 mt-6 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4 [&::-webkit-scrollbar]:hidden"
          items={shown.map((post) => {
            const country = post.destination_country ? countryShortEn(post.destination_country) : null;
            const category = post.category_slug ? categoryName(post.category_slug) : null;
            const posted = post.published_at ? Math.floor((now - Date.parse(post.published_at)) / 86_400_000) : 0;
            const month = /^(\d{4})-(\d{2})$/.exec(post.shipment_month ?? "");
            const clean = (text: string | null) => text?.trim() ? redactBoardText(text) : null;
            const facts = [post.incoterm, clean(post.target_price_label), month ? t.neededBy(Number(month[2]), month[1]) : null].filter(Boolean).join(" · ");
            const teaser = homeTeaser(clean(post.description), post.title);
            const q = new URLSearchParams();
            if (vi) q.set("lang", "vi");
            if (post.category_slug) q.set("cat", post.category_slug);
            const href = `/buying-requests${q.size ? `?${q}` : ""}`;
            return { id: post.id, slug: post.category_slug, card: (
                <Link href={href}
                  className="flex h-full flex-col rounded-xl border border-ink-200 bg-white p-4 shadow-sm transition hover:border-brand-300">
                  <span className="flex items-start gap-1.5 text-[12px] leading-[18px] text-ink-500"><CountryFlag country={post.destination_country} className="mt-[3px]" /><span>{country ? t.buyerIn(country) : t.buyer} · {t.posted(posted)}</span></span>
                  <span className="mt-1.5 line-clamp-2 text-[15px] font-semibold leading-6 text-ink-900">{category || post.title}</span>
                  {post.quantity_label && <span className="mt-0.5 text-[13px] text-ink-700">{vi ? post.quantity_label : boardQuantityLabelEn(post.quantity_label)}</span>}
                  {facts && <span className="mt-1.5 text-[12.5px] font-semibold text-brand-800">{facts}</span>}
                  {teaser && <span className="mb-3 mt-2 line-clamp-2 text-[13px] leading-5 text-ink-600">{teaser}</span>}
                  <span className="mt-auto flex flex-wrap gap-x-3 gap-y-1 border-t border-ink-100 pt-3 text-[12px] text-ink-600">
                    <SlotStatus left={post.slots.left} total={post.slots.total} labels={t.slots(post.slots.left, post.slots.total)} />
                    <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden />{t.daysLeft(boardDaysLeft(post.expires_at, now))}</span>
                  </span>
                </Link>
            ) };
          })} />
      </div>
    </section>
  );
}
