import { canonicalCountryName } from "@/lib/countries";
import type { DataStore } from "@/lib/db/types";
import type { Buyer, Rfq } from "@/lib/types";
import { generateAccessToken, generateRfqCode, rfqDayKey } from "@/lib/rfq";
import { buyerProductTitle, buyerRequestMessage } from "@/lib/buyer/request-summary";
import { isShippingMethod } from "@/lib/rfq/shipping";
import { buyerContactConsentSpec } from "@/lib/rfq/buyer-contact";
import { boardDisplaySpec, cleanVolumeNote, parseBoardDisplay } from "@/lib/rfq/board-display";

/**
 * RFQ do nhân viên Vexim nhập thay người mua (người mua liên hệ qua email, điện thoại, hội chợ...).
 *
 * Với nhà cung cấp, RFQ này giống hệt RFQ người mua tự gửi ở /rfq: cùng kênh tìm nguồn qua Vexim,
 * cùng `source_page`, liên hệ người mua không bao giờ được chia sẻ (không có ghi nhận đồng ý chia sẻ).
 * Nguồn nhập chỉ nằm trong `specs.staff_intake` và nhật ký; trường này không có trong phép chiếu
 * dữ liệu gửi nhà cung cấp, bảng yêu cầu mua hàng hay trang công khai.
 */
import { STAFF_INTAKE_CHANNELS, STAFF_RFQ_INCOTERMS, STAFF_RFQ_UNITS, type StaffIntakeChannel } from "@/lib/rfq/staff-intake";
export { STAFF_INTAKE_CHANNELS, STAFF_INTAKE_LABELS, STAFF_RFQ_INCOTERMS, STAFF_RFQ_UNITS, type StaffIntakeChannel } from "@/lib/rfq/staff-intake";

export type StaffIntake = { channel: StaffIntakeChannel; note: string | null; by_id: string; by_email: string; at: string };

export type StaffRfqInput = {
  company: string; contact_name: string; email: string; phone: string; country: string;
  product_text: string; category_slug: string; grade: string; packaging: string; certifications: string;
  quantity: string; unit: string; frequency: string; destination_country: string; destination_port: string;
  incoterm: string; shipment_month: string; shipping_method: string;
  target_price: string; target_price_currency: string; target_price_unit: string;
  notes: string; channel: string; intake_note: string; board_opt_in: boolean; send_ack: boolean;
  /** Bảng yêu cầu: "named" chỉ khi người mua đồng ý hiện tên công ty (tuỳ chọn, mặc định ẩn danh). */
  website?: string; board_display?: string; buyer_volume_note?: string;
};

export type StaffRfqResult = { ok: true; rfq: Rfq; buyer: Buyer } | { ok: false; error: string };

const clip = (value: string, max: number) => value.trim().slice(0, max);
const orNull = (value: string, max: number) => clip(value, max) || null;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Kiểm tra dữ liệu nhân viên nhập; trả lỗi tiếng Việt hiển thị ngay trên form. */
export function validateStaffRfq(input: StaffRfqInput): string | null {
  if (!input.company.trim()) return "Nhập tên công ty người mua.";
  if (!EMAIL.test(input.email.trim())) return "Nhập email hợp lệ của người mua. Người mua dùng email này để xem báo giá trong tài khoản.";
  if (input.product_text.trim().length < 3) return "Mô tả sản phẩm người mua cần.";
  if (input.product_text.length > 4000 || input.notes.length > 4000) return "Nội dung quá dài (tối đa 4.000 ký tự).";
  const qty = Number(input.quantity);
  if (!(qty > 0) || !Number.isFinite(qty)) return "Nhập số lượng lớn hơn 0.";
  if (!(STAFF_RFQ_UNITS as readonly string[]).includes(input.unit)) return "Chọn đơn vị số lượng.";
  if (!input.destination_country.trim()) return "Nhập nước nhận hàng.";
  if (!canonicalCountryName(input.destination_country)) return "Chọn nước nhận hàng trong danh sách (tên tiếng Anh).";
  if (input.country.trim() && !canonicalCountryName(input.country)) return "Chọn quốc gia người mua trong danh sách (tên tiếng Anh).";
  if (!(STAFF_INTAKE_CHANNELS as readonly string[]).includes(input.channel)) return "Chọn kênh Vexim nhận yêu cầu.";
  if (input.incoterm && !(STAFF_RFQ_INCOTERMS as readonly string[]).includes(input.incoterm)) return "Incoterm không hợp lệ.";
  if (input.target_price && !(Number(input.target_price) > 0)) return "Giá mục tiêu phải lớn hơn 0.";
  return null;
}

