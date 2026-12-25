import { getBuyerSession } from "@/lib/auth/buyer-session";
/**
 * Xử lý submit RFQ form (server action / API). Không phải server action trực tiếp
 * để có thể gọi từ cả Route Handler lẫn Server Action.
 */
import { headers } from "next/headers";

import { getStore } from "@/lib/db";
import { canonicalCountryName } from "@/lib/countries";
import { whatsappLink } from "@/lib/whatsapp";
import { listPublicSuppliers, type PublicSupplierCard } from "@/lib/public/catalog";
import { listPublicCategoryProducts } from "@/lib/public/product-catalog";
import {
  sendRfqAckBuyer,
  sendRfqNewInternal,
} from "@/lib/email/rfq";
import type { Buyer, Rfq } from "@/lib/types";
import {
  emailDomain,
  fingerprint,
  generateAccessToken,
  generateRfqCode,
  hasMxRecord,
  isLikelyWebmail,
  normalizeCompanyWebsite,
  rfqDayKey,
  scoreSpam,
} from ".";
import { releaseTargetedQuoteToPortal } from "./targeted-portal";
import { buyerContactConsentSpec, managedContactConsentSpec } from "./buyer-contact";
import { MANAGED_RFQ_ROUTE } from "./channel";
import { managedSourcingEnabled } from "./managed";
import { canInviteSupplier } from "@/lib/supplier-portal/onboarding";
import { createPreferredSupplierMatches } from "./auto-match";
import { scheduleRfqEnrichment } from "./enrich";
import { consumeFormChallenge, verifyFormChallenge, type ChallengePurpose } from "@/lib/security/challenge";
import { gcRateLimit, rateLimit } from "./rate-limit";
import { afterResponse } from "./background";
import { parseSubmitRfqInput } from "./submit-input";
import { isShippingMethod } from "./shipping";
import { isPaymentTerm } from "./payment-terms";
import { boardDisplaySpec, cleanVolumeNote, parseBoardDisplay } from "./board-display";
import { buyerProductTitle, buyerRequestMessage } from "@/lib/buyer/request-summary";

export interface SubmitRfqInput {
  // Thư hỏi hàng – sản phẩm
  /**
   * Tên sản phẩm người mua gõ (form thư hỏi hàng 12/2026). Server ghép "tên\nyêu cầu" vào
   * product_text; RFQ mở từ trang sản phẩm thì bỏ qua ô này vì tên lấy từ sản phẩm đã xác thực.
   */
  product_name?: string | null;
  product_text: string;
  source_product_id?: string | null;
  category_slug?: string | null;
  grade?: string | null;
  quantity?: number | null;
  unit?: string | null;
  frequency?: string | null;
  incoterm?: string | null;
  destination_country?: string | null;
  /** Cảng đích (tuỳ chọn) — lưu trong specs, không cần cột riêng. */
  destination_port?: string | null;
  needed_by?: string | null;
  /** Tháng giao mong muốn dạng YYYY-MM, thay cho ngày chính xác. */
  shipment_month?: string | null;
  target_price?: number | null;
  target_price_currency?: string | null;
  /** Đơn vị của giá mục tiêu (kg, MT...) để "6.90 USD/kg" không bị hiểu thành giá theo tấn. */
  target_price_unit?: string | null;
  /**
   * NCC có thấy giá mục tiêu hay không. Form RFQ công khai luôn gửi TRUE khi người mua điền giá
   * (chủ dự án quyết định 24/11/2026: giá mục tiêu luôn hiện cho NCC báo giá). Nguồn khác
   * (AI, chuyển từ sourcing) không gửi cờ này thì mặc định FALSE như cũ.
   */
  share_target_price?: boolean;
  /** Mã phương thức vận chuyển (lib/rfq/shipping.ts), lưu trong specs. */
  shipping_method?: string | null;
  payment_terms?: string | null;
  wants_samples?: boolean;
  wants_inspection?: boolean;
  wants_video_call?: boolean;
  preferred_supplier_ids?: string[];
  packaging?: string | null;
  certifications?: string | null;
  message?: string | null;

  // Liên hệ: chỉ email (của phiên) là bắt buộc. Công ty, tên và nước người mua bổ sung sau
  // trên trang yêu cầu (app/(public)/buyer/account/requests/[id]); bỏ trống thì gửi "".
  company: string;
  contact_name: string;
  email: string;
  phone?: string | null;
  country?: string | null;
  website?: string | null;
  business_type?: string | null;
  consent: boolean;
  /** Đồng ý nhận thư giới thiệu nguồn hàng định kỳ (tuỳ chọn, không bắt buộc). */
  marketing_opt_in?: boolean;

