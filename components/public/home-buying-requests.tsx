import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";

import { getStore } from "@/lib/db";
import { listOpenBoardPosts, type BoardFeedPost } from "@/lib/rfq/board-feed";
import { boardDaysLeft, countryVi } from "@/lib/rfq/board";
import { countryShortEn } from "@/lib/public/country";
import { CountryFlag } from "@/components/public/country-flag";
import { SlotStatus } from "@/components/public/slot-status";

/** Ít hơn số bài này thì ẩn cả khu: vài bài lẻ làm sàn trông vắng. */
export const HOME_BOARD_MIN_POSTS = 3;
export const HOME_BOARD_MAX_POSTS = 4;

type Lang = "en" | "vi";

const COPY = {
  en: {
    eyebrow: "Buying requests",
    title: "Latest buying requests",
    sub: "Real requests from importers, reviewed by Vexim. Buyers stay anonymous and suppliers quote them directly.",
    all: "View all requests",
    post: "Post your request",
    buyerIn: (c: string) => `Buyer in ${c}`,
    buyer: "Buyer",
    slots: (left: number, total: number) => ({
      open: `${left} of ${total} quote slots left`,
      few: left === 1 ? "Only 1 quote slot left" : `Only ${left} quote slots left`,
      full: `All ${total} quote slots taken`,
    }),
    daysLeft: (n: number) => (n <= 1 ? "Last day" : `${n} days left`),
    posted: (d: number) => (d <= 0 ? "Posted today" : d === 1 ? "Posted yesterday" : `Posted ${d} days ago`),
  },
  vi: {
    eyebrow: "Yêu cầu mua hàng",
    title: "Yêu cầu mua hàng mới",
    sub: "Nhu cầu thật từ nhà nhập khẩu, Vexim duyệt trước khi hiện. Người mua ẩn danh, nhà cung cấp báo giá trực tiếp.",
    all: "Xem tất cả yêu cầu",
    post: "Đăng yêu cầu của bạn",
    buyerIn: (c: string) => `Người mua tại ${c}`,
    buyer: "Người mua",
    slots: (left: number, total: number) => ({
      open: `Còn ${left}/${total} suất báo giá`,
      few: `Chỉ còn ${left} suất báo giá`,
      full: `Đã đủ ${total} suất báo giá`,
    }),
    daysLeft: (n: number) => (n <= 1 ? "Ngày cuối" : `Còn ${n} ngày`),
    posted: (d: number) => (d <= 0 ? "Đăng hôm nay" : d === 1 ? "Đăng hôm qua" : `Đăng ${d} ngày trước`),
  },
} as const;

/**
 * Bài đưa lên trang chủ: bài đang mở, còn suất báo giá (bài cũ chưa có suất thì vẫn tính), mới đăng trước.
 * Thứ tự chỉ theo ngày đăng như trang /buying-requests; gói và xác thực không ảnh hưởng.
 */
export function pickHomeBoardPosts(posts: BoardFeedPost[]): BoardFeedPost[] {
  const shown = posts.filter((post) => !post.slots || post.slots.left > 0);
  return shown.length < HOME_BOARD_MIN_POSTS ? [] : shown.slice(0, HOME_BOARD_MAX_POSTS);
}

/**
 * Khu "Yêu cầu mua hàng mới" trên trang chủ (12/2026). Chỉ hiện phần tóm tắt đã có trên trang
 * công khai /buying-requests: ngành hàng, số lượng, thị trường, số suất còn lại và ngày đăng.
 * Không đọc liên hệ hay chi tiết riêng của người mua. Trang chủ dựng sẵn nên khu này làm mới
 * theo chu kỳ của trang, và ngay khi Vexim đăng hoặc đóng một bài.
 */
export async function HomeBuyingRequests({ lang, categoryName }: { lang: Lang; categoryName: (slug: string) => string | null }) {
  const posts = await listOpenBoardPosts(getStore()).catch((error) => {
    console.error("[home] buying requests unavailable", error);
    return [] as BoardFeedPost[];
  });
  const shown = pickHomeBoardPosts(posts);
  if (!shown.length) return null;
  const t = COPY[lang];
  const vi = lang === "vi";
  const now = Date.now();
  return (
    <section aria-labelledby="home-requests-title" className="border-t border-slate-200 bg-slate-50 py-14">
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
        <ul className="-mx-5 mt-6 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4 [&::-webkit-scrollbar]:hidden">
          {shown.map((post) => {
            const country = post.destination_country ? (vi ? countryVi(post.destination_country) : countryShortEn(post.destination_country)) : null;
            const category = post.category_slug ? categoryName(post.category_slug) : null;
            const posted = post.published_at ? Math.floor((now - Date.parse(post.published_at)) / 86_400_000) : 0;
            return (
              <li key={post.id} className="w-[85%] shrink-0 snap-start sm:w-auto">
                <Link href={vi ? "/buying-requests?lang=vi" : "/buying-requests"}
                  className="flex h-full flex-col rounded-xl border border-ink-200 bg-white p-4 shadow-sm transition hover:border-brand-300">
                  <span className="flex items-start gap-1.5 text-[12px] leading-[18px] text-ink-500"><CountryFlag country={post.destination_country} className="mt-[3px]" /><span>{country ? t.buyerIn(country) : t.buyer} · {t.posted(posted)}</span></span>
                  <span className="mt-1.5 line-clamp-2 text-[15px] font-semibold leading-6 text-ink-900">{category || post.title}</span>
                  {post.quantity_label && <span className="mt-0.5 text-[13px] text-ink-700">{post.quantity_label}</span>}
                  <span className="mt-auto flex flex-wrap gap-x-3 gap-y-1 border-t border-ink-100 pt-3 text-[12px] text-ink-600">
                    {post.slots && <SlotStatus left={post.slots.left} total={post.slots.total} labels={t.slots(post.slots.left, post.slots.total)} />}
                    <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden />{t.daysLeft(boardDaysLeft(post.expires_at, now))}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