export async function createStaffRfq(store: DataStore, input: StaffRfqInput, actor: { id: string; email: string }): Promise<StaffRfqResult> {
  const error = validateStaffRfq(input);
  if (error) return { ok: false, error };
  const email = input.email.trim().toLowerCase();
  const domain = email.split("@")[1] ?? null;
  const productText = clip(input.product_text, 4000);
  const now = new Date().toISOString();
  const category = input.category_slug ? await store.getCategoryBySlug(input.category_slug).catch(() => null) : null;
  const quantity = Number(input.quantity);
  const targetPrice = input.target_price ? Number(input.target_price) : null;
  const currency = targetPrice ? (input.target_price_currency === "EUR" ? "EUR" : "USD") : null;

  // Người mua đã có trong CRM: giữ nguyên hồ sơ (không ghi đè dữ liệu nhân viên khác đang chăm sóc).
  let buyer = await store.getBuyerByEmail(email);
  if (!buyer) {
    buyer = await store.createBuyer({
      company: clip(input.company, 200), contact_name: orNull(input.contact_name, 120), email, email_domain: domain, cc_emails: null,
      phone: orNull(input.phone, 40), country: canonicalCountryName(input.country), website: null, linkedin: null, instagram: null,
      product: buyerProductTitle(productText) || productText.slice(0, 200),
      spec: [[input.grade, input.packaging, input.certifications].map((v) => v.trim()).filter(Boolean).join(" · "), buyerRequestMessage(productText)]
        .filter(Boolean).join("\n\n") || null,
      quantity: `${quantity} ${input.unit}`,
      target_price: targetPrice ? `${targetPrice} ${currency}` : null,
      payment_method: null, payment_terms: null, incoterm: orNull(input.incoterm, 10), port: orNull(input.destination_port, 120),
      expected_ship_date: null, deal_value: null, supplier_id: null, hide_buyer_from_supplier: true,
      stage: "lead", owner: actor.id, source: "crm_staff", priority: "normal", next_action: null,
      next_action_date: null, notes: null, business_type: null, is_blocked: false,
    } as Parameters<DataStore["createBuyer"]>[0]);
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
      notes: orNull(input.notes, 4000), // Chỉ Vexim đọc, như ghi chú của RFQ từ form.
      share_target_price: false,
      marketing_opt_in: false,
      ...(input.board_opt_in ? {
        board_opt_in: true, board_opt_in_at: now,
        ...boardDisplaySpec(parseBoardDisplay(input.board_display), "staff_entry", now),
        ...(cleanVolumeNote(input.buyer_volume_note) ? { buyer_volume_note: cleanVolumeNote(input.buyer_volume_note) } : {}),
      } : {}),
      // RFQ chung theo chính sách mở, như RFQ người mua tự gửi: nhà cung cấp giữ chỗ trên bảng và báo
      // giá thẳng; liên hệ chỉ chia sẻ khi nhân viên ghi kênh người mua đã đồng ý (CRM, open-actions.ts).
      // Bảng yêu cầu dùng ảnh chụp này để xoá tên công ty/người liên hệ khỏi bản nháp.
      ...buyerContactConsentSpec({
        company: clip(input.company, 200), contact_name: orNull(input.contact_name, 120), email,
        phone: orNull(input.phone, 40), country: canonicalCountryName(input.country), website: orNull(input.website ?? "", 200), business_type: null,
      }, now, "staff_entry", "open"),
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
    // Cùng nguồn với RFQ người mua tự gửi: nhà cung cấp không phân biệt được hai luồng.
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
    before: null, after: { code: rfq.code, buyer_id: buyer.id, channel: intake.channel, board_opt_in: input.board_opt_in },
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
  };
}
