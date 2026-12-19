import "server-only";

import type { AiGovernor, ReserveResult } from "@/lib/ai/openai-client";
import { getSupabaseClient } from "@/lib/db/supabase";
import { createMemoryGovernor, refusalMessage, spentUsd, type MemoryUsageRow } from "@/lib/seo-agent/memory-governor";
import { DEFAULT_SETTINGS, monthStartIso, settingsFromRow, type EditableSettings, type SeoAgentSettings } from "@/lib/seo-agent/settings-schema";

/**
 * Đọc/ghi dữ liệu AI SEO Manager.
 *
 * - Có Supabase: dùng bảng seo_agent_settings / ai_usage_log và hàm ai_seo_reserve / ai_usage_settle
 *   (supabase/migrations/20270115_ai_seo_foundation.sql).
 * - Migration chưa chạy: báo `migrationMissing` để giao diện nói rõ, KHÔNG giả vờ đã hoạt động.
 * - Chế độ demo (không cấu hình Supabase): giữ trong bộ nhớ của tiến trình, chỉ để xem giao diện.
 */

export const SEO_MIGRATION = "supabase/migrations/20270115_ai_seo_foundation.sql";

/** Biến môi trường dừng khẩn cấp: có tác dụng ngay cả khi database lỗi. Chỉ chặn tính năng seo.*. */
export function envEmergencyStop(): boolean {
  return ["1", "true", "on", "yes"].includes((process.env.SEO_AGENT_EMERGENCY_STOP ?? "").trim().toLowerCase());
}

type DbError = { code?: string; message?: string } | null | undefined;

/** Bảng/hàm/cột chưa có: dấu hiệu migration chưa được áp dụng. */
export function isMissingSchema(error: DbError): boolean {
  if (!error) return false;
  return ["42P01", "42883", "42703", "PGRST202", "PGRST204", "PGRST205"].includes(String(error.code ?? "")) ||
    /does not exist|could not find the (table|function)|schema cache/i.test(String(error.message ?? ""));
}

const memory = globalThis as unknown as {
  __veximSeoSettings?: SeoAgentSettings;
  __veximSeoUsage?: MemoryUsageRow[];
};

function memorySettings(): SeoAgentSettings {
  memory.__veximSeoSettings ??= { ...DEFAULT_SETTINGS };
  return memory.__veximSeoSettings;
}

function memoryUsage(): MemoryUsageRow[] {
  memory.__veximSeoUsage ??= [];
  return memory.__veximSeoUsage;
}

export interface SettingsState {
  settings: SeoAgentSettings;
  mode: "supabase" | "memory";
  migrationMissing: boolean;
  error: string | null;
}

export async function readSeoSettings(): Promise<SettingsState> {
  const db = getSupabaseClient();
  if (!db) return { settings: memorySettings(), mode: "memory", migrationMissing: false, error: null };
  const { data, error } = await db.from("seo_agent_settings").select("*").eq("id", true).maybeSingle();
  if (error) {
    const missing = isMissingSchema(error);
    if (!missing) console.error("[seo-agent] read settings failed", error.message);
    return { settings: { ...DEFAULT_SETTINGS }, mode: "supabase", migrationMissing: missing, error: missing ? null : "Không đọc được cấu hình AI SEO." };
  }
  return { settings: settingsFromRow(data as Record<string, unknown> | null), mode: "supabase", migrationMissing: false, error: null };
}

export async function writeSeoSettings(value: EditableSettings, actorId: string): Promise<SeoAgentSettings> {
  const updated_at = new Date().toISOString();
  const db = getSupabaseClient();
  if (!db) {
    memory.__veximSeoSettings = { ...value, updated_by: actorId, updated_at };
    return memory.__veximSeoSettings;
  }
  const { data, error } = await db.from("seo_agent_settings")
    .upsert({ id: true, ...value, updated_by: actorId, updated_at }, { onConflict: "id" })
    .select("*").single();
  if (error) {
    if (isMissingSchema(error)) throw new Error(`Chưa chạy migration ${SEO_MIGRATION}.`);
    throw new Error(`Không lưu được cấu hình AI SEO: ${error.message}`);
  }
  return settingsFromRow(data as Record<string, unknown>);
}

export interface UsageRow {
  id?: string;
  feature: string;
  job_id: string | null;
  request_id: string;
  model: string;
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens: number;
  web_search_calls: number;
  reserved_cost_usd: number;
  estimated_cost_usd: number | null;
  pricing_version: string;
  status: "reserved" | "succeeded" | "failed" | "refused";
  error_code: string | null;
  attempts: number;
  duration_ms: number | null;
  created_at: string;
}

const USAGE_COLUMNS = "id, feature, job_id, request_id, model, input_tokens, cached_input_tokens, output_tokens, web_search_calls, reserved_cost_usd, estimated_cost_usd, pricing_version, status, error_code, attempts, duration_ms, created_at";

