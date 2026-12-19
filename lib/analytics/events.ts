/**
 * Sự kiện GA4 dùng chung (chạy trên trình duyệt).
 *
 * - Chỉ gửi khi gtag đã được tải, tức là người xem đã bật nhóm Analytics (components/google-tag-client.tsx),
 *   và cờ ga-disable chưa bật. Không có đồng ý → không gửi gì.
 * - Tham số đi qua danh sách cho phép: không gửi email, số điện thoại, tên, công ty, nội dung tin nhắn,
 *   mã RFQ hay bất kỳ chi tiết RFQ riêng nào.
 * - generate_lead chỉ gửi sau khi gửi yêu cầu thành công, một lần cho mỗi mã gửi (chống bắn trùng khi
 *   trang render lại, người dùng bấm lại hoặc landing cashew và form RFQ cùng dùng hàm này).
 */

export type SeoEventName = "seo_article_view" | "seo_product_click" | "seo_supplier_click" | "rfq_start" | "generate_lead";

const ALLOWED_PARAMS = new Set([
  "article_slug", "article_category", "content_language", "link_path", "item_category", "grade", "destination",
  "lead_source", "form_type", "has_product_context", "send_to", "currency", "value",
  "utm_source", "utm_medium", "utm_campaign", "utm_content",
]);

const PERSONAL = /@|\+?\d[\d\s().-]{7,}\d/;

type Params = Record<string, string | number | boolean | null | undefined>;
type GtagWindow = Window & { gtag?: (...args: unknown[]) => void; [key: string]: unknown };

/** Lọc tham số: chỉ khoá cho phép, giá trị ngắn, không giống email/số điện thoại. */
export function sanitizeParams(params: Params): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(params)) {
    if (!ALLOWED_PARAMS.has(key) || value === null || value === undefined) continue;
    if (typeof value === "string") {
      const v = value.trim().slice(0, 100);
      if (!v || PERSONAL.test(v)) continue;
      out[key] = v;
    } else if (typeof value === "number" ? Number.isFinite(value) : typeof value === "boolean") out[key] = value;
  }
  return out;
}

function gaId(): string {
  return process.env.NEXT_PUBLIC_GA_ID?.trim() || "G-229VH1H6JW";
}

/** Gửi một sự kiện nếu người xem đã đồng ý Analytics. Trả true khi đã gửi. */
export function trackEvent(name: SeoEventName, params: Params = {}, win: GtagWindow | undefined = typeof window === "undefined" ? undefined : (window as unknown as GtagWindow)): boolean {
  if (!win || typeof win.gtag !== "function") return false;
  if (win[`ga-disable-${gaId()}`] === true) return false;
  win.gtag("event", name, sanitizeParams(params));
  return true;
}

const LEAD_PREFIX = "vx_lead_sent:";

/**
 * generate_lead đúng một lần cho mỗi lần gửi thành công. `submissionKey` chỉ dùng để chống trùng trong
 * sessionStorage của trình duyệt, KHÔNG gửi lên GA.
 */
export function trackLeadOnce(submissionKey: string, params: Params, win: GtagWindow | undefined = typeof window === "undefined" ? undefined : (window as unknown as GtagWindow)): boolean {
  if (!win || !submissionKey) return false;
  const key = `${LEAD_PREFIX}${submissionKey}`;
  let storage: Storage | null = null;
  try {
    storage = win.sessionStorage;
    if (storage.getItem(key)) return false;
  } catch {
    storage = null;
  }
  const memo = (win.__vxLeadSent ??= new Set<string>()) as Set<string>;
  if (memo.has(key)) return false;
  const sent = trackEvent("generate_lead", params, win);
  if (!sent) return false;
  memo.add(key);
  try {
    storage?.setItem(key, "1");
  } catch {
    // sessionStorage bị chặn: vẫn chống trùng trong trang nhờ memo.
  }
  return true;
}

/** Phân loại đường dẫn nội bộ thành sự kiện nhấp SEO. */
export function clickEventFor(href: string, origin: string): { name: SeoEventName; path: string } | null {
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin && !/(^|\.)veximtrade\.com$/i.test(url.hostname)) return null;
  if (/^\/products\//.test(url.pathname)) return { name: "seo_product_click", path: url.pathname };
  if (/^\/suppliers\//.test(url.pathname)) return { name: "seo_supplier_click", path: url.pathname };
  return null;
}
