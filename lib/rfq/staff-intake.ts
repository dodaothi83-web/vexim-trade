/** Hằng số dùng chung cho form tạo RFQ của nhân viên (an toàn để dùng ở trình duyệt). */
export const STAFF_INTAKE_CHANNELS = ["b2b_site", "email", "phone", "whatsapp", "trade_fair", "meeting", "other"] as const;
export type StaffIntakeChannel = (typeof STAFF_INTAKE_CHANNELS)[number];
export const STAFF_INTAKE_LABELS: Record<StaffIntakeChannel, string> = {
  b2b_site: "Sàn B2B khác", email: "Email", phone: "Điện thoại", whatsapp: "WhatsApp / Zalo / chat", trade_fair: "Hội chợ / triển lãm",
  meeting: "Gặp trực tiếp", other: "Kênh khác",
};
export const STAFF_RFQ_UNITS = ["MT", "kg"] as const;
export const STAFF_RFQ_INCOTERMS = ["FOB", "CIF", "CFR", "EXW", "DAP", "FCA"] as const;


/** Link tin gốc trên sàn khác: chỉ nhận http(s), không nhận link của chính Vexim. */
export function parseSourceUrl(value: string): { url: string; host: string } | null {
  try {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname.includes(".") || url.username || url.password) return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "veximtrade.com" || host.endsWith(".veximtrade.com")) return null;
    url.hash = "";
    return { url: url.toString().slice(0, 1000), host };
  } catch {
    return null;
  }
}

/** Khoá so trùng: bỏ www, dấu / cuối và tham số theo dõi. */
export function sourceUrlKey(value: string): string | null {
  const parsed = parseSourceUrl(value);
  if (!parsed) return null;
  const url = new URL(parsed.url);
  for (const key of [...url.searchParams.keys()]) if (/^(utm_|spm$|fbclid$|gclid$|scm$)/i.test(key)) url.searchParams.delete(key);
  url.searchParams.sort();
  return `${parsed.host}${url.pathname.replace(/\/+$/, "")}${url.search}`;
}
