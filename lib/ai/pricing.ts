/**
 * Bảng giá OpenAI dùng để ƯỚC TÍNH chi phí (không phải hoá đơn).
 *
 * - Có phiên bản: mỗi dòng ai_usage_log ghi `pricing_version` để biết con số được tính theo bảng nào.
 * - Đổi giá: thêm một phiên bản mới thay vì sửa số cũ, rồi đổi DEFAULT_PRICING_VERSION.
 * - Ghi đè khi cần (không phải deploy code): biến môi trường OPENAI_PRICING_JSON với dạng
 *   {"version":"…","models":{"model-id":{"input":0.4,"cachedInput":0.1,"output":1.6}},"webSearchPerCall":0.01}
 *   Giá tính theo USD / 1 triệu token. JSON sai thì bỏ qua và dùng bảng mặc định.
 * - Model không có trong bảng: trả null. Bên gọi phải coi là "chưa biết giá" và từ chối
 *   yêu cầu có tính phí, không được đoán bằng 0.
 *
 * Nguồn: https://developers.openai.com/api/docs/pricing (đọc ngày 17/12/2026, mức Standard).
 * Web search (công cụ `web_search`, không phải bản preview): 10 USD / 1.000 lượt gọi, cộng
 * token nội dung tìm kiếm tính theo giá model; với gpt-4.1-mini / gpt-4o-mini là khối cố định
 * 8.000 token đầu vào mỗi lượt.
 */

export interface ModelPrice {
  /** USD / 1M token đầu vào */
  input: number;
  /** USD / 1M token đầu vào đã cache */
  cachedInput: number;
  /** USD / 1M token đầu ra */
  output: number;
  /** Số token đầu vào tính thêm cho mỗi lượt web search (nếu model tính theo khối cố định). */
  searchContentTokensPerCall?: number;
}

export interface PricingTable {
  version: string;
  models: Record<string, ModelPrice>;
  /** USD cho mỗi lượt web search (action "search"). */
  webSearchPerCall: number;
}

export const DEFAULT_PRICING_VERSION = "openai-2026-12-17";

const TABLES: Record<string, PricingTable> = {
  [DEFAULT_PRICING_VERSION]: {
    version: DEFAULT_PRICING_VERSION,
    webSearchPerCall: 0.01,
    models: {
      "gpt-4.1-mini": { input: 0.4, cachedInput: 0.1, output: 1.6, searchContentTokensPerCall: 8000 },
      "gpt-4.1": { input: 2, cachedInput: 0.5, output: 8 },
      "gpt-5.4-mini": { input: 0.75, cachedInput: 0.075, output: 4.5 },
      "gpt-6.2-sol": { input: 2, cachedInput: 0.1, output: 10 },
    },
  },
};

/** Ước lượng token cho search content khi bảng giá không nói rõ: dùng mức khối 8.000 token (cách tính thận trọng). */
const DEFAULT_SEARCH_CONTENT_TOKENS = 8000;

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function parseOverride(raw: string | undefined): PricingTable | null {
  if (!raw?.trim()) return null;
  try {
    const value = JSON.parse(raw) as Partial<PricingTable>;
    if (typeof value.version !== "string" || !value.version.trim() || !value.models || typeof value.models !== "object") return null;
    if (!finite(value.webSearchPerCall)) return null;
    const models: Record<string, ModelPrice> = {};
    for (const [id, price] of Object.entries(value.models)) {
      const p = price as Partial<ModelPrice>;
      if (!finite(p.input) || !finite(p.cachedInput) || !finite(p.output)) continue;
      models[id] = {
        input: p.input,
        cachedInput: p.cachedInput,
        output: p.output,
        ...(finite(p.searchContentTokensPerCall) ? { searchContentTokensPerCall: p.searchContentTokensPerCall } : {}),
      };
    }
    return { version: value.version.trim().slice(0, 60), models, webSearchPerCall: value.webSearchPerCall };
  } catch {
    return null;
  }
}

/** Bảng giá đang áp dụng (ghi đè từ env nếu hợp lệ). */
export function activePricing(env: Record<string, string | undefined> = process.env): PricingTable {
  return parseOverride(env.OPENAI_PRICING_JSON) ?? TABLES[DEFAULT_PRICING_VERSION];
}

export function modelPrice(model: string, table: PricingTable = activePricing()): ModelPrice | null {
  return Object.prototype.hasOwnProperty.call(table.models, model) ? table.models[model] : null;
}

/** Các model đã có giá: chỉ những model này được chọn cho tác vụ SEO. */
export function pricedModels(table: PricingTable = activePricing()): string[] {
  return Object.keys(table.models);
}

export interface UsageCounts {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  webSearchCalls: number;
}

/** Làm tròn 6 chữ số thập phân, khớp numeric(12,6) trong ai_usage_log. */
export function roundUsd(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

/**
 * Chi phí ước tính (USD). null = model chưa có giá.
 * `inputTokens` là tổng token đầu vào, đã gồm phần cache (đúng như trường usage của Responses API).
 */
export function estimateCostUsd(model: string, usage: UsageCounts, table: PricingTable = activePricing()): number | null {
  const price = modelPrice(model, table);
  if (!price) return null;
  const cached = Math.min(Math.max(0, usage.cachedInputTokens), Math.max(0, usage.inputTokens));
  const uncached = Math.max(0, usage.inputTokens) - cached;
  const searches = Math.max(0, usage.webSearchCalls);
  const searchTokens = searches * (price.searchContentTokensPerCall ?? 0);
  const cost =
    (uncached * price.input + cached * price.cachedInput + Math.max(0, usage.outputTokens) * price.output + searchTokens * price.input) / 1_000_000 +
    searches * table.webSearchPerCall;
  return roundUsd(cost);
}

/**
 * Mức trần để GIỮ CHỖ ngân sách trước khi gọi: giả định toàn bộ đầu vào không được cache,
 * dùng hết max_output_tokens và hết số lượt web search cho phép.
 */
export function maxCostUsd(model: string, limits: { inputTokens: number; maxOutputTokens: number; maxWebSearchCalls: number }, table: PricingTable = activePricing()): number | null {
  const price = modelPrice(model, table);
  if (!price) return null;
  const searches = Math.max(0, limits.maxWebSearchCalls);
  const searchTokens = searches * (price.searchContentTokensPerCall ?? DEFAULT_SEARCH_CONTENT_TOKENS);
  const cost =
    ((Math.max(0, limits.inputTokens) + searchTokens) * price.input + Math.max(0, limits.maxOutputTokens) * price.output) / 1_000_000 +
    searches * table.webSearchPerCall;
  return roundUsd(cost);
}

/** Ước lượng thô số token từ độ dài văn bản (≈ 3 ký tự / token, thận trọng hơn mức 4 thường dùng). */
export function roughTokenCount(text: string): number {
  return Math.ceil(text.length / 3);
}
