/**
 * Search-only relevance and supplier rounds. All inputs must already be public,
 * sanitized and normalized; this module never reads supplier records or evidence.
 * It does not change marketplace ranking weights or the category/home feeds.
 */

export interface ProductSearchFields {
  /** Public product name and configured public attribute values, not the supplier. */
  product: string;
  /** The resolved public grade (structured grade takes precedence over the name). */
  grade: string;
  /** A configured public grade/type, or empty if the grade came from the name. */
  structuredGrade: string;
  /** Public category and public parent-category names. */
  category: string;
  /**
   * Từ khoá do nhà cung cấp tự khai cho sảnphẩm (đã chuẩn hoá, không dấu).
   * Đây là metadata người bán chọn để được tìm thấy: nó tính vào độ phủ từ khoá
   * nhưng KHÔNG bao giờ tính là mã quy cách của sản phẩm.
   */
  keywords?: string;
  /** Public supplier name and province, kept as a weaker fallback. */
  supplier: string;
}

export interface SearchRelevance {
  /** Alphanumeric specification codes matched by the product itself. */
  productCodes: number;
  /** Query tokens covered by the product or its public category, excluding the supplier. */
  coreTokens: number;
  /** Core tokens that match a complete word/code, not just part of a longer word. */
  wholeCoreTokens: number;
}

/** Match from a word start; a complete match also requires a word end. */
function wordMatch(text: string, token: string, complete: boolean): boolean {
  if (!token) return false;
  const word = /[\p{L}\p{N}]/u;
  let from = 0;
  for (;;) {
    const index = text.indexOf(token, from);
    if (index < 0) return false;
    const before = index > 0 ? Array.from(text.slice(0, index)).at(-1) ?? "" : "";
    const after = complete ? Array.from(text.slice(index + token.length))[0] ?? "" : "";
    if (!word.test(before) && (!complete || !word.test(after))) return true;
    from = index + 1;
  }
}

function wholeMatch(text: string, token: string): boolean {
  return wordMatch(text, token, true);
}

type Code = { family: string; number: string };
function parseCode(token: string, cashewAliases = false): Code | null {
  const match = /^([a-z]{1,3})(\d{2,5}[a-z]?)$/.exec(token);
  if (!match) return null;
  // WW320 and W320 are equivalent only in a cashew context. In another
  // industry, similar-looking prefixes may designate different products.
  const family = cashewAliases && /^w{1,2}$/.test(match[1]) ? "w" : match[1];
  return { family, number: match[2] };
}

/** Ordinary words match from their start (rice must not match price); spec codes keep partial matching. */
export function searchTokenMatches(text: string, token: string): boolean {
  return parseCode(token) ? text.includes(token) : wordMatch(text, token, false);
}

function codesIn(text: string, cashewAliases = false): Code[] {
  return [...text.matchAll(/(?:^|[^\p{L}\p{N}])([a-z]{1,3}\d{2,5}[a-z]?)(?=$|[^\p{L}\p{N}])/gu)]
    .map((match) => parseCode(match[1], cashewAliases)).filter((code): code is Code => code !== null);
}

function sameCode(a: Code, b: Code): boolean {
  return a.family === b.family && a.number === b.number;
}

/** A different structured grade of the same family cannot be an exact grade match. */
function conflictingGrade(token: string, gradeCodes: readonly Code[], cashewAliases: boolean): boolean {
  const requested = parseCode(token, cashewAliases);
  if (!requested) return false;
  const family = gradeCodes.filter((code) => code.family === requested.family);
  return family.length > 0 && !family.some((code) => sameCode(code, requested));
}

function codeMatches(text: string, token: string, cashewAliases: boolean): boolean {
  if (wholeMatch(text, token)) return true;
  const code = parseCode(token, cashewAliases);
  if (!cashewAliases || !code || code.family !== "w") return false;
  return codesIn(text, true).some((candidate) => sameCode(code, candidate));
}

function hasCashewContext(fields: ProductSearchFields): boolean {
  return [fields.product, fields.category].some((text) => wholeMatch(text, "cashew") || wholeMatch(text, "hat dieu"));
}

/**
 * Require all query tokens at word starts (including typed prefixes), while retaining
 * partial specification-code matches and W/WW cashew aliases in product fields. The tuple orders results:
 * product codes first, then product/category coverage, then whole-word matches.
 * Supplier-only matches stay available but rank lower; a typed code that conflicts with the
 * structured grade (same family, different code) excludes the product.
 */
