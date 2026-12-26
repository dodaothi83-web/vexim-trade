/** Hằng số dùng chung cho form tạo RFQ của nhân viên (an toàn để dùng ở trình duyệt). */
export const STAFF_INTAKE_CHANNELS = ["b2b_site", "email", "phone", "whatsapp", "trade_fair", "meeting", "other"] as const;
export type StaffIntakeChannel = (typeof STAFF_INTAKE_CHANNELS)[number];
export const STAFF_INTAKE_LABELS: Record<StaffIntakeChannel, string> = {
  b2b_site: "Sàn B2B khác", email: "Email", phone: "Điện thoại", whatsapp: "WhatsApp / Zalo / chat", trade_fair: "Hội chợ / triển lãm",
  meeting: "Gặp trực tiếp", other: "Kênh khác",
};
export const STAFF_RFQ_UNITS = ["MT", "kg"] as const;
export { RFQ_INCOTERMS as STAFF_RFQ_INCOTERMS } from "./incoterms";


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

/** Website công ty: tên miền có đuôi chữ. Số điện thoại hay chữ gõ nhầm ô thì không nhận. */
export function isCompanyWebsite(value: string): boolean {
  return /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(value.trim());
}

/**
 * Người mua viết "500 kg" mà ô số lượng chọn 500 MT (hoặc ngược lại): trả đoạn chữ trong thư để nhân viên
 * đối chiếu. Chỉ báo khi thư có đúng con số đó ở đơn vị khác và không chỗ nào khớp số lượng đã nhập.
 */
export function quantityConflict(text: string, quantity: number, unit: string | null | undefined): string | null {
  const own = (unit ?? "").toLowerCase();
  if (!(quantity > 0) || (own !== "kg" && own !== "mt")) return null;
  const kg = own === "kg" ? quantity : quantity * 1000;
  const same = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.001;
  let conflict: string | null = null;
  for (const match of text.matchAll(/(?<![\d.,])(\d[\d.,]*)\s*(kgs?|kilograms?|kilos?|mts?|metric tons?|tons?|tonnes?|tấn)(?![\p{L}\d])/giu)) {
    const raw = match[1].replace(/[.,]+$/, "");
    const value = Number(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw) ? raw.replace(/,/g, "") : raw.replace(",", "."));
    if (!(value > 0)) continue;
    const inKg = /^k/i.test(match[2]) ? value : value * 1000;
    if (same(inKg, kg)) return null;
    if (same(value, quantity)) conflict ??= match[0].trim();
  }
  return conflict;
}
