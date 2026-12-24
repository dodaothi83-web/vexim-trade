import { RETRY_CONFIG } from "./constants";

/**
 * Lõi thuần của lớp gọi AI: dựng yêu cầu, đọc kết quả, quyết định thử lại.
 * Không gọi mạng ở đây; phần gọi thật nằm ở lib/ai/studio-openai.ts.
 */

export type StudioAiErrorCode =
  | "emergency_stop"
  | "budget_exhausted"
  | "not_configured"
  | "price_unknown"
  | "timeout"
  | "upstream"
  | "rejected"
  | "invalid_response"
  | "database";

/** Thông báo cho người dùng: nói chuyện gì đã xảy ra và họ làm gì tiếp. Không lộ lỗi API. */
export const STUDIO_AI_MESSAGES: Record<StudioAiErrorCode, string> = {
  emergency_stop: "Content Studio đang dừng khẩn cấp. Vào Cài đặt nội dung để mở lại khi đã sẵn sàng.",
  budget_exhausted: "Đã dùng hết ngân sách AI của tháng này. Tăng ngân sách trong Cài đặt nội dung để tiếp tục.",
  not_configured: "Chưa kết nối dịch vụ AI. Báo người phụ trách kỹ thuật kiểm tra cấu hình.",
  price_unknown: "Chưa có bảng giá cho mô hình này nên chưa thể kiểm soát chi phí. Báo người phụ trách kỹ thuật.",
  timeout: "AI phản hồi quá chậm. Vui lòng thử lại sau vài phút.",
  upstream: "Dịch vụ AI đang tạm thời không phản hồi. Vui lòng thử lại sau vài phút.",
  rejected: "Yêu cầu không được dịch vụ AI chấp nhận. Báo người phụ trách kỹ thuật kiểm tra.",
  invalid_response: "Kết quả AI chưa đúng định dạng nên không được lưu. Vui lòng thử lại.",
  database: "Không ghi được nhật ký chi phí. Vui lòng thử lại; nếu vẫn lỗi, báo người phụ trách kỹ thuật.",
};

export interface ResponsesRequestInput {
  model: string;
  instructions: string;
  input: string;
  schemaName: string;
  schema: Record<string, unknown>;
  maxOutputTokens: number;
  webSearch?: { maxCalls: number };
  images?: { label: string; dataUrl: string }[];
}

/**
 * Thân yêu cầu cho Responses API: đầu ra theo JSON schema (Structured Outputs),
 * không lưu phía OpenAI (store: false). Web search chỉ bật khi được yêu cầu và có giới hạn số lần gọi.
 */
export function buildResponsesBody(req: ResponsesRequestInput): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: req.model,
    instructions: req.instructions,
    input: req.images?.length
      ? [{ role: "user", content: [
          { type: "input_text", text: req.input },
          ...req.images.flatMap((i) => [{ type: "input_text", text: i.label }, { type: "input_image", image_url: i.dataUrl }]),
        ] }]
      : req.input,
    max_output_tokens: req.maxOutputTokens,
    store: false,
    text: {
      format: { type: "json_schema", name: req.schemaName, schema: req.schema, strict: true },
    },
  };
  if (req.webSearch) {
    // Công cụ web_search (Responses API). web_search_preview chỉ còn cho tích hợp cũ.
    body.tools = [{ type: "web_search" }];
    body.max_tool_calls = req.webSearch.maxCalls;
    // Bắt buộc tra cứu, và trả về danh sách địa chỉ đã đọc để máy chủ đối chiếu.
    body.tool_choice = "required";
    body.include = ["web_search_call.action.sources"];
  }
  return body;
}

interface OutputContentPart {
  type?: string;
  text?: string;
}

interface ResponsesPayload {
  output_text?: string;
  output?: { type?: string; content?: OutputContentPart[] }[];
  usage?: { input_tokens?: number; output_tokens?: number };
  status?: string;
}

/** Lấy văn bản đầu ra. Trả null nếu không có văn bản nào. */
export function extractOutputText(data: unknown): string | null {
  const payload = (data ?? {}) as ResponsesPayload;
  if (typeof payload.output_text === "string" && payload.output_text.trim()) return payload.output_text;
  const parts: string[] = [];
  for (const item of payload.output ?? []) {
    if (item?.type !== "message") continue;
    for (const part of item.content ?? []) {
      if (part?.type === "output_text" && typeof part.text === "string") parts.push(part.text);
    }
  }
  const joined = parts.join("").trim();
  return joined ? joined : null;
}

export interface UsageReading {
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
}

/** Số token thực tế từ phản hồi. Null nếu phản hồi không có thông tin dùng token. */
export function readUsage(data: unknown): UsageReading | null {
  const usage = (data as ResponsesPayload | null)?.usage as
    | { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } }
    | undefined;
  if (!usage || typeof usage.input_tokens !== "number" || typeof usage.output_tokens !== "number") return null;
  const cached = usage.input_tokens_details?.cached_tokens;
  return {
    inputTokens: Math.max(0, Math.floor(usage.input_tokens)),
    outputTokens: Math.max(0, Math.floor(usage.output_tokens)),
    cachedInputTokens: typeof cached === "number" ? Math.max(0, Math.floor(cached)) : 0,
  };
}

/** Số lượt web search thực tế trong phản hồi (mỗi mục web_search_call là một lượt tính phí). */
export function countWebSearchCalls(data: unknown): number {
  const output = (data as ResponsesPayload | null)?.output ?? [];
  return output.filter((item) => (item as { type?: string })?.type === "web_search_call").length;
}

/** Địa chỉ web mà công cụ tìm kiếm thật sự đã đọc. Địa chỉ không có ở đây là do mô hình tự viết ra. */
export function extractWebSources(data: unknown): string[] {
  const output = (data as { output?: unknown[] } | null)?.output ?? [];
  const urls = new Set<string>();
  for (const raw of output) {
    const item = (raw ?? {}) as {
      type?: string;
      action?: { url?: unknown; sources?: { url?: unknown }[] };
      content?: { annotations?: { type?: string; url?: unknown }[] }[];
    };
    if (item.type === "web_search_call") {
      if (typeof item.action?.url === "string") urls.add(item.action.url);
      for (const s of item.action?.sources ?? []) if (typeof s?.url === "string") urls.add(s.url);
    }
    for (const part of item.content ?? []) {
      for (const a of part?.annotations ?? []) if (a?.type === "url_citation" && typeof a.url === "string") urls.add(a.url);
    }
  }
  return [...urls];
}

/** Lỗi tạm thời nên thử lại: quá tải, lỗi máy chủ, hoặc mạng/timeout. */
export function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 409 || status === 429 || status >= 500;
}

/**
 * Thời gian chờ trước lần thử lại thứ `attempt` (bắt đầu từ 0).
 * Trả null khi đã hết số lần thử lại.
 */
export function retryDelayMs(attempt: number): number | null {
  if (attempt < 0 || attempt >= RETRY_CONFIG.maxRetries) return null;
  return RETRY_CONFIG.backoffMs[attempt] ?? RETRY_CONFIG.backoffMs[RETRY_CONFIG.backoffMs.length - 1];
}
