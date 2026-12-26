import { canonicalCountryName } from "@/lib/countries";
import type { DataStore } from "@/lib/db/types";
import type { Buyer, Rfq } from "@/lib/types";
import { generateAccessToken, generateRfqCode, isLikelyWebmail, rfqDayKey } from "@/lib/rfq";
import { isShippingMethod } from "@/lib/rfq/shipping";
import { isPaymentTerm } from "@/lib/rfq/payment-terms";
import { BUYER_BUSINESS_TYPES, buyerContactConsentSpec } from "@/lib/rfq/buyer-contact";
import { boardDisplaySpec, cleanVolumeNote, parseBoardDisplay } from "@/lib/rfq/board-display";

/**
 * RFQ do nhân viên Vexim nhập thay người mua (người mua liên hệ qua email, điện thoại, hội chợ...).
 *
 * RFQ chung, cùng bảng yêu cầu và cùng `source_page` với RFQ người mua tự gửi. Tin từ sàn khác, hoặc
 * chưa có đồng ý chia sẻ liên hệ, mang dấu `buyer_confirm_required_at`: bài hiện như RFQ thường
 * nhưng nhà cung cấp chưa mở được (awaitingBuyerConfirm trong lib/rfq/buyer-contact.ts).
 * Vexim chỉ nhập và duyệt đăng; mọi thao tác phía người mua do người mua tự làm trong tài khoản.
 * Nguồn nhập chỉ nằm trong `specs.staff_intake` và nhật ký; trường này không có trong phép chiếu
 * dữ liệu gửi nhà cung cấp, bảng yêu cầu mua hàng hay trang công khai.
 */
import { STAFF_INTAKE_CHANNELS, STAFF_RFQ_INCOTERMS, STAFF_RFQ_UNITS, type StaffIntakeChannel, isCompanyWebsite, parseSourceUrl, quantityConflict, sourceUrlKey } from "@/lib/rfq/staff-intake";
export { STAFF_INTAKE_CHANNELS, STAFF_INTAKE_LABELS, STAFF_RFQ_INCOTERMS, STAFF_RFQ_UNITS, type StaffIntakeChannel } from "@/lib/rfq/staff-intake";

export type StaffIntake = { channel: StaffIntakeChannel; note: string | null; by_id: string; by_email: string; at: string;
  /** Tin từ sàn khác: link và ngày đăng của tin gốc. */
  source_url?: string | null; source_posted_on?: string | null };

export type StaffRfqInput = {
  company: string; contact_name: string; email: string; phone: string; country: string;
  product_name: string; product_text: string; category_slug: string; grade: string; packaging: string; certifications: string;
  quantity: string; unit: string; frequency: string; destination_country: string; destination_port: string;
  incoterm: string; shipment_month: string; shipping_method: string; payment_terms: string;
  target_price: string; target_price_currency: string; target_price_unit: string;
  notes: string; channel: string; intake_note: string; send_ack: boolean;
  /** Bảng yêu cầu: "named" chỉ khi người mua đồng ý hiện tên công ty (tuỳ chọn, mặc định ẩn danh). */
  source_url?: string; source_posted_on?: string;
  /** Người mua đã trực tiếp đồng ý với Vexim cho nhà cung cấp thấy liên hệ. Không áp dụng cho tin từ sàn khác. */
  contact_agreed?: boolean;
  /** Một giá trị trong BUYER_BUSINESS_TYPES; trống khi chưa rõ. */
  business_type?: string;
  website?: string; board_display?: string; buyer_volume_note?: string;
};

export type StaffRfqResult = { ok: true; rfq: Rfq; buyer: Buyer } | { ok: false; error: string };

const clip = (value: string, max: number) => value.trim().slice(0, max);
const orNull = (value: string, max: number) => clip(value, max) || null;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Yêu cầu quá ngắn thì nhà cung cấp không báo giá được; cùng mức với form công khai. */
export const STAFF_RFQ_MIN_DETAILS = 20;

