/**
 * Mục đích tìm kiếm theo nghiệp vụ B2B. Không phải lưu lượng hay nhu cầu tìm kiếm.
 * Phân loại bằng luật cố định, thứ tự có ý nghĩa (xem classifyIntent).
 */

export const SEARCH_INTENTS = [
  "SUPPLIER_DISCOVERY",
  "PRODUCT_COMPARISON",
  "PRODUCT_SPECIFICATION",
  "PRICE_RESEARCH",
  "MARKET_RESEARCH",
  "PURCHASE_PREPARATION",
  "SUPPLIER_VERIFICATION",
  "IMPORT_GUIDANCE",
] as const;

export type SearchIntent = (typeof SEARCH_INTENTS)[number];

export const INTENT_LABELS: Record<SearchIntent, string> = {
  SUPPLIER_DISCOVERY: "Tìm nhà cung cấp",
  PRODUCT_COMPARISON: "So sánh sản phẩm",
  PRODUCT_SPECIFICATION: "Tìm hiểu quy cách",
  PRICE_RESEARCH: "Khảo sát giá",
  MARKET_RESEARCH: "Tìm hiểu thị trường",
  PURCHASE_PREPARATION: "Chuẩn bị mua hàng",
  SUPPLIER_VERIFICATION: "Đánh giá nhà cung cấp",
  IMPORT_GUIDANCE: "Hướng dẫn nhập khẩu",
};

/** Mục đích có quyết định mua hàng ngay (dùng để chấm điểm). */
export const DECISION_INTENTS: ReadonlySet<SearchIntent> = new Set([
  "SUPPLIER_DISCOVERY",
  "PRODUCT_COMPARISON",
  "PRICE_RESEARCH",
  "PURCHASE_PREPARATION",
  "SUPPLIER_VERIFICATION",
]);

export function isSearchIntent(value: unknown): value is SearchIntent {
  return typeof value === "string" && (SEARCH_INTENTS as readonly string[]).includes(value);
}

/**
 * Phân loại mục đích từ câu truy vấn, câu hỏi của người mua và định dạng bài.
 * Thứ tự luật: xác minh → so sánh → giá → thị trường/mùa vụ → nhập khẩu → chuẩn bị mua → tìm NCC → quy cách.
 * Không khớp luật nào thì trả null (giao diện hiện "Chưa phân loại"), không đoán.
 */
export function classifyIntent(input: { query: string; buyerQuestion?: string | null; format?: string | null }): SearchIntent | null {
  const text = `${input.query} ${input.buyerQuestion ?? ""}`.toLowerCase();
  const format = (input.format ?? "").toLowerCase();
  if (/\bverif|\bverified\b|check(s)? (apply|this)|which checks/.test(text)) return "SUPPLIER_VERIFICATION";
  if (format === "compare" || /\bvs\b|\bversus\b|compare/.test(text)) return "PRODUCT_COMPARISON";
  if (/\bprice|pricing|price terms/.test(text)) return "PRICE_RESEARCH";
  if (/\bharvest|season|calendar|crop\b/.test(text)) return "MARKET_RESEARCH";
  if (/\bimport|customs|incoterm|\bfob\b|\bcif\b/.test(text)) return "IMPORT_GUIDANCE";
  if (/\bmoq\b|minimum order|lead time|sample|quot|rfq|packag|carton|pack size|trial order|net weight|bulk|dispatch|order/.test(text)) return "PURCHASE_PREPARATION";
  if (/\bsuppliers?\b|\bexporters?\b|\bmanufacturers?\b|who offers|which offer/.test(text)) return "SUPPLIER_DISCOVERY";
  if (/\bgrade|\bspec|density|\bcoa\b|oil content|\bcut\b|length|\bmethod|breakage|whole|split|piece|\bfaq\b|\basta\b|definition|tolerance/.test(text)) return "PRODUCT_SPECIFICATION";
  return null;
}
