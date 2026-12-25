import type { Certificate, ChatConversation, Supplier, SupplierNoticeRead, SupplierProduct, SupplierRfqInvitation, SupplierSubmission, SupplierVerificationRequest, Verification } from "@/lib/types";
import { withoutDirectContacts } from "@/lib/public/product-selection";
import { publicProductTitle } from "@/lib/public/display-name";
import type { Locale } from "@/lib/i18n/config";
import { fill } from "@/lib/i18n/format";
import { isSupplierPlan, SUPPLIER_PLAN_LABELS, SUPPLIER_PLAN_RULES, type SupplierPlanCatalog } from "@/lib/supplier-plans";
import { noticesMessages } from "@/lib/i18n/portal/notices";
import { formatCertificateDate } from "@/lib/certificate-supplier-copy";
import { supplierRejectionMessage } from "@/lib/certificate-rejection";
import { rfqsMessages } from "@/lib/i18n/portal/rfqs";
import { isOpenPolicyRfq, rfqBuyerContact, type RfqBuyerContact } from "@/lib/rfq/buyer-contact";
import { holdsSlot } from "@/lib/rfq/slots";
import { rfqChannel } from "@/lib/rfq/channel";
import { shippingMethodLabel, targetPriceText } from "@/lib/rfq/shipping";
import { BUSINESS_VI, FREQUENCY_VI } from "@/lib/rfq/buyer-labels";
import { paymentTermLabel } from "@/lib/rfq/payment-terms";

/** Tiền tệ có trong form báo giá (khớp QUOTE_CURRENCIES ở lib/supplier-portal/quote.ts). */
const QUOTE_DEFAULT_CURRENCIES: readonly string[] = ["USD", "EUR", "VND"];

export interface PortalNotice {
  key: string;
  title: string;
  detail: string;
  at: string;
  read: boolean;
  kind: "rfq" | "verification" | "contact" | "product" | "certificate" | "plan";
  /** Trang đúng để xử lý thông báo này; bấm vào là tới thẳng chỗ cần xem. */
  href: string;
}

export interface PortalInvite {
  matchId: string;
  code: string;
  title: string;
  status: string;
  /** Machine-readable supplier-invitation status for list filters. */
  matchStatus: SupplierRfqInvitation["status"];
  sentAt: string;
  dueAt: string | null;
  quantity: string;
  destination: string;
  quotePrice: string | null;
  repliedAt: string | null;
  /** "Báo ngay qua email" đang bật cho người mua của RFQ này (bật tắt ở đầu khung chat). */
  followingBuyer: boolean;
  productId: string | null;
  /** Current, sanitized catalog details for this supplier's verified source product only. */
  linkedProduct: { spec: string | null; packaging: string | null; moq: string | null } | null;
  /** Buyer-visible request only: sanitized product text and an explicit allowlist of RFQ fields. */
  request: {
    description: string;
    grade: string | null;
    packaging: string | null;
    certifications: string | null;
    frequency: string | null;
    incoterm: string | null;
    delivery: string | null;
    /** Buyer's target price, only when the RFQ allows suppliers to see it. */
    targetPrice: string | null;
    shippingMethod: string | null; paymentTerms: string | null;
    wantsSamples: boolean;
    wantsInspection: boolean;
    wantsVideoCall: boolean;
    /** What the buyer wrote beyond the linked product's name; null when they added nothing. */
    note: string | null;
    /** Ô hệ thống tách từ thư của người mua (không phải người mua tự chọn), để ghi rõ nguồn. */
    fromLetter: string[];
  };
  /** Only the consented, whitelisted snapshot for this actually invited supplier. */
  buyerContact: RfqBuyerContact | null;
  /**
   * Điều nhà cung cấp được biết về người mua mà không lộ danh tính: loại hình người mua tự khai,
   * email đã xác minh (RFQ gửi từ form khi đã đăng nhập bằng mã email), Vexim đã kiểm tra công ty.
   */
  buyerFacts: { businessType: string | null; emailVerified: boolean; companyChecked: boolean };
  /** Quotes can be revised; pending sourcing revisions do not overwrite the published snapshot. */
  canQuote: boolean;
  /** Same channel as the quote action: direct RFQs and open RFQ slots publish straight to the buyer. */
  directToBuyer: boolean;
  /** A direct RFQ without the buyer's contact consent: visible, but it cannot be answered. */
  blocked: boolean;
  /**
   * RFQ chung theo chính sách mở (nhà cung cấp tự giữ chỗ): hạn 48 giờ, chỗ còn hiệu lực không,
   * lý do mất chỗ. Null với RFQ trực tiếp.
   */
  openSlot: { dueAt: string | null; active: boolean; quoteDue: boolean; released: string | null } | null;
  publishedAt: string | null;
  /** Giá trị điền sẵn cho form báo giá (bản nháp hiện tại hoặc yêu cầu). */
  quoteDefaults: QuoteDefaults;
}

