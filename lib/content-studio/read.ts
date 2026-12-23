import "server-only";

import { getStore } from "@/lib/db";
import type { AiUsageLog, SeoAgentSettings } from "@/lib/types";
import { isMissingSchemaError } from "./settings-core";
import { monthStartIso } from "./budget";

/**
 * Đọc dữ liệu Content Studio cho giao diện. Phân biệt rõ:
 *  - ok: đọc được (kể cả khi bằng 0 — 0 là số đo thật);
 *  - needs_setup: cơ sở dữ liệu chưa được cập nhật (thiếu bảng);
 *  - unavailable: lỗi tạm thời, không biết giá trị. Không được hiện 0 thay cho "không biết".
 */
export type StudioRead<T> =
  | { state: "ok"; value: T }
  | { state: "needs_setup" }
  | { state: "unavailable" };

async function read<T>(work: () => Promise<T>, label: string): Promise<StudioRead<T>> {
  try {
    return { state: "ok", value: await work() };
  } catch (error) {
    if (isMissingSchemaError(error)) return { state: "needs_setup" };
    console.error(`[content-studio] không đọc được ${label}`, error instanceof Error ? error.name : "unknown");
    return { state: "unavailable" };
  }
}

export function loadStudioSettings(): Promise<StudioRead<SeoAgentSettings | null>> {
  return read(() => getStore().getStudioSettings(), "cấu hình");
}

export interface AiSpendSummary {
  spentUsd: number;
  calls: number;
  blocked: number;
}

/** Chi phí AI trong tháng hiện tại theo giờ Việt Nam. */
export function loadMonthlyAiSpend(now: Date = new Date()): Promise<StudioRead<AiSpendSummary>> {
  return read(async () => {
    const rows: AiUsageLog[] = await getStore().listAiUsage({ since: monthStartIso(now), limit: 1000 });
    let spentUsd = 0;
    let calls = 0;
    let blocked = 0;
    for (const row of rows) {
      if (row.status === "blocked") {
        blocked += 1;
        continue;
      }
      calls += 1;
      spentUsd += row.status === "reserved" ? row.reserved_usd ?? 0 : row.cost_usd ?? 0;
    }
    return { spentUsd: Math.round(spentUsd * 1e4) / 1e4, calls, blocked };
  }, "chi phí AI");
}

export function loadRecentAiUsage(limit = 20): Promise<StudioRead<AiUsageLog[]>> {
  return read(() => getStore().listAiUsage({ limit }), "nhật ký AI");
}
