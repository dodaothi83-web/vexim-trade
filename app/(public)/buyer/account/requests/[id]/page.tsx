import { BuyerEnquiryDetail, type BuyerOpenedSupplier, type BuyerPreQuoteSupplier } from "@/components/buyer-enquiry-detail";
import { requireOwnedBuyerEnquiry } from "@/lib/buyer/enquiry-access";
import { getStore } from "@/lib/db";
import { getLocale } from "@/lib/i18n/server";
import { canSupplierChatAboutRfq, buyerDirectOutcome } from "@/lib/rfq/portal-core";
import { holdsSlot } from "@/lib/rfq/slots";
import { buyerRfqChatHref } from "@/lib/rfq/chat-link";
import { supplierChatAvailable } from "@/lib/chat/service";
import { rfqChannel } from "@/lib/rfq/channel";
import { buyerContactAction, buyerOpenedChatAction } from "./actions";
import { BuyerContactPrompt } from "@/components/buyer-contact-prompt";
import { BuyerBoardDisplay } from "@/components/buyer-board-display";
import { maskedBuyerContact, rfqBoardEligible } from "@/lib/rfq/board";
import { IntroPrompt } from "@/components/buyer-introductions";
import { getBuyerSession } from "@/lib/auth/buyer-session";
import { canPromptIntroductions } from "@/lib/buyer/introductions";
import { topCategoryOf } from "@/lib/buyer/introductions-server";
import { isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { openRfqSummary } from "@/lib/rfq/open-rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "My enquiry | Vexim Trade", robots: { index: false, follow: false } };

export default async function BuyerEnquiryPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ board?: string; sent?: string; contact?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const { rfq, buyer } = await requireOwnedBuyerEnquiry({ id, next: `/buyer/account/requests/${encodeURIComponent(id)}` });
  // Buyer sees only published snapshots. A pending sourcing quote or revision may
  // already exist on rfq_matches; never derive the public price from that draft.
  const store = getStore();
  const locale = await getLocale();
  const sourcing = rfqChannel(rfq) === "sourcing";
  // RFQ chung theo chính sách mở (17/12/2026): không còn báo giá. Người mua thấy nhà cung cấp đã mở
  // yêu cầu (tối đa 8) và chat với từng nhà cung cấp.
  const openRfq = isOpenPolicyRfq(rfq);
  let open: { opened: number; total: number } | null = null;
  let suppliersUnavailable = false;
  const openedSuppliers: BuyerOpenedSupplier[] = [];
  // RFQ trực tiếp: nhà cung cấp người mua chọn đích danh, hỏi thêm qua Tin nhắn.
  const preQuoteSuppliers: BuyerPreQuoteSupplier[] = [];
  // Direct only: named suppliers who declined, and whether nobody is left to answer.
  const declined: Array<{ id: string; supplier: string }> = [];
  let directOutcome: "declined" | "no_response" | null = null;
  try {
    const matches = await store.listRfqMatches(rfq.id);
    const now = new Date();
    if (openRfq) { const summary = openRfqSummary(matches, now); open = { opened: summary.held, total: summary.total }; }
    // Only the suppliers on this request, not the whole directory.
    const suppliers = (await Promise.all([...new Set(matches.map((m) => m.supplier_id))].map((sid) => store.getSupplier(sid))))
      .filter((s): s is NonNullable<typeof s> => !!s);
    const supplierMap = new Map(suppliers.map((s) => [s.id, s]));
    const named = new Set(rfq.preferred_supplier_ids ?? []);
    const direct = rfqChannel(rfq) === "direct";
    // Only suppliers the buyer named: a legacy staff-added match is not theirs to see.
    if (direct) directOutcome = buyerDirectOutcome(matches.filter((m) => named.has(m.supplier_id)));
    for (const match of matches) {
      const s = supplierMap.get(match.supplier_id);
      const supplierName = s?.display_name ?? s?.trade_name ?? s?.name ?? (locale === "vi" ? "Nhà cung cấp" : "Supplier");
      if (openRfq) {
        if (match.slot_claimed_at && holdsSlot(match, now)) openedSuppliers.push({ id: match.id, supplier: supplierName, location: s?.province ?? s?.country ?? null });
        continue;
      }
      if (direct && named.has(match.supplier_id) && match.status === "declined" && !!match.sent_to_supplier_at) {
        declined.push({ id: match.id, supplier: supplierName });
        continue;
      }
      if (direct && named.has(match.supplier_id) && canSupplierChatAboutRfq(rfq, match)) {
        // Nhà cung cấp chưa có tài khoản cổng hoạt động thì không ai trả lời chat: không hiện nút.
        if (await supplierChatAvailable(store, match.supplier_id)) preQuoteSuppliers.push({ id: match.id, supplierId: match.supplier_id, supplier: supplierName, chatHref: buyerRfqChatHref(match.supplier_id, rfq.code), noReply: match.status === "no_response" });
      }
    }
  } catch (error) {
    console.error("[buyer] suppliers unavailable", error);
    suppliersUnavailable = true;
  }
  // Người mua chưa nhận giới thiệu: mời nhận nhà cung cấp cùng ngành với yêu cầu (một bấm).
  let introPrompt: React.ReactNode = null;
  try {
    const session = await getBuyerSession();
    const account = session ? await store.getBuyerUserByEmail(session.email) : null;
    const category = account && canPromptIntroductions(account, new Date()) ? await topCategoryOf(rfq.category_id) : null;
    if (category) introPrompt = <IntroPrompt category={{ id: category.id, slug: category.slug, name: category.name }} source="rfq" />;
  } catch (error) { console.error("[buyer-intro] rfq prompt", error); }
  const boardDisplay = rfqBoardEligible(rfq) && !["won", "lost", "spam"].includes(rfq.status)
    ? <BuyerBoardDisplay masked={maskedBuyerContact(rfq.specs?.buyer_contact as Record<string, unknown> | undefined)} locale={locale} />
    : null;
  // Thư hỏi hàng chỉ cần email: người mua bổ sung công ty và tên ở đầu trang (không bắt buộc).
  const contact = rfq.specs?.buyer_contact && typeof rfq.specs.buyer_contact === "object" ? rfq.specs.buyer_contact as Record<string, unknown> : {};
  const str = (value: unknown) => (typeof value === "string" ? value : "");
  const contactMissing = !str(contact.company).trim() || !str(contact.contact_name).trim();
  const contactStatus = query?.contact === "saved" ? "saved" : query?.contact === "error" ? "error" : null;
  const contactPrompt = rfq.specs?.buyer_contact_consent_source === "rfq_form" && !["won", "lost", "spam"].includes(rfq.status) &&
    (contactMissing || contactStatus)
    ? <BuyerContactPrompt rfqId={rfq.id} direct={rfqChannel(rfq) === "direct"} sent={query?.sent === "1"} status={contactStatus} locale={locale}
      action={buyerContactAction} initial={{ company: str(contact.company), contact_name: str(contact.contact_name), country: str(contact.country),
        phone: str(contact.phone), website: str(contact.website), business_type: str(contact.business_type) }} />
    : null;
  return <BuyerEnquiryDetail rfq={rfq} contactPrompt={contactPrompt} boardDisplay={boardDisplay} buyer={buyer}
    openedSuppliers={openedSuppliers} openChatAction={buyerOpenedChatAction} preQuoteSuppliers={preQuoteSuppliers}
    declined={declined} directOutcome={directOutcome} introPrompt={introPrompt}
    suppliersUnavailable={suppliersUnavailable} locale={locale} open={openRfq ? open ?? { opened: 0, total: openRfqSummary([], new Date()).total } : null} />;
}
