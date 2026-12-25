/**
 * Điều kiện thanh toán: người mua chọn điều kiện mong muốn trên form RFQ (specs.payment_terms), nhà cung cấp
 * chọn điều kiện mình chấp nhận trên form báo giá (quote_terms.payment). Lưu mã, hiển thị theo ngôn ngữ.
 * Để trống nghĩa là chưa rõ, hai bên thương lượng sau. Mã lạ bị bỏ qua (không lưu, không hiển thị).
 */
export const PAYMENT_TERMS = ["tt_30_70", "lc_sight", "dp_sight", "other"] as const;
export type PaymentTerm = (typeof PAYMENT_TERMS)[number];

/** Dùng nguyên thuật ngữ quốc tế ở cả hai ngôn ngữ, không dịch L/C at sight hay D/P at sight. */
export const PAYMENT_TERM_LABELS: Record<"en" | "vi", Record<PaymentTerm, string>> = {
  en: { tt_30_70: "T/T 30/70", lc_sight: "L/C at sight", dp_sight: "D/P at sight", other: "Other" },
  vi: { tt_30_70: "T/T 30/70", lc_sight: "L/C at sight", dp_sight: "D/P at sight", other: "Khác" },
};

export function isPaymentTerm(value: unknown): value is PaymentTerm {
  return typeof value === "string" && (PAYMENT_TERMS as readonly string[]).includes(value);
}

export function paymentTermLabel(value: unknown, language: "en" | "vi" = "en"): string | null {
  return isPaymentTerm(value) ? PAYMENT_TERM_LABELS[language][value] : null;
}

/** "T/T 30/70" cần nói rõ mốc trả phần còn lại; các điều kiện khác tự đủ nghĩa. */
export function paymentTermNote(value: unknown, language: "en" | "vi" = "en"): string | null {
  if (value !== "tt_30_70") return null;
  return language === "vi" ? "Đặt cọc 30%, trả 70% theo bản sao B/L." : "30% deposit, 70% against B/L copy.";
}
