import Link from "next/link";
import { ComparePlansLink } from "@/components/supplier-portal/compare-plans-link";
import { CountryFlag } from "@/components/public/country-flag";
import { SlotStatus } from "@/components/public/slot-status";
import { countryShortEn } from "@/lib/public/country";
import { redirect } from "next/navigation";
import { CheckCircle2, Clock, Lock, MessageCircle, Search } from "lucide-react";

import { GuideHint } from "@/components/guides/guide-hint";
import { PageHeader } from "@/components/page-header";
import { supplierPortalAccess } from "@/lib/supplier-portal/access";
import { portalApproved, storefrontSuspended } from "@/lib/supplier-portal/onboarding";
import { listOpenBoardPosts, followedCategories, type BoardFeedPost } from "@/lib/rfq/board-feed";
import { boardDaysLeft } from "@/lib/rfq/board";
import { boardBuyerSignals, type BoardBuyerSignals } from "@/lib/rfq/board-signals";
import { MaskedBuyerLine } from "@/components/public/masked-buyer";
import { getPortalMessages } from "@/lib/i18n/server";
import { fill } from "@/lib/i18n/format";
import type { BoardMessages } from "@/lib/i18n/portal/board";
import type { RfqMatch } from "@/lib/types";
import { slotClaimsThisMonth, slotMonthStart } from "@/lib/rfq/slots";
import { instantAlertsPerDayFor, monthlyQuoteSlotLimit } from "@/lib/supplier-plans";
import { readPlanCatalog } from "@/lib/supplier-plan-catalog";
import { MarkBoardSeen } from "./mark-seen";
import { ScrollToPost } from "./scroll-to-post";
import { BoardPostText } from "./post-text";
import { pickBoardTranslation } from "@/lib/rfq/board-translate-core";
import { RequestTabs } from "../request-tabs";
import { boardChatAction, claimQuoteSlotAction, saveBoardFollowsAction, saveInstantAlertOptAction } from "./actions";
import { BuyerContactCopy } from "@/components/buyer-contact-copy";
import { openSlotActive } from "@/lib/rfq/portal-core";
import { openedBuyerContact, type OpenedBuyerContact } from "@/lib/rfq/open-unlock";
import { FormSubmitButton } from "@/components/form-submit-button";
import { requestMemoStore } from "@/lib/db/request-memo";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const { m } = await getPortalMessages();
  return { title: m.board.metaTitle, robots: { index: false, follow: false } };
}

const NOTICES = ["closed", "followSaved", "instantSaved", "instantLocked", "slotsFull", "slotQuota", "slotUsed", "chatUnavailable", "awaitingBuyer"] as const;
const OK_NOTICES = new Set<string>(["followSaved", "instantSaved"]);
type Notice = (typeof NOTICES)[number];

/**
 * Yêu cầu mua hàng do Vexim duyệt đăng. Nhà cung cấp đã được duyệt cổng mới xem được.
 * Thứ tự chỉ theo ngày đăng. Nhà cung cấp mở RFQ (tối đa 8) để xem liên hệ người mua và chat với người mua.
 */