  // Metadata
  inquiry_kind?: "quote" | "supplier_question";
  share_contact_consent?: boolean;
  /** Cách hiện trên bảng: ẩn danh (mặc định) hoặc tên công ty, chỉ sau khi Vexim kiểm tra công ty. */
  board_display?: "anonymous" | "named";
  /** "vexim": nhờ Vexim tìm nguồn, không lên bảng (lib/rfq/managed.ts). Bỏ trống là đăng công khai. */
  route?: "public" | "vexim";
  /** Khối lượng tham khảo người mua tự nhập, hiện cho nhà cung cấp trên bảng. */
  buyer_volume_note?: string | null;
  source_page?: string | null;
  referrer?: string | null;
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;

  // Anti-spam
  honeypot?: string | null;
  challenge_token?: string | null;
}

export interface SubmitRfqResult {
  ok: boolean;
  message: string;
  rfqId?: string;
  buyerId?: string;
  status?: string;
  accessToken?: string;
  statusPageUrl?: string;
  spam?: { score: number; flags: string[]; quarantine: boolean; needsReview: boolean };
  rateLimited?: boolean;
}

async function firstHeader(name: string): Promise<string | null> {
  const h = await headers();
  const v = h.get(name);
  return v ?? null;
}

/**
 * Challenge chống bot tự chủ: pass/fail thành tín hiệu mềm cho chấm điểm spam —
 * RFQ thiếu challenge không bị từ chối thẳng mà rơi vào needs_review như trước.
 *
 * Chỉ KIỂM TRA ở đây; token được đánh dấu đã dùng sau khi RFQ lưu xong (consumeFormChallenge
 * bên dưới). Trước đây token bị tiêu ngay cả khi bước sau từ chối (MX, nhà cung cấp hết khả
 * dụng, thiếu đồng ý…): người mua sửa rồi gửi lại thì bị +60 điểm spam — RFQ trực tiếp kẹt ở
 * "please complete the security check", RFQ chung rơi vào needs_review.
 */
function verifyFormChallengeForRfq(purpose: ChallengePurpose, token: string | null | undefined): boolean {
  return verifyFormChallenge({ purpose, token, consume: false }).ok;
}

function rejectWebmail(): boolean {
  return process.env.RFQ_REJECT_WEBMAIL === "true";
}

/**
 * Đếm RFQ thật mà buyer đã gửi trong `windowMs` gần nhất, đọc thẳng từ bản ghi đã lưu
 * (Supabase/local store) thay vì bộ đếm trong bộ nhớ tiến trình.
 *
 * `rateLimit()` (lib/rfq/rate-limit.ts) dùng một `Map` sống trong tiến trình Node — trên
 * Vercel mỗi lambda instance có bộ nhớ RIÊNG, nên dưới tải thật (nhiều instance xử lý song
 * song) giới hạn "5 RFQ/giờ/người" không được đảm bảo: một buyer có thể vô tình (hoặc cố ý)
 * vượt quá nếu các request của họ rơi vào nhiều instance khác nhau. Hàm này là lớp kiểm tra
 * CHÍNH XÁC, đếm trên dữ liệu dùng chung (đúng trên mọi instance), áp dụng theo danh tính
 * buyer đã đăng nhập (session.email) — còn `rateLimit()` theo IP/UA bên dưới vẫn giữ lại làm
 * lớp chặn rẻ, sớm trước khi tốn công tra MX/spam-score cho request rõ ràng là bot/spam.
 */
async function countRecentRfqsForBuyer(buyerId: string, windowMs: number): Promise<number> {
  const rows = await getStore()
    .listRfqs({ buyerId })
    .catch(() => [] as Rfq[]);
  const cutoff = Date.now() - windowMs;
  let count = 0;
  for (const row of rows) {
    // Cả hai store (Supabase + local) đều trả về mới nhất trước — có thể dừng sớm.
    if (new Date(row.created_at).getTime() >= cutoff) count += 1;
    else break;
  }
  return count;
}

