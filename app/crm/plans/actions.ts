"use server";

import { revalidatePath } from "next/cache";

import { getSession } from "@/lib/auth/session";
import { getSupabaseClient } from "@/lib/db/supabase";
import { getStore } from "@/lib/db";
import { INSTANT_ALERTS_PER_DAY_MAX, PLAN_FEATURE_LENGTH, PLAN_FEATURE_MAX, PLAN_PRICE_MAX } from "@/lib/supplier-plan-catalog";
import { isSupplierPlan } from "@/lib/supplier-plans";
import { LANG_PAGE_LANGS, langPageRenderPath } from "@/lib/public/lang-page-route";
import { revalidatePublicCatalog } from "@/lib/public/revalidate-public";

export type PlanCatalogResult = { ok: boolean; message: string } | null;

/**
 * Quản trị sửa nội dung một gói: tên, mô tả ngắn, quyền lợi, bảng giá, số sản phẩm tối đa và
 * quyền dùng nội dung A+ (ảnh, video trong mô tả chi tiết). Số sản phẩm tối đa có hiệu lực ngay (trigger tạo sản phẩm đọc bảng này);
 * hạ mức không ẩn sản phẩm đã có.
 */
export async function savePlanCatalogAction(_previous: PlanCatalogResult, form: FormData): Promise<PlanCatalogResult> {
  const session = await getSession();
  if (!session || session.role !== "admin") return { ok: false, message: "Chỉ quản trị viên được sửa gói." };
  const plan = form.get("plan");
  if (!isSupplierPlan(plan)) return { ok: false, message: "Gói không hợp lệ." };
  const name = String(form.get("name") ?? "").trim();
  if (!name || name.length > 60) return { ok: false, message: "Tên gói cần 1–60 ký tự." };
  const summary = String(form.get("summary") ?? "").trim();
  if (summary.length > 300) return { ok: false, message: "Mô tả ngắn tối đa 300 ký tự." };
  const features = String(form.get("features") ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (features.length > PLAN_FEATURE_MAX) return { ok: false, message: `Tối đa ${PLAN_FEATURE_MAX} dòng quyền lợi.` };
  if (features.some((line) => line.length > PLAN_FEATURE_LENGTH)) return { ok: false, message: `Mỗi dòng quyền lợi tối đa ${PLAN_FEATURE_LENGTH} ký tự.` };
  const rawMax = String(form.get("max_products") ?? "").trim();
  if (rawMax && !/^\d{1,6}$/.test(rawMax)) return { ok: false, message: "Số sản phẩm tối đa chỉ gồm chữ số; để trống là không giới hạn." };
  const maxProducts = rawMax ? Number(rawMax) : null;
  if (maxProducts !== null && maxProducts < 1) return { ok: false, message: "Số sản phẩm tối đa phải từ 1 trở lên." };
  const richContent = form.get("rich_content") === "yes";
  const rawVideo = String(form.get("video_minutes") ?? "").trim();
  if (rawVideo && !/^\d{1,5}$/.test(rawVideo)) return { ok: false, message: "Tổng số phút video chỉ gồm chữ số; để trống là không giới hạn." };
  const videoMinutes = rawVideo ? Number(rawVideo) : null;
  const rawSlots = String(form.get("max_quote_slots_month") ?? "").trim();
  if (rawSlots && !/^\d{1,4}$/.test(rawSlots)) return { ok: false, message: "Lượt báo giá RFQ chung mỗi tháng chỉ gồm chữ số; để trống là không giới hạn." };
  const quoteSlots = rawSlots ? Number(rawSlots) : null;
  const rawInstant = String(form.get("instant_alerts_per_day") ?? "").trim();
  if (!/^\d{1,2}$/.test(rawInstant) || Number(rawInstant) > INSTANT_ALERTS_PER_DAY_MAX)
    return { ok: false, message: `Email RFQ chung ngay mỗi ngày là số từ 0 đến ${INSTANT_ALERTS_PER_DAY_MAX}; 0 là gói không nhận email ngay.` };
  const instantAlertsPerDay = Number(rawInstant);

  const months = form.getAll("price_months").map((v) => String(v).trim());
  const amounts = form.getAll("price_vnd").map((v) => String(v).replace(/[^\d]/g, ""));
  const prices: Array<{ months: number; price_vnd: number }> = [];
  for (let i = 0; i < months.length; i++) {
    if (!months[i] && !amounts[i]) continue;
    const m = Number(months[i]), price = Number(amounts[i]);
    if (!/^\d{1,3}$/.test(months[i]) || m < 1 || m > 120 || !amounts[i] || !Number.isFinite(price))
      return { ok: false, message: "Mỗi dòng giá cần số tháng (1–120) và số tiền." };
    if (prices.some((p) => p.months === m)) return { ok: false, message: `Thời hạn ${m} tháng bị trùng.` };
    prices.push({ months: m, price_vnd: price });
  }
  if (prices.length > PLAN_PRICE_MAX) return { ok: false, message: `Tối đa ${PLAN_PRICE_MAX} mức giá.` };
  prices.sort((a, b) => a.months - b.months);

  const db = getSupabaseClient();
  if (!db) return { ok: false, message: "Chưa kết nối cơ sở dữ liệu." };
  const row = { plan, name, summary, features, prices, max_products: maxProducts, rich_content: richContent, video_minutes: videoMinutes,
    max_quote_slots_month: quoteSlots,
    instant_alerts_per_day: instantAlertsPerDay,
    updated_at: new Date().toISOString(), updated_by: /^[0-9a-f-]{36}$/i.test(session.uid) ? session.uid : null };
  const { error } = await db.from("supplier_plan_catalog").upsert(row, { onConflict: "plan" });
  if (error) {
    console.error("[plan-catalog] save failed", error);
    return { ok: false, message: /relation|does not exist|schema cache/i.test(error.message)
      ? "Chưa có bảng gói. Chạy migration 20261129_supplier_plan_catalog.sql rồi thử lại."
      : "Chưa lưu được gói. Thử lại sau ít phút." };
  }
  await getStore().addAuditLog({ actor_id: session.uid, actor_email: session.email, entity: "supplier_plan", entity_id: plan,
    action: "supplier_plan.catalog_updated", before: null, after: row }).catch((e) => console.error("[plan-catalog] audit", e));
  revalidatePublicCatalog();
  revalidatePath("/crm/plans");
  revalidatePath("/crm/plans/catalog");
  revalidatePath("/supplier/portal", "layout");
  // Trang so sánh gói công khai (bản dựng sẵn vi và en).
  for (const lang of LANG_PAGE_LANGS) revalidatePath(langPageRenderPath("/for-suppliers/plans", lang));
  return { ok: true, message: `Đã lưu gói ${name}.` };
}
