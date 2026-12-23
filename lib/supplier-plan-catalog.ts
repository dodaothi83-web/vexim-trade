import "server-only";

import { cache } from "react";

import { getSupabaseClient } from "@/lib/db/supabase";
import { DEFAULT_PLAN_CATALOG, isSupplierPlan, type SupplierPlanCatalog, type SupplierPlanCatalogEntry, type SupplierPlanPrice } from "@/lib/supplier-plans";

export const PLAN_FEATURE_MAX = 12;
export const PLAN_FEATURE_LENGTH = 200;
export const PLAN_PRICE_MAX = 6;
/** Trần cứng cho số email RFQ chung ngay mỗi ngày của một gói (CRM không nhập vượt mức này). */
export const INSTANT_ALERTS_PER_DAY_MAX = 50;

/** Đọc một dòng bảng gói; dữ liệu hỏng thì trả null để dùng giá trị mặc định của gói đó. */
export function normalizePlanRow(row: Record<string, unknown>): SupplierPlanCatalogEntry | null {
  if (!isSupplierPlan(row.plan) || typeof row.name !== "string" || !row.name.trim()) return null;
  const features = Array.isArray(row.features)
    ? row.features.filter((f): f is string => typeof f === "string" && !!f.trim()).map((f) => f.trim().slice(0, PLAN_FEATURE_LENGTH)).slice(0, PLAN_FEATURE_MAX)
    : [];
  const prices: SupplierPlanPrice[] = Array.isArray(row.prices)
    ? row.prices.flatMap((p) => {
      const item = p as { months?: unknown; price_vnd?: unknown };
      const months = Number(item?.months), price = Number(item?.price_vnd);
      return Number.isInteger(months) && months > 0 && months <= 120 && Number.isFinite(price) && price >= 0 ? [{ months, price_vnd: Math.round(price) }] : [];
    }).sort((a, b) => a.months - b.months).slice(0, PLAN_PRICE_MAX)
    : [];
  const max = row.max_products === null || row.max_products === undefined ? null : Number(row.max_products);
  const slots = row.max_quote_slots_month === null || row.max_quote_slots_month === undefined ? null : Number(row.max_quote_slots_month);
  const instant = Number(row.instant_alerts_per_day);
  const instantAlertsPerDay = Number.isInteger(instant) && instant >= 0 && instant <= INSTANT_ALERTS_PER_DAY_MAX
    ? instant : DEFAULT_PLAN_CATALOG[row.plan].instantAlertsPerDay;
  return {
    plan: row.plan, name: row.name.trim().slice(0, 60), summary: typeof row.summary === "string" ? row.summary.trim().slice(0, 300) : "",
    features, prices, maxProducts: max !== null && Number.isInteger(max) && max > 0 ? max : null,
    richContent: row.rich_content === true,
    quoteSlotsPerMonth: slots !== null && Number.isInteger(slots) && slots >= 0 ? slots : null,
    instantAlertsPerDay,
    videoMinutes: row.video_minutes === null ? null : Number.isInteger(Number(row.video_minutes)) && Number(row.video_minutes) >= 0 ? Number(row.video_minutes) : DEFAULT_PLAN_CATALOG[row.plan].videoMinutes,
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : null,
  };
}

/** Bảng gói hiện hành; ném lỗi khi có CSDL mà không đọc được. Chưa có CSDL (chạy cục bộ) thì dùng giá trị mặc định. */
export async function loadPlanCatalog(): Promise<SupplierPlanCatalog> {
  const catalog: SupplierPlanCatalog = { ...DEFAULT_PLAN_CATALOG };
  const db = getSupabaseClient();
  if (!db) return catalog;
  const { data, error } = await db.from("supplier_plan_catalog").select("*");
  if (error || !Array.isArray(data)) throw new Error(error?.message ?? "no data");
  for (const row of data) {
    const entry = normalizePlanRow(row as Record<string, unknown>);
    if (entry) catalog[entry.plan] = entry;
  }
  return catalog;
}

/**
 * Như loadPlanCatalog nhưng không ném lỗi: chưa đọc được bảng gói thì dùng giá trị mặc định,
 * để cổng nhà cung cấp và CRM không trắng trang; trigger trong CSDL vẫn là lớp chặn cuối.
 */
export const readPlanCatalog = cache(async function readPlanCatalog(): Promise<SupplierPlanCatalog> {
  try {
    return await loadPlanCatalog();
  } catch (error) {
    console.error("[plan-catalog] using defaults", error);
    return { ...DEFAULT_PLAN_CATALOG };
  }
});

/** Ghi một lần bật/gia hạn gói trả phí. Không có CSDL (chạy cục bộ) thì bỏ qua. */
export async function recordPlanActivation(input: {
  supplierId: string; plan: "premium" | "pro"; months: number | null; amountVnd: number | null; expiresAt: string | null; actorId: string;
}): Promise<void> {
  const db = getSupabaseClient();
  if (!db) return;
  const { error } = await db.from("supplier_plan_activations").insert({
    supplier_id: input.supplierId, plan: input.plan, months: input.months, amount_vnd: input.amountVnd,
    expires_at: input.expiresAt, created_by: /^[0-9a-f-]{36}$/i.test(input.actorId) ? input.actorId : null,
  });
  if (error) throw new Error(error.message);
}

export interface PlanActivation {
  id: string; supplier_id: string; plan: "premium" | "pro"; months: number | null;
  amount_vnd: number | null; starts_at: string; expires_at: string | null; created_at: string;
  /** Nhân viên bấm Mở gói (null với dòng cũ hoặc do hệ thống). */
  created_by: string | null;
}

/** Các lần bật/gia hạn gói gần nhất (mới nhất trước), cho báo cáo ở /crm/plans. */
export async function listPlanActivations(limit = 1000): Promise<PlanActivation[]> {
  const db = getSupabaseClient();
  if (!db) return [];
  const { data, error } = await db.from("supplier_plan_activations")
    .select("id,supplier_id,plan,months,amount_vnd,starts_at,expires_at,created_at,created_by")
    .order("created_at", { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({ ...row, amount_vnd: row.amount_vnd === null ? null : Number(row.amount_vnd) })) as PlanActivation[];
}