export async function submitRfq(raw: SubmitRfqInput): Promise<SubmitRfqResult> {
  try {
    return await submitRfqChecked(raw);
  } catch (error) {
    // Lỗi CSDL/hạ tầng (tra buyer, ghi buyer, sinh mã, ghi RFQ): trả thông báo dễ hiểu thay vì
    // lỗi 500 của Server Action. Token chống bot chưa bị tiêu nên người mua gửi lại được ngay.
    console.error("[rfq] submit failed before the request was saved:", error);
    return { ok: false, message: "We could not save your request right now. Please try again in a minute." };
  }
}

async function submitRfqChecked(input: SubmitRfqInput): Promise<SubmitRfqResult> {
  // The shared service protects both server actions and any route-handler callers.
  // Identity comes from the signed buyer session, never from a typed email or staff cookie.
  const session = await getBuyerSession();
  if (!session) return { ok: false, message: "Please sign in to send your enquiry." };
  // Server Action là endpoint công khai: kiểm kiểu + trần độ dài trước khi đụng tới dữ liệu.
  const parsed = parseSubmitRfqInput(input);
  if (!parsed.ok) {
    return { ok: false, message: "Some details are missing or too long. Please review the form and try again." };
  }
  let raw = parsed.data;
  if (typeof raw.email !== "string" || raw.email.trim().toLowerCase() !== session.email) {
    return { ok: false, message: "Please use your signed-in email address." };
  }
  raw = { ...raw, email: session.email };
  // Câu hỏi cho nhà cung cấp đã chuyển sang chat (Ask supplier trên trang sản phẩm);
  // form RFQ không còn gửi câu hỏi qua email.
  if (raw.inquiry_kind === "supplier_question") {
    return { ok: false, message: "Questions to suppliers now use Vexim chat. Open the product page and click Chat with supplier." };
  }
  // Chặn trước khi lưu, không âm thầm chuyển sang công khai: người mua đã chọn không đăng bảng.
  const managed = raw.route === MANAGED_RFQ_ROUTE;
  if (managed && !managedSourcingEnabled()) {
    return { ok: false, message: "Vexim cannot take this request right now. Please post it publicly instead." };
  }
  if (managed && (raw.preferred_supplier_ids?.length || raw.source_product_id)) {
    return { ok: false, message: "This request goes to the supplier you chose. To ask Vexim to find suppliers, send a new request." };
  }
  // Vexim nhắn người mua qua WhatsApp nên số phải dùng được, không chỉ dựa vào form.
  if (managed && !whatsappLink(raw.phone, raw.country, "")) {
    return { ok: false, message: "Enter your phone or WhatsApp number with the country code, for example +49 151 23456789." };
  }
  // Phần người mua tự viết (có thể rỗng khi họ vào từ trang sản phẩm).
  const extraText = typeof raw.product_text === "string" ? raw.product_text.trim() : "";
  const productName = typeof raw.product_name === "string" ? raw.product_name.replace(/\s+/g, " ").trim().slice(0, 150) : "";
  // 1) Rate limit per IP/UA — lớp chặn rẻ, sớm (xem ghi chú trên countRecentRfqsForBuyer
  //    về lý do không đủ CHÍNH XÁC một mình trên nhiều lambda instance).
  gcRateLimit();
  const ip = (await firstHeader("x-forwarded-for"))?.split(",")[0]?.trim() ?? null;
  const ua = await firstHeader("user-agent");
  const fp = fingerprint(ip, ua);
  const rl = rateLimit(`rfq:${fp}`, { windowMs: 60 * 60 * 1000, max: 5 }); // 5 RFQ/giờ/người
  if (!rl.ok) {
    return {
      ok: false,
      message: "Too many requests. Please try again in an hour.",
      rateLimited: true,
    };
  }
  // 1b) Giới hạn THẬT theo buyer đã đăng nhập, đếm trên dữ liệu dùng chung — đúng trên mọi
  //     lambda instance, không phụ thuộc IP/UA (NAT/VPN/đổi trình duyệt không né được).
  // Tra cứu đích danh MỘT lần, dùng cho cả giới hạn tần suất lẫn bước upsert buyer (6). Không
  // nuốt lỗi: tra cứu hỏng mà vẫn đi tiếp sẽ sinh hồ sơ trùng — lỗi được submitRfq() bắt lại.
  const knownBuyer: Buyer | null = await getStore().getBuyerByEmail(session.email);
  if (knownBuyer) {
    const recentCount = await countRecentRfqsForBuyer(knownBuyer.id, 60 * 60 * 1000);
    if (recentCount >= 5) {
      return {
        ok: false,
        message: "Too many requests. Please try again in an hour.",
        rateLimited: true,
      };
    }
  }

  // 2) Challenge chống bot (tự chủ, không còn Cloudflare)
  const challengeOk = verifyFormChallengeForRfq("rfq", raw.challenge_token);


  // 4) Từ chối webmail nếu cờ bật
  if (rejectWebmail() && isLikelyWebmail(raw.email)) {
    return {
      ok: false,
      message: "Please use a company email address (not Gmail, Yahoo or Outlook).",
    };
  }

  // 5) Kiểm tra MX (best-effort)
  const domain = emailDomain(raw.email);
  if (domain) {
    const mx = await hasMxRecord(domain);
    if (!mx.ok) {
      return {
        ok: false,
        message: "This email domain cannot receive mail. Please check your email address.",
      };
    }
  }

  if (!raw.consent || raw.share_contact_consent !== true) {
    return { ok: false, message: "Please confirm how your contact details may be used for this request." };
  }
  // Tên sản phẩm có thể do server dựng từ source_product_id đã xác thực; không lấy từ chuỗi client gửi.
  // Trần độ dài khớp bộ đếm trên form; chặn payload lớn chèn thẳng qua server action.
  if (extraText.length > 4_000 || (raw.message?.length ?? 0) > 4_000) {
    return { ok: false, message: "The description is too long. Please keep it under 4,000 characters." };
  }
  // Thư hỏi hàng chỉ đòi email đã xác minh; công ty và tên người mua bổ sung sau khi gửi.
  if (!raw.email.trim()) {
    return { ok: false, message: "Please enter your email." };
  }
  raw = { ...raw, company: (raw.company ?? "").trim(), contact_name: (raw.contact_name ?? "").trim() };
  // Nước theo danh sách chung (lib/countries.ts): lưu tên chuẩn để thẻ trên bảng có cờ và tên ngắn.
  const destinationCountry = canonicalCountryName(raw.destination_country);
  const buyerCountry = canonicalCountryName(raw.country);
  if (raw.destination_country?.trim() && !destinationCountry) {
    return { ok: false, message: "Please choose the destination country from the list." };
  }
  if (raw.country?.trim() && !buyerCountry) {
    return { ok: false, message: "Please choose your company's country from the list." };
  }
  raw = { ...raw, destination_country: destinationCountry, country: buyerCountry };

  // 5b) Xác thực sản phẩm nguồn TRƯỚC khi kiểm nội dung: RFQ mở từ trang sản phẩm không
  //     bắt người mua gõ lại tên sản phẩm. Định danh lấy theo product_id (khớp sản phẩm
  //     buyer-ready + đúng nhà cung cấp đã chỉ định + đúng danh mục), không so khớp tên.
  const store = getStore();
  const category = raw.category_slug ? await store.getCategoryBySlug(raw.category_slug).catch(() => null) : null;
  const categoryId = category?.id ?? null;

  // Danh sách nhà cung cấp công khai đọc tối đa một lần cho cả hai bước kiểm tra bên dưới.
  let publicSuppliersOnce: Promise<PublicSupplierCard[]> | null = null;
  const publicSuppliers = () => publicSuppliersOnce ??= listPublicSuppliers().catch(() => []);

  let preferredIds: string[] = [];
  if (raw.preferred_supplier_ids && raw.preferred_supplier_ids.length > 0) {
    const publ = await publicSuppliers();
    const pubIds = new Set(publ.map((s) => s.id));
    preferredIds = [...new Set(raw.preferred_supplier_ids.filter((id) => pubIds.has(id)))];
  }

  const publishedSource = category?.status === "published" && category.is_published && raw.source_product_id
    ? (await listPublicCategoryProducts(category).catch(() => [])).find((p) => p.id === raw.source_product_id) ?? null : null;
  // Resolve a missing supplier from the published product, never from buyer-entered text.
  if (publishedSource && !(raw.preferred_supplier_ids?.length)) {
    if ((await publicSuppliers()).some((supplier) => supplier.id === publishedSource.supplierId)) preferredIds = [publishedSource.supplierId];
  }
  // Never silently turn an invalid/disabled named RFQ into a Vexim sourcing job.
  // Only suppliers with an approved active portal may receive a NEW RFQ.
  if (raw.source_product_id && !publishedSource) {
    return { ok: false, message: "This product can no longer receive quote requests. Please post a buying request instead." };
  }
  if (raw.preferred_supplier_ids?.length && preferredIds.length !== new Set(raw.preferred_supplier_ids).size) {
    return { ok: false, message: "A selected supplier is no longer available. Please review your selection." };
  }
  if (raw.source_product_id && publishedSource && !preferredIds.includes(publishedSource.supplierId)) {
    return { ok: false, message: "The product and selected supplier do not match. Please reopen the product page." };
  }
  if (preferredIds.length > 0) {
    const eligible = await Promise.all(preferredIds.map(async (id) => {
      const supplier = await store.getSupplier(id);
      return !!supplier && canInviteSupplier(supplier, store);
    }));
    if (eligible.some((ok) => !ok)) {
      return { ok: false, message: "One of your selected suppliers cannot receive quote requests right now. Choose another supplier or post a buying request." };
    }
  }
  const direct = preferredIds.length > 0;
  const sourceProduct = publishedSource && preferredIds.includes(publishedSource.supplierId) ? publishedSource : null;
  const sourceProductId = sourceProduct?.id ?? null;
  // product_text = tên sản phẩm đã xác thực, nối thêm phần người mua tự viết (nếu có).
  // Thư hỏi hàng chung: "tên sản phẩm" ở dòng đầu, yêu cầu chi tiết bên dưới.
  const typedName = sourceProduct ? "" : productName;
  const productText = sourceProduct ? (extraText ? `${sourceProduct.name}. ${extraText}` : sourceProduct.name)
    : [typedName, extraText].filter(Boolean).join("\n");

  // 3) Spam score (3 ngưỡng):
  //    - < 40   : new        → ghi nhận ngay, ack buyer, báo desk (SLA 4h/24h áp dụng).
  //    - 40–99  : needs_review → nghi ngờ, ack buyer với dòng "đang xem xét thủ công",
  //                              internal email được gắn cờ spam review, không auto-assign.
  //    - ≥ 100  : spam       → cách ly, KHÔNG gửi ack buyer, chỉ gửi cảnh báo nội bộ.
  const { score: spamScore, flags } = scoreSpam({
    name: raw.contact_name,
    email: raw.email,
    company: raw.company,
    website: raw.website,
    message: raw.message,
    productText: [typedName, extraText].filter(Boolean).join("\n"),
    phone: raw.phone,
    honeypot: raw.honeypot,
    challengeOk,
    contactLater: true,
    // Sản phẩm / nhà cung cấp đã xác thực ở bước 5b: không bắt người mua gõ thêm.
    hasVerifiedContext: Boolean(sourceProduct) || preferredIds.length > 0,
  });
  let rfqStatus: Rfq["status"] = "new";
  let ackBuyer = true;
  if (spamScore >= 100) { rfqStatus = "spam"; ackBuyer = false; }
  else if (spamScore >= 40) { rfqStatus = "needs_review"; ackBuyer = true; }
  // Direct RFQs must never wait for a Vexim employee to review or release them.
  // Reject suspicious submissions before persisting rather than creating an
  // undelivered direct RFQ in the sourcing/staff queue.
  if (direct && rfqStatus !== "new") {
    return { ok: false, message: "We could not send this direct request. Please complete the security check and try again." };
  }
  if (!productText) {
    return { ok: false, message: "Please describe the product you need a quote for." };
  }
  if (productText.length > 4_000) {
    return { ok: false, message: "The description is too long. Please keep it under 4,000 characters." };
  }

  // 6) Upsert buyer theo email
  const web = normalizeCompanyWebsite(raw.website ?? null);

  // Buyer đã tra theo email ở bước 1b bằng truy vấn đích danh. Không quét listBuyers(): danh
  // sách đó bị PostgREST cắt ở 1000 dòng, khách cũ nằm ngoài sẽ bị tạo hồ sơ trùng.
  let buyer: Buyer | null = knownBuyer;

  const buyerInput = {
    // Hồ sơ CRM cần tên công ty (cột NOT NULL): người mua chưa nhập thì tạm dùng tên miền email
    // công ty, hoặc chính email. Bản liên hệ trên RFQ (cho nhà cung cấp) vẫn để trống như người mua gửi.
    company: raw.company.trim() || (domain && !isLikelyWebmail(raw.email) ? domain : raw.email.trim().toLowerCase()),
    contact_name: raw.contact_name.trim(),
    email: raw.email.trim().toLowerCase(),
    email_domain: domain,
    cc_emails: null,
    phone: raw.phone?.trim() ?? null,
    country: raw.country?.trim() ?? null,
    website: web,
    linkedin: null,
    instagram: null,
    // CRM "Mặt hàng" holds only the product; what the buyer typed under a product-page
    // RFQ is its own requirement line, never glued onto the product name. A general RFQ
    // has one free-text box, often a whole letter: "Mặt hàng" keeps a short product title
    // and the letter, verbatim, goes to "Quy cách / yêu cầu". The RFQ keeps the full text.
    product: sourceProduct ? sourceProduct.name : typedName || buyerProductTitle(productText) || productText,
    spec: [
      [raw.grade, raw.packaging, raw.certifications, sourceProduct ? extraText : null].filter(Boolean).join(" · "),
      sourceProduct ? null : typedName ? extraText || null : buyerRequestMessage(productText),
    ].filter(Boolean).join("\n\n") || null,
    quantity: raw.quantity && raw.unit ? `${raw.quantity} ${raw.unit}` : null,
    target_price:
      raw.target_price && raw.target_price_currency
        ? `${raw.target_price} ${raw.target_price_currency}`
        : null,
    payment_method: null,
    payment_terms: null,
    incoterm: raw.incoterm ?? null,
    port: raw.destination_port?.trim() || null,
    expected_ship_date: raw.needed_by ?? null,
    deal_value: null,
    supplier_id: null,
    hide_buyer_from_supplier: true, // Legacy CRM mail flag; per-RFQ disclosure uses the consented snapshot below.
    stage: "lead",
    owner: null,
    source: raw.source_page ?? "rfq_form",
    priority: "normal" as const,
    next_action: null,
    next_action_date: null,
    notes: null, // Buyer-entered RFQ message lives on this RFQ, not in CRM's internal notes.
    business_type: raw.business_type?.trim() ?? null,
    consent_at: new Date().toISOString(),
    consent_policy_version: "v1",
    is_blocked: false,
  };

  if (buyer) {
    // Only fields the buyer provided in THIS request. Never write back a stale
    // supplier_id/stage/owner, CRM notes, CC list or next action: another worker can
    // attach a supplier while this form is submitting. The inquiry form leaves contact
    // fields empty: an empty value never erases what CRM already holds.
    const typed = <T,>(value: T | null | undefined, existing: T | null) => (typeof value === "string" ? value.trim() : value) ? value as T : existing;
    buyer = await store.updateBuyer(buyer.id, {
      company: raw.company ? buyerInput.company : buyer.company || buyerInput.company,
      contact_name: typed(buyerInput.contact_name, buyer.contact_name),
      email: buyerInput.email, email_domain: buyerInput.email_domain,
      phone: typed(buyerInput.phone, buyer.phone), country: typed(buyerInput.country, buyer.country),
      website: typed(buyerInput.website, buyer.website), business_type: typed(buyerInput.business_type, buyer.business_type),
      product: buyerInput.product, spec: buyerInput.spec, quantity: buyerInput.quantity,
      target_price: buyerInput.target_price, incoterm: buyerInput.incoterm,
      port: buyerInput.port, expected_ship_date: buyerInput.expected_ship_date,
      consent_at: buyerInput.consent_at, consent_policy_version: buyerInput.consent_policy_version,
    });
  } else {
    buyer = await store.createBuyer(buyerInput);
  }

  // 8) Sinh code: tiền tố ngày và số thứ tự phải cùng một múi giờ (giờ Hà Nội).
  //    Lấy max(seq) của hôm nay + 1 và vòng lặp tránh mã đã tồn tại để không chèn trùng
  //    khi hai người gửi cùng lúc hoặc khi danh sách bị giới hạn số dòng.
  const dayKey = rfqDayKey();
  const codePrefix = `RFQ-${dayKey}-`;
  // Only today's codes are read: the table is never loaded whole, so the count stays
  // right past the PostgREST row cap. A concurrent duplicate is retried below.
  const todaysRfqs = await store.listRfqs({ codePrefix });
  const takenCodes = new Set(todaysRfqs.map((r) => r.code));
  const maxSeqToday = todaysRfqs.reduce((max, r) => {
    if (!r.code.startsWith(codePrefix)) return max;
    const n = Number.parseInt(r.code.slice(codePrefix.length), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  let seq = maxSeqToday + 1;
  let code = generateRfqCode(seq, dayKey);
  while (takenCodes.has(code)) {
    seq += 1;
    code = generateRfqCode(seq, dayKey);
  }

  const utm = {
    ...(raw.utm_source ? { source: raw.utm_source } : {}),
    ...(raw.utm_medium ? { medium: raw.utm_medium } : {}),
    ...(raw.utm_campaign ? { campaign: raw.utm_campaign } : {}),
  };

  const consentAt = new Date().toISOString();
  const contact = {
    company: raw.company, contact_name: raw.contact_name, email: session.email,
    phone: raw.phone ?? null, country: raw.country ?? null, website: web,
    business_type: raw.business_type ?? null,
  };
  const rfqInput: Parameters<typeof store.createRfq>[0] = {
    code,
    buyer_id: buyer.id,
    category_id: categoryId,
    product_text: productText,
    specs: {
      // Dấu vết sản phẩm đã xác thực (desk đối chiếu khi người mua sửa mô tả).
      product_ref: sourceProduct ? { id: sourceProduct.id, name: sourceProduct.name } : null,
      grade: raw.grade ?? null,
      packaging: raw.packaging ?? null,
      certifications: raw.certifications ?? null,
      destination_port: raw.destination_port?.trim() || null,
      shipment_month: /^\d{4}-\d{2}$/.test(raw.shipment_month ?? "") ? raw.shipment_month : null,
      target_price_unit: raw.target_price_unit?.trim() || null,
      shipping_method: isShippingMethod(raw.shipping_method) ? raw.shipping_method : null,
      payment_terms: isPaymentTerm(raw.payment_terms) ? raw.payment_terms : null,
      notes: raw.message?.trim() || null, // Desk-only RFQ message; never in supplier projections.
      // Mặc định không chia sẻ: chỉ Vexim thấy giá mục tiêu cho tới khi người mua đồng ý.
      share_target_price: raw.share_target_price === true,
      marketing_opt_in: raw.marketing_opt_in === true,
      ...(direct ? { direct_delivery_version: "portal_direct_v2" } : {}),
      // RFQ chung luôn lên bảng sau khi Vexim duyệt; RFQ gửi thẳng nhà cung cấp luôn riêng tư.
      // Nhờ Vexim tìm nguồn: không bao giờ lên bảng.
      ...(managed ? { rfq_route: MANAGED_RFQ_ROUTE } : !direct ? {
        ...boardDisplaySpec(parseBoardDisplay(raw.board_display), "buyer_form"),
        ...(cleanVolumeNote(raw.buyer_volume_note) ? { buyer_volume_note: cleanVolumeNote(raw.buyer_volume_note) } : {}),
      } : {}),
      ...(managed ? managedContactConsentSpec(contact, consentAt) : buyerContactConsentSpec(contact, consentAt, "rfq_form", !direct)),
    },
    quantity: raw.quantity ?? null,
    unit: raw.unit ?? null,
    frequency: raw.frequency ?? null,
    destination_country: raw.destination_country ?? null,
    incoterm: raw.incoterm ?? null,
    needed_by: raw.needed_by ?? null,
    target_price: raw.target_price ?? null,
    target_price_currency: raw.target_price_currency ?? null,
    wants_samples: raw.wants_samples ?? false,
    wants_inspection: raw.wants_inspection ?? false,
    wants_video_call: raw.wants_video_call ?? false,
    preferred_supplier_ids: preferredIds,
    source_product_id: sourceProductId,
    source_page: "/rfq", // User-supplied metadata must not spoof a question/sourcing channel.
    utm,
    referrer: raw.referrer ?? null,
    spam_score: spamScore,
    spam_flags: flags,
    status: rfqStatus,
    assigned_to: null,
    first_response_at: null,
    lost_reason: null,
    closed_reason: null,
    access_token: generateAccessToken(),
  };
  // The code is read-then-written: two buyers submitting together can pick the same one.
  // The unique index rejects the second insert; take the next number instead of failing.
  let rfq: Rfq | null = null;
  for (let attempt = 0; !rfq; attempt++) {
    try {
      rfq = await store.createRfq(rfqInput);
    } catch (error) {
      const duplicateCode = error instanceof Error && /duplicate key|23505/i.test(error.message) && /code/i.test(error.message);
      if (!duplicateCode || attempt >= 4) throw error;
      seq += 1;
      rfqInput.code = generateRfqCode(seq, dayKey);
    }
  }
  // RFQ đã lưu: giờ mới tiêu token chống bot (không dùng lại cho yêu cầu khác).
  consumeFormChallenge(raw.challenge_token);

  // Audit log — ghi nhận mọi RFQ submit vào hệ thống (người gửi là "buyer:email").
  try {
    await store.addAuditLog({
      actor_id: buyer.id,
      actor_email: buyer.email,
      entity: "rfq",
      entity_id: rfq.id,
      action: rfqStatus === "spam" ? "submit_spam" : rfqStatus === "needs_review" ? "submit_flagged" : "submit",
      before: null,
      after: { status: rfqStatus, spam_score: spamScore, spam_flags: flags },
    });
  } catch {
    // audit lỗi không làm hỏng luồng submit
  }

  let portalReleased = 0;
  // Named suppliers receive this directly in their portals. Never assign Vexim
  // as an intermediary or attach a direct request to the CRM supplier relationship.
  if (direct) {
    try {
      await createPreferredSupplierMatches(store, rfq.id, preferredIds);
      // Ghi match + mở portal ngay (đồng bộ); chỉ email thông báo chạy sau response.
      portalReleased = await releaseTargetedQuoteToPortal(store, rfq, { deferNotice: afterResponse });
    } catch (err) {
      console.error("[rfq] saved direct RFQ awaiting automatic portal retry:", err);
    }
  }

  const finalStatus: Rfq["status"] = portalReleased ? "matching" : rfqStatus;

  // Link-only notifications are best-effort; the account/portal is the source of truth.
  // Sent after the response: the buyer does not wait for the email provider.
  const savedRfq = rfq;
  const savedBuyer = buyer;
  if (ackBuyer) await afterResponse("buyer acknowledgement", () => sendRfqAckBuyer({ rfq: { ...savedRfq, status: finalStatus }, buyer: savedBuyer }));
  if (!direct) await afterResponse("internal RFQ notice", () => sendRfqNewInternal({ rfq: savedRfq, buyer: savedBuyer }));

  let message = direct
    ? portalReleased === preferredIds.length ? "Your request is available to the selected supplier(s) in their portals."
      : "Your direct request is saved; portal delivery is pending an automatic retry."
    : managed ? "Your request is with Vexim. We will contact you on WhatsApp."
    : "Your buying request is saved in your account. After Vexim reviews it, suppliers can quote you directly.";
  if (rfqStatus === "needs_review") message = "Your buying request is saved and under review in your account.";
  if (rfqStatus === "spam") message = "Your request has been received and is under review.";

  // 9) AI trích xuất trường còn thiếu — TUỲ CHỌN và KHÔNG CHẶN.
  //    Đặt ở đây, sau khi RFQ + buyer + audit + email đã xong, và chỉ hàng đợi bằng `after()`
  //    để chạy sau khi response đã gửi. Hàm này không await và không throw; AI lỗi, timeout
  //    hay thiếu key đều không thể làm hỏng yêu cầu đã lưu. Xem lib/rfq/enrich.ts.
  if (rfqStatus !== "spam") {
    // Bọc thêm try/catch tại chỗ gọi: `scheduleRfqEnrichment` đã tự nuốt lỗi, nhưng nếu chính
    // module AI có bug ném lỗi đồng bộ thì cũng không được phép làm hỏng yêu cầu đã lưu.
    try {
      scheduleRfqEnrichment({
        rfqId: rfq.id,
        productText: rfq.product_text,
        message: raw.message ?? null,
        categorySlug: category?.slug ?? null,
        // Chưa biết danh mục: model chọn trong các danh mục đang mở (đọc trong tác vụ nền).
        allowedCategories: category?.slug ? [category.slug]
          : async () => (await store.listCategories({ publishedOnly: true })).map((c) => c.slug),
        store,
      });
    } catch (err) {
      console.warn("[rfq] bỏ qua AI enrichment, RFQ đã lưu:", err instanceof Error ? err.message : err);
    }
  }

  return {
    ok: true,
    message,
    rfqId: rfq.id,
    buyerId: buyer.id,
    status: finalStatus,
    accessToken: rfq.access_token,
    // spam RFQ không tiết lộ link theo dõi (không có ack).
    statusPageUrl: rfqStatus === "spam" ? undefined : `/buyer/account/requests/${encodeURIComponent(rfq.id)}`,
    spam: { score: spamScore, flags, quarantine: rfqStatus === "spam", needsReview: rfqStatus === "needs_review" },
  };
}
