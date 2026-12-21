/**
 * Hợp đồng sự kiện analytics cho nội dung SEO (chỉ sẵn sàng, chưa ghi dữ liệu).
 * Quy tắc: chỉ các thuộc tính trong danh sách cho phép; không email, số điện thoại, tên, nội dung tự do, IP;
 * phải có consent phân tích; sự kiện RFQ thành công chỉ tính một lần cho mỗi RFQ.
 */

export const SEO_EVENTS = {
  seo_article_view: { allowed: ["post_slug"], dedupeWindow: "day" },
  seo_product_click: { allowed: ["product_id", "category_slug"], dedupeWindow: "day" },
  seo_supplier_click: { allowed: ["supplier_id"], dedupeWindow: "day" },
  rfq_start: { allowed: ["category_slug"], dedupeWindow: "session" },
  generate_lead: { allowed: ["rfq_id"], dedupeWindow: "once" },
} as const;

export type SeoEventName = keyof typeof SEO_EVENTS;

const FORBIDDEN_KEY = /(email|phone|tel|name|message|note|ip|address|token|password|company|contact)/i;
const SAFE_VALUE = /^[A-Za-z0-9_\-]{1,80}$/;

export type EventRejection = "unknown_event" | "consent_missing" | "forbidden_property" | "unexpected_property" | "unsafe_value";

export interface AnalyticsEvent {
  name: SeoEventName;
  props: Record<string, string>;
  /** Khóa chống trùng: sự kiện cùng khóa trong cửa sổ thời gian chỉ tính một lần. */
  dedupeKey: string;
}

export function buildSeoEvent(
  name: string,
  props: Record<string, unknown>,
  consent: { analytics: boolean },
  now: Date = new Date(),
): { ok: true; event: AnalyticsEvent } | { ok: false; reason: EventRejection } {
  if (!(name in SEO_EVENTS)) return { ok: false, reason: "unknown_event" };
  const spec = SEO_EVENTS[name as SeoEventName];
  if (!consent.analytics) return { ok: false, reason: "consent_missing" };
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(props)) {
    if (FORBIDDEN_KEY.test(key)) return { ok: false, reason: "forbidden_property" };
    if (!(spec.allowed as readonly string[]).includes(key)) return { ok: false, reason: "unexpected_property" };
    if (typeof value !== "string" || !SAFE_VALUE.test(value)) return { ok: false, reason: "unsafe_value" };
    clean[key] = value;
  }
  const subject = Object.values(clean).join(":") || "site";
  const window = spec.dedupeWindow === "day" ? now.toISOString().slice(0, 10) : spec.dedupeWindow === "session" ? "session" : "once";
  return { ok: true, event: { name: name as SeoEventName, props: clean, dedupeKey: `${name}|${subject}|${window}` } };
}

/** generate_lead chỉ tính một lần cho mỗi RFQ, bất kể gửi lại bao nhiêu lần. */
export function leadDedupeKey(rfqId: string): string {
  return `generate_lead|${rfqId}|once`;
}
