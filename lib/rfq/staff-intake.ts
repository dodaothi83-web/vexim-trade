/** Hằng số dùng chung cho form tạo RFQ của nhân viên (an toàn để dùng ở trình duyệt). */
export const STAFF_INTAKE_CHANNELS = ["email", "phone", "whatsapp", "trade_fair", "meeting", "other"] as const;
export type StaffIntakeChannel = (typeof STAFF_INTAKE_CHANNELS)[number];
export const STAFF_INTAKE_LABELS: Record<StaffIntakeChannel, string> = {
  email: "Email", phone: "Điện thoại", whatsapp: "WhatsApp / Zalo / chat", trade_fair: "Hội chợ / triển lãm",
  meeting: "Gặp trực tiếp", other: "Kênh khác",
};
export const STAFF_RFQ_UNITS = ["MT", "kg"] as const;
export const STAFF_RFQ_INCOTERMS = ["FOB", "CIF", "CFR", "EXW", "DAP", "FCA"] as const;