/** Tin từ sàn khác, hoặc chưa có đồng ý chia sẻ liên hệ: người mua phải tự xác nhận trước khi nhà cung cấp mở. */
export function staffRfqNeedsBuyerConfirm(input: Pick<StaffRfqInput, "channel" | "contact_agreed">): boolean {
  return input.channel === "b2b_site" || input.contact_agreed !== true;
}

/** Kiểm tra dữ liệu nhân viên nhập; trả lỗi tiếng Việt hiển thị ngay trên form. */
export function validateStaffRfq(input: StaffRfqInput): string | null {
  if (!(STAFF_INTAKE_CHANNELS as readonly string[]).includes(input.channel)) return "Chọn kênh Vexim nhận yêu cầu.";
  if (input.channel === "b2b_site") {
    if (!parseSourceUrl(input.source_url ?? "")) return "Dán link tin gốc trên sàn khác (bắt đầu bằng https://).";
    const posted = (input.source_posted_on ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(posted) || !Number.isFinite(Date.parse(posted))) return "Chọn ngày đăng của tin gốc.";
    if (Date.parse(posted) > Date.now() + 86_400_000) return "Ngày đăng của tin gốc không thể ở tương lai.";
  } else if (input.intake_note.trim().length < 3) return "Ghi rõ nguồn, ví dụ ngày nhận email hoặc tên hội chợ.";
  if (!EMAIL.test(input.email.trim())) return "Nhập email hợp lệ của người mua. Người mua dùng email này để xem báo giá trong tài khoản.";
  if (input.product_name.trim().length < 2) return "Nhập tên sản phẩm.";
  if (input.product_text.trim().length < STAFF_RFQ_MIN_DETAILS) return `Dán yêu cầu của người mua, ít nhất ${STAFF_RFQ_MIN_DETAILS} ký tự.`;
  if (input.product_text.length > 4000 || input.notes.length > 4000) return "Nội dung quá dài (tối đa 4.000 ký tự).";
  const qty = Number(input.quantity);
  if (!(qty > 0) || !Number.isFinite(qty)) return "Nhập số lượng lớn hơn 0.";
  if (!(STAFF_RFQ_UNITS as readonly string[]).includes(input.unit)) return "Chọn đơn vị số lượng.";
  const conflict = quantityConflict(`${input.product_name}\n${input.product_text}`, qty, input.unit);
  if (conflict) return `Người mua viết "${conflict}" nhưng bạn nhập ${input.quantity} ${input.unit}. Kiểm tra lại đơn vị.`;
  if (!input.destination_country.trim()) return "Chọn quốc gia nhập khẩu.";
  if (!canonicalCountryName(input.destination_country)) return "Chọn quốc gia nhập khẩu trong danh sách (tên tiếng Anh).";
  if (input.country.trim() && !canonicalCountryName(input.country)) return "Chọn quốc gia người mua trong danh sách (tên tiếng Anh).";
  if (input.website?.trim() && !isCompanyWebsite(input.website)) return "Website chưa đúng. Nhập dạng company.com hoặc để trống.";
  if (input.incoterm && !(STAFF_RFQ_INCOTERMS as readonly string[]).includes(input.incoterm)) return "Incoterm không hợp lệ.";
  if (input.target_price && !(Number(input.target_price) > 0)) return "Giá mục tiêu phải lớn hơn 0.";
  return null;
}