export type QuoteDefaults = {
  price: string; currency: string; unit: string; incoterm: string; leadTimeDays: string; validUntil: string; buyerNote?: string;
  deliveryPlace?: string; quantityMode?: string; quantityValue?: string; specMatch?: string; specNote?: string;
  /** Lượng đặt tối thiểu (chữ tự do, ví dụ "1 x 20ft" hoặc "5 MT"). */
  moq?: string;
  /** Mức giá khác đã gửi; giá để dạng chữ như ô nhập. */
  priceOptions?: Array<{ label: string; price: string }>;
  /** Hôm nay theo giờ Việt Nam (YYYY-MM-DD), để nút 7/15/30 ngày tính ngày hiệu lực. */
  today?: string;
};

/** Ngày theo giờ Việt Nam, cộng thêm `days` ngày. */
export function vnDatePlus(now: Date, days: number): string {
  const vn = new Date(now.getTime() + 7 * 3600_000);
  return new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate() + days)).toISOString().slice(0, 10);
}

/** Incoterm nhóm C và D giao tại cảng hoặc nơi đến của người mua: điền sẵn cảng người mua đã nêu. */
const DESTINATION_INCOTERMS = ["CFR", "CIF", "CPT", "CIP", "DAP", "DDP"];

const responded = (m: SupplierRfqInvitation) => !!m.supplier_replied_at || m.quote_price != null || m.status === "declined";

/**
 * Nhãn trạng thái lời mời theo ngôn ngữ. Mặc định tiếng Việt để API và CRM giữ nguyên
 * hành vi; trang RFQ truyền locale đọc từ cookie.
 */
function statusLabel(status: string, language: Locale): string {
  const map = rfqsMessages[language].status as Record<string, string>;
  return map[status] ?? rfqsMessages[language].status.processing;
}

type NoticeInput = {
  supplierId: string;
  supplier?: Supplier;
  invites: SupplierRfqInvitation[];
  products: SupplierProduct[];
  certificates?: Certificate[];
  reviews: Verification[];
  requests: SupplierVerificationRequest[];
  /** Hồ sơ bằng chứng NCC tự gửi qua cổng L2/L3 (nếu bảng supplier_submissions đã có). */
  submissions?: SupplierSubmission[];
  reads: SupplierNoticeRead[];
  now?: Date;
  /** Ngôn ngữ của câu thông báo; mặc định tiếng Việt để API cũ không đổi. */
  language?: Locale;
  /** Bảng gói từ CRM, để câu thông báo nói đúng giới hạn hiện hành. */
  planCatalog?: SupplierPlanCatalog | null;
  /** Cuộc chat RFQ nhà cung cấp đã bật "Nhận tin từ người mua này" (xem followed-chats.ts). */
  followedChats?: ChatConversation[];
};

/** RFQ thực sự đã chuyển cho NCC này: bỏ bản nháp, bản đề xuất và bản của NCC khác. */
function relevantInvites(supplierId: string, invites: SupplierRfqInvitation[]) {
  return invites.filter((m) => m.supplier_id === supplierId && !!m.sent_to_supplier_at && m.status !== "proposed" && !!m.rfq &&
    m.rfq.source_page !== "/rfq?intent=question");
}

