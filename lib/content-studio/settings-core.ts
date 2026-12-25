import { DEFAULT_MONTHLY_BUDGET_USD, MAX_MONTHLY_BUDGET_USD } from "./constants";
import { DEFAULT_STUDIO_MODEL, selectableStudioModels } from "./models";

/**
 * Cấu hình Content Studio: giá trị mặc định, kiểm tra đầu vào form, nhãn hiển thị.
 * Không import gì từ máy chủ để test được và dùng được ở cả client.
 */

export interface StudioSettingsValues {
  automation_paused: boolean;
  auto_generate_enabled: boolean;
  weekly_post_target: number;
  publish_weekdays: number[];
  run_hour: number;
  monthly_budget_usd: number;
  ai_model: string;
}

/** Mặc định theo đặc tả: 3 bài/tuần, Thứ Hai–Tư–Sáu, 07:00, 20 USD/tháng. */
export const DEFAULT_STUDIO_VALUES: StudioSettingsValues = {
  automation_paused: false,
  auto_generate_enabled: false,
  weekly_post_target: 3,
  publish_weekdays: [1, 3, 5],
  run_hour: 7,
  monthly_budget_usd: DEFAULT_MONTHLY_BUDGET_USD,
  ai_model: DEFAULT_STUDIO_MODEL,
};

export const WEEKDAYS: { value: number; label: string }[] = [
  { value: 1, label: "Thứ Hai" },
  { value: 2, label: "Thứ Ba" },
  { value: 3, label: "Thứ Tư" },
  { value: 4, label: "Thứ Năm" },
  { value: 5, label: "Thứ Sáu" },
  { value: 6, label: "Thứ Bảy" },
  { value: 7, label: "Chủ Nhật" },
];

export function weekdayLabel(value: number): string {
  return WEEKDAYS.find((d) => d.value === value)?.label ?? "";
}

export function formatRunTime(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

export type SettingsParseResult =
  | { ok: true; values: StudioSettingsValues }
  | { ok: false; errors: string[] };

/**
 * Kiểm tra dữ liệu form. Trả về thông báo lỗi có việc cần làm, không trả lỗi kỹ thuật.
 * `raw` là giá trị dạng chuỗi như gửi từ form.
 */
export function parseStudioSettings(raw: {
  automation_paused?: string | null;
  auto_generate_enabled?: string | null;
  weekly_post_target?: string | null;
  publish_weekdays?: string[];
  run_hour?: string | null;
  monthly_budget_usd?: string | null;
  ai_model?: string | null;
}): SettingsParseResult {
  const errors: string[] = [];

  const weekly = Number(raw.weekly_post_target);
  const weeklyOk = Number.isInteger(weekly) && weekly >= 1 && weekly <= 7;
  if (!weeklyOk) errors.push("Số bài mỗi tuần phải từ 1 đến 7.");

  const days = Array.from(new Set((raw.publish_weekdays ?? []).map((d) => Number(d))));
  const daysValid = days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7);
  if (!daysValid) errors.push("Ngày tạo bài không hợp lệ. Chọn lại các ngày trong tuần.");
  if (weeklyOk && daysValid && days.length !== weekly) {
    errors.push(`Chọn đúng ${weekly} ngày để khớp với số bài mỗi tuần. Mỗi ngày tối đa một bài.`);
  }

  const hour = Number(raw.run_hour);
  const hourOk = Number.isInteger(hour) && hour >= 0 && hour <= 23;
  if (!hourOk) errors.push("Giờ tạo bài phải từ 00 đến 23.");

  const budget = Number(raw.monthly_budget_usd);
  const budgetOk = Number.isFinite(budget) && budget >= 0 && budget <= MAX_MONTHLY_BUDGET_USD;
  if (!budgetOk) errors.push(`Ngân sách tháng phải từ 0 đến ${MAX_MONTHLY_BUDGET_USD} USD.`);

  const model = (raw.ai_model ?? DEFAULT_STUDIO_MODEL).trim();
  const modelOk = selectableStudioModels().some((m) => m.id === model);
  if (!modelOk) errors.push("Mô hình AI không nằm trong danh sách đã kiểm tra. Chọn lại trong danh sách.");

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      automation_paused: raw.automation_paused === "on" || raw.automation_paused === "true",
      auto_generate_enabled: raw.auto_generate_enabled === "on" || raw.auto_generate_enabled === "true",
      weekly_post_target: weekly,
      publish_weekdays: days.sort((a, b) => a - b),
      run_hour: hour,
      monthly_budget_usd: Math.round(budget * 100) / 100,
      ai_model: model,
    },
  };
}

export type AutomationKey = "emergency" | "paused" | "running" | "ready";

export interface AutomationState {
  key: AutomationKey;
  label: string;
  hint: string;
}

/**
 * Trạng thái tự động hóa hiển thị cho người dùng.
 * "ready" là chưa bật tự viết, KHÔNG có nghĩa là đang tự chạy.
 */
export function automationState(settings: { emergency_stopped: boolean; automation_paused: boolean; auto_generate_enabled?: boolean }): AutomationState {
  if (settings.emergency_stopped) {
    return { key: "emergency", label: "Đã dừng khẩn cấp", hint: "Mọi yêu cầu AI của Content Studio đang bị chặn." };
  }
  if (settings.automation_paused) {
    return { key: "paused", label: "Tạm dừng", hint: "Không chạy tác vụ theo lịch mới." };
  }
  if (settings.auto_generate_enabled) {
    return { key: "running", label: "Đang tự viết bản nháp", hint: "Bản nháp được viết theo lộ trình vào ngày đã chọn. Bài chỉ đăng sau khi bạn duyệt." };
  }
  return {
    key: "ready",
    label: "Chưa tự động chạy",
    hint: "Bài chỉ được viết khi bạn bấm “Viết bài”.",
  };
}

/** Lịch tóm tắt cho người dùng, ví dụ "3 bài/tuần · Thứ Hai, Thứ Tư, Thứ Sáu · 07:00". */
export function scheduleSummary(values: { weekly_post_target: number; publish_weekdays: number[]; run_hour: number }): string {
  const days = [...values.publish_weekdays].sort((a, b) => a - b).map(weekdayLabel).join(", ");
  return `${values.weekly_post_target} bài/tuần · ${days} · ${formatRunTime(values.run_hour)}`;
}


/** Nhận diện lỗi "chưa có bảng/cột" của Supabase để hiện thông báo cần cập nhật CSDL. */
export function isMissingSchemaError(error: unknown): boolean {
  const e = (error ?? {}) as { code?: string; message?: string };
  const msg = String(e.message ?? "").toLowerCase();
  return (
    e.code === "42P01" ||
    e.code === "42703" ||
    e.code === "PGRST205" ||
    e.code === "PGRST204" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("could not find the function") ||
    msg.includes("schema cache")
  );
}