export function productSearchRelevance(tokens: readonly string[], fields: ProductSearchFields): SearchRelevance | null {
  const core = `${fields.product} ${fields.grade}`;
  const keywords = fields.keywords ?? "";
  const all = `${core} ${fields.category} ${keywords} ${fields.supplier}`;
  const cashewAliases = tokens.some((token) => parseCode(token, true)?.family === "w") && hasCashewContext(fields);
  if (!tokens.every((token) => searchTokenMatches(all, token) ||
    (cashewAliases && parseCode(token, true)?.family === "w" && codeMatches(core, token, true)))) return null;
  const gradeCodes = codesIn(fields.structuredGrade, cashewAliases);
  // Mã quy cách người mua gõ (vd. W240) mà cùng họ nhưng khác grade có cấu trúc của sản phẩm
  // (W320) thì sản phẩm KHÔNG phải kết quả, dù tên/nhà cung cấp có nhắc W240: grade có cấu trúc
  // là sự thật. Chỉ loại khi mọi mã cùng họ trong truy vấn đều lệch (gõ "W240 W320" vẫn giữ W320).
  // Grade suy ra từ tên (structuredGrade rỗng) không đủ căn cứ để loại.
  const familyCodeTokens = tokens.filter((token) => {
    const requested = parseCode(token, cashewAliases);
    return requested !== null && gradeCodes.some((code) => code.family === requested.family);
  });
  if (familyCodeTokens.length > 0 && familyCodeTokens.every((token) => conflictingGrade(token, gradeCodes, cashewAliases))) return null;
  const relevance: SearchRelevance = { productCodes: 0, coreTokens: 0, wholeCoreTokens: 0 };
  for (const token of tokens) {
    // With several codes typed, a code that differs from the structured grade
    // still never counts as a product-code match.
    if (conflictingGrade(token, gradeCodes, cashewAliases)) continue;
    const wholeProduct = codeMatches(core, token, cashewAliases);
    if (parseCode(token) && wholeProduct) relevance.productCodes++;
    // Từ khoá chỉ nâng độ phủ (coreTokens) và luôn yếu hơn tên/grade/danh mục:
    //  - không tính vào `productCodes`, để một mã gõ trong ô từ khoá không biến
    //    sản phẩm khác quy cách thành đúng quy cách đó;
    //  - không tính vào `wholeCoreTokens`, để sản phẩm khớp trọn từ ở tên vẫn xếp trên.
    const keywordHit = keywords.length > 0 && searchTokenMatches(keywords, token);
    if (wholeProduct || searchTokenMatches(core, token) || searchTokenMatches(fields.category, token) || keywordHit) relevance.coreTokens++;
    if (wholeProduct || wholeMatch(fields.category, token)) relevance.wholeCoreTokens++;
  }
  return relevance;
}

/** Negative means a is more relevant than b. */
export function compareSearchRelevance(a: SearchRelevance, b: SearchRelevance): number {
  return b.productCodes - a.productCodes || b.coreTokens - a.coreTokens || b.wholeCoreTokens - a.wholeCoreTokens;
}

/**
 * First group by relevance. Within each group, each remaining supplier gets one
 * card per round; the caller's profile-quality order (verification adds no points)
 * decides the order *inside* that round. Sort before pagination; no offers are capped.
 */
export function orderSearchProducts<E extends { product: { id: string; supplierId: string }; relevance: SearchRelevance }>(
  items: readonly E[],
  compareProducts: (a: E["product"], b: E["product"]) => number,
): E[] {
  const compareId = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
  const withinRound = (a: E, b: E) => compareProducts(a.product, b.product) || compareId(a.product.id, b.product.id);
  const sorted = [...items].sort((a, b) => compareSearchRelevance(a.relevance, b.relevance) || withinRound(a, b));
  const result: E[] = [];
  for (let start = 0; start < sorted.length;) {
    let end = start + 1;
    while (end < sorted.length && compareSearchRelevance(sorted[start].relevance, sorted[end].relevance) === 0) end++;
    const bySupplier = new Map<string, { items: E[]; index: number }>();
    for (let i = start; i < end; i++) {
      const entry = sorted[i];
      const group = bySupplier.get(entry.product.supplierId) ?? { items: [], index: 0 };
      if (!bySupplier.has(entry.product.supplierId)) bySupplier.set(entry.product.supplierId, group);
      group.items.push(entry);
    }
    let active = [...bySupplier.values()];
    while (active.length) {
      active.sort((a, b) => withinRound(a.items[a.index], b.items[b.index]));
      for (const group of active) result.push(group.items[group.index++]);
      active = active.filter((group) => group.index < group.items.length);
    }
    start = end;
  }
  return result;
}
