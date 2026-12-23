import { pricedModels } from "@/lib/ai/pricing";

/**
 * Cấu hình AI SEO Manager (một dòng duy nhất trong bảng seo_agent_settings).
 * File thuần, không import server-only: giao diện và kiểm thử dùng chung.
 */

export interface SeoAgentSettings {
  enabled: boolean;
  auto_research: boolean;
  auto_generation: boolean;
  auto_publish: boolean;
  daily_article_limit: number;
  weekly_article_limit: number;
  monthly_budget_usd: number;
  timezone: string;
  emergency_stop: boolean;
  /** Bật thì người xuất bản bài AI phải khác người tạo/sửa nháp cuối. Mặc định tắt cho đội 1 quản trị viên. */
  require_separate_publisher: boolean;
  research_model: string;
  writer_model: string;
  reviewer_model: string;
  updated_by: string | null;
  updated_at: string | null;
}

/** Giới hạn của chủ dự án (12/2026): tối đa 1 bài/ngày, 3 bài/tuần. */
export const LIMITS = {
  daily: { min: 0, max: 1 },
  weekly: { min: 0, max: 3 },
  budget: { min: 0, max: 100 },
} as const;

/** Giai đoạn 2: chưa có pipeline viết bài, nên tự động viết/đăng bị khoá ở mức kiểm tra dữ liệu. */
export const PHASE_LOCKED_FLAGS = ["auto_generation", "auto_publish"] as const;

export const DEFAULT_MODEL = "gpt-4.1-mini";

export const DEFAULT_SETTINGS: SeoAgentSettings = {
  enabled: false,
  auto_research: false,
  auto_generation: false,
  auto_publish: false,
  daily_article_limit: 1,
  weekly_article_limit: 3,
  monthly_budget_usd: 20,
  timezone: "Asia/Ho_Chi_Minh",
  emergency_stop: false,
  require_separate_publisher: false,
  research_model: DEFAULT_MODEL,
  writer_model: DEFAULT_MODEL,
  reviewer_model: DEFAULT_MODEL,
  updated_by: null,
  updated_at: null,
};

export type EditableSettings = Omit<SeoAgentSettings, "updated_by" | "updated_at">;

function bool(value: unknown): boolean {
  return value === true || value === "true" || value === "on" || value === "1";
}

function validTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Kiểm tra và chuẩn hoá cấu hình từ form. Không tự sửa số sai: trả lỗi để người dùng thấy.
 */
export function validateSettings(raw: Record<string, unknown>, models: string[] = pricedModels()):
  { ok: true; value: EditableSettings } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const int = (key: string, label: string, min: number, max: number): number => {
    const text = String(raw[key] ?? "").trim();
    const n = Number(text);
    if (!text || !Number.isInteger(n) || n < min || n > max) errors.push(`${label} phải là số nguyên từ ${min} đến ${max}.`);
    return n;
  };
  const budgetText = String(raw.monthly_budget_usd ?? "").trim();
  const budget = Number(budgetText);
  if (!budgetText || !Number.isFinite(budget) || budget < LIMITS.budget.min || budget > LIMITS.budget.max) {
    errors.push(`Ngân sách tháng phải từ ${LIMITS.budget.min} đến ${LIMITS.budget.max} USD.`);
  }
  const daily = int("daily_article_limit", "Số bài mỗi ngày", LIMITS.daily.min, LIMITS.daily.max);
  const weekly = int("weekly_article_limit", "Số bài mỗi tuần", LIMITS.weekly.min, LIMITS.weekly.max);
  if (errors.length === 0 && daily > weekly) errors.push("Số bài mỗi ngày không được lớn hơn số bài mỗi tuần.");

  const timezone = String(raw.timezone ?? "").trim();
  if (!timezone || timezone.length > 64 || !validTimezone(timezone)) errors.push("Múi giờ không hợp lệ (ví dụ Asia/Ho_Chi_Minh).");

  const model = (key: string, label: string): string => {
    const value = String(raw[key] ?? "").trim();
    if (!models.includes(value)) errors.push(`${label}: chỉ chọn model đã có trong bảng giá (${models.join(", ")}).`);
    return value;
  };
  const research_model = model("research_model", "Model nghiên cứu");
  const writer_model = model("writer_model", "Model viết bài");
  const reviewer_model = model("reviewer_model", "Model kiểm duyệt");

  for (const flag of PHASE_LOCKED_FLAGS) {
    if (bool(raw[flag])) errors.push(flag === "auto_publish"
      ? "Tự động xuất bản không được hỗ trợ: bài AI luôn cần người duyệt."
      : "Tự động viết bài chưa có trong giai đoạn này.");
  }

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      enabled: bool(raw.enabled),
      auto_research: bool(raw.auto_research),
      auto_generation: false,
      auto_publish: false,
      daily_article_limit: daily,
      weekly_article_limit: weekly,
      monthly_budget_usd: Math.round(budget * 100) / 100,
      timezone,
      emergency_stop: bool(raw.emergency_stop),
      require_separate_publisher: bool(raw.require_separate_publisher),
      research_model,
      writer_model,
      reviewer_model,
    },
  };
}