function normalizeUsage(row: Record<string, unknown>): UsageRow {
  const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
  return {
    ...(row as unknown as UsageRow),
    reserved_cost_usd: n(row.reserved_cost_usd),
    estimated_cost_usd: row.estimated_cost_usd === null || row.estimated_cost_usd === undefined ? null : Number(row.estimated_cost_usd),
  };
}

export interface UsageState {
  rows: UsageRow[];
  migrationMissing: boolean;
  error: string | null;
}

/** Nhật ký dùng AI từ mốc `sinceIso` (mọi tính năng đi qua client chung). */
export async function listAiUsage(sinceIso: string, limit = 200): Promise<UsageState> {
  const db = getSupabaseClient();
  if (!db) {
    const rows = memoryUsage().filter((r) => r.created_at >= sinceIso).slice(-limit).reverse()
      .map((r) => normalizeUsage(r as unknown as Record<string, unknown>));
    return { rows, migrationMissing: false, error: null };
  }
  const { data, error } = await db.from("ai_usage_log").select(USAGE_COLUMNS)
    .gte("created_at", sinceIso).order("created_at", { ascending: false }).limit(Math.min(Math.max(limit, 1), 1000));
  if (error) {
    const missing = isMissingSchema(error);
    if (!missing) console.error("[seo-agent] read usage failed", error.message);
    return { rows: [], migrationMissing: missing, error: missing ? null : "Không đọc được nhật ký dùng AI." };
  }
  return { rows: (data ?? []).map((r) => normalizeUsage(r as Record<string, unknown>)), migrationMissing: false, error: null };
}

export interface BudgetSummary {
  monthStart: string;
  budgetUsd: number;
  /** Đã dùng + đang giữ chỗ (tính theo đúng quy tắc của ai_seo_reserve). */
  spentUsd: number;
  remainingUsd: number;
  requests: number;
  reservedOpen: number;
}

export function summarizeBudget(settings: SeoAgentSettings, rows: UsageRow[], now = new Date()): BudgetSummary {
  const monthStart = monthStartIso(settings.timezone, now);
  const spent = spentUsd(rows as unknown as MemoryUsageRow[], monthStart);
  const seoRows = rows.filter((r) => r.feature.startsWith("seo.") && r.created_at >= monthStart);
  return {
    monthStart,
    budgetUsd: settings.monthly_budget_usd,
    spentUsd: spent,
    remainingUsd: Math.max(0, Math.round((settings.monthly_budget_usd - spent) * 1_000_000) / 1_000_000),
    requests: seoRows.filter((r) => r.status !== "refused").length,
    reservedOpen: seoRows.filter((r) => r.status === "reserved").length,
  };
}

/**
 * Governor cho mọi tính năng "seo.*". Dừng khẩn cấp ở đây KHÔNG ảnh hưởng dịch, chat,
 * chứng nhận hay mùa vụ: các tính năng đó không đi qua governor này.
 */
export function seoGovernor(): AiGovernor {
  const db = getSupabaseClient();
  if (!db) return createMemoryGovernor({ settings: memorySettings, rows: memoryUsage(), envStop: envEmergencyStop });
  return {
    async reserve(input): Promise<ReserveResult> {
      if (!input.feature.startsWith("seo.")) return { ok: false, code: "governor_unavailable", message: "Governor SEO chỉ nhận tính năng seo.*." };
      if (envEmergencyStop()) return { ok: false, code: "emergency_stop", message: refusalMessage("emergency_stop") };
      const { data, error } = await db.rpc("ai_seo_reserve", {
        p_feature: input.feature, p_job_id: input.jobId, p_request_id: input.requestId,
        p_model: input.model, p_reserved_cost_usd: input.reservedCostUsd, p_pricing_version: input.pricingVersion,
      });
      if (error) {
        console.error("[seo-agent] reserve failed", isMissingSchema(error) ? `missing ${SEO_MIGRATION}` : error.message);
        return { ok: false, code: "governor_unavailable", message: refusalMessage("governor_unavailable") };
      }
      const row = (Array.isArray(data) ? data[0] : data) as { ok?: boolean; code?: string } | null;
      if (row?.ok === true) return { ok: true };
      const code = row?.code === "emergency_stop" || row?.code === "agent_disabled" || row?.code === "budget_exceeded" ? row.code : "governor_unavailable";
      return { ok: false, code, message: refusalMessage(code) };
    },
    async settle(input) {
      const { error } = await db.rpc("ai_usage_settle", {
        p_request_id: input.requestId, p_status: input.status, p_error_code: input.errorCode,
        p_input_tokens: input.usage.inputTokens, p_cached_input_tokens: input.usage.cachedInputTokens,
        p_output_tokens: input.usage.outputTokens, p_web_search_calls: input.usage.webSearchCalls,
        p_estimated_cost_usd: input.estimatedCostUsd, p_duration_ms: input.durationMs,
        p_openai_request_id: input.openaiRequestId, p_attempts: input.attempts,
      });
      if (error) throw new Error(`ai_usage_settle: ${error.message}`);
    },
  };
}