function safeRequestText(value: unknown, language: Locale, max: number): string | null {
  if (typeof value !== "string") return null;
  // Buyer requirements and catalog fields are free text. Strip unsolicited email/phone/URLs;
  // only the separately consented buyerContact block may disclose direct contacts.
  return withoutDirectContacts(value.trim())
    .replaceAll("[contact via Vexim]", rfqsMessages[language].request.redacted)
    .slice(0, max).trim() || null;
}

/** A product-page RFQ stores "<product name>. <what the buyer typed>". The product is
 * already shown on its own card, so keep only the buyer's own words. */
function buyerNote(description: string, productTitle: string): string | null {
  const name = productTitle.trim();
  if (!name || !description.toLowerCase().startsWith(name.toLowerCase())) return description;
  return description.slice(name.length).replace(/^[\s.:·–-]+/, "").trim() || null;
}

/** Only consented contact and whitelisted, sanitized RFQ requirements; no CRM row or desk notes. */
function projectInvites(relevant: SupplierRfqInvitation[], products: SupplierProduct[], supplierId: string, language: Locale, now = new Date()): PortalInvite[] {
  const fallback = rfqsMessages[language].fallback;
  const productMap = new Map(products.filter((p) => p.supplier_id === supplierId).map((p) => [p.id, p]));
  return relevant.map((m) => {
    const rfq = m.rfq!;
    const text = (value: unknown, max = 200) => safeRequestText(value, language, max);
    const product = rfq.source_product_id ? productMap.get(rfq.source_product_id) : null;
    // The name on the buyer-facing product card is not necessarily the supplier's raw name.
    const title = product ? text(publicProductTitle(product)) || fallback.title : fallback.title;
    const month = text(rfq.shipment_month, 7);
    const deliveryMonth = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)
      ? `${month.slice(5, 7)}/${month.slice(0, 4)}` : null;
    // Buyers often type the port city in both fields; show it once.
    const destination = [text(rfq.destination_country), text(rfq.destination_port)]
      .filter((part, index, all): part is string => !!part && all.findIndex((other) => other?.toLowerCase() === part.toLowerCase()) === index)
      .join(" · ");
    const direct = rfqChannel({ source_page: rfq.source_page, source_product_id: rfq.source_product_id,
      preferred_supplier_ids: rfq.preferred_supplier_ids ?? [], specs: {} }) === "direct";
    const openPolicy = !direct && isOpenPolicyRfq({ specs: rfq as Record<string, unknown> });
    // RFQ chung: liên hệ chỉ có khi chính người mua đã chia sẻ với đúng nhà cung cấp này.
    const directContact = direct || openPolicy ? rfqBuyerContact({ specs: rfq as Record<string, unknown>,
      source_product_id: rfq.source_product_id, preferred_supplier_ids: rfq.preferred_supplier_ids }, supplierId) : null;
    const authorized = direct ? !!directContact : openPolicy;
    const open = !["won", "lost", "spam"].includes(rfq.status ?? "");
    const slotActive = openPolicy && !!m.slot_claimed_at && holdsSlot(m, now);
    const openSlot = openPolicy ? {
      dueAt: m.slot_claimed_at ? m.response_due_at ?? null : null,
      active: slotActive,
      quoteDue: slotActive && m.status === "sent_to_supplier",
      released: m.slot_released_at ? m.slot_release_reason ?? "expired" : !slotActive && m.status === "sent_to_supplier" ? "expired" : null,
    } : null;
    const copyStatus = rfqsMessages[language].status;
    const blocked = direct && !authorized && open && ["sent_to_supplier", "no_response"].includes(m.status);
    const description = text(rfq.product_text, 4_000) || fallback.title;
    const shareTarget = rfq.share_target_price === true || rfq.share_target_price === "true";
    return {
      matchId: m.id, code: rfq.code, title, matchStatus: m.status,
      // Quoted is a saved draft until an immutable version is published; direct and open quotes auto-publish.
      status: blocked ? copyStatus.blocked
        : openSlot?.released === "expired" ? copyStatus.slotExpired
        : openSlot?.quoteDue ? copyStatus.slotHeld
        : m.status === "quoted" && m.quote_price != null
        ? copyStatus.directPending
        : statusLabel(m.status, language),
      sentAt: m.sent_to_supplier_at!,
      dueAt: m.response_due_at ?? null,
      quantity: rfq.quantity && rfq.unit ? `${rfq.quantity} ${text(rfq.unit, 30) || ""}`.trim() : fallback.quantity,
      destination: destination || fallback.destination,
      repliedAt: m.supplier_replied_at ?? null,
      followingBuyer: !!m.supplier_follows_buyer_at,
      quotePrice: m.quote_price != null ? `${m.quote_price} ${m.quote_currency || ""}/${text(m.quote_unit || rfq.unit, 20) || ""}` : null,
      productId: product?.id ?? null,
      linkedProduct: product ? {
        spec: text(product.spec_i18n?.[language] || product.spec, 260) ||
          text(product.description_i18n?.[language] || product.description, 260),
        packaging: text(product.packaging_i18n?.[language] || product.packaging, 160),
        moq: text(product.moq, 80),
      } : null,
      request: {
        description, note: product ? buyerNote(description, title) : description,
        grade: text(rfq.grade), packaging: text(rfq.packaging, 500),
        certifications: text(rfq.certifications, 500),
        frequency: language === "vi" ? FREQUENCY_VI[text(rfq.frequency, 100) ?? ""] ?? text(rfq.frequency, 100) : text(rfq.frequency, 100),
        incoterm: text(rfq.incoterm, 30), delivery: deliveryMonth || text(rfq.needed_by, 100),
        targetPrice: shareTarget
          ? targetPriceText(rfq.target_price, rfq.target_price_currency, rfq.target_price_unit) : null,
        shippingMethod: shippingMethodLabel(rfq.shipping_method, language === "vi" ? "vi" : "en"),
        paymentTerms: paymentTermLabel(rfq.payment_terms, language === "vi" ? "vi" : "en"),
        wantsSamples: rfq.wants_samples === true, wantsInspection: rfq.wants_inspection === true,
        wantsVideoCall: rfq.wants_video_call === true,
        fromLetter: Array.isArray(rfq.ai_filled) ? rfq.ai_filled.filter((key): key is string => typeof key === "string").slice(0, 30) : [],
      },
      buyerContact: directContact,
      buyerFacts: (() => {
        const contact = rfq.buyer_contact && typeof rfq.buyer_contact === "object" ? rfq.buyer_contact as Record<string, unknown> : {};
        const type = text(contact.business_type, 60);
        return {
          businessType: type ? (language === "vi" ? BUSINESS_VI[type] ?? type : type) : null,
          emailVerified: rfq.buyer_contact_consent_source === "rfq_form",
          companyChecked: typeof rfq.buyer_company_checked_at === "string" && Number.isFinite(Date.parse(rfq.buyer_company_checked_at)),
        };
      })(),
      // Nhà cung cấp còn cần phản hồi (liên hệ hoặc chat với người mua); không còn form báo giá.
      canQuote: authorized && ["sent_to_supplier", "no_response", "quoted", "presented_to_buyer"].includes(m.status) && open &&
        (!openPolicy || slotActive),
      blocked,
      openSlot,
      publishedAt: m.sent_to_buyer_at ?? null,
      // Chính sách mở: báo giá đến thẳng người mua dù liên hệ chưa được chia sẻ.
      directToBuyer: (direct && !!directContact) || slotActive,
      quoteDefaults: {
        price: m.quote_price != null ? String(m.quote_price) : "",
        // Chưa báo giá: lấy theo giá mục tiêu người mua chia sẻ để hai bên báo cùng tiền tệ, cùng đơn vị.
        currency: m.quote_currency || (shareTarget && QUOTE_DEFAULT_CURRENCIES.includes(String(rfq.target_price_currency))
          ? String(rfq.target_price_currency) : "USD"),
        unit: text(m.quote_unit || (shareTarget && typeof rfq.target_price_unit === "string" && rfq.target_price_unit) || rfq.unit, 20) || "",
        incoterm: (m.quote_incoterm || rfq.incoterm || "FOB").toUpperCase(),
        leadTimeDays: m.quote_lead_time_days != null ? String(m.quote_lead_time_days) : "",
        // Chưa báo giá: hiệu lực mặc định 30 ngày, nhà cung cấp đổi được.
        validUntil: m.quote_valid_until ? m.quote_valid_until.slice(0, 10) : vnDatePlus(now, 30),
        today: vnDatePlus(now, 0),
        buyerNote: m.quote_buyer_note ?? "",
        ...(() => {
          const terms = m.quote_terms ?? {};
          const incoterm = (m.quote_incoterm || rfq.incoterm || "FOB").toUpperCase();
          const port = text(rfq.destination_port, 120);
          return {
            deliveryPlace: terms.delivery_place ?? (DESTINATION_INCOTERMS.includes(incoterm) && port ? port : ""),
            quantityMode: terms.quantity?.mode ?? "",
            quantityValue: terms.quantity?.value ?? "",
            specMatch: terms.spec_match?.level ?? "",
            specNote: terms.spec_match?.note ?? "",
            moq: terms.moq ?? "",
            priceOptions: (terms.price_options ?? []).map((o) => ({ label: o.label, price: String(o.price) })),
          };
        })(),
      },
    };
  }).sort((a, b) => b.sentAt.localeCompare(a.sentAt));
}

