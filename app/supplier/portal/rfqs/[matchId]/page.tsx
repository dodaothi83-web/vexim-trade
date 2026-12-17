import Link from "next/link";
import { ArrowLeft, ArrowRight, Clock3, ImageIcon, MessageCircle, ShieldCheck } from "lucide-react";
import { RfqChatStart } from "@/components/rfq-chat-start";
import { getPortalMessages } from "@/lib/i18n/server";
import { buildSupplierRfqBoard } from "@/lib/supplier-portal/dashboard";
import { supplierOfferAccess } from "@/lib/rfq/portal-access";
import { canReadRfqThread, canSupplierChatAboutRfq, lastPublishedQuote } from "@/lib/rfq/portal-core";
import { quotePortalCopy } from "@/lib/rfq/portal-copy";
import { rfqChannel } from "@/lib/rfq/channel";
import { QUOTE_CURRENCIES, QUOTE_INCOTERMS } from "@/lib/supplier-portal/quote";
import { canRateRfqLead } from "@/lib/rfq/lead-rating";
import { fill } from "@/lib/i18n/format";
import { migrationHint } from "@/lib/db/migration-hints";
import { RequestDetails } from "../request-details";
import { quoteTermsText } from "@/lib/rfq/quote-terms";
import { LeadRatingForm } from "../lead-rating-form";
import { SupplierQuoteForm } from "../quote-form";
import type { MediaAsset } from "@/lib/types";
import { privateMediaUrl, supplierVisibleProductMedia } from "@/lib/supplier-portal/product-view";
import { publicProductCategorySlug } from "@/lib/public/product-selection";
import { supplierRfqChatAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "RFQ & conversation | Vexim Trade", robots: { index: false, follow: false } };

