import { supplierPublicName } from "@/lib/public/supplier-name";
import { BuyerEnquiryDetail, type BuyerPreQuoteSupplier, type BuyerQuote } from "@/components/buyer-enquiry-detail";
import { requireOwnedBuyerEnquiry } from "@/lib/buyer/enquiry-access";
import { getStore } from "@/lib/db";
import { getLocale } from "@/lib/i18n/server";
import { canBuyerOpenRfqMatch, canSupplierChatAboutRfq, buyerDirectOutcome, buyerMatchHasNewQuote, lastPublishedQuote } from "@/lib/rfq/portal-core";
import { buyerRfqChatHref } from "@/lib/rfq/chat-link";
import { supplierChatAvailable } from "@/lib/chat/service";
import { rfqChannel } from "@/lib/rfq/channel";
import { buyerConfirmAction, buyerContactAction } from "./actions";
import { BuyerConfirmPrompt } from "@/components/buyer-confirm-prompt";
import { parseSourceUrl } from "@/lib/rfq/staff-intake";
import { ManagedEnquiryDetail } from "@/components/managed-enquiry-detail";
import { BuyerContactPrompt } from "@/components/buyer-contact-prompt";
import { BuyerBoardDisplay } from "@/components/buyer-board-display";
import { maskedBuyerContact, rfqBoardEligible } from "@/lib/rfq/board";
import { IntroPrompt } from "@/components/buyer-introductions";
import { getBuyerSession } from "@/lib/auth/buyer-session";
import { canPromptIntroductions } from "@/lib/buyer/introductions";
import { topCategoryOf } from "@/lib/buyer/introductions-server";
import { introCategoryName } from "@/lib/i18n/buyer-introductions";
import { awaitingBuyerConfirm, isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { openRfqSummary } from "@/lib/rfq/open-rules";
import { paymentTermLabel } from "@/lib/rfq/payment-terms";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  return { title: (await getLocale()) === "vi" ? "Yêu cầu của tôi | Vexim Trade" : "My enquiry | Vexim Trade", robots: { index: false, follow: false } };
}