/**
 * Việc cần làm = RFQ đã chuyển mà NCC chưa trả lời. Tách khỏi trang tổng quan để
 * trang RFQ là nơi duy nhất xử lý việc này.
 */
export function buildSupplierTasks(invites: PortalInvite[], relevant: SupplierRfqInvitation[]) {
  return invites.filter((m) => m.canQuote && !m.repliedAt && relevant.some((r) => r.id === m.matchId && ["sent_to_supplier", "no_response"].includes(r.status)));
}

/** Bốn chỉ số báo cáo lời mời báo giá trong khoảng ngày đã chọn. */
export function buildSupplierReport(input: { supplierId: string; invites: SupplierRfqInvitation[]; products: SupplierProduct[]; days: 7 | 30 | 90; now?: Date; language?: Locale }) {
  const now = input.now ?? new Date();
  const fallbackRow = rfqsMessages[input.language ?? "vi"].fallback.productRow;
  const relevant = relevantInvites(input.supplierId, input.invites);
  const productMap = new Map(input.products.filter((p) => p.supplier_id === input.supplierId).map((p) => [p.id, p]));
  const cutoff = now.getTime() - input.days * 86400_000;
  const period = relevant.filter((m) => Date.parse(m.sent_to_supplier_at!) >= cutoff && Date.parse(m.sent_to_supplier_at!) <= now.getTime());
  const group = new Map<string, { id: string; name: string; sent: number; quoted: number }>();
  for (const m of period) {
    const product = m.rfq!.source_product_id ? productMap.get(m.rfq!.source_product_id) : null;
    const key = product?.id ?? "other";
    const row = group.get(key) ?? { id: key, name: product ? withoutDirectContacts(publicProductTitle(product)).slice(0, 200) || fallbackRow : fallbackRow, sent: 0, quoted: 0 };
    row.sent += 1;
    if (m.quote_price != null) row.quoted += 1;
    group.set(key, row);
  }
  return {
    sent: period.length,
    responded: period.filter(responded).length,
    quoted: period.filter((m) => m.quote_price != null).length,
    selected: period.filter((m) => m.status === "selected").length,
    byProduct: [...group.values()].sort((a, b) => b.sent - a.sent || a.name.localeCompare(b.name)),
  };
}

