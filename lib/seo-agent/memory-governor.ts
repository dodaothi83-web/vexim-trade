import type { AiGovernor, ReserveInput, ReserveResult, SettleInput } from "@/lib/ai/openai-client";
import { roundUsd } from "@/lib/ai/pricing";
import { monthStartIso, type SeoAgentSettings } from "@/lib/seo-agent/settings-schema";

/**
 * Governor trong bộ nhớ: cùng quy tắc với hàm SQL ai_seo_reserve, dùng cho kiểm thử và
 * chế độ demo không có Supabase. Hàng đợi promise bảo đảm các lần giữ chỗ chạy nối tiếp.
 * Không dùng ở production (mỗi instance có bộ nhớ riêng).
 */

export interface MemoryUsageRow {
  feature: string;
  job_id: string | null;
  request_id: string;
  model: string;
  reserved_cost_usd: number;
  estimated_cost_usd: number | null;
  pricing_version: string;
  status: "reserved" | "succeeded" | "failed" | "refused";
  error_code: string | null;
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens: number;
  web_search_calls: number;
  attempts: number;
  duration_ms: number | null;
  openai_request_id: string | null;
  created_at: string;
}

export function spentUsd(rows: MemoryUsageRow[], sinceIso: string): number {
  return roundUsd(rows
    .filter((r) => r.feature.startsWith("seo.") && r.status !== "refused" && r.created_at >= sinceIso)
    .reduce((sum, r) => sum + (r.status === "reserved" ? r.reserved_cost_usd : r.estimated_cost_usd ?? 0), 0));
}

export function createMemoryGovernor(options: {
  settings: () => SeoAgentSettings;
  rows?: MemoryUsageRow[];
  now?: () => Date;
  envStop?: () => boolean;
}): AiGovernor & { rows: MemoryUsageRow[] } {
  const rows = options.rows ?? [];
  const now = options.now ?? (() => new Date());
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(work: () => Promise<T> | T): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  return {
    rows,
    reserve(input: ReserveInput): Promise<ReserveResult> {
      return serial(() => {
        if (!input.feature.startsWith("seo.")) throw new Error("SEO governor only handles seo.* features");
        const s = options.settings();
        const stop = options.envStop?.() || s.emergency_stop;
        const spent = spentUsd(rows, monthStartIso(s.timezone, now()));
        const code = stop ? "emergency_stop" : !s.enabled ? "agent_disabled"
          : roundUsd(spent + input.reservedCostUsd) > s.monthly_budget_usd ? "budget_exceeded" : null;
        const base = {
          feature: input.feature, job_id: input.jobId, request_id: input.requestId, model: input.model,
          pricing_version: input.pricingVersion, input_tokens: 0, cached_input_tokens: 0, output_tokens: 0,
          web_search_calls: 0, attempts: 0, duration_ms: null, openai_request_id: null, created_at: now().toISOString(),
        };
        if (code) {
          rows.push({ ...base, reserved_cost_usd: 0, estimated_cost_usd: 0, status: "refused", error_code: code });
          return { ok: false as const, code, message: refusalMessage(code) };
        }
        rows.push({ ...base, reserved_cost_usd: input.reservedCostUsd, estimated_cost_usd: null, status: "reserved", error_code: null });
        return { ok: true as const };
      });
    },
    settle(input: SettleInput): Promise<void> {
      return serial(() => {
        const row = rows.find((r) => r.request_id === input.requestId && r.status === "reserved");
        if (!row) return;
        Object.assign(row, {
          status: input.status, error_code: input.errorCode, estimated_cost_usd: input.estimatedCostUsd,
          input_tokens: input.usage.inputTokens, cached_input_tokens: input.usage.cachedInputTokens,
          output_tokens: input.usage.outputTokens, web_search_calls: input.usage.webSearchCalls,
          attempts: input.attempts, duration_ms: input.durationMs, openai_request_id: input.openaiRequestId,
        });
      });
    },
  };
}

export function refusalMessage(code: "emergency_stop" | "agent_disabled" | "budget_exceeded" | "governor_unavailable"): string {
  switch (code) {
    case "emergency_stop": return "AI SEO đang bị dừng khẩn cấp.";
    case "agent_disabled": return "AI SEO Manager đang tắt.";
    case "budget_exceeded": return "Đã chạm ngân sách AI SEO của tháng.";
    default: return "Không kiểm được ngân sách AI SEO.";
  }
}
