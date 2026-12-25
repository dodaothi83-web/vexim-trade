/**
 * Điều kiện thanh toán: người mua chọn điều kiện mong muốn trên form RFQ (specs.payment_terms), nhà cung cấp
 * chọn điều kiện mình chấp nhận trên form báo giá (quote_terms.payment). Lưu mã, hiển thị theo ngôn ngữ.
 * Để trống nghĩa là chưa rõ, hai bên thương lượng sau. Mã lạ bị bỏ qua (không lưu, không hiển thị).
 */
export const PAYMENT_TERMS = ["tt_30_70", "lc_sight", "dp_sight", "other"] as const;
export type PaymentTerm = (typeof PAYMENT_TERMS)[number];

export const PAYMENT_TERM_LABELS: Record<"en" | "vi", Record<PaymentTerm, string>> = {
  en: {
    tt_30_70: "T/T, 30% deposit, 70% against B/L copy",
    lc_sight: "L/C at sight",
    dp_sight: "D/P at sight",
    other: "Other terms",
  },
  vi: {
    tt_30_70: "T/T, đặt cọc 30%, trả 70% theo bản sao vận đơn (B/L)",
    lc_sight: "L/C trả ngay",
    dp_sight: "D/P trả ngay",
    other: "Điều kiện khác",
  },
};

export function isPaymentTerm(value: unknown): value is PaymentTerm {
  return typeof value === "string" && (PAYMENT_TERMS as readonly string[]).includes(value);
}

export function paymentTermLabel(value: unknown, language: "en" | "vi" = "en"): string | null {
  return isPaymentTerm(value) ? PAYMENT_TERM_LABELS[language][value] : null;
}
