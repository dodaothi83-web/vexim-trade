/**
 * Danh mục model AI của Content Studio. Đây là NGUỒN DUY NHẤT về model.
 * Chỉ model có status "verified" mới được chọn trong Cài đặt nâng cao.
 * Model "deprecated" chỉ để tra cứu chi phí cho nhật ký cũ, không bao giờ là mặc định.
 * Không tự chuyển sang model khác khi lỗi (không fallback sang model đắt hơn).
 *
 * Nguồn đã đối chiếu (18/12/2026):
 * - developers.openai.com/api/docs/models/gpt-6-luna (giá, Responses API, Structured Outputs, Web search).
 * - developers.openai.com/api/docs/pricing (bảng giá Standard, phí công cụ web search).
 * Việc tài khoản có quyền dùng model chưa được xác minh bằng khóa thật; trạng thái đó hiện ở Cài đặt.
 */

export const DEFAULT_STUDIO_MODEL = "gpt-6-luna";

/** Bước viết và viết lại dùng model viết tốt hơn. Tra nguồn, dàn ý, chọn ảnh và tự chấm theo model trong Cài đặt. */
export const WRITING_MODEL = "gpt-6.1-terra";

export interface StudioModelSpec {
  id: string;
  label: string;
  status: "verified" | "deprecated";
  /** Giá Standard, USD cho 1 triệu token, ngữ cảnh ngắn (≤ 272K token đầu vào). */
  shortPrice: { input: number; cachedInput: number; output: number };
  /** Ngữ cảnh dài (> 272K token đầu vào): áp dụng cho toàn bộ yêu cầu. */
  longPrice: { input: number; cachedInput: number; output: number };
  longContextThreshold: number;
  /** Phí mỗi 1.000 lượt web search (USD). Token nội dung tìm kiếm tính theo giá model. */
  webSearchPerThousandCalls: number;
  supportsWebSearch: boolean;
  supportsStructuredOutputs: boolean;
  retiresOn: string | null;
  sourceUrl: string;
  verifiedOn: string;
}

export const STUDIO_MODELS: Record<string, StudioModelSpec> = {
  "gpt-6-luna": {
    id: "gpt-6-luna",
    label: "GPT-6 Luna (nhanh, chi phí thấp)",
    status: "verified",
    shortPrice: { input: 0.1, cachedInput: 0.01, output: 0.5 },
    longPrice: { input: 0.2, cachedInput: 0.02, output: 0.75 },
    longContextThreshold: 272_000,
    webSearchPerThousandCalls: 10,
    supportsWebSearch: true,
    supportsStructuredOutputs: true,
    retiresOn: null,
    sourceUrl: "https://developers.openai.com/api/docs/models/gpt-6-luna",
    verifiedOn: "2026-12-18",
  },
  "gpt-6.1-terra": {
    id: "gpt-6.1-terra",
    label: "GPT-6.1 Terra (viết hay hơn, chi phí cao hơn khoảng 10 lần)",
    status: "verified",
    shortPrice: { input: 1, cachedInput: 0.05, output: 5 },
    longPrice: { input: 2, cachedInput: 0.1, output: 7.5 },
    longContextThreshold: 272_000,
    webSearchPerThousandCalls: 10,
    supportsWebSearch: true,
    supportsStructuredOutputs: true,
    retiresOn: null,
    sourceUrl: "https://developers.openai.com/api/docs/models/gpt-6.1-terra",
    verifiedOn: "2026-12-24",
  },
  "gpt-4.1-mini": {
    id: "gpt-4.1-mini",
    label: "GPT-4.1 mini (ngừng hỗ trợ 14/01/2027)",
    status: "deprecated",
    shortPrice: { input: 0.4, cachedInput: 0.1, output: 1.6 },
    longPrice: { input: 0.4, cachedInput: 0.1, output: 1.6 },
    longContextThreshold: Number.POSITIVE_INFINITY,
    webSearchPerThousandCalls: 25,
    supportsWebSearch: true,
    supportsStructuredOutputs: true,
    retiresOn: "2027-01-14",
    sourceUrl: "https://developers.openai.com/api/docs/deprecations",
    verifiedOn: "2026-12-18",
  },
};

/** Model được phép chọn trong giao diện: đã xác minh giá, web search và Structured Outputs. */
export function selectableStudioModels(): StudioModelSpec[] {
  return Object.values(STUDIO_MODELS).filter(
    (m) => m.status === "verified" && m.supportsWebSearch && m.supportsStructuredOutputs,
  );
}

export function studioModelSpec(id: string): StudioModelSpec | null {
  return STUDIO_MODELS[id] ?? null;
}

/** Model đang dùng: Cài đặt (nếu hợp lệ) > biến môi trường (nếu hợp lệ) > mặc định. Không đoán tên khác. */
export function resolveStudioModel(settingModel: string | null | undefined, envModel: string | undefined): { id: string; source: "settings" | "env" | "default"; valid: boolean } {
  if (settingModel && selectableStudioModels().some((m) => m.id === settingModel)) return { id: settingModel, source: "settings", valid: true };
  const env = envModel?.trim();
  if (env) {
    const spec = studioModelSpec(env);
    return { id: env, source: "env", valid: Boolean(spec && spec.status === "verified") };
  }
  return { id: DEFAULT_STUDIO_MODEL, source: "default", valid: true };
}