export default async function BuyerEnquiryPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ board?: string; sent?: string; contact?: string; confirm?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const { rfq, buyer } = await requireOwnedBuyerEnquiry({ id, next: `/buyer/account/requests/${encodeURIComponent(id)}` });
  // Buyer sees only published snapshots. A pending sourcing quote or revision may
  // already exist on rfq_matches; never derive the public price from that draft.
  const store = getStore();
  const locale = await getLocale();
  const sourcing = rfqChannel(rfq) === "sourcing";
  const managed = rfqChannel(rfq) === "managed";
  // RFQ chung theo chính sách mở: không có bàn Vexim; người mua thao tác trên từng báo giá.
  const openRfq = isOpenPolicyRfq(rfq);
  let open: { quoted: number; total: number } | null = null;
  let quotesUnavailable = false;
  let quotes: BuyerQuote[] = [];
  // Nhà cung cấp trực tiếp chưa báo giá: người mua hỏi thêm qua Tin nhắn (không còn khung riêng theo RFQ).
  const preQuoteSuppliers: BuyerPreQuoteSupplier[] = [];
  // Direct only: named suppliers who declined, and whether nobody is left to quote.
  const declined: Array<{ id: string; supplier: string }> = [];
  let directOutcome: "declined" | "no_response" | null = null;
  try {
    const matches = await store.listRfqMatches(rfq.id);
    if (openRfq) { const summary = openRfqSummary(matches, new Date()); open = { quoted: summary.held, total: summary.total }; }
    // Only the suppliers on this request, not the whole directory.
    const suppliers = (await Promise.all([...new Set(matches.map((m) => m.supplier_id))].map((sid) => store.getSupplier(sid))))
      .filter((s): s is NonNullable<typeof s> => !!s);
    const versions = await store.listRfqQuoteVersions(matches.filter((m) => !!m.sent_to_buyer_at).map((m) => m.id));
    const supplierMap = new Map(suppliers.map((s) => [s.id, s]));
    const named = new Set(rfq.preferred_supplier_ids ?? []);
    const direct = rfqChannel(rfq) === "direct";
    // Only suppliers the buyer named: a legacy staff-added match is not theirs to see.
    if (direct) directOutcome = buyerDirectOutcome(matches.filter((m) => named.has(m.supplier_id)));
    for (const match of matches) {
      const s = supplierMap.get(match.supplier_id);
      const supplierName = (s && supplierPublicName(s, locale === "vi" ? "vi" : "en")) || (locale === "vi" ? "Nhà cung cấp" : "Supplier");
      if (direct && named.has(match.supplier_id) && match.status === "declined" && !!match.sent_to_supplier_at && !match.sent_to_buyer_at) {
        declined.push({ id: match.id, supplier: supplierName });
        continue;
      }
      if (direct && named.has(match.supplier_id) && !match.sent_to_buyer_at && canSupplierChatAboutRfq(rfq, match)) {
        // Nhà cung cấp chưa có tài khoản cổng hoạt động thì không ai trả lời chat: không hiện nút.
        if (await supplierChatAvailable(store, match.supplier_id)) preQuoteSuppliers.push({ id: match.id, supplierId: match.supplier_id, supplier: supplierName, chatHref: buyerRfqChatHref(match.supplier_id, rfq.code), noReply: match.status === "no_response" });
        continue;
      }
      if (!canBuyerOpenRfqMatch(rfq, match)) continue;
      const details = {
        id: match.id, supplier: supplierName,
        location: s?.province ?? s?.country ?? null,
        href: `/buyer/account/requests/${encodeURIComponent(rfq.id)}/offers/${encodeURIComponent(match.id)}`,
        unread: buyerMatchHasNewQuote(match),
      };
      const offer = lastPublishedQuote(versions, match);
      if (!offer) continue;
      quotes.push({ ...details, newQuote: buyerMatchHasNewQuote(match), version: offer.version, note: offer.buyer_note,
        price: `${offer.quote_price} ${offer.quote_currency} / ${offer.quote_unit}`,
        incoterm: offer.quote_incoterm, leadTimeDays: offer.quote_lead_time_days,
        validUntil: offer.quote_valid_until ? offer.quote_valid_until.slice(0, 10) : null,
        moq: typeof offer.quote_terms?.moq === "string" && offer.quote_terms.moq ? offer.quote_terms.moq : null,
        payment: paymentTermLabel(offer.quote_terms?.payment, locale),
        tag: !openRfq ? null : match.status === "selected" ? "selected" : null });
    }
  } catch (error) {
    console.error("[buyer] quotes unavailable", error);
    quotesUnavailable = true;
  }
  // Người mua chưa nhận giới thiệu: mời nhận nhà cung cấp cùng ngành với yêu cầu (một bấm).
  let introPrompt: React.ReactNode = null;
  if (!managed) try {
    const session = await getBuyerSession();
    const account = session ? await store.getBuyerUserByEmail(session.email) : null;
    const category = account && canPromptIntroductions(account, new Date()) ? await topCategoryOf(rfq.category_id) : null;
    if (category) introPrompt = <IntroPrompt category={{ id: category.id, slug: category.slug, name: introCategoryName(category, locale) }} source="rfq" locale={locale} />;
  } catch (error) { console.error("[buyer-intro] rfq prompt", error); }
  const closed = ["won", "lost", "spam"].includes(rfq.status);
  const sourceUrl = (rfq.specs?.staff_intake as { source_url?: unknown } | undefined)?.source_url;
  const source = typeof sourceUrl === "string" ? parseSourceUrl(sourceUrl) : null;
  const awaiting = openRfq && awaitingBuyerConfirm(rfq);
  const confirmPrompt = (awaiting && !closed) || query?.confirm === "done" || query?.confirm === "removed"
    ? <BuyerConfirmPrompt rfqId={rfq.id} source={source} locale={locale} action={buyerConfirmAction}
      state={awaiting && !closed ? "ask" : !awaiting && !closed ? "done" : "removed"} /> : null;
  const boardDisplay = !awaiting && rfqBoardEligible(rfq) && !["won", "lost", "spam"].includes(rfq.status)
    ? <BuyerBoardDisplay masked={maskedBuyerContact(rfq.specs?.buyer_contact as Record<string, unknown> | undefined)} locale={locale} />
    : null;
  // Thư hỏi hàng chỉ cần email: người mua bổ sung công ty và tên ở đầu trang (không bắt buộc).
  const contact = rfq.specs?.buyer_contact && typeof rfq.specs.buyer_contact === "object" ? rfq.specs.buyer_contact as Record<string, unknown> : {};
  const str = (value: unknown) => (typeof value === "string" ? value : "");
  const contactMissing = !str(contact.company).trim() || !str(contact.contact_name).trim();
  const contactStatus = query?.contact === "saved" ? "saved" : query?.contact === "error" ? "error" : null;
  const contactPrompt = rfq.specs?.buyer_contact_consent_source === "rfq_form" && !["won", "lost", "spam"].includes(rfq.status) &&
    (contactMissing || contactStatus)
    ? <BuyerContactPrompt rfqId={rfq.id} direct={rfqChannel(rfq) === "direct"} managed={managed} status={contactStatus} locale={locale}
      action={buyerContactAction} initial={{ company: str(contact.company), contact_name: str(contact.contact_name), country: str(contact.country),
        phone: str(contact.phone), website: str(contact.website), business_type: str(contact.business_type), frequency: rfq.frequency ?? "" }} />
    : null;
  if (managed) return <ManagedEnquiryDetail rfq={rfq} locale={locale} contactPrompt={contactPrompt} sent={query?.sent === "1"} />;
  return <BuyerEnquiryDetail rfq={rfq} topPrompt={confirmPrompt} contactPrompt={contactPrompt} sent={query?.sent === "1"} boardDisplay={boardDisplay} buyer={buyer} quotes={quotes} preQuoteSuppliers={preQuoteSuppliers}
    declined={declined} directOutcome={directOutcome} introPrompt={introPrompt}
    quotesUnavailable={quotesUnavailable} locale={locale} open={openRfq ? open ?? { quoted: 0, total: openRfqSummary([], new Date()).total } : null} />;
}