export default async function SupplierBoardPage({ searchParams }: {
  searchParams: Promise<{ cat?: string; q?: string; notice?: string }>;
}) {
  const access = await supplierPortalAccess();
  if (!access) redirect("/login");
  if (!portalApproved(access.supplier)) redirect("/supplier/portal");
  const { supplier } = access;
  // Một RFQ được đọc ở nhiều bước (danh sách, tín hiệu người mua, liên hệ đã mở): chỉ gọi Supabase một lần mỗi request.
  const store = requestMemoStore(access.store);
  const { locale, m } = await getPortalMessages();
  const copy = m.board;
  const sp = await searchParams;
  // Gian hàng tạm ngưng: không đọc bài, chỉ báo liên hệ Vexim.
  if (storefrontSuspended(supplier)) return <div className="space-y-4">
    <RequestTabs active="board" messages={m.shell.requestTabs} className="" />
    <PageHeader help={<GuideHint topic="bao-gia" prefer="yeu-cau-mua-hang" />} title={copy.title} sub={copy.sub} />
    <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
      <p className="font-semibold">{copy.suspended.title}</p>
      <p className="mt-1">{copy.suspended.body}</p>
    </div>
  </div>;

  let posts: BoardFeedPost[] = [];
  let failed = false;
  try { posts = await listOpenBoardPosts(store, Date.now(), { includeFull: true, includeDemo: !!supplier.is_demo }); } catch (error) {
    console.error("[supplier-portal] board feed unavailable", error);
    failed = true;
  }
  const now = new Date();
  // Tín hiệu người mua (đã kiểm tra, lịch sử, khối lượng): chỉ ở cổng NCC đã đăng nhập.
  const signals = failed ? new Map<string, BoardBuyerSignals>() : await boardBuyerSignals(store, posts).catch((error) => {
    console.error("[supplier-portal] board buyer signals unavailable", error);
    return new Map<string, BoardBuyerSignals>();
  });
  const [follows, categories, myMatches, claims, catalog] = await Promise.all([
    store.listSupplierBoardFollows(supplier.id).catch(() => []),
    store.listCategories().catch(() => []),
    posts.length ? store.listRfqMatchesBySupplier(supplier.id).catch(() => [] as RfqMatch[]) : [] as RfqMatch[],
    store.listSupplierSlotClaims(supplier.id, slotMonthStart(now)).catch(() => null),
    readPlanCatalog().catch(() => null),
  ]);
  // Lượt tháng: null khi chưa đọc được, để không chặn nhầm (hàm SQL vẫn kiểm lại khi giữ chỗ).
  const used = claims ? slotClaimsThisMonth(claims, supplier.id, now) : null;
  const limit = monthlyQuoteSlotLimit(supplier, catalog, now);
  const quotaReached = used !== null && limit !== null && used >= limit;
  const slotByRfq = new Map(myMatches.filter((m) => m.sent_to_supplier_at && m.status !== "proposed").map((m) => [m.rfq_id, m]));
  // Bài đủ 8 lượt mở chỉ còn hiện cho nhà cung cấp đã mở.
  posts = posts.filter((post) => post.slots.left > 0 || slotByRfq.has(post.rfq_id));
  // Bài nhà cung cấp đã mở: đọc liên hệ người mua (chỉ ở máy chủ, chỉ cho bài đã mở).
  const contacts = new Map<string, OpenedBuyerContact | null>(await Promise.all(posts
    .filter((post) => slotByRfq.has(post.rfq_id)).map(async (post) => {
      const rfq = await store.getRfq(post.rfq_id).catch(() => null);
      const mine = slotByRfq.get(post.rfq_id)!;
      return [post.id, rfq && openSlotActive(rfq, mine) ? await openedBuyerContact(store, rfq).catch(() => null) : null] as const;
    })));
  const catName = (slug: string) => {
    const c = categories.find((item) => item.slug === slug);
    return (locale === "en" ? c?.name_i18n?.en || c?.name_i18n?.vi : c?.name_i18n?.vi || c?.name_i18n?.en) || slug;
  };
  const profileSlugs = supplier.requested_category_slugs ?? [];
  const followed = new Set(followedCategories(profileSlugs, follows));
  // Email ngay: gói có hạn mức 0 thì khoá công tắc; nhà cung cấp đã tắt thì ô bỏ chọn.
  const instantPerDay = instantAlertsPerDayFor(supplier, catalog, now);
  const instantLocked = instantPerDay <= 0;
  const instantOn = !instantLocked && supplier.rfq_instant_alerts_off !== true;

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
    <ScrollToPost />
    <RequestTabs active="board" messages={m.shell.requestTabs} className="" />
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
            slot={slotByRfq.get(post.rfq_id) ?? null} contact={contacts.get(post.id) ?? null} quotaReached={quotaReached} />)}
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
              <FormSubmitButton className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-ink-200 px-3 py-1.5 text-[12.5px] font-semibold text-ink-800 hover:border-brand-300">{copy.follow.save}</FormSubmitButton>
            </form>}
        </section>
        <section id="instant" className="scroll-mt-20 rounded-xl border border-ink-200 bg-white p-4">
          <h2 className="text-[14px] font-bold text-ink-900">{copy.instant.title}</h2>
          <p className="mt-1 text-[12px] leading-5 text-ink-500">{instantLocked ? copy.instant.locked : fill(copy.instant.hint, { perDay: instantPerDay })}</p>
          {instantLocked && <ComparePlansLink copy={copy.instant} className="mt-2 text-[12.5px]" />}
          {!instantLocked && <form action={saveInstantAlertOptAction} className="mt-2 space-y-2">
            <label className="flex items-center gap-2 text-[13px] text-ink-800">
              <input type="checkbox" name="instant" defaultChecked={instantOn} className="h-4 w-4 rounded border-ink-300" />
              {copy.instant.on}
            </label>
            <FormSubmitButton className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-ink-200 px-3 py-1.5 text-[12.5px] font-semibold text-ink-800 hover:border-brand-300">{copy.instant.save}</FormSubmitButton>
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

function PostCard({ post, buyer, copy, locale, categoryName, slot, contact, quotaReached }: {
  post: BoardFeedPost; buyer: BoardBuyerSignals | null; copy: BoardMessages; locale: string; categoryName: string | null;
  slot: RfqMatch | null; contact: OpenedBuyerContact | null; quotaReached: boolean;
}) {
  const opened = !!slot && !slot.slot_released_at && ["sent_to_supplier", "quoted", "presented_to_buyer", "selected"].includes(slot.status);
  const month = /^(\d{4})-(\d{2})$/.exec(post.shipment_month ?? "");
  const market = post.destination_country ? countryShortEn(post.destination_country) : null;
  const specs: Array<[string, string | null]> = [
    [copy.specs.quantity, post.quantity_label],
    [copy.buyer.volume, buyer?.volume ?? null],
    [copy.specs.terms, post.incoterm],
    [copy.specs.market, market],
    [copy.specs.neededBy, month ? fill(copy.monthYear, { month: Number(month[2]), year: month[1] }) : null],
    [copy.specs.targetPrice, post.target_price_label],
    [copy.specs.certificates, post.certifications],
    [copy.specs.destinationPort, post.destination_port ?? null],
    [copy.specs.frequency, post.frequency],
  ];
  const days = boardDaysLeft(post.expires_at);
  const translation = pickBoardTranslation(post, locale);

  return <article id={`post-${post.id}`} className="scroll-mt-20 rounded-xl border border-ink-200 bg-white p-4 shadow-sm">
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-500">
      <CountryFlag country={post.destination_country} />
      <span className="font-semibold text-ink-800">{post.buyer_label}</span>
      <span aria-hidden>·</span><span>{postedLabel(post.published_at, copy)}</span>
      {post.awaiting_buyer
        ? <span data-testid="awaiting-buyer" className="rounded-full bg-amber-50 px-2 py-0.5 text-[11.5px] font-semibold text-amber-900 ring-1 ring-amber-200">{copy.awaiting.badge}</span>
        : <><span aria-hidden>·</span><span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 aria-hidden className="h-3.5 w-3.5" />{copy.verifiedEmail}</span></>}
      {categoryName && <span className="ml-auto rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-800">{categoryName}</span>}
    </div>
    {!post.awaiting_buyer && (buyer?.checked || buyer?.history) && <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
      {buyer.checked && <span data-testid="buyer-checked" className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800 ring-1 ring-emerald-200">
        <CheckCircle2 aria-hidden className="h-3.5 w-3.5" />{copy.buyer.checked}</span>}
      {buyer.history && <span data-testid="buyer-history" className="rounded-full bg-ink-50 px-2 py-0.5 font-medium text-ink-700 ring-1 ring-ink-200">
        {fill(buyer.history.selected > 0 ? copy.buyer.history : copy.buyer.historyPosted, { posted: buyer.history.posted, selected: buyer.history.selected })}</span>}
    </div>}
    {opened ? <BuyerContactCopy contact={contact} labels={copy.slots} /> : <MaskedBuyerLine buyer={post.buyer_masked} label={copy.buyer.contact} />}
    <BoardPostText original={{ title: post.title, description: post.description, clarification: post.clarification }}
      translated={translation ? { title: translation.title, description: translation.description, clarification: translation.clarification } : null}
      labels={{ clarified: copy.clarified, auto: copy.translation.auto, seeOriginal: copy.translation.seeOriginal, seeTranslation: copy.translation.seeTranslation }} />
    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
      {specs.filter(([, value]) => value).map(([label, value]) => <div key={label} className="min-w-0">
        <dt className="text-[11px] text-ink-500">{label}</dt>
        <dd className="truncate text-[13px] font-semibold text-ink-900" title={value ?? undefined}>{value}</dd>
      </div>)}
    </dl>
    <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-ink-100 pt-3">
      <span className="flex flex-wrap items-start gap-x-3 gap-y-1">
      {!post.awaiting_buyer && <SlotStatus left={post.slots.left} total={post.slots.total} meter labels={{
          open: fill(copy.slots.left, { left: post.slots.left, total: post.slots.total }),
          few: post.slots.left === 1 ? copy.slots.fewOne : fill(copy.slots.few, { left: post.slots.left }),
          full: fill(copy.slots.full, { total: post.slots.total }),
        }} />}
      <span className="inline-flex items-center gap-1 text-[12px] text-ink-600"><Clock aria-hidden className="h-3.5 w-3.5" />{days <= 1 ? copy.lastDay : fill(copy.daysLeft, { count: days })}</span></span>
      <div className="ml-auto flex flex-wrap gap-2">
        <SlotButton post={post} slot={slot} opened={opened} quotaReached={quotaReached} copy={copy} />
        {!post.awaiting_buyer && <ChatButton post={post} opened={opened} copy={copy} />}
      </div>
    </div>
    {post.awaiting_buyer && <p className="mt-2 text-[12.5px] leading-5 text-ink-600">{copy.awaiting.hint}</p>}

  </article>;
}

/** Nút "Mở RFQ". Đã mở thì chỉ báo đã mở; đủ 8 lượt hoặc hết lượt tháng thì khoá. */
function SlotButton({ post, slot, opened, quotaReached, copy }: { post: BoardFeedPost; slot: RfqMatch | null; opened: boolean; quotaReached: boolean; copy: BoardMessages }) {
  const muted = "inline-flex items-center rounded-lg bg-ink-100 px-3 py-2 text-[13px] font-semibold text-ink-600";
  if (slot) return <span data-testid="rfq-opened" className={opened ? "inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-3 py-2 text-[13px] font-semibold text-emerald-800" : muted}>
    {opened && <CheckCircle2 aria-hidden className="h-4 w-4" />}{copy.slots.used}</span>;
  if (post.awaiting_buyer) return <span className={muted}>{copy.awaiting.button}</span>;
  if (post.slots.left === 0) return <span className={muted}>{copy.slots.fullButton}</span>;
  if (quotaReached) return <span className={muted}>{copy.slots.quotaButton}</span>;
  return <form action={claimQuoteSlotAction}>
    <input type="hidden" name="post_id" value={post.id} />
    <FormSubmitButton className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-2 text-[13px] font-semibold text-white hover:bg-brand-800">{copy.slots.claim}</FormSubmitButton>
  </form>;
}

/** "Chat với người mua": khoá cho tới khi nhà cung cấp mở RFQ. */
function ChatButton({ post, opened, copy }: { post: BoardFeedPost; opened: boolean; copy: BoardMessages }) {
  if (!opened) return <button type="button" disabled aria-disabled="true" data-testid="chat-locked"
    className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-ink-200 bg-ink-50 px-3 py-2 text-[13px] font-semibold text-ink-400">
    <Lock aria-hidden className="h-3.5 w-3.5" />{copy.slots.chat}</button>;
  return <form action={boardChatAction}>
    <input type="hidden" name="post_id" value={post.id} />
    <FormSubmitButton testId="chat-open" icon={<MessageCircle aria-hidden className="h-4 w-4" />}
      className="inline-flex items-center gap-1.5 rounded-lg border border-brand-300 bg-white px-3 py-2 text-[13px] font-semibold text-brand-700 hover:bg-brand-50">
      {copy.slots.chat}</FormSubmitButton>
  </form>;
}
