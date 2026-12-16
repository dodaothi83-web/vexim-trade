import Link from "next/link";
import { CountryFlag } from "@/components/public/country-flag";
import { SlotStatus } from "@/components/public/slot-status";
import { countryShortEn } from "@/lib/public/country";
import { redirect } from "next/navigation";
import { CheckCircle2, Clock, MessageCircleQuestion, Search, Users } from "lucide-react";

import { GuideHint } from "@/components/guides/guide-hint";
import { PageHeader } from "@/components/page-header";
import { supplierPortalAccess } from "@/lib/supplier-portal/access";
import { portalApproved, storefrontSuspended } from "@/lib/supplier-portal/onboarding";
import { listOpenBoardPosts, followedCategories, type BoardFeedPost } from "@/lib/rfq/board-feed";
import { boardBuyerLabel, boardDaysLeft, countryVi } from "@/lib/rfq/board";
import { boardBuyerSignals, type BoardBuyerSignals } from "@/lib/rfq/board-signals";
import { getPortalMessages } from "@/lib/i18n/server";
import { fill } from "@/lib/i18n/format";
import type { BoardMessages } from "@/lib/i18n/portal/board";
import type { RfqBoardResponse, RfqMatch } from "@/lib/types";
import { slotClaimsThisMonth, slotMonthStart } from "@/lib/rfq/slots";
import { monthlyQuoteSlotLimit } from "@/lib/supplier-plans";
import { readPlanCatalog } from "@/lib/supplier-plan-catalog";
import { MarkBoardSeen } from "./mark-seen";
import { askBoardQuestionAction, claimQuoteSlotAction, saveBoardFollowsAction, sendBoardInterestAction } from "./actions";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const { m } = await getPortalMessages();
  return { title: m.board.metaTitle, robots: { index: false, follow: false } };
}

const NOTICES = ["interestSent", "interestDuplicate", "questionSent", "closed", "invalid", "followSaved", "slotsFull", "slotQuota", "slotUsed"] as const;
const OK_NOTICES = new Set<string>(["interestSent", "questionSent", "followSaved"]);
type Notice = (typeof NOTICES)[number];

/**
 * Yêu cầu mua hàng ẩn danh do Vexim duyệt. Nhà cung cấp đã được duyệt cổng mới xem được.
 * Thứ tự chỉ theo ngày đăng; quan tâm và câu hỏi là riêng tư (chỉ Vexim thấy).
 */