/** Ghép dòng DB (có thể thiếu cột) với mặc định an toàn. */
export function settingsFromRow(row: Record<string, unknown> | null | undefined): SeoAgentSettings {
  if (!row) return { ...DEFAULT_SETTINGS };
  const pick = <K extends keyof SeoAgentSettings>(key: K, check: (v: unknown) => boolean): SeoAgentSettings[K] =>
    (check(row[key]) ? row[key] : DEFAULT_SETTINGS[key]) as SeoAgentSettings[K];
  const isBool = (v: unknown) => typeof v === "boolean";
  const isNum = (v: unknown) => v !== null && v !== "" && Number.isFinite(Number(v));
  const isStr = (v: unknown) => typeof v === "string" && v.length > 0;
  return {
    enabled: pick("enabled", isBool),
    auto_research: pick("auto_research", isBool),
    auto_generation: pick("auto_generation", isBool),
    auto_publish: pick("auto_publish", isBool),
    daily_article_limit: Number(pick("daily_article_limit", isNum)),
    weekly_article_limit: Number(pick("weekly_article_limit", isNum)),
    monthly_budget_usd: Number(pick("monthly_budget_usd", isNum)),
    timezone: pick("timezone", isStr),
    emergency_stop: pick("emergency_stop", isBool),
    require_separate_publisher: pick("require_separate_publisher", isBool),
    research_model: pick("research_model", isStr),
    writer_model: pick("writer_model", isStr),
    reviewer_model: pick("reviewer_model", isStr),
    updated_by: typeof row.updated_by === "string" ? row.updated_by : null,
    updated_at: typeof row.updated_at === "string" ? row.updated_at : null,
  };
}

/** Các trường đã đổi (cho audit_log), không gồm dấu thời gian. */
export function changedFields(before: SeoAgentSettings, after: EditableSettings): Partial<EditableSettings> {
  const diff: Partial<EditableSettings> = {};
  for (const key of Object.keys(after) as (keyof EditableSettings)[]) {
    if (before[key] !== after[key]) (diff as Record<string, unknown>)[key] = after[key];
  }
  return diff;
}

/** Đầu tháng theo múi giờ cấu hình, trả ISO UTC. Dùng để cộng chi phí tháng. */
export function monthStartIso(timezone: string, now = new Date()): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(now).map((p) => [p.type, p.value]));
  // Độ lệch múi giờ tại thời điểm hiện tại.
  const localAsUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  const offset = localAsUtc - Math.floor(now.getTime() / 1000) * 1000;
  return new Date(Date.UTC(+parts.year, +parts.month - 1, 1) - offset).toISOString();
}
