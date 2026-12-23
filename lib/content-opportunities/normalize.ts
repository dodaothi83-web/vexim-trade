/**
 * Chuẩn hóa từ khóa và khóa ý định. Chỉ dùng để tìm trùng, không đổi nội dung người dùng nhập.
 */

/** Từ đồng nghĩa thương mại thường gặp. Không gom các mã quy cách khác nhau (W240 khác W320). */
const SYNONYMS: Record<string, string> = {
  suppliers: "supplier",
  supplier: "supplier",
  exporters: "supplier",
  exporter: "supplier",
  manufacturers: "supplier",
  manufacturer: "supplier",
  vietnamese: "vietnam",
  vietnam: "vietnam",
  cashews: "cashew",
  cashew: "cashew",
  kernels: "kernel",
  kernel: "kernel",
  peppers: "pepper",
  pepper: "pepper",
  cassias: "cassia",
  cassia: "cassia",
};

const STOP_WORDS = new Set(["a", "an", "the", "of", "in", "from", "for", "on", "to", "with", "and", "how", "what", "which", "my", "i", "do", "does", "is", "are", "can", "should"]);

/** Gọn khoảng trắng, chữ thường, chuẩn hóa mã quy cách và đơn vị g/L. */
export function normalizeKeyword(input: string): string {
  return input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\b(w{1,2}|sw|ws|lp|sp)\s+(\d{2,3})\b/g, "$1$2")
    .replace(/(\d+)\s*g\s*\/\s*l\b/g, "$1 g/l")
    .replace(/[^\p{L}\p{N}/\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Khóa ý định: tách từ, đổi từ đồng nghĩa, bỏ từ nối, sắp xếp. Cùng ý định → cùng khóa. */
export function keywordKey(input: string): string {
  const tokens = normalizeKeyword(input)
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((token) => SYNONYMS[token] ?? token)
    .filter((token) => !STOP_WORDS.has(token));
  return [...new Set(tokens)].sort().join(" ");
}

/** Độ trùng Jaccard giữa hai khóa (0–1). */
export function keyOverlap(a: string, b: string): number {
  const setA = new Set(a.split(" ").filter(Boolean));
  const setB = new Set(b.split(" ").filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;
  let shared = 0;
  for (const token of setA) if (setB.has(token)) shared += 1;
  return shared / (setA.size + setB.size - shared);
}

/** Đường dẫn danh mục chuẩn: https://www.veximtrade.com/products/<slug>. Trả null nếu không đúng dạng. */
export const PUBLIC_SITE_ORIGIN = "https://www.veximtrade.com";

export function categorySlugFromUrl(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || (parsed.hostname !== "www.veximtrade.com" && parsed.hostname !== "veximtrade.com")) return null;
  const match = /^\/products\/([a-z0-9-]+)\/?$/.exec(parsed.pathname);
  return match ? match[1] : null;
}
