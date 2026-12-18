/**
 * Hành vi xem và tìm kiếm của người mua cho khối "Dành cho bạn" trên trang chủ.
 *
 * Lưu NGAY TRÊN TRÌNH DUYỆT (localStorage), không lưu ở máy chủ: chính sách bảo mật cam kết bảng lượt
 * xem không gắn với người mua. Trình duyệt gửi danh sách này kèm lần tải khối "Dành cho bạn" để chấm
 * điểm ngành, máy chủ dùng xong là bỏ. Chỉ giữ 30 ngày gần nhất, tối đa MAX_SIGNALS mục.
 *
 * Tệp thuần (không import "@/") để scripts/check-home-for-you.mjs nạp thẳng bằng Node.
 */

export const INTEREST_STORAGE_KEY = "vexim:buyer:interest:v1";
export const INTEREST_WINDOW_DAYS = 30;
export const MAX_SIGNALS = 60;
/** Một mục xem lặp lại tính tối đa ngần này lần (tránh một sản phẩm mở đi mở lại lấn hết). */
export const MAX_REPEAT = 3;
export const MAX_QUERY_LENGTH = 80;

/** c = xem danh mục (slug), p = xem sản phẩm (mã sản phẩm), q = từ khoá đã tìm. */
export type InterestKind = "c" | "p" | "q";
export type InterestSignal = { t: InterestKind; v: string; n: number; at: number };

const DAY = 86_400_000;
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
const PRODUCT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

function cleanValue(t: InterestKind, raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  if (t === "q") {
    const q = raw.replace(/\s+/g, " ").trim().toLowerCase().slice(0, MAX_QUERY_LENGTH);
    return q.length >= 2 ? q : null;
  }
  const v = raw.trim();
  if (t === "c") return SLUG.test(v.toLowerCase()) ? v.toLowerCase() : null;
  return PRODUCT_ID.test(v) ? v : null;
}

/** Đọc và làm sạch danh sách (từ localStorage hoặc từ thân request): bỏ mục hỏng, quá hạn, trùng. */
export function normalizeSignals(raw: unknown, now: number): InterestSignal[] {
  if (!Array.isArray(raw)) return [];
  const byKey = new Map<string, InterestSignal>();
  for (const item of raw.slice(0, MAX_SIGNALS * 2)) {
    if (!item || typeof item !== "object") continue;
    const { t, v, n, at } = item as Record<string, unknown>;
    if (t !== "c" && t !== "p" && t !== "q") continue;
    const value = cleanValue(t, v);
    const time = typeof at === "number" && Number.isFinite(at) ? Math.min(at, now) : NaN;
    if (!value || !(now - time < INTEREST_WINDOW_DAYS * DAY)) continue;
    const count = Math.min(MAX_REPEAT, Math.max(1, Math.trunc(typeof n === "number" ? n : 1)));
    const key = `${t}:${value}`;
    const found = byKey.get(key);
    if (found) { found.n = Math.min(MAX_REPEAT, found.n + count); found.at = Math.max(found.at, time); }
    else byKey.set(key, { t, v: value, n: count, at: time });
  }
  return [...byKey.values()].sort((a, b) => b.at - a.at).slice(0, MAX_SIGNALS);
}

/** Thêm một lượt xem/tìm: mục đã có thì tăng đếm và đưa lên đầu. */
export function addSignal(list: readonly InterestSignal[], t: InterestKind, raw: string, now: number): InterestSignal[] {
  const v = cleanValue(t, raw);
  const current = normalizeSignals(list, now);
  if (!v) return current;
  const found = current.find((s) => s.t === t && s.v === v);
  const next = found
    ? [{ ...found, n: Math.min(MAX_REPEAT, found.n + 1), at: now }, ...current.filter((s) => s !== found)]
    : [{ t, v, n: 1, at: now }, ...current];
  return next.slice(0, MAX_SIGNALS);
}

/**
 * Lượt xem nào ứng với đường dẫn công khai: /products/<danh mục> là xem danh mục,
 * /products/<danh mục>/<mã sản phẩm> là xem sản phẩm, /search?q= là tìm kiếm.
 */
export function signalsForLocation(pathname: string, search: string): Array<{ t: InterestKind; v: string }> {
  const parts = pathname.split("/").filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  if (parts[0] === "products" && parts[1] && !["category-render", "product-render"].includes(parts[1])) {
    if (parts.length === 2) return [{ t: "c", v: parts[1] }];
    // Ngành của sản phẩm do máy chủ tra theo mã (không tính thêm lượt xem danh mục).
    if (parts.length === 3) return [{ t: "p", v: parts[2] }];
  }
  if (parts[0] === "search" && parts.length === 1) {
    const q = new URLSearchParams(search).get("q");
    if (q) return [{ t: "q", v: q }];
  }
  return [];
}
