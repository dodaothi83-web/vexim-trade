// Kiểu chữ của tên nhà cung cấp khi hiện cho người mua. Không phụ thuộc module nào
// để guard chạy thẳng hàm này bằng node.
/**
 * Tên doanh nghiệp thường được nhập theo giấy đăng ký kinh doanh, tức viết hoa toàn bộ.
 * Đọc trên thẻ nhà cung cấp thì thành một khối chữ hoa nặng mắt và cao hơn hẳn tên đã
 * nhập đúng kiểu, làm các thẻ lệch chiều cao. Hàm này chỉ hạ kiểu chữ, không đổi nội dung:
 * tên đã có chữ thường thì giữ nguyên từng chữ người bán đã gõ.
 */
const KEEP_UPPER_WORDS = new Set([
  "TNHH", "MTV", "CP", "ISO", "HACCP", "GMP", "HALAL", "FDA", "BRC", "FSSC", "USDA", "EU", "UK", "USA", "UAE",
]);

export function supplierNameCase(name: string): string {
  const text = name.replace(/\s+/g, " ").trim();
  if (!text || text !== text.toUpperCase()) return text;
  return text.split(" ").map((word) => {
    if (KEEP_UPPER_WORDS.has(word.replace(/[.,()]/g, ""))) return word;
    if (/\d/.test(word)) return word;
    const lower = word.toLocaleLowerCase("vi");
    return lower.replace(/\p{L}/u, (letter) => letter.toLocaleUpperCase("vi"));
  }).join(" ");
}

/** Tiền tố loại hình doanh nghiệp — bỏ đi để còn lại tên gọi ngắn. */
const LEGAL_FORM_PREFIX =
  /^(?:c\.?\s?ty|cong\s?ty|công\s?ty)\s+(?:tnhh(?:\s+mtv)?|mtv|cp|cổ\s+phần|co\.?,?\s*ltd\.?|jsc|inc\.?|llc)\s*[-,:.]?\s+/iu;

/** Dấu tiếng Việt: thanh điệu, mũ, trăng, móc. Không đụng ü, ñ, ç của ngôn ngữ khác. */
const VIETNAMESE_MARKS = /[\u0300\u0301\u0302\u0306\u0309\u031b\u0323]|(?<=[aeiouy][\u0302\u0306\u031b]?)\u0303/giu;

/** Bỏ dấu tiếng Việt trong chữ tiếng Anh: "GIA GIA NGUYÊN COMPANY LIMITED" thành "GIA GIA NGUYEN COMPANY LIMITED". */
export function withoutVietnameseMarks(text: string): string {
  return text.normalize("NFD").replace(VIETNAMESE_MARKS, "").normalize("NFC").replace(/đ/g, "d").replace(/Đ/g, "D");
}

const VIETNAMESE_LEGAL_FORM =
  /\b(?:cong ty|tnhh|co phan|trach nhiem huu han|mot thanh vien|ho kinh doanh|doanh nghiep tu nhan|hop tac xa)\b/i;

/** Chữ còn loại hình doanh nghiệp tiếng Việt ("CÔNG TY TNHH…"), có dấu hay không: chưa phải bản tiếng Anh. */
export function hasVietnameseLegalForm(text: string | null | undefined): boolean {
  return VIETNAMESE_LEGAL_FORM.test(withoutVietnameseMarks(text ?? "").replace(/\s+/g, " "));
}

type NamedSupplier = {
  name: string;
  trade_name?: string | null;
  display_name?: string | null;
  profile_translation_meta?: { fields?: { legal_name?: string } } | null;
};

/**
 * Tên nhà cung cấp cho người mua, chưa hạ kiểu chữ. Bản tiếng Việt giữ tên đã nhập. Bản tiếng Anh bỏ qua
 * tên còn "Công ty TNHH…" để lấy tên AI đã dịch, và luôn bỏ dấu. Không có tên tiếng Anh nào thì giữ tên đã nhập.
 */
export function supplierPublicName(supplier: NamedSupplier, lang: "en" | "vi" = "en"): string {
  const entered = [supplier.display_name, supplier.trade_name].map((value) => value?.trim() ?? "");
  const original = entered.find(Boolean) || (supplier.name ?? "").trim();
  if (lang === "vi") return original;
  const english = [...entered, supplier.profile_translation_meta?.fields?.legal_name?.trim() ?? "", (supplier.name ?? "").trim()]
    .find((value) => value && !hasVietnameseLegalForm(value));
  return english ? withoutVietnameseMarks(english) : original;
}

/**
 * Tên ngắn để hiện cho người mua (banner form RFQ, câu "đang hỏi nhà cung cấp nào").
 * Hạ kiểu chữ; nếu chỉ có tên pháp nhân tiếng Việt thì bỏ tiền tố "Công ty TNHH / CP"
 * để câu không bắt đầu bằng tên giấy phép.
 */
export function supplierShortName(supplier: NamedSupplier, lang: "en" | "vi" = "en"): string {
  const chosen = supplierNameCase(supplierPublicName(supplier, lang));
  if (supplier.display_name?.trim() || supplier.trade_name?.trim()) return chosen;
  return chosen.replace(LEGAL_FORM_PREFIX, "").trim() || chosen;
}
