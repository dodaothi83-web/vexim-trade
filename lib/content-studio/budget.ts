import { STUDIO_UTC_OFFSET_HOURS } from "./constants";

/**
 * Đầu tháng theo giờ Việt Nam, trả về ISO (UTC). Dùng làm mốc cho ngân sách tháng.
 */
export function monthStartIso(now: Date): string {
  const shifted = new Date(now.getTime() + STUDIO_UTC_OFFSET_HOURS * 3600_000);
  const startUtc = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), 1) - STUDIO_UTC_OFFSET_HOURS * 3600_000;
  return new Date(startUtc).toISOString();
}

export interface BudgetDecision {
  allowed: boolean;
  remainingUsd: number;
}

/** Quyết định có cho gọi AI hay không: chi đã dùng + ước tính không được vượt ngân sách. */
export function decideBudget(spentUsd: number, estimateUsd: number, limitUsd: number): BudgetDecision {
  const remainingUsd = Math.max(0, roundUsd(limitUsd - spentUsd));
  return { allowed: spentUsd + estimateUsd <= limitUsd, remainingUsd };
}

export function roundUsd(value: number): number {
  return Math.round(value * 1e4) / 1e4;
}
