import Link from "next/link";
import { ArrowLeft, ArrowRight, Clock3, FileText, MessageCircle, ShieldCheck } from "lucide-react";
import { Breadcrumbs } from "@/components/ui";
import { RfqReadTracker } from "@/components/rfq-read-tracker";
import { RfqSupplierChatButton } from "@/components/rfq-supplier-chat-button";
import { getLocale } from "@/lib/i18n/server";
import { buyerOfferAccess } from "@/lib/rfq/portal-access";
import { lastPublishedQuote } from "@/lib/rfq/portal-core";
import { quotePortalCopy, type RfqPortalCopy } from "@/lib/rfq/portal-copy";
import { rfqChannel } from "@/lib/rfq/channel";
import { rfqProductParts } from "@/lib/rfq/product-text";
import type { RfqQuoteVersion } from "@/lib/types";
import { buyerRfqReadAction } from "../actions";
import { buyerOpenRfqAction } from "../../actions";
import { contactSharedWith, isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { openBuyerActions } from "@/lib/rfq/open-rules";
import { buyerRfqChatHref } from "@/lib/rfq/chat-link";
import { supplierChatAvailable } from "@/lib/chat/service";
import { supplierFilesForOpenRfq } from "@/lib/rfq/quote-files";
import { formatChatFileSize } from "@/lib/chat/attachments-core";
import { quoteTermsText } from "@/lib/rfq/quote-terms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Supplier quote | Vexim Trade", robots: { index: false, follow: false } };