export type SupplierRfqBoard = ReturnType<typeof buildSupplierRfqBoard>;

/** Toàn bộ dữ liệu cho trang RFQ: danh sách, việc cần trả lời và báo cáo. */
export function buildSupplierRfqBoard(input: { supplierId: string; invites: SupplierRfqInvitation[]; products: SupplierProduct[]; days: 7 | 30 | 90; now?: Date; language?: Locale }) {
  const language = input.language ?? "vi";
  const relevant = relevantInvites(input.supplierId, input.invites);
  const invites = projectInvites(relevant, input.products, input.supplierId, language);
  return {
    invites,
    tasks: buildSupplierTasks(invites, relevant),
    report: buildSupplierReport({ ...input, language }),
  };
}

/**
 * Thông báo là một chức năng riêng: chỉ trang Thông báo và chuông ở thanh trên dùng
 * danh sách này. Mọi thông báo đều là sự kiện đã có thật trong dữ liệu, không phải
 * lời nhắc tự sinh.
 */
/** Thông báo đổi gói bắt đầu từ bản phát hành này (20/11/2026, giờ Việt Nam). */
const PLAN_NOTICES_SINCE = Date.parse("2026-11-19T17:00:00Z");

/** Ngày hết hạn gói (YYYY-MM-DD) theo giờ Việt Nam; CRM lưu 23:59:59 +07:00 của ngày đó. */
function planExpiryDay(iso: string): string {
  return new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 10);
}