export default async function SupplierBoardPage({ searchParams }: {
  searchParams: Promise<{ cat?: string; q?: string; notice?: string; form?: string }>;
}) {
  const access = await supplierPortalAccess();
  if (!access) redirect("/login");
  if (!portalApproved(access.supplier)) redirect("/supplier/portal");
  const { supplier, store } = access;
  const { locale, m } = await getPortalMessages();
  const copy = m.board;
  const sp = await searchParams;
  // Gian hàng tạm ngưng: không đọc bài, chỉ báo liên hệ Vexim.
  if (storefrontSuspended(supplier)) return <div className="space-y-4">
    <PageHeader help={<GuideHint topic="bao-gia" prefer="yeu-cau-mua-hang" />} title={copy.title} sub={copy.sub} />
    <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
      <p className="font-semibold">{copy.suspended.title}</p>
      <p className="mt-1">{copy.suspended.body}</p>
    </div>
  </div>;

  let posts: BoardFeedPost[] = [];
  let failed = false;
  try { posts = await listOpenBoardPosts(store); } catch (error) {
    console.error("[supplier-portal] board feed unavailable", error);
    failed = true;
  }
  const now = new Date();
  // Tên công ty và tín hiệu người mua: chỉ ở cổng NCC đã đăng nhập, không bao giờ ở trang công khai.
  const signals = failed ? new Map<string, BoardBuyerSignals>() : await boardBuyerSignals(store, posts).catch((error) => {
    console.error("[supplier-portal] board buyer signals unavailable", error);
    return new Map<string, BoardBuyerSignals>();
  });
  const [mine, follows, products, categories, myMatches, claims, catalog] = await Promise.all([
    failed ? [] as RfqBoardResponse[] : store.listRfqBoardResponses({ supplierId: supplier.id }).catch(() => [] as RfqBoardResponse[]),
    store.listSupplierBoardFollows(supplier.id).catch(() => []),
    store.listProductsBySupplier(supplier.id).catch(() => []),
    store.listCategories().catch(() => []),
    posts.some((p) => p.slots) ? store.listRfqMatchesBySupplier(supplier.id).catch(() => [] as RfqMatch[]) : [] as RfqMatch[],
    store.listSupplierSlotClaims(supplier.id, slotMonthStart(now)).catch(() => null),
    readPlanCatalog().catch(() => null),
  ]);
  // Lượt tháng: null khi chưa đọc được, để không chặn nhầm (hàm SQL vẫn kiểm lại khi giữ chỗ).
  const used = claims ? slotClaimsThisMonth(claims, supplier.id, now) : null;
  const limit = monthlyQuoteSlotLimit(supplier, catalog, now);
  const quotaReached = used !== null && limit !== null && used >= limit;
  const slotByRfq = new Map(myMatches.filter((m) => m.sent_to_supplier_at && m.status !== "proposed").map((m) => [m.rfq_id, m]));
  const catName = (slug: string) => {
    const c = categories.find((item) => item.slug === slug);
    return (locale === "en" ? c?.name_i18n?.en || c?.name_i18n?.vi : c?.name_i18n?.vi || c?.name_i18n?.en) || slug;
  };
  const profileSlugs = supplier.requested_category_slugs ?? [];
  const followed = new Set(followedCategories(profileSlugs, follows));
  const interested = new Set(mine.filter((r) => r.kind === "interest").map((r) => r.post_id));

  const chipSlugs = [...new Set(posts.map((p) => p.category_slug).filter((s): s is string => !!s))];
  const cat = sp.cat === "followed" || chipSlugs.includes(sp.cat ?? "") ? sp.cat! : "all";
  const query = (sp.q ?? "").trim().slice(0, 120).toLocaleLowerCase(locale);
  const shown = posts.filter((p) => {
    if (cat === "followed" && !(p.category_slug && followed.has(p.category_slug))) return false;
    if (cat !== "all" && cat !== "followed" && p.category_slug !== cat) return false;
    if (!query) return true;
    return `${p.title} ${p.description} ${p.destination_country ?? ""} ${p.certifications ?? ""}`.toLocaleLowerCase(locale).includes(query);
  });
  const notice = NOTICES.includes(sp.notice as Notice) ? (sp.notice as Notice) : null;
  const [formKind, formPost] = (sp.form ?? "").split(":");
  const filterHref = (value: string) => {
    const params = new URLSearchParams();
    if (value !== "all") params.set("cat", value);
    if (sp.q) params.set("q", sp.q);
    const qs = params.toString();
    return `/supplier/portal/board${qs ? `?${qs}` : ""}`;
  };
  const chip = (value: string, label: string) => <Link key={value} href={filterHref(value)} aria-current={cat === value ? "page" : undefined}
    className={`shrink-0 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold ${cat === value ? "border-brand-700 bg-brand-700 text-white" : "border-ink-200 bg-white text-ink-700 hover:border-brand-300"}`}>{label}</Link>;

  return <div className="space-y-4">
    <MarkBoardSeen />
    <PageHeader help={<GuideHint topic="bao-gia" prefer="yeu-cau-mua-hang" />} title={copy.title} sub={copy.sub} />

    {notice && <div role="status" className={`rounded-xl border p-3 text-sm ${!OK_NOTICES.has(notice) ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}>{copy.notice[notice]}</div>}

    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-3">
        <form action="/supplier/portal/board" className="flex gap-2" role="search">
          {cat !== "all" && <input type="hidden" name="cat" value={cat} />}
          <label className="sr-only" htmlFor="board-q">{copy.searchLabel}</label>
          <div className="relative min-w-0 flex-1">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input id="board-q" name="q" defaultValue={sp.q ?? ""} placeholder={copy.searchPlaceholder} maxLength={120}
              className="h-10 w-full rounded-lg border border-ink-200 bg-white pl-9 pr-3 text-sm" />
          </div>
          <button type="submit" className="h-10 rounded-lg border border-ink-200 bg-white px-4 text-sm font-semibold text-ink-800">{copy.searchButton}</button>
        </form>
        <nav aria-label={copy.filtersAria} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {chip("all", copy.all)}
          {followed.size > 0 && chip("followed", copy.followed)}
          {chipSlugs.map((slug) => chip(slug, catName(slug)))}
        </nav>

        {failed ? <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{copy.unavailable}</p>
          : posts.length === 0 ? <div className="rounded-xl border border-ink-200 bg-white p-6 text-center">
            <p className="font-semibold text-ink-900">{copy.empty.title}</p>
            <p className="mt-1 text-sm text-ink-500">{copy.empty.body}</p>
          </div>
          : shown.length === 0 ? <div className="rounded-xl border border-ink-200 bg-white p-6 text-center text-sm text-ink-600">
            <p>{copy.noMatch}</p>
            <Link href="/supplier/portal/board" className="mt-2 inline-block font-semibold text-brand-700 hover:underline">{copy.clearFilter}</Link>
          </div>
          : shown.map((post) => <PostCard key={post.id} post={post} buyer={signals.get(post.id) ?? null} copy={copy} locale={locale} categoryName={post.category_slug ? catName(post.category_slug) : null}
            sent={interested.has(post.id)} slot={slotByRfq.get(post.rfq_id) ?? null} quotaReached={quotaReached} open={formPost === post.id ? formKind : null} products={products.map((p) => ({ id: p.id, name: (locale === "en" ? p.name_i18n?.en : p.name_i18n?.vi) || p.display_name || p.name }))} />)}
      </div>

      <aside className="space-y-4">
        <section className="rounded-xl border border-ink-200 bg-white p-4">
          <h2 className="text-[14px] font-bold text-ink-900">{copy.quota.title}</h2>
          {used !== null && <p className={`mt-1 text-[15px] font-semibold ${quotaReached ? "text-amber-800" : "text-ink-900"}`}>
            {limit !== null ? fill(copy.quota.used, { used, limit }) : fill(copy.quota.usedUnlimited, { used })}</p>}
          <p className="mt-1 text-[12px] leading-5 text-ink-500">{copy.quota.hint}</p>
        </section>
        <section className="rounded-xl border border-ink-200 bg-white p-4">
          <h2 className="text-[14px] font-bold text-ink-900">{copy.how.title}</h2>
          <ul className="mt-2 space-y-2">
            {copy.how.items.map((item) => <li key={item.title} className="flex gap-2 text-[12.5px] leading-5 text-ink-600">
              <CheckCircle2 aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
              <span><b className="font-semibold text-ink-900">{item.title}</b> {item.text}</span>
            </li>)}
          </ul>
        </section>
        <section id="follow" className="scroll-mt-20 rounded-xl border border-ink-200 bg-white p-4">
          <h2 className="text-[14px] font-bold text-ink-900">{copy.follow.title}</h2>
          <p className="mt-1 text-[12px] leading-5 text-ink-500">{copy.follow.hint}</p>
          {profileSlugs.length === 0 ? <p className="mt-2 text-[12.5px] text-ink-600">{copy.follow.none}</p>
            : <form action={saveBoardFollowsAction} className="mt-2 space-y-2">
              {profileSlugs.map((slug) => <label key={slug} className="flex items-center gap-2 text-[13px] text-ink-800">
                <input type="checkbox" name="follow" value={slug} defaultChecked={followed.has(slug)} className="h-4 w-4 rounded border-ink-300" />
                {catName(slug)}
              </label>)}
              <button type="submit" className="mt-1 rounded-lg border border-ink-200 px-3 py-1.5 text-[12.5px] font-semibold text-ink-800 hover:border-brand-300">{copy.follow.save}</button>
            </form>}
        </section>
        <section className="rounded-xl border border-ink-200 bg-ink-50 p-4">
          <h2 className="text-[13px] font-bold text-ink-900">{copy.order.title}</h2>
          <p className="mt-1 text-[12px] leading-5 text-ink-600">{copy.order.text}</p>
        </section>
      </aside>
    </div>
  </div>;
}

function postedLabel(publishedAt: string | null, copy: BoardMessages) {
  const days = publishedAt ? Math.floor((Date.now() - Date.parse(publishedAt)) / 86_400_000) : 0;
  return days <= 0 ? copy.posted.today : days === 1 ? copy.posted.yesterday : fill(copy.posted.daysAgo, { count: days });
}

function PostCard({ post, buyer, copy, locale, categoryName, sent, slot, quotaReached, open, products }: {
  post: BoardFeedPost; buyer: BoardBuyerSignals | null; copy: BoardMessages; locale: string; categoryName: string | null; sent: boolean;
  slot: RfqMatch | null; quotaReached: boolean; open: string | null; products: Array<{ id: string; name: string }>;
}) {
  const month = /^(\d{4})-(\d{2})$/.exec(post.shipment_month ?? "");
  const market = post.destination_country ? (locale === "vi" ? countryVi(post.destination_country) : countryShortEn(post.destination_country)) : null;
  const specs: Array<[string, string | null]> = [
    [copy.specs.quantity, post.quantity_label],
    [copy.buyer.volume, buyer?.volume ?? null],
    [copy.specs.terms, post.incoterm],
    [copy.specs.market, market],
    [copy.specs.neededBy, month ? fill(copy.monthYear, { month: Number(month[2]), year: month[1] }) : null],
    [copy.specs.targetPrice, post.target_price_label],
    [copy.specs.certificates, post.certifications],
    [copy.specs.frequency, post.frequency],
  ];
  const days = boardDaysLeft(post.expires_at);
  const named = buyer?.named ?? null;
  const base = `/supplier/portal/board`;
  const interestCount = post.interestCount === 0 ? copy.interestedNone : post.interestCount === 1 ? copy.interestedOne : fill(copy.interested, { count: post.interestCount });

  return <article id={`post-${post.id}`} className="scroll-mt-20 rounded-xl border border-ink-200 bg-white p-4 shadow-sm">
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-500">
      {/* Công khai: cờ và nhãn theo nước của công ty người mua; ẩn danh giữ theo thị trường như bài đã duyệt. */}
      <CountryFlag country={named ? named.country : post.destination_country} />
      {named ? <>
        <span data-testid="buyer-company" className="font-semibold text-ink-900">{named.company}</span>
        <span aria-hidden>·</span><span data-testid="buyer-origin">{boardBuyerLabel(named.businessType, named.country)}</span>
        {named.website && <><span aria-hidden>·</span><a href={`https://${named.website}`} target="_blank" rel="nofollow noopener noreferrer"
          aria-label={`${copy.buyer.websiteAria}: ${named.website}`} className="font-medium text-brand-700 hover:underline">{named.website}</a></>}
      </> : <span className="font-semibold text-ink-800">{post.buyer_label}</span>}
      <span aria-hidden>·</span><span>{postedLabel(post.published_at, copy)}</span>
      <span aria-hidden>·</span><span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 aria-hidden className="h-3.5 w-3.5" />{copy.verifiedEmail}</span>
      {categoryName && <span className="ml-auto rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-800">{categoryName}</span>}
    </div>
    {(buyer?.checked || buyer?.history) && <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
      {buyer.checked && <span data-testid="buyer-checked" className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800 ring-1 ring-emerald-200">
        <CheckCircle2 aria-hidden className="h-3.5 w-3.5" />{copy.buyer.checked}</span>}
      {buyer.history && <span data-testid="buyer-history" className="rounded-full bg-ink-50 px-2 py-0.5 font-medium text-ink-700 ring-1 ring-ink-200">
        {fill(buyer.history.selected > 0 ? copy.buyer.history : copy.buyer.historyPosted, { posted: buyer.history.posted, selected: buyer.history.selected })}</span>}
    </div>}
    <h2 className="mt-2 text-[16px] font-semibold leading-6 text-ink-900">{post.title}</h2>
    {post.description && <p className="mt-1 whitespace-pre-line text-[13.5px] leading-6 text-ink-700">{post.description}</p>}
    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
      {specs.filter(([, value]) => value).map(([label, value]) => <div key={label} className="min-w-0">
        <dt className="text-[11px] text-ink-500">{label}</dt>
        <dd className="truncate text-[13px] font-semibold text-ink-900" title={value ?? undefined}>{value}</dd>
      </div>)}
    </dl>
    {post.clarification && <p className="mt-3 rounded-lg border border-brand-100 bg-brand-50 p-3 text-[13px] leading-5 text-ink-800">
      <b className="font-semibold text-brand-800">{copy.clarified}</b> {post.clarification}
    </p>}
    <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-ink-100 pt-3">
      <span className="flex flex-wrap items-start gap-x-3 gap-y-1">
      {post.slots ? <SlotStatus left={post.slots.left} total={post.slots.total} meter labels={{
          open: fill(copy.slots.left, { left: post.slots.left, total: post.slots.total }),
          few: post.slots.left === 1 ? copy.slots.fewOne : fill(copy.slots.few, { left: post.slots.left }),
          full: fill(copy.slots.full, { total: post.slots.total }),
        }} />
        : <span className="inline-flex items-center gap-1 text-[12px] text-ink-600"><Users aria-hidden className="h-3.5 w-3.5" />{interestCount}</span>}
      <span className="inline-flex items-center gap-1 text-[12px] text-ink-600"><Clock aria-hidden className="h-3.5 w-3.5" />{days <= 1 ? copy.lastDay : fill(copy.daysLeft, { count: days })}</span></span>
      <div className="ml-auto flex gap-2">
        <Link href={`${base}?form=ask:${post.id}#post-${post.id}`} className="inline-flex items-center gap-1 rounded-lg border border-ink-200 px-3 py-2 text-[13px] font-semibold text-ink-800 hover:border-brand-300">
          <MessageCircleQuestion aria-hidden className="h-4 w-4" />{copy.ask}
        </Link>
        {post.slots ? <SlotButton post={post} slot={slot} quotaReached={quotaReached} copy={copy} />
          : sent ? <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-3 py-2 text-[13px] font-semibold text-emerald-800"><CheckCircle2 aria-hidden className="h-4 w-4" />{copy.interestSent}</span>
          : <Link href={`${base}?form=interest:${post.id}#post-${post.id}`} className="rounded-lg bg-brand-700 px-3 py-2 text-[13px] font-semibold text-white hover:bg-brand-800">{copy.interest}</Link>}
      </div>
    </div>
    {post.slots && !slot && post.slots.left > 0 && !quotaReached && <p className="mt-2 text-right text-[12px] text-ink-500">{copy.slots.note}</p>}

    {open === "interest" && !sent && <form action={sendBoardInterestAction} className="mt-3 space-y-3 rounded-lg border border-ink-200 bg-ink-50 p-3">
      <input type="hidden" name="post_id" value={post.id} />
      <p className="text-[14px] font-semibold text-ink-900">{copy.interestForm.title}</p>
      <label className="block text-[12.5px] font-medium text-ink-700">{copy.interestForm.product}
        <select name="product_id" className="mt-1 h-10 w-full rounded-lg border border-ink-200 bg-white px-2 text-sm">
          <option value="">{copy.interestForm.productNone}</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[12.5px] font-medium text-ink-700">{copy.interestForm.price}
          <input name="price_note" maxLength={200} placeholder={copy.interestForm.pricePlaceholder} className="mt-1 h-10 w-full rounded-lg border border-ink-200 bg-white px-3 text-sm" />
        </label>
        <label className="block text-[12.5px] font-medium text-ink-700">{copy.interestForm.capacity}
          <input name="capacity_note" maxLength={200} placeholder={copy.interestForm.capacityPlaceholder} className="mt-1 h-10 w-full rounded-lg border border-ink-200 bg-white px-3 text-sm" />
        </label>
      </div>
      <label className="block text-[12.5px] font-medium text-ink-700">{copy.interestForm.note}
        <textarea name="note" maxLength={1000} rows={3} placeholder={copy.interestForm.notePlaceholder} className="mt-1 w-full rounded-lg border border-ink-200 bg-white px-3 py-2 text-sm" />
      </label>
      <p className="text-[12px] leading-5 text-ink-500">{copy.interestForm.privacy}</p>
      <div className="flex justify-end gap-2">
        <Link href={`${base}#post-${post.id}`} className="rounded-lg border border-ink-200 bg-white px-3 py-2 text-[13px] font-semibold text-ink-700">{copy.interestForm.cancel}</Link>
        <button type="submit" className="rounded-lg bg-brand-700 px-4 py-2 text-[13px] font-semibold text-white hover:bg-brand-800">{copy.interestForm.submit}</button>
      </div>
    </form>}

    {open === "ask" && <form action={askBoardQuestionAction} className="mt-3 space-y-3 rounded-lg border border-ink-200 bg-ink-50 p-3">
      <input type="hidden" name="post_id" value={post.id} />
      <p className="text-[14px] font-semibold text-ink-900">{copy.askForm.title}</p>
      <label className="block text-[12.5px] font-medium text-ink-700">{copy.askForm.label}
        <textarea name="question" required minLength={5} maxLength={1000} rows={3} placeholder={copy.askForm.placeholder} className="mt-1 w-full rounded-lg border border-ink-200 bg-white px-3 py-2 text-sm" />
      </label>
      <p className="text-[12px] leading-5 text-ink-500">{copy.askForm.privacy}</p>
      <div className="flex justify-end gap-2">
        <Link href={`${base}#post-${post.id}`} className="rounded-lg border border-ink-200 bg-white px-3 py-2 text-[13px] font-semibold text-ink-700">{copy.interestForm.cancel}</Link>
        <button type="submit" className="rounded-lg bg-brand-700 px-4 py-2 text-[13px] font-semibold text-white hover:bg-brand-800">{copy.askForm.submit}</button>
      </div>
    </form>}
  </article>;
}