export default async function BuyerOfferPage({ params, searchParams }: {
  params: Promise<{ id: string; matchId: string }>;
  searchParams: Promise<{ done?: string; error?: string }>;
}) {
  const { id, matchId } = await params;
  const { done, error } = await searchParams;
  const { store, rfq, buyer, match, supplier } = await buyerOfferAccess(id, matchId);
  const locale = await getLocale();
  const copy = quotePortalCopy[locale];
  const sourcing = rfqChannel(rfq) === "sourcing";
  const productParts = rfqProductParts(rfq);
  const versions = await store.listRfqQuoteVersions([match.id]);
  const quote = lastPublishedQuote(versions, match);
  const terms = quoteTermsText(quote?.quote_terms, copy);
  // Hỏi đáp với nhà cung cấp đi qua Tin nhắn (một kênh duy nhất).
  // RFQ chung theo chính sách mở: người mua tự thao tác trên báo giá, không qua bàn Vexim.
  const open = isOpenPolicyRfq(rfq);
  const openActions = open ? openBuyerActions(rfq, match) : [];
  const openShared = open && contactSharedWith(rfq.specs, match.supplier_id);
  const openState = !open ? null : match.status === "selected" ? copy.open.selected
    : match.slot_release_reason === "rejected" ? copy.open.rejected
    : rfq.status === "won" ? copy.open.closedOther
    : ["lost", "spam"].includes(rfq.status) ? copy.open.closed : null;
  // RFQ chung: tệp nhà cung cấp gửi kèm báo giá (hoặc trong Tin nhắn) hiện ngay dưới báo giá.
  const files = open && quote && buyer?.email ? await supplierFilesForOpenRfq(store, { buyerEmail: buyer.email, supplierId: match.supplier_id, rfqId: rfq.id })
    .catch((err) => { console.error("[buyer] quote files unavailable", err); return []; }) : [];
  const doneText = open && (done === "shared" || done === "selected" || done === "rejected") ? copy.open.done[done] : null;
  const chatHref = !sourcing && supplier && await supplierChatAvailable(store, supplier.id) ? buyerRfqChatHref(supplier.id, rfq.code) : null;
  const markRead = buyerRfqReadAction.bind(null, rfq.id, match.id);
  const supplierName = supplier?.display_name ?? supplier?.trade_name ?? supplier?.name ?? (locale === "vi" ? "Nhà cung cấp" : "Supplier");
  const requestUrl = `/buyer/account/requests/${encodeURIComponent(rfq.id)}`;
  const date = (value: string) => new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-GB", {
    dateStyle: "medium", timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(value));
  const priceText = (offer: RfqQuoteVersion, price: number) => `${new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-GB", { maximumFractionDigits: 4 }).format(price)} ${offer.quote_currency} / ${offer.quote_unit}`;
  const amount = (offer: RfqQuoteVersion) => priceText(offer, offer.quote_price);
  const older = versions.filter((v) => v.match_id === match.id && v.id !== quote?.id).sort((a, b) => b.version - a.version);
  return <div lang={locale} className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-10">
    <Breadcrumbs items={[{ label: sourcing ? (locale === "vi" ? "RFQ chung" : "Open RFQs") : (locale === "vi" ? "Yêu cầu trực tiếp" : "Direct enquiries"), href: sourcing ? "/buyer/account?tab=vexim" : "/buyer/account?tab=requests" },
      { label: rfq.code, href: requestUrl }, { label: supplierName }]} />
    <Link href={requestUrl} className="mt-5 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-700 hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{copy.backToRequest}</Link>
    <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-wide text-ink-500">{sourcing ? (locale === "vi" ? "Báo giá RFQ chung · Nhà cung cấp" : "Open RFQ quote · Supplier") : copy.buyerIntro} · {rfq.code}</p>
        <h1 className="mt-1 break-words text-2xl font-bold tracking-tight text-ink-900 sm:text-3xl">{supplierName}</h1>
        {supplier?.province && <p className="mt-1 text-sm text-ink-600">{supplier.province}</p>}
      </div>
      <span className={`rounded-full px-3 py-1.5 text-[12px] font-bold ${quote ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
        {quote ? `${copy.published} · ${copy.version} ${quote.version}` : copy.noQuote}
      </span>
    </div>
    <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_290px]">
      <div className="min-w-0 space-y-5">
        <section aria-label={copy.offersTitle} className="overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-sm">
          <div className="border-b border-ink-100 px-5 py-4 sm:px-6"><h2 className="text-[15px] font-bold text-ink-900">{copy.offersTitle}</h2></div>
          {quote ? <div className="px-5 py-5 sm:px-6">
            {match.status === "quoted" && <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">{copy.pendingRevision}</p>}
            <p className="text-[12px] font-semibold text-ink-500">{copy.version} {quote.version} · {date(quote.published_at)}</p>
            <p className="mt-1 break-words text-[27px] font-extrabold leading-tight tracking-tight text-brand-900 sm:text-[32px]">{amount(quote)}</p>
            {terms.priceOptions.length > 0 && <div data-testid="price-options" className="mt-3">
              <p className="text-[12px] font-semibold text-ink-500">{copy.priceOptions}</p>
              <ul className="mt-1 space-y-1 text-[13.5px]">{terms.priceOptions.map((o, i) => <li key={i} className="flex flex-wrap gap-x-2">
                <span className="break-words text-ink-700">{o.label}</span><span className="font-bold text-brand-900">{priceText(quote, o.price)}</span></li>)}</ul>
            </div>}
            <dl className="mt-5 grid gap-3 border-t border-ink-100 pt-4 text-[13px] sm:grid-cols-3">
              <div><dt className="text-ink-500">{copy.shipping}</dt><dd className="mt-1 break-words font-semibold text-ink-900">{quote.quote_incoterm || "—"}{terms.deliveryPlace ? ` · ${terms.deliveryPlace}` : ""}</dd></div>
              <div><dt className="text-ink-500">{copy.delivery}</dt><dd className="mt-1 font-semibold text-ink-900">{quote.quote_lead_time_days ? `${quote.quote_lead_time_days} ${copy.days}` : "—"}</dd></div>
              <div><dt className="text-ink-500">{copy.validUntil}</dt><dd className="mt-1 font-semibold text-ink-900">{quote.quote_valid_until ? date(quote.quote_valid_until) : "—"}</dd></div>
              {terms.quantity && <div><dt className="text-ink-500">{copy.quantityOffered}</dt><dd className="mt-1 break-words font-semibold text-ink-900">{terms.quantity}</dd></div>}
              {terms.spec && <div className="sm:col-span-2"><dt className="text-ink-500">{copy.specMatch}</dt><dd className="mt-1 break-words font-semibold text-ink-900">{terms.spec}</dd>
                {terms.specNote && <dd className="mt-1 whitespace-pre-wrap break-words text-ink-700">{terms.specNote}</dd>}</div>}
            </dl>
            {quote.buyer_note && <div className="mt-5 rounded-xl border border-brand-100 bg-brand-50/60 p-4"><h3 className="text-[13px] font-bold text-brand-900">{copy.terms}</h3><p className="mt-1 whitespace-pre-wrap break-words text-[13.5px] leading-6 text-ink-800">{quote.buyer_note}</p></div>}
            {files.length > 0 && <div data-testid="quote-files" className="mt-5 rounded-xl border border-ink-200 p-4">
              <h3 className="text-[13px] font-bold text-ink-900">{copy.filesTitle}</h3>
              <ul className="mt-2 space-y-1.5">{files.map((f) => <li key={f.id} className="flex min-w-0 items-center gap-2 text-[13px]">
                <FileText className="h-4 w-4 shrink-0 text-ink-500" aria-hidden="true" />
                {f.url ? <a href={f.url} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate font-semibold text-brand-700 hover:underline">{f.name}</a>
                  : <span className="min-w-0 truncate text-ink-500 line-through">{f.name}</span>}
                <span className="shrink-0 text-[12px] text-ink-500">{formatChatFileSize(f.size, locale)}</span>
              </li>)}</ul>
              <p className="mt-2 text-[12px] text-ink-500">{copy.filesHint}</p>
            </div>}
            <RfqReadTracker at={quote.published_at} markRead={markRead} />
            {!!older.length && <details className="group mt-5 rounded-xl border border-ink-200 px-4 py-3">
              <summary className="cursor-pointer text-[13px] font-semibold text-brand-700">{copy.pastVersions} ({older.length})</summary>
              <ol className="mt-3 space-y-3 border-t border-ink-100 pt-3">{older.map((old) => <li key={old.id} className="rounded-lg bg-ink-50 p-3 text-[13px]">
                <p className="font-semibold text-ink-900">{copy.version} {old.version} · {amount(old)}</p>
                <p className="mt-1 text-ink-600">{date(old.published_at)} · {old.quote_incoterm || "—"} · {old.quote_lead_time_days ? `${old.quote_lead_time_days} ${copy.days}` : "—"}</p>
                {old.buyer_note && <p className="mt-1 whitespace-pre-wrap break-words text-ink-700">{old.buyer_note}</p>}
              </li>)}</ol>
            </details>}
            <p className="mt-4 flex items-start gap-2 text-[12px] leading-5 text-ink-500"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{copy.quoteProtected}</p>
          </div> : <div className="px-5 py-6 sm:px-6"><p className="text-sm text-ink-700">{copy.noQuote}</p><p className="mt-2 text-[13px] leading-6 text-ink-600">{copy.pendingDirect}</p></div>}
        </section>
        {open && <OpenQuoteActions rfqId={rfq.id} matchId={match.id} actions={openActions} shared={openShared} state={openState}
          done={doneText} error={error ? copy.open.error : null} copy={copy.open} />}
        {chatHref && <section aria-labelledby="supplier-chat-title" data-testid="buyer-rfq-chat" className="flex flex-col gap-4 rounded-2xl border border-ink-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><MessageCircle className="h-5 w-5" aria-hidden="true" /></span>
            <div className="min-w-0">
              <h2 id="supplier-chat-title" className="text-[15px] font-bold text-ink-900">{copy.chat.buyerTitle}</h2>
              <p className="mt-1 text-[13px] leading-5 text-ink-600">{copy.chat.buyerBody}</p>
            </div>
          </div>
          {supplier && <RfqSupplierChatButton supplierId={supplier.id} supplierName={supplierName} href={chatHref} locale={locale}
            draft={copy.chat.buyerDraft.replace("{code}", rfq.code)} className="btn btn-primary min-h-11 w-full shrink-0 justify-center sm:w-auto">
            <MessageCircle className="h-4 w-4" aria-hidden="true" />{copy.chat.buyerAction}</RfqSupplierChatButton>}
        </section>}
      </div>
      <aside className="space-y-4 lg:sticky lg:top-24">
        <section className="rounded-2xl border border-ink-200 bg-white p-5 shadow-sm">
          <h2 className="text-[13px] font-bold uppercase tracking-wide text-ink-600">{copy.requestDetails}</h2>
          <p className="mt-3 break-words text-[14px] font-semibold leading-6 text-ink-900">{productParts.product}</p>
          {productParts.requirements && <p className="mt-1 whitespace-pre-line break-words text-[13px] leading-5 text-ink-600">{productParts.requirements}</p>}
          <dl className="mt-4 space-y-3 border-t border-ink-100 pt-4 text-[13px]">
            {rfq.quantity && rfq.unit && <div><dt className="text-ink-500">{copy.quantity}</dt><dd className="font-semibold text-ink-900">{rfq.quantity} {rfq.unit}</dd></div>}
            {rfq.destination_country && <div><dt className="text-ink-500">{copy.destination}</dt><dd className="font-semibold text-ink-900">{rfq.destination_country}</dd></div>}
          </dl>
          <Link href={requestUrl} className="mt-5 inline-flex min-h-10 items-center gap-1 text-[13px] font-bold text-brand-700 hover:underline">{copy.backToRequest}<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
        </section>
        {!sourcing && <p className="flex items-start gap-2 rounded-xl bg-ink-50 p-4 text-[12px] leading-5 text-ink-600"><Clock3 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{copy.emailFallback}</p>}
      </aside>
    </div>
  </div>;
}

type OpenCopy = RfqPortalCopy["open"];

/** Khung thao tác của người mua trên một báo giá RFQ chung; mọi nút là form gửi lên máy chủ. */
function OpenQuoteActions({ rfqId, matchId, actions, shared, state, done, error, copy }: {
  rfqId: string; matchId: string; actions: ReturnType<typeof openBuyerActions>; shared: boolean;
  state: string | null; done: string | null; error: string | null; copy: OpenCopy;
}) {
  const hidden = <><input type="hidden" name="rfq_id" value={rfqId} /><input type="hidden" name="match_id" value={matchId} /></>;
  return <section aria-labelledby="open-actions-title" data-testid="buyer-open-actions" className="rounded-2xl border border-ink-200 bg-white p-5 shadow-sm sm:p-6">
    {done && <p role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] font-semibold text-emerald-900">{done}</p>}
    {error && <p role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] font-semibold text-rose-800">{error}</p>}
    <div className="flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><MessageCircle className="h-5 w-5" aria-hidden="true" /></span>
      <div className="min-w-0">
        <h2 id="open-actions-title" className="text-[15px] font-bold text-ink-900">{copy.title}</h2>
        <p className="mt-1 text-[13px] leading-5 text-ink-600">{state ?? (shared ? copy.shared : copy.body)}</p>
      </div>
    </div>
    {actions.length > 0 && <div className="mt-4 flex flex-col gap-3 border-t border-ink-100 pt-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {actions.includes("message") && <form action={buyerOpenRfqAction}>{hidden}<input type="hidden" name="op" value="message" />
          <button type="submit" className="btn btn-primary min-h-11 w-full justify-center sm:w-auto"><MessageCircle className="h-4 w-4" aria-hidden="true" />{copy.message}</button></form>}
        {actions.includes("share") && <form action={buyerOpenRfqAction}>{hidden}<input type="hidden" name="op" value="share" />
          <button type="submit" className="btn btn-secondary min-h-11 w-full justify-center sm:w-auto"><ShieldCheck className="h-4 w-4" aria-hidden="true" />{copy.share}</button></form>}
      </div>
      {actions.includes("share") && <p className="text-[12px] leading-5 text-ink-500">{copy.shareHint}</p>}
      {actions.includes("select") && <details className="rounded-xl border border-brand-200 bg-brand-50/50 px-4 py-3">
        <summary className="cursor-pointer text-[13.5px] font-bold text-brand-800">{copy.select}</summary>
        <p className="mt-2 text-[13px] leading-5 text-ink-700">{copy.selectConfirm}</p>
        <form action={buyerOpenRfqAction} className="mt-3">{hidden}<input type="hidden" name="op" value="select" />
          <button type="submit" className="btn btn-primary min-h-11 w-full justify-center sm:w-auto">{copy.selectSubmit}</button></form>
      </details>}
      {actions.includes("reject") && <form action={buyerOpenRfqAction} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">{hidden}<input type="hidden" name="op" value="reject" />
        <button type="submit" className="min-h-10 self-start text-[13px] font-semibold text-ink-600 underline-offset-2 hover:text-ink-900 hover:underline">{copy.reject}</button>
        <span className="text-[12px] leading-5 text-ink-500">{copy.rejectHint}</span></form>}
      {actions.includes("message") && <p className="text-[12px] leading-5 text-ink-500">{copy.chatPrivacy}</p>}
    </div>}
  </section>;
}
