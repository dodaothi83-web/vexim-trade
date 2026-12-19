"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { getSupabaseClient, supabaseStore } from "@/lib/db/supabase";
import { parseInstantAlertForm, type InstantAlertSettings } from "@/lib/rfq/instant-alert-core";
import { loadInstantAlertSettings } from "@/lib/rfq/instant-alert";

export type RfqAlertResult = { ok: boolean; message: string };

async function admin() {
  const session = await getSession();
  const db = getSupabaseClient();
  if (!session || session.role !== "admin" || !db) return null;
  // Kiểm tra lại trong CSDL: chỉ quản trị viên đang hoạt động mới được đổi cấu hình gửi thư.
  const user = await supabaseStore.getUser(session.uid);
  if (!user?.is_active || user.role !== "admin" || user.email.trim().toLowerCase() !== session.email.trim().toLowerCase()) return null;
  return { db, user };
}

export async function saveRfqInstantAlertSettings(_previous: RfqAlertResult, fd: FormData): Promise<RfqAlertResult> {
  try {
    const access = await admin();
    if (!access) return { ok: false, message: "Không xác nhận được quyền quản trị hoặc kết nối cơ sở dữ liệu." };
    const values: InstantAlertSettings | null = parseInstantAlertForm(
      typeof fd.get("enabled") === "string" ? String(fd.get("enabled")) : null,
      typeof fd.get("max_per_supplier_per_day") === "string" ? String(fd.get("max_per_supplier_per_day")) : null,
    );
    if (!values) return { ok: false, message: "Hạn mức mỗi nhà cung cấp mỗi ngày phải là số từ 1 đến 10." };
    const before = await loadInstantAlertSettings();
    const { error } = await access.db.from("rfq_alert_settings").update({
      instant_enabled: values.enabled,
      max_per_supplier_per_day: values.maxPerSupplierPerDay,
      updated_at: new Date().toISOString(),
    }).eq("singleton", true);
    if (error) throw new Error(error.message);
    await supabaseStore.addAuditLog({ actor_id: access.user.id, actor_email: access.user.email,
      entity: "settings", entity_id: "rfq_instant_alerts", action: "rfq_instant_alerts.updated",
      before: { enabled: before.enabled, max_per_supplier_per_day: before.maxPerSupplierPerDay },
      after: { enabled: values.enabled, max_per_supplier_per_day: values.maxPerSupplierPerDay },
    }).catch((err) => console.error("[rfq-alert] settings audit", err));
    revalidatePath("/crm/settings/rfq-alerts");
    return { ok: true, message: values.enabled
      ? `Đã bật. Mỗi nhà cung cấp nhận tối đa ${values.maxPerSupplierPerDay} thông báo ngay mỗi ngày.`
      : "Đã tắt. RFQ chung mới sẽ không gửi thông báo ngay; bản tổng hợp hằng ngày vẫn chạy." };
  } catch (error) {
    console.error("[rfq-alert] settings update", error);
    return { ok: false, message: "Chưa lưu được cấu hình. Kiểm tra kết nối và migration 20270115." };
  }
}