/**
 * Nút trên bài RFQ chung theo chính sách mở. Có chỗ (đang giữ hoặc đã báo giá): mở trang báo giá.
 * Đã mất chỗ (quá hạn, từ chối, bị gỡ): chỉ báo đã dùng chỗ, không nhận lại được trên yêu cầu này.
 */
function SlotButton({ post, slot, quotaReached, copy }: { post: BoardFeedPost; slot: RfqMatch | null; quotaReached: boolean; copy: BoardMessages }) {
  const muted = "inline-flex items-center rounded-lg bg-ink-100 px-3 py-2 text-[13px] font-semibold text-ink-600";
  if (slot) {
    const active = !slot.slot_released_at && ["sent_to_supplier", "quoted", "presented_to_buyer", "selected"].includes(slot.status);
    return <Link href={`/supplier/portal/rfqs/${encodeURIComponent(slot.id)}`}
      className={active ? "rounded-lg bg-brand-700 px-3 py-2 text-[13px] font-semibold text-white hover:bg-brand-800" : "rounded-lg border border-ink-200 px-3 py-2 text-[13px] font-semibold text-ink-700 hover:border-brand-300"}>
      {active ? copy.slots.open : copy.slots.used}</Link>;
  }
  if (!post.slots || post.slots.left === 0) return <span className={muted}>{copy.slots.fullButton}</span>;
  if (quotaReached) return <span className={muted}>{copy.slots.quotaButton}</span>;
  return <form action={claimQuoteSlotAction}>
    <input type="hidden" name="post_id" value={post.id} />
    <button type="submit" className="rounded-lg bg-brand-700 px-3 py-2 text-[13px] font-semibold text-white hover:bg-brand-800">{copy.slots.claim}</button>
  </form>;
}
