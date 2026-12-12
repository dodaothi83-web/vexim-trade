/**
 * Nguồn truy cập của một lượt xem trang công khai, suy ra từ TÊN MIỀN trang trước (document.referrer).
 * Trình duyệt chỉ gửi tên miền, không gửi đường dẫn hay từ khoá; máy chủ chỉ lưu nhóm nguồn và cộng số
 * theo ngày. Không cookie, không IP, không danh tính người xem.
 *
 * - google: Google Search, Google app (kể cả android-app://com.google.android.googlequicksearchbox)
 * - search: công cụ tìm kiếm khác (Bing, Cốc Cốc, DuckDuckGo, Yahoo, Yandex, Baidu, Naver…)
 * - ai: trợ lý AI có dẫn link (ChatGPT, Perplexity, Gemini, Copilot, Claude…)
 * - social: mạng xã hội, ứng dụng nhắn tin (Facebook, Zalo, LinkedIn, X, YouTube, WhatsApp…)
 * - email: hộp thư trên web (Gmail, Outlook…). Ứng dụng email trên máy thường không gửi referrer → direct.
 * - internal: đi từ trang khác của chính Vexim Trade
 * - direct: không có referrer (gõ link, dấu trang, ứng dụng chat trên điện thoại, email trên máy)
 * - other: trang khác
 */
export const TRAFFIC_SOURCES = ["google", "search", "ai", "social", "email", "internal", "direct", "other"] as const;
export type TrafficSource = (typeof TRAFFIC_SOURCES)[number];

const HOST = /^[a-z0-9](?:[a-z0-9-]{0,62}\.)*[a-z0-9-]{1,63}$/;

/** Chuẩn hoá tên miền trình duyệt gửi; trả "" nếu không có hoặc không hợp lệ (coi như direct). */
export function normaliseReferrerHost(input: unknown): string {
  if (typeof input !== "string") return "";
  const host = input.trim().toLowerCase().replace(/\.$/, "");
  return host.length <= 253 && HOST.test(host) ? host : "";
}

const is = (host: string, domains: readonly string[]) =>
  domains.some((d) => host === d || host.endsWith(`.${d}`));
const bareHost = (host: string) => host.replace(/^www\./, "");

const AI = ["chatgpt.com", "chat.openai.com", "openai.com", "perplexity.ai", "gemini.google.com", "bard.google.com",
  "copilot.microsoft.com", "claude.ai", "you.com", "poe.com", "chat.deepseek.com", "deepseek.com", "grok.com", "meta.ai"];
const EMAIL = ["mail.google.com", "outlook.live.com", "outlook.office.com", "outlook.office365.com", "mail.yahoo.com",
  "mail.zoho.com", "mail.proton.me", "mail.aol.com", "webmail.vnn.vn"];
const SEARCH = ["bing.com", "duckduckgo.com", "coccoc.com", "search.yahoo.com", "yahoo.com", "yandex.com", "yandex.ru",
  "baidu.com", "naver.com", "ecosia.org", "search.brave.com", "qwant.com", "seznam.cz", "daum.net", "startpage.com"];
const SOCIAL = ["facebook.com", "fb.com", "fb.me", "messenger.com", "instagram.com", "linkedin.com", "lnkd.in", "t.co",
  "x.com", "twitter.com", "zalo.me", "zaloapp.com", "youtube.com", "youtu.be", "tiktok.com", "pinterest.com", "reddit.com",
  "whatsapp.com", "wa.me", "t.me", "telegram.org", "weixin.qq.com", "wechat.com", "threads.net", "line.me", "kakao.com"];

export function classifyReferrer(referrerHost: unknown, ownHost: string | null | undefined): TrafficSource {
  const host = normaliseReferrerHost(referrerHost);
  if (!host) return "direct";
  const own = bareHost((ownHost ?? "").toLowerCase().split(":")[0]);
  if (own && bareHost(host) === own) return "internal";
  if (host === "veximtrade.com" || host.endsWith(".veximtrade.com")) return "internal";
  if (is(host, AI)) return "ai";
  if (is(host, EMAIL)) return "email";
  if (/(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host) || host.includes("googlequicksearchbox")) return "google";
  if (is(host, SEARCH) || /(^|\.)(yahoo|yandex|bing)\.[a-z.]+$/.test(host)) return "search";
  if (is(host, SOCIAL) || /(^|\.)pinterest\.[a-z.]+$/.test(host)) return "social";
  return "other";
}

/** Phần tên miền của document.referrer, chạy ở trình duyệt. Không gửi đường dẫn hay tham số. */
export function referrerHostOf(referrer: string): string {
  try { return referrer ? new URL(referrer).hostname : ""; } catch { return ""; }
}

/**
 * Trình duyệt: tên miền nguồn của lượt xem này. Khi chuyển trang trong sàn (điều hướng phía trình duyệt),
 * document.referrer vẫn giữ trang đến ban đầu, nên chỉ trang đầu tiên của phiên mang nguồn ngoài;
 * mọi trang sau đó là "trong sàn". Cả hai beacon trên cùng trang đầu đều nhận cùng nguồn.
 */
export function sessionReferrerHost(): string {
  try {
    const key = "vexim:landing";
    const here = location.pathname;
    const saved = sessionStorage.getItem(key);
    if (saved) {
      const landing = JSON.parse(saved) as { path?: string; ref?: string };
      return landing.path === here ? String(landing.ref ?? "") : location.hostname;
    }
    const ref = referrerHostOf(document.referrer);
    sessionStorage.setItem(key, JSON.stringify({ path: here, ref }));
    return ref;
  } catch {
    return "";
  }
}
