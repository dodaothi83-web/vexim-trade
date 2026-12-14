/**
 * Tiêu đề và mô tả trang sản phẩm cho Google, rút từ tên nhà cung cấp nhập mà KHÔNG sửa tên đó.
 * Tên sản phẩm thường dài 60–110 ký tự và nhồi từ quảng cáo ("Premium", "High Quality",
 * "Wholesale"…); Google chỉ hiện ~60 ký tự và coi kiểu nhồi này là tín hiệu chất lượng thấp.
 * Thuần hàm, không phụ thuộc gì: dùng được cả ở trang công khai lẫn cổng nhà cung cấp.
 */

export const SEO_NAME_MAX = 45;
export const SEO_DESCRIPTION_MAX = 160;
/** Tên dài hơn mức này (hoặc nhiều từ quảng cáo) thì cổng nhà cung cấp gợi ý rút gọn. */
export const PRODUCT_NAME_SOFT_MAX = 70;

const PROMO = [
  "premium quality", "premium grade", "premium", "super high quality", "high quality", "best quality", "best price", "best seller",
  "best selling", "best", "top quality", "top grade", "top", "hot sale", "hot selling", "hot", "cheap price", "cheap",
  "wholesale price", "wholesale", "in bulk", "bulk", "factory price", "factory direct", "direct factory", "good price",
  "competitive price", "low price", "export quality", "export standard", "oem", "odm", "made in vietnam", "from vietnam",
  "vietnamese", "viet nam", "vietnam",
];
const PROMO_RE = new RegExp(`(^|[^\\p{L}\\p{N}])(?:${PROMO.map((p) => p.replace(/\s+/g, "[\\s-]+")).join("|")})(?=$|[^\\p{L}\\p{N}])`, "giu");
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const tidy = (s: string) => s
  .replace(/\(\s*\)/g, " ")
  .replace(/\s+([,.;:)])/g, "$1")
  .replace(/([,;:])(?=\S)/g, "$1 ")
  .replace(/\s{2,}/g, " ")
  .replace(/^[\s,;:&/|–—-]+|[\s,;:&/|–—(-]+$/g, "")
  .trim();

/** Số từ quảng cáo trong tên (để gợi ý nhà cung cấp). */
export function promoWordCount(name: string): number {
  return (name.match(PROMO_RE) ?? []).filter((m) => !/viet/i.test(m)).length;
}

/** Bỏ từ quảng cáo, tên nhà cung cấp và xuất xứ (trang tự thêm "Vietnam"); chưa cắt độ dài. */
export function cleanProductName(name: string, supplierName?: string | null): string {
  let s = ` ${name.replace(/\s+/g, " ")} `;
  const supplier = (supplierName ?? "").trim();
  if (supplier.length >= 3) {
    s = s.replace(new RegExp(escapeRe(supplier), "gi"), " ");
    // Tên rút gọn hay gặp: bỏ "Co., Ltd", "JSC"… rồi xoá tiếp phần lõi.
    const core = supplier.replace(/\b(co\.?|company|ltd\.?|limited|jsc|corp\.?|corporation|joint stock|trading|import export|import|export|group)\b[.,]?/gi, "").trim();
    if (core.length >= 4) s = s.replace(new RegExp(`\\b${escapeRe(core)}\\b`, "gi"), " ");
  }
  s = s.replace(PROMO_RE, "$1 ");
  // Mỗi đoạn ngăn bằng " - " / " | " được làm sạch riêng để không để lại "- -".
  return s.split(/\s+[|–—-]\s+|\s*\|\s*/).map(tidy).filter(Boolean).join(" - ");
}

function clampWords(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1);
  const at = cut.lastIndexOf(" ");
  return tidy(at > max * 0.5 ? cut.slice(0, at) : text.slice(0, max));
}

/** Tên ngắn cho tiêu đề: lấy các đoạn đầu (ngăn bởi " - ", ",") khi còn vừa SEO_NAME_MAX. */
export function seoProductName(name: string, supplierName?: string | null, max = SEO_NAME_MAX): string {
  const cleaned = cleanProductName(name, supplierName);
  const fallback = clampWords(tidy(name.replace(/\s+/g, " ")), max);
  if (cleaned.length < 6) return fallback;
  // Giữ dấu ngăn gốc (", " hoặc " - "); bỏ đoạn chỉ lặp lại từ đã có ("… Cashew Nuts - Cashew").
  const tokens = cleaned.split(/(\s+-\s+|,\s+)/);
  let out = tokens[0];
  for (let i = 1; i + 1 < tokens.length; i += 2) {
    const sep = tokens[i].includes(",") ? ", " : " - ";
    const part = tokens[i + 1];
    const seen = new Set(out.toLowerCase().split(/\W+/));
    if (!part || part.toLowerCase().split(/\W+/).filter(Boolean).every((w) => seen.has(w))) continue;
    if (`${out}${sep}${part}`.length > max) break;
    out = `${out}${sep}${part}`;
  }
  return clampWords(out, max) || fallback;
}

/** Tiêu đề trang: "<tên ngắn> | Vietnam Supplier" (Google tự hiện tên site ở trên tiêu đề). */
export function productSeoTitle(name: string, supplierName?: string | null): string {
  return `${seoProductName(name, supplierName)} | Vietnam Supplier`;
}

/** Mô tả ≤ 160 ký tự: tên đã làm sạch, nhà cung cấp, MOQ, nơi sản xuất, lời mời gửi yêu cầu. */
export function productSeoDescription(input: {
  name: string; supplierName?: string | null; moq?: string | null; location?: string | null; siteName: string;
}): string {
  const cta = `Request a quote on ${input.siteName}.`;
  const moq = input.moq?.trim() ? `MOQ ${input.moq.trim()}.` : "";
  const made = input.location?.trim() ? `Made in ${input.location.trim()}.` : "";
  const supplier = input.supplierName?.trim() ?? "";
  // Thử từ đầy đủ tới gọn nhất; lời mời gửi yêu cầu luôn giữ ở cuối, chỉ bớt các phần khác.
  const attempts: Array<[number, boolean, string[]]> = [
    [80, true, [moq, made]], [80, true, [moq]], [SEO_NAME_MAX, true, [moq]], [SEO_NAME_MAX, true, []],
    [SEO_NAME_MAX, false, [moq]], [SEO_NAME_MAX, false, []],
  ];
  for (const [max, withSupplier, extra] of attempts) {
    const name = seoProductName(input.name, input.supplierName, max);
    const head = withSupplier && supplier ? `${name} from ${supplier}.` : `${name}.`;
    const text = [head, ...extra, cta].filter(Boolean).join(" ");
    if (text.length <= SEO_DESCRIPTION_MAX) return text;
  }
  return `${seoProductName(input.name, input.supplierName, SEO_DESCRIPTION_MAX - cta.length - 2)}. ${cta}`;
}