export function buildSupplierNotices(input: NoticeInput): PortalNotice[] {
  const { supplierId, products, reviews, requests, reads } = input;
  const now = input.now ?? new Date();
  const t = noticesMessages[input.language ?? "vi"];
  const relevant = relevantInvites(supplierId, input.invites);
  const readKeys = new Set(reads.filter((r) => r.supplier_id === supplierId).map((r) => r.notice_key));
  const notices: PortalNotice[] = [];
  const add = (key: string, title: string, detail: string, at: string, kind: PortalNotice["kind"], href: string) => {
    if (at && !Number.isNaN(Date.parse(at))) notices.push({ key, title, detail, at, kind, href, read: readKeys.has(key) });
  };
  // Mỗi thông báo trỏ đúng nơi phải mở, không phải một trang chung.
  const levelHref = (level: number) => level === 1 ? "/supplier/portal/documents"
    : level === 2 ? "/supplier/portal/verification/factory" : "/supplier/portal/verification/export";
  const levelLabel = (level: number) => level === 1 ? t.levels.documents : level === 2 ? t.levels.factory : t.levels.delivery;
  const CERT_HREF = "/supplier/portal/documents?view=certificates#chung-nhan";
  if (input.supplier?.id === supplierId && input.supplier.onboarding_status === "approved") {
    add(`onboarding-approved:${supplierId}`, t.onboardingApproved.title, t.onboardingApproved.detail, input.supplier.updated_at, "verification", "/supplier/portal");
  }
  // Vexim đổi gói trong CRM: mỗi lần đổi (mốc plan_updated_at) là một thông báo riêng.
  // Lần đổi trước ngày có thông báo này không được báo lại: đó là các lần thử nội bộ đã
  // trả về Basic, báo bây giờ sẽ là một thông báo "về Basic" khó hiểu.
  const planChangedAt = input.supplier?.id === supplierId ? input.supplier.plan_updated_at : null;
  if (planChangedAt && Date.parse(planChangedAt) >= PLAN_NOTICES_SINCE && isSupplierPlan(input.supplier!.plan)) {
    const plan = input.supplier!.plan;
    const max = (input.planCatalog?.[plan].maxProducts !== undefined ? input.planCatalog[plan].maxProducts : SUPPLIER_PLAN_RULES[plan].maxProducts);
    const limit = max === null ? t.plan.limitNone : fill(t.plan.limitUpTo, { max });
    const expires = input.supplier!.plan_expires_at;
    const until = plan !== "basic" && expires && !Number.isNaN(Date.parse(expires))
      ? fill(t.plan.paidUntil, { date: formatCertificateDate(planExpiryDay(expires), input.language ?? "vi") }) : "";
    add(`plan:${plan}-${Date.parse(planChangedAt)}`,
      plan === "basic" ? t.plan.basicTitle : fill(t.plan.paidTitle, { plan: SUPPLIER_PLAN_LABELS[plan] }),
      plan === "basic" ? fill(t.plan.basicDetail, { limit }) : `${fill(t.plan.paidDetail, { limit })}${until}`,
      planChangedAt, "plan", plan === "basic" ? "/supplier/portal/products" : "/supplier/portal/storefront");
  }
  for (const m of relevant) {
    add(`rfq:${m.id}`, fill(t.rfqSent.title, { code: m.rfq!.code }), t.rfqSent.detail, m.sent_to_supplier_at!, "rfq", "/supplier/portal/rfqs");
    if (m.status === "selected") add(`selected:${m.id}`, fill(t.rfqSelected.title, { code: m.rfq!.code }), t.rfqSelected.detail, m.updated_at, "rfq", "/supplier/portal/rfqs");
  }
  // "Báo ngay qua email": mỗi tin mới của người mua là một thông báo; mở cuộc chat là đã đọc.
  const followedRfqs = new Map(relevant.filter((m) => !!m.supplier_follows_buyer_at).map((m) => [m.rfq_id, m.rfq!.code]));
  for (const c of input.followedChats ?? []) {
    const code = c.rfq_id ? followedRfqs.get(c.rfq_id) : undefined;
    if (!code || c.supplier_id !== supplierId || c.last_sender !== "buyer" || !c.last_message_at) continue;
    const stamp = Date.parse(c.last_message_at);
    if (!Number.isFinite(stamp)) continue;
    const key = `chat:${c.id}-${stamp}`;
    const before = notices.length;
    add(key, fill(t.chatFollow.title, { code }), c.last_message_preview || t.chatFollow.detail, c.last_message_at, "rfq",
      `/supplier/portal/messages?c=${encodeURIComponent(c.id)}`);
    if (notices.length > before && c.supplier_last_read_at && c.supplier_last_read_at >= c.last_message_at) notices[notices.length - 1].read = true;
  }
  for (const v of reviews.filter((v) => v.supplier_id === supplierId)) {
    const label = levelLabel(v.target_level);
    if (v.status === "returned") add(`returned:${v.id}`, fill(t.reviewReturned.title, { label }), t.reviewReturned.detail, v.updated_at, "verification", levelHref(v.target_level));
    if (v.status === "approved") add(`approved:${v.id}`, fill(t.reviewApproved.title, { label }), t.reviewApproved.detail, v.approved_at || v.updated_at, "verification", levelHref(v.target_level));
  }
  // Only show the current staff decision. Draft saves, uploads and pending review are not decisions.
  for (const p of products.filter((p) => p.supplier_id === supplierId)) {
    if (p.supplier_review_status === "approved") {
      const live = p.supplier_originated === true && p.ready_for_buyer === true;
      add(`product-approved:${p.id}`, fill(live ? t.product.live : t.product.pending, { name: p.name }),
        live ? t.product.liveDetail : t.product.pendingDetail,
        p.updated_at, "product", `/supplier/portal/products/${p.id}`);
    }
    if (p.supplier_review_status === "changes_requested") add(`product-changes:${p.id}`, fill(t.product.changes, { name: p.name }), p.supplier_review_note || t.product.changesFallback, p.updated_at, "product", `/supplier/portal/products/${p.id}`);
  }
  const todayMs = Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  for (const c of (input.certificates ?? []).filter((c) => c.supplier_id === supplierId)) {
    if (c.review_status === "approved") {
      if (c.publicly_visible) add(`cert-published:${c.id}`, fill(t.certificate.published, { name: c.name }), t.certificate.publishedDetail, c.updated_at, "certificate", CERT_HREF);
      else add(`cert-approved:${c.id}`, fill(t.certificate.approved, { name: c.name }), t.certificate.approvedDetail, c.checked_at || c.updated_at, "certificate", CERT_HREF);
    }
    // review_note là ghi chú nội bộ/tự sinh cho người duyệt (xem certificate-supplier-copy.ts):
    // không đưa nguyên văn lên chuông, chỉ nói việc cần làm.
    if (c.review_status === "changes_requested") add(`cert-changes:${c.id}`, fill(t.certificate.changes, { name: c.name }), t.certificate.changesFallback, c.updated_at, "certificate", CERT_HREF);
    if (c.review_status === "rejected") add(`cert-rejected:${c.id}`, fill(t.certificate.rejected, { name: c.name }),
      c.rejection_reason ? supplierRejectionMessage(c.rejection_reason, input.language ?? "vi") : t.certificate.rejectedFallback,
      c.updated_at, "certificate", `/supplier/portal/documents?view=certificates&replace=${encodeURIComponent(c.id)}#chung-nhan`);
    // Bản cũ đã có bản gia hạn thay thế thì không nhắc hạn nữa.
    if (c.review_status !== "rejected" && !c.superseded_by_certificate_id && c.valid_until && /^\d{4}-\d{2}-\d{2}$/.test(c.valid_until)) {
      const endMs = Date.parse(`${c.valid_until}T00:00:00Z`);
      const daysLeft = Math.floor((endMs - todayMs) / 86_400_000);
      const date = formatCertificateDate(c.valid_until, input.language ?? "vi");
      if (daysLeft >= 0 && daysLeft <= 60) {
        add(
          `cert-expiring:${c.id}`,
          fill(t.certificate.expiring, { days: daysLeft, name: c.name }),
          fill(t.certificate.expiringDetail, { date }),
          c.updated_at || now.toISOString(),
          "certificate",
          CERT_HREF,
        );
      } else if (daysLeft < 0) {
        // Giấy đã quá hạn: báo một lần, mốc thời gian là ngày hết hạn (giấy tải lên khi đã hết hạn thì là lúc tải).
        const expiredAt = new Date(endMs + 86_400_000).toISOString();
        add(
          `cert-expired:${c.id}`,
          fill(t.certificate.expired, { name: c.name }),
          fill(t.certificate.expiredDetail, { date }),
          c.created_at && c.created_at > expiredAt ? c.created_at : expiredAt,
          "certificate",
          CERT_HREF,
        );
      }
    }
  }
  for (const s of (input.submissions ?? []).filter((row) => row.supplier_id === supplierId)) {
    const label = s.target_level === 2 ? t.submissions.factory : t.submissions.export;
    if (s.status === "pending_review") add(`submission-queued:${s.id}`, fill(t.submission.queued, { label }), t.submission.queuedDetail, s.submitted_at || s.updated_at, "verification", levelHref(s.target_level));
    if (s.status === "returned") add(`submission-returned:${s.id}`, fill(t.submission.returned, { label }), s.review_note || t.submission.returnedFallback, s.reviewed_at || s.updated_at, "verification", levelHref(s.target_level));
    if (s.status === "accepted") add(`submission-accepted:${s.id}`, fill(t.submission.accepted, { label }), t.submission.acceptedDetail, s.reviewed_at || s.updated_at, "verification", levelHref(s.target_level));
  }
  for (const r of requests.filter((r) => r.supplier_id === supplierId && r.status === "contacted" && r.contacted_at)) {
    add(`contacted:${r.target_level}`, fill(t.contacted.title, { label: levelLabel(r.target_level) }), t.contacted.detail, r.contacted_at!, "contact", levelHref(r.target_level));
  }
  return notices.sort((a, b) => b.at.localeCompare(a.at));
}

/** Dữ liệu cho trang Thông báo: danh sách và số chưa đọc. */
export function buildSupplierNoticeFeed(input: NoticeInput & { language?: Locale }) {
  const notices = buildSupplierNotices(input);
  return { notices, unreadCount: notices.filter((n) => !n.read).length };
}

/** Ảnh chụp tổng hợp, giữ nguyên cho các nơi cần cả ba phần cùng lúc. */
export function buildSupplierDashboard(input: NoticeInput & { days: 7 | 30 | 90; language?: Locale }) {
  const language = input.language ?? "vi";
  const relevant = relevantInvites(input.supplierId, input.invites);
  const invites = projectInvites(relevant, input.products, input.supplierId, language);
  const notices = buildSupplierNotices(input);
  return {
    invites,
    notices,
    unreadCount: notices.filter((n) => !n.read).length,
    tasks: buildSupplierTasks(invites, relevant),
    report: buildSupplierReport({ ...input, language }),
  };
}
