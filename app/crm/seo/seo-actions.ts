"use server";

import { revalidatePath } from "next/cache";

import { getSession, guard } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { changedFields, validateSettings } from "@/lib/seo-agent/settings-schema";
import { readSeoSettings, writeSeoSettings } from "@/lib/seo-agent/store";

export type SeoActionResult = { ok: true; message: string } | { ok: false; message: string };

function refresh() {
  revalidatePath("/crm/seo");
  revalidatePath("/crm/seo/settings");
  revalidatePath("/crm/seo/usage");
}

/** Lưu cấu hình AI SEO Manager. Chỉ seo.manage; mọi thay đổi ghi audit_log. */
export async function saveSeoSettingsAction(fd: FormData): Promise<SeoActionResult> {
  const gate = await guard("seo.manage");
  if (gate) return gate;
  const session = await getSession();
  if (!session) return { ok: false, message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." };

  const raw: Record<string, unknown> = {};
  for (const [key, value] of fd.entries()) if (typeof value === "string") raw[key] = value;
  const checked = validateSettings(raw);
  if (!checked.ok) return { ok: false, message: checked.errors.join(" ") };

  const state = await readSeoSettings();
  if (state.migrationMissing) return { ok: false, message: "Chưa chạy migration AI SEO trên database nên chưa lưu được cấu hình." };
  if (state.error) return { ok: false, message: state.error };
  const diff = changedFields(state.settings, checked.value);
  if (Object.keys(diff).length === 0) return { ok: true, message: "Không có thay đổi." };

  try {
    await writeSeoSettings(checked.value, session.uid);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Không lưu được cấu hình." };
  }
  const before = Object.fromEntries(Object.keys(diff).map((k) => [k, state.settings[k as keyof typeof state.settings]]));
  try {
    await getStore().addAuditLog({
      actor_id: session.uid, actor_email: session.email, entity: "seo_agent_settings", entity_id: "singleton",
      action: "seo.settings_updated", before, after: diff,
    });
  } catch (error) {
    console.error("[seo-agent] audit log failed", (error as Error)?.message);
  }
  refresh();
  return { ok: true, message: "Đã lưu cấu hình." };
}

/** Bật/tắt dừng khẩn cấp cho các tính năng AI SEO (không ảnh hưởng dịch, chat, chứng nhận). */
export async function setSeoEmergencyStopAction(stop: boolean): Promise<SeoActionResult> {
  const gate = await guard("seo.manage");
  if (gate) return gate;
  const session = await getSession();
  if (!session) return { ok: false, message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." };
  if (typeof stop !== "boolean") return { ok: false, message: "Giá trị không hợp lệ." };

  const state = await readSeoSettings();
  if (state.migrationMissing) return { ok: false, message: "Chưa chạy migration AI SEO trên database. Có thể đặt biến SEO_AGENT_EMERGENCY_STOP=true để dừng." };
  if (state.error) return { ok: false, message: state.error };
  if (state.settings.emergency_stop === stop) return { ok: true, message: stop ? "AI SEO đang dừng." : "AI SEO đang chạy bình thường." };

  const { updated_by: _by, updated_at: _at, ...current } = state.settings;
  try {
    await writeSeoSettings({ ...current, emergency_stop: stop }, session.uid);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Không đổi được trạng thái dừng." };
  }
  try {
    await getStore().addAuditLog({
      actor_id: session.uid, actor_email: session.email, entity: "seo_agent_settings", entity_id: "singleton",
      action: stop ? "seo.emergency_stop_on" : "seo.emergency_stop_off",
      before: { emergency_stop: !stop }, after: { emergency_stop: stop },
    });
  } catch (error) {
    console.error("[seo-agent] audit log failed", (error as Error)?.message);
  }
  refresh();
  return { ok: true, message: stop ? "Đã dừng khẩn cấp AI SEO." : "Đã bỏ dừng khẩn cấp." };
}
