/**
 * Đoán danh mục từ chữ người mua gõ ("Cashew W320 for snacks" → cashew) và gợi ý nên ghi gì
 * để nhà cung cấp báo giá đúng. Chỉ là gợi ý: người mua đổi được, và không điền sẵn giá trị nào.
 *
 * Nhóm từ khoá xếp từ cụ thể đến chung ("rice paper" trước "rice") để chọn đúng nhóm khi chữ
 * khớp nhiều nhóm. `slug` khớp theo mẫu vì slug danh mục có thể đổi (cashew, cashew-kernels).
 */
type Family = { key: string; words: string[]; slug: RegExp; hint: string };

const FAMILIES: Family[] = [
  { key: "rice-paper", words: ["rice paper", "rice noodle", "rice noodles", "vermicelli", "pho", "noodle", "noodles"], slug: /noodle|rice-paper/,
    hint: "product type, size or thickness, ingredients, packing and labelling" },
  { key: "star-anise", words: ["star anise", "anise"], slug: /star-anise/,
    hint: "crop season, share of whole flowers, moisture, packing" },
  { key: "dragon-fruit", words: ["dragon fruit", "pitaya", "pitahaya"], slug: /dragon-fruit/,
    hint: "white or red flesh, weight per fruit, carton size" },
  { key: "dried-fruit", words: ["dried fruit", "dried mango", "dried jackfruit", "fruit chips", "dried banana", "soft dried"], slug: /dried-fruit/,
    hint: "fruit, sugar added or not, moisture, slice size, packing" },
  { key: "cashew", words: ["cashew", "cashews", "cashew nut", "cashew nuts"], slug: /cashew/,
    hint: "grade such as W320, whole or pieces, moisture, packing such as vacuum tins or cartons" },
  { key: "macadamia", words: ["macadamia", "macadamias"], slug: /macadamia/,
    hint: "in-shell or kernel, style, moisture, packing" },
  { key: "pepper", words: ["pepper", "peppercorn", "peppercorns"], slug: /^pepper$|black-pepper|white-pepper/,
    hint: "black or white, density in g/l, moisture, cleaned or sortex, packing" },
  { key: "cinnamon", words: ["cinnamon", "cassia"], slug: /cinnamon|cassia/,
    hint: "stick, split or broken, length, oil content, moisture" },
  { key: "coffee", words: ["coffee", "robusta", "arabica"], slug: /coffee/,
    hint: "Robusta or Arabica, screen size, moisture, defects, processing method" },
  { key: "shrimp", words: ["shrimp", "shrimps", "prawn", "prawns", "vannamei", "black tiger"], slug: /shrimp|prawn/,
    hint: "species, size count per kg, raw or cooked, glazing, block or IQF" },
  { key: "pangasius", words: ["pangasius", "basa", "tra fish", "swai"], slug: /pangasius|basa/,
    hint: "fillet trim, size, glazing, treated or untreated, packing" },
  { key: "coconut", words: ["coconut", "coconuts", "desiccated coconut", "copra"], slug: /coconut/,
    hint: "product form such as desiccated, oil or milk, fat content, packing" },
  { key: "honey", words: ["honey"], slug: /honey/,
    hint: "floral source, moisture, HMF, packing such as drums or jars" },
  { key: "tea", words: ["tea", "green tea", "black tea", "oolong", "matcha"], slug: /^tea$|-tea$|^tea-/,
    hint: "black or green, grade, whole leaf or CTC, packing" },
  { key: "rice", words: ["rice", "jasmine rice", "st25", "glutinous"], slug: /^rice$|-rice$|^rice-(?!paper)/,
    hint: "variety such as jasmine, broken percentage, moisture, crop year, packing" },
];

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (text: string, word: string) => new RegExp(`(^|[^a-z0-9])${escape(word)}([^a-z0-9]|$)`, "i").test(text);

function familyFor(text: string): Family | null {
  const value = text.toLowerCase();
  if (!value.trim()) return null;
  return FAMILIES.find((family) => family.words.some((word) => has(value, word))) ?? null;
}

/** Slug danh mục khớp với chữ người mua gõ, chỉ trong các danh mục đang mở; không khớp thì null. */
export function detectCategory(text: string, categories: Array<{ slug: string }>): string | null {
  const family = familyFor(text);
  if (!family) return null;
  const matches = categories.filter((category) => family.slug.test(category.slug));
  // Slug ngắn nhất là danh mục gọn nhất (cashew trước cashew-kernels-premium).
  return matches.sort((a, b) => a.slug.length - b.slug.length)[0]?.slug ?? null;
}

/** Những điều nhà cung cấp thường cần biết với một danh mục; không có thì null. */
export function categoryHint(slug: string | null | undefined): string | null {
  if (!slug) return null;
  return FAMILIES.find((family) => family.slug.test(slug))?.hint ?? null;
}

/** Nhóm hàng của yêu cầu đang nhập: theo danh mục đã chọn, chưa có thì theo tên sản phẩm. */
export function productFamily(slug: string | null | undefined, name: string): string | null {
  return (slug ? FAMILIES.find((family) => family.slug.test(slug))?.key : null) ?? familyFor(name)?.key ?? null;
}