export async function createStaffRfq(store: DataStore, input: StaffRfqInput, actor: { id: string; email: string; ownerName: string | null }): Promise<StaffRfqResult> {
  const error = validateStaffRfq(input);
  if (error) return { ok: false, error };
  const email = input.email.trim().toLowerCase();
  const domain = email.split("@")[1] ?? null;
  const productName = clip(input.product_name.replace(/\s+/g, " "), 150);
  const details = clip(input.product_text, 4000 - productName.length - 1);
  // Tên sản phẩm thành dòng đầu, lời người mua giữ nguyên bên dưới (như form công khai).
  const productText = details.toLowerCase().startsWith(productName.toLowerCase()) ? details : `${productName}\n${details}`;
  const source = input.channel === "b2b_site" ? parseSourceUrl(input.source_url ?? "") : null;
  if (source) {
    const key = sourceUrlKey(source.url);
    const same = (await store.listRfqs()).find((r) => {
      const old = ((r.specs ?? {}) as { staff_intake?: { source_url?: unknown } }).staff_intake?.source_url;
      return typeof old === "string" && sourceUrlKey(old) === key;
    });
    if (same) return { ok: false, error: `Tin này đã được nhập ở ${same.code}.` };
  }
  const needsConfirm = staffRfqNeedsBuyerConfirm(input);
  // Không có tên công ty: ghi tên miền email, như RFQ người mua tự gửi.
  const company = clip(input.company, 200);
  const now = new Date().toISOString();
  const category = input.category_slug ? await store.getCategoryBySlug(input.category_slug).catch(() => null) : null;
  const quantity = Number(input.quantity);
  const targetPrice = input.target_price ? Number(input.target_price) : null;
  const currency = targetPrice ? (input.target_price_currency === "EUR" ? "EUR" : "USD") : null;

  const contactFields = {
    contact_name: orNull(input.contact_name, 120), phone: orNull(input.phone, 40), country: canonicalCountryName(input.country),
    website: orNull(input.website ?? "", 200),
    business_type: BUYER_BUSINESS_TYPES.includes(input.business_type ?? "") ? input.business_type! : null,
  };
  // Người mua đã có trong CRM: chỉ điền ô liên hệ còn trống, không ghi đè dữ liệu nhân viên khác đang chăm sóc.
  let buyer = await store.getBuyerByEmail(email);
  if (!buyer) {
    buyer = await store.createBuyer({
      company: company || (domain && !isLikelyWebmail(email) ? domain : email), ...contactFields, email, email_domain: domain, cc_emails: null,
      linkedin: null, instagram: null,
      product: productName,
      spec: [[input.grade, input.packaging, input.certifications].map((v) => v.trim()).filter(Boolean).join(" · "), details]
        .filter(Boolean).join("\n\n") || null,
      quantity: `${quantity} ${input.unit}`,
      target_price: targetPrice ? `${targetPrice} ${currency}` : null,
      payment_method: null, payment_terms: null, incoterm: orNull(input.incoterm, 10), port: orNull(input.destination_port, 120),
      expected_ship_date: null, deal_value: null, supplier_id: null, hide_buyer_from_supplier: true,
      stage: "lead", owner: actor.ownerName, source: "crm_staff", priority: "normal", next_action: null,
      next_action_date: null, notes: null, is_blocked: false,
    } as Parameters<DataStore["createBuyer"]>[0]);
  } else {
    const known = buyer;
    const missing = Object.fromEntries(Object.entries(contactFields).filter(([key, value]) => value && !known[key as keyof typeof contactFields]));
    if (Object.keys(missing).length) buyer = await store.updateBuyer(known.id, missing);
  }

  const dayKey = rfqDayKey();
  const prefix = `RFQ-${dayKey}-`;
  const today = await store.listRfqs({ codePrefix: prefix });
  const taken = new Set(today.map((r) => r.code));
  let seq = today.reduce((max, r) => {
    const n = Number.parseInt(r.code.slice(prefix.length), 10);
    return r.code.startsWith(prefix) && Number.isFinite(n) && n > max ? n : max;
  }, 0) + 1;
  while (taken.has(generateRfqCode(seq, dayKey))) seq += 1;

  const intake: StaffIntake = {
    channel: input.channel as StaffIntakeChannel, note: orNull(input.intake_note, 1000),
    by_id: actor.id, by_email: actor.email, at: now,
    ...(source ? { source_url: source.url, source_posted_on: input.source_posted_on!.trim() } : {}),
  };
  const rfqInput: Parameters<DataStore["createRfq"]>[0] = {
    code: generateRfqCode(seq, dayKey),
    buyer_id: buyer.id,
    category_id: category?.id ?? null,
    product_text: productText,
    specs: {
      product_ref: null,
      grade: orNull(input.grade, 200), packaging: orNull(input.packaging, 200), certifications: orNull(input.certifications, 300),
      destination_port: orNull(input.destination_port, 120),
      shipment_month: /^\d{4}-\d{2}$/.test(input.shipment_month) ? input.shipment_month : null,
      target_price_unit: targetPrice && (input.target_price_unit === "kg" || input.target_price_unit === "MT") ? input.target_price_unit : null,
      shipping_method: isShippingMethod(input.shipping_method) ? input.shipping_method : null,
      payment_terms: isPaymentTerm(input.payment_terms) ? input.payment_terms : null,
      notes: orNull(input.notes, 4000), // Chỉ Vexim đọc, như ghi chú của RFQ từ form.
      share_target_price: false,
      marketing_opt_in: false,
      ...boardDisplaySpec(parseBoardDisplay(input.board_display), "staff_entry", now),
      ...(cleanVolumeNote(input.buyer_volume_note) ? { buyer_volume_note: cleanVolumeNote(input.buyer_volume_note) } : {}),
      // RFQ chung, như RFQ người mua tự gửi: lên bảng sau khi duyệt, nhà cung cấp giữ chỗ và báo giá thẳng.
      // Người mua tự xem báo giá, chọn và chia sẻ liên hệ trong tài khoản (đăng nhập bằng email này).
      // Bảng yêu cầu dùng ảnh chụp này để xoá tên công ty/người liên hệ khỏi bản nháp.
      ...buyerContactConsentSpec({
        company, email, ...contactFields,
      }, now, "staff_entry", true),
      ...(needsConfirm ? { buyer_confirm_required_at: now, buyer_contact_consent_at: null } : {}),
      staff_intake: intake,
    },
    quantity, unit: input.unit,
    frequency: orNull(input.frequency, 40),
    destination_country: canonicalCountryName(input.destination_country) ?? clip(input.destination_country, 80),
    incoterm: orNull(input.incoterm, 10),
    needed_by: null,
    target_price: targetPrice, target_price_currency: currency,
    wants_samples: false, wants_inspection: false, wants_video_call: false,
    preferred_supplier_ids: [], source_product_id: null,
    // Cùng nguồn với RFQ người mua tự gửi để đi chung luồng RFQ chung; nguồn thật ở specs.staff_intake.
    source_page: "/rfq",
    utm: {}, referrer: null, spam_score: 0, spam_flags: [],
    status: "new", assigned_to: actor.id,
    first_response_at: null, lost_reason: null, closed_reason: null,
    access_token: generateAccessToken(),
  };

  let rfq: Rfq | null = null;
  for (let attempt = 0; !rfq; attempt++) {
    try {
      rfq = await store.createRfq(rfqInput);
    } catch (err) {
      const duplicate = err instanceof Error && /duplicate key|23505/i.test(err.message) && /code/i.test(err.message);
      if (!duplicate || attempt >= 4) throw err;
      seq += 1;
      rfqInput.code = generateRfqCode(seq, dayKey);
    }
  }

  await store.addAuditLog({
    actor_id: actor.id, actor_email: actor.email, entity: "rfq", entity_id: rfq.id, action: "staff_create",
    before: null, after: { code: rfq.code, buyer_id: buyer.id, channel: intake.channel, source_url: intake.source_url ?? null, needs_buyer_confirm: needsConfirm },
  }).catch((err) => console.error("[rfq] staff create audit failed", err));

  return { ok: true, rfq, buyer };
}

/** Nguồn nội bộ của RFQ (chỉ hiển thị trong CRM). */
export function staffIntakeOf(rfq: Pick<Rfq, "specs">): StaffIntake | null {
  const raw = ((rfq.specs ?? {}) as Record<string, unknown>).staff_intake as Partial<StaffIntake> | undefined;
  if (!raw || typeof raw !== "object" || !(STAFF_INTAKE_CHANNELS as readonly string[]).includes(String(raw.channel))) return null;
  return {
    channel: raw.channel as StaffIntakeChannel, note: typeof raw.note === "string" ? raw.note : null,
    by_id: String(raw.by_id ?? ""), by_email: String(raw.by_email ?? ""), at: String(raw.at ?? ""),
    source_url: typeof raw.source_url === "string" ? parseSourceUrl(raw.source_url)?.url ?? null : null,
    source_posted_on: typeof raw.source_posted_on === "string" ? raw.source_posted_on : null,
  };
}