export default async function SupplierOfferPage({ params, searchParams }: {
  params: Promise<{ matchId: string }>; searchParams: Promise<{ claimed?: string }>;
}) {
  const { matchId } = await params;
  const { claimed } = await searchParams;
  const { supplier, user, store, rfq, match } = await supplierOfferAccess(matchId);
  const { locale, intl, m } = await getPortalMessages();
  const copy = quotePortalCopy[locale];
  const sourcing = rfqChannel(rfq) === "sourcing";
  // Reuse the supplier-safe projection used on the RFQ board: no access token, CRM notes,
  // foreign product media, unconsented contact or buyer's private target price.
  const [invitations, products, versions] = await Promise.all([
    store.listSupplierRfqInvitations(supplier.id), store.listProductsBySupplier(supplier.id),
    store.listRfqQuoteVersions([match.id]),
  ]);
  const item = buildSupplierRfqBoard({ supplierId: supplier.id, invites: invitations.filter((r) => r.id === match.id),
    products, days: 30, language: locale }).invites[0];
  if (!item) return null; // An invitation withdrawn between the access check and projection.
  const product = item.productId ? products.find((p) => p.id === item.productId && p.supplier_id === supplier.id) ?? null : null;
  const [productMedia, publicCategories] = await Promise.all([
    product ? store.listMediaForProducts([product.id]).catch((error) => {
      console.error("[supplier-portal] could not load the requested product image", error);
      return [] as MediaAsset[];
    }) : Promise.resolve([] as MediaAsset[]),
    product ? store.listCategories({ publishedOnly: true }).catch((error) => {
      console.error("[supplier-portal] could not load public product categories", error);
      return [];
    }) : Promise.resolve([]),
  ]);
  const publicCategorySlug = product ? publicProductCategorySlug(product, publicCategories) : null;
  const productPageHref = product && publicCategorySlug
    ? `/products/${encodeURIComponent(publicCategorySlug)}/${encodeURIComponent(product.id)}`
    : null;
  const productImages = product ? supplierVisibleProductMedia(productMedia, supplier.id, user.id)
    .filter((asset) => asset.product_id === product.id && asset.kind === "image") : [];
  const featuredImage = product?.featured_media_id
    ? productImages.find((asset) => asset.id === product.featured_media_id && privateMediaUrl(asset)) : null;
  const selectedProductImage = featuredImage ?? productImages.find((asset) => privateMediaUrl(asset));
  const productImage = selectedProductImage ? privateMediaUrl(selectedProductImage) : null;
  const quote = lastPublishedQuote(versions, match);
  // RFQ trực tiếp có đồng ý chia sẻ liên hệ: hỏi đáp với người mua đi qua Tin nhắn. Có sẵn cuộc
  // trò chuyện với người mua này thì mở lại đúng cuộc đó.
  const readable = !sourcing && canReadRfqThread(rfq, match);
  const openChat = !!item.openSlot && canSupplierChatAboutRfq(rfq, match);
  const buyerChat = readable || openChat ? await (async () => {
    const buyer = rfq.buyer_id ? await store.getBuyer(rfq.buyer_id).catch(() => null) : null;
    const snapshot = (rfq.specs as Record<string, unknown> | null)?.buyer_contact as { email?: unknown } | undefined;
    const email = buyer?.email?.trim().toLowerCase() || item.buyerContact?.email?.trim().toLowerCase()
      || (openChat && typeof snapshot?.email === "string" ? snapshot.email.trim().toLowerCase() : "");
    // RFQ chung: chỉ cuộc riêng của RFQ này (cuộc chung hiện tên công ty người mua).
    return email ? await store.findChatConversation(email, supplier.id, item.openSlot ? rfq.id : null).catch(() => null) : null;
  })() : null;
  // RFQ chung: nhà cung cấp giữ suất, người mua nhắn trực tiếp qua Tin nhắn. Vexim không ở giữa.
  const slot = item.openSlot;
  const date = (value: string) => new Intl.DateTimeFormat(intl, {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(value));
  // Private supplier -> Vexim signal. `undefined` = could not be loaded: hide the block
  // rather than offer a form that may overwrite a rating the supplier cannot see.
  const canRateLead = canRateRfqLead(rfq, match);
  const leadRating = canRateLead ? await store.getRfqLeadRating(match.id).catch((error) => {
    console.error("[rfq-lead-rating] could not load", migrationHint(error) ?? error);
    return undefined;
  }) : null;
  const showLeadRating = canRateLead && leadRating !== undefined;
  // Nút "Hỏi người mua" trong form cuộn tới khối nhắn tin, chỉ khi RFQ này cho nhắn.
  const askHref = (slot && (openChat || buyerChat)) || (!slot && !sourcing && readable) ? "#ask-buyer" : null;
  const hoursLeft = slot?.quoteDue && slot.dueAt ? Math.floor((Date.parse(slot.dueAt) - Date.now()) / 3_600_000) : null;
  const slotNotice = !slot ? null
    : slot.released === "expired" ? fill(copy.slot.expired, { date: slot.dueAt ? date(slot.dueAt) : "" })
    : slot.released === "rejected" || match.status === "not_selected" ? copy.slot.rejected
    : slot.released === "rfq_closed" ? copy.slot.closed : null;
  return <div lang={locale} className="mx-auto max-w-6xl">
    <Link href="/supplier/portal/rfqs" className="inline-flex min-h-10 items-center gap-1.5 text-[13px] font-semibold text-brand-700 hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{copy.backToRfqs}</Link>
    <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-wide text-ink-500">{copy.supplierIntro} · {rfq.code}</p>
        <h1 className="mt-1 break-words text-2xl font-bold tracking-tight text-ink-900 sm:text-3xl">{item.productId ? item.title : item.request.description.slice(0, 120)}</h1>
      </div>
      <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-1.5">
        <span className={`rounded-full px-3 py-1.5 text-[12px] font-bold ${item.blocked ? "bg-amber-50 text-amber-900" : "bg-brand-50 text-brand-800"}`}>{item.status}</span>
        {slot?.quoteDue && slot.dueAt && !quote && <span className={`inline-flex items-center gap-1.5 text-[12.5px] font-semibold ${hoursLeft !== null && hoursLeft < 12 ? "text-amber-800" : "text-ink-700"}`}>
          <Clock3 className="h-4 w-4" aria-hidden="true" />{fill(copy.slot.heldUntil, { date: date(slot.dueAt) })}</span>}
      </div>
    </div>
    {claimed === "1" && slot?.quoteDue && slot.dueAt && <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[13px] font-semibold text-emerald-900">
      {fill(copy.slot.claimed, { date: date(slot.dueAt) })}</p>}
    {slotNotice && <p role="status" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-900">{slotNotice}</p>}
    <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_290px]">
      <div className="min-w-0 space-y-5">
        <section className="rounded-2xl border border-ink-200 bg-white px-5 py-5 shadow-sm sm:px-6">
          {item.productId && item.linkedProduct && <section aria-label={m.rfqs.product.title} className="mb-5 rounded-xl border border-ink-200 bg-ink-50/70 p-4">
            <div className="flex min-w-0 items-start gap-4">
              <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-ink-200 bg-white sm:size-28">
                {productImage ? <>
                  {/* Private product media is served with this supplier's session; do not optimize it remotely. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={productImage} alt={item.title} loading="lazy" className="size-full object-cover" />
                </> : <ImageIcon className="size-7 text-ink-400" aria-hidden="true" />}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-[13px] font-bold text-ink-700">{m.rfqs.product.title}</h2>
                <p className="mt-1 break-words text-[15px] font-bold leading-snug text-ink-900">{item.title}</p>
                <dl className="mt-2 grid gap-x-5 gap-y-2 sm:grid-cols-2">
                  {([[m.rfqs.product.spec, item.linkedProduct.spec], [m.rfqs.product.packaging, item.linkedProduct.packaging],
                    [m.rfqs.product.moq, item.linkedProduct.moq]] as const).filter(([, value]) => !!value).map(([label, value]) =>
                    <div key={label} className="min-w-0 text-[13px]">
                      <dt className="text-ink-600">{label}</dt><dd className="break-words font-semibold text-ink-900">{value}</dd>
                    </div>)}
                </dl>
                {productPageHref && <Link href={productPageHref} className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-brand-700 hover:underline">
                  {m.rfqs.product.view}<ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>}
              </div>
            </div>
          </section>}
          <RequestDetails item={item} copy={m.rfqs.request} className="" />
          {productPageHref && item.productId && !item.linkedProduct && <Link href={productPageHref} className="mt-4 inline-flex items-center gap-1 text-[13px] font-semibold text-brand-700 hover:underline">{m.rfqs.product.view}<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>}
        </section>
        <section aria-label={copy.yourQuoteTitle} className="rounded-2xl border border-ink-200 bg-white px-5 py-5 shadow-sm sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-[15px] font-bold text-ink-900">{copy.yourQuoteTitle}</h2>
              <p className="mt-1 text-[13px] text-ink-600">{quote ? `${copy.published} · ${copy.version} ${quote.version} · ${date(quote.published_at)}` : copy.yourNoQuote}</p></div>
            {quote && <span className="rounded-full bg-emerald-50 px-3 py-1 text-[12px] font-bold text-emerald-800">{copy.published}</span>}
          </div>
          {quote && <div className="mt-4 rounded-xl bg-brand-50/70 px-4 py-3">
            <p className="break-words text-xl font-extrabold text-brand-900">{quote.quote_price} {quote.quote_currency} / {quote.quote_unit}</p>
            {(() => {
              const terms = quoteTermsText(quote.quote_terms, m.rfqs.quote);
              return <>
                <p className="mt-1 break-words text-[12.5px] text-ink-700">
                  {[`${quote.quote_incoterm || "—"}${terms.deliveryPlace ? ` ${terms.deliveryPlace}` : ""}`,
                    quote.quote_lead_time_days ? `${quote.quote_lead_time_days} ${copy.days}` : null, terms.quantity, terms.spec]
                    .filter(Boolean).join(" · ")}</p>
                {terms.priceOptions.length > 0 && <ul className="mt-1.5 space-y-0.5 text-[12.5px] text-ink-700">
                  {terms.priceOptions.map((o, i) => <li key={i} className="break-words">{o.label}: <b className="text-brand-900">{o.price} {quote.quote_currency} / {quote.quote_unit}</b></li>)}</ul>}
              </>;
            })()}
            {quote.buyer_note && <p className="mt-2 whitespace-pre-wrap break-words border-t border-brand-100 pt-2 text-[13px] text-ink-800">{quote.buyer_note}</p>}
          </div>}
          {match.status === "quoted" && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">{quote ? copy.pendingRevision : copy.pendingInitialDirect}</p>}
          {item.canQuote && <div className="mt-5 border-t border-ink-100 pt-5">
            {quote && <p className="mb-3 text-[13px] text-ink-600">{item.directToBuyer ? copy.reviseHint : copy.pendingHint}</p>}
            <SupplierQuoteForm matchId={match.id} code={rfq.code} defaults={item.quoteDefaults}
              currencies={QUOTE_CURRENCIES} incoterms={QUOTE_INCOTERMS} editing={!!item.quotePrice} direct={item.directToBuyer} openSlot={!!slot} locale={locale}
              buyerRefs={{ targetPrice: item.request.targetPrice, quantity: item.quantity || null, incoterm: item.request.incoterm,
                destination: item.destination || null, delivery: item.request.delivery,
                specs: ([[m.rfqs.request.grade, item.request.grade], [m.rfqs.request.packaging, item.request.packaging],
                  [m.rfqs.request.certifications, item.request.certifications]] as Array<[string, string | null]>)
                  .filter((row): row is [string, string] => !!row[1]) }}
              productName={item.productId ? item.title : item.request.description.slice(0, 120)}
              askHref={askHref} copy={m.rfqs.quote} />
          </div>}
          {versions.length > 1 && <details className="mt-4 rounded-lg border border-ink-200 px-4 py-3 text-[13px]">
            <summary className="cursor-pointer font-semibold text-brand-700">{copy.pastVersions} ({versions.length - 1})</summary>
            <ol className="mt-2 space-y-2 border-t border-ink-100 pt-2">{versions.filter((v) => v.id !== quote?.id).sort((a, b) => b.version - a.version).map((v) =>
              <li key={v.id}>{copy.version} {v.version} · {v.quote_price} {v.quote_currency}/{v.quote_unit} · {date(v.published_at)}</li>)}</ol>
          </details>}
        </section>
        {showLeadRating && !leadRating && <a href="#lead-rating" className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-ink-200 bg-white px-4 py-2.5 text-[13px] font-semibold text-brand-700 hover:underline lg:hidden">
          {m.rfqs.leadRating.title}<ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" /></a>}
        {slot ? <div className="flex items-start gap-3 rounded-2xl border border-ink-200 bg-white p-5 text-[13px] leading-6 text-ink-700 shadow-sm">
          <MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" aria-hidden="true" />
          <div><h2 className="font-bold text-ink-900">{copy.slot.howTitle}</h2><p className="mt-1">{copy.slot.how}</p></div>
        </div> : null}
        {slot && (openChat || buyerChat) && <div id="ask-buyer" className="scroll-mt-24"><RfqChatStart matchId={match.id} canStart={openChat} action={supplierRfqChatAction}
          labels={{ ...copy.chat, title: copy.slot.chatTitle, body: copy.slot.chatBody }}
          conversationHref={buyerChat ? `/supplier/portal/messages?c=${encodeURIComponent(buyerChat.id)}` : null} /></div>}
        {slot ? null : sourcing ? <p className="rounded-xl border border-ink-200 bg-ink-50 p-4 text-[13px] text-ink-700">{copy.noConsent}</p>
          : readable ? <div id="ask-buyer" className="scroll-mt-24"><RfqChatStart matchId={match.id} canStart={canSupplierChatAboutRfq(rfq, match)} labels={copy.chat} action={supplierRfqChatAction}
          conversationHref={buyerChat ? `/supplier/portal/messages?c=${encodeURIComponent(buyerChat.id)}` : null} /></div>
          : <div className="flex items-start gap-3 rounded-2xl border border-ink-200 bg-ink-50 p-5 text-[13px] leading-6 text-ink-700"><MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" aria-hidden="true" />{copy.noConsent}</div>}
      </div>
      {/* Scrolls on its own when the open rating form is taller than a short laptop screen. */}
      <aside className="space-y-4 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
        <section className="rounded-2xl border border-ink-200 bg-white p-5 shadow-sm">
          <h2 className="text-[13px] font-bold uppercase tracking-wide text-ink-600">{m.rfqs.buyer.title}</h2>
          {(!sourcing || slot) && item.buyerContact ? <dl className="mt-3 space-y-3 text-[13px]">
            <div><dt className="text-ink-500">{m.rfqs.buyer.company}</dt><dd className="break-words font-semibold text-ink-900">{item.buyerContact.company || "—"}</dd></div>
            <div><dt className="text-ink-500">{m.rfqs.buyer.name}</dt><dd className="break-words font-semibold text-ink-900">{item.buyerContact.contact_name || "—"}</dd></div>
            <div><dt className="text-ink-500">{m.rfqs.buyer.email}</dt><dd className="break-all font-semibold text-ink-900">{item.buyerContact.email}</dd></div>
            <p className="border-t border-ink-100 pt-3 text-[12px] leading-5 text-ink-500">{m.rfqs.buyer.scope}</p>
          </dl> : <p className="mt-3 text-[13px] leading-6 text-ink-600">{slot || sourcing ? copy.slot.contactHidden : m.rfqs.buyer.unavailableDirect}</p>}
        </section>
        {showLeadRating ? <LeadRatingForm matchId={match.id} copy={m.rfqs.leadRating}
          current={leadRating ? { rating: leadRating.rating, reasons: leadRating.reasons, note: leadRating.note } : null} />
          : !sourcing && item.buyerContact && !canRateLead && <p className="rounded-xl bg-ink-50 p-4 text-[12px] leading-5 text-ink-600">
            <span className="block font-semibold text-ink-800">{m.rfqs.leadRating.title}</span>{m.rfqs.leadRating.notYet}</p>}
        {slot ? slot.quoteDue && slot.dueAt && <div className={`flex items-start gap-2 rounded-xl p-4 text-[12.5px] ${hoursLeft !== null && hoursLeft < 12 ? "bg-amber-50 text-amber-900" : "bg-brand-50 text-brand-900"}`}>
          <Clock3 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div><p className="font-semibold">{fill(copy.slot.heldUntil, { date: date(slot.dueAt) })}</p>
            <p className="mt-0.5">{hoursLeft !== null && hoursLeft >= 1 ? fill(copy.slot.hoursLeft, { hours: hoursLeft }) : copy.slot.lastHour}</p></div>
        </div>
          : item.dueAt && <p className="flex items-start gap-2 rounded-xl bg-ink-50 p-4 text-[12px] text-ink-700"><Clock3 className="h-4 w-4 shrink-0" aria-hidden="true" />{m.rfqs.tasks.due} {date(item.dueAt)}</p>}
        {!sourcing && <p className="flex items-start gap-2 rounded-xl bg-ink-50 p-4 text-[12px] leading-5 text-ink-600"><ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />{copy.emailFallback}</p>}
      </aside>
    </div>
  </div>;
}
