"use server";

import { revalidatePath } from "next/cache";

import { getStore } from "@/lib/db";
import { getSession, guard } from "@/lib/auth/session";
import { isMissingSchemaError, parseStudioSettings } from "@/lib/content-studio/settings-core";

export type StudioActionResult = { ok: boolean; message: string };

const SCHEMA_MESSAGE = "Cơ sở dữ liệu chưa được cập nhật nên chưa lưu được. Báo người phụ trách kỹ thuật.";
const SAVE_FAILED = "Không lưu được cấu hình. Vui lòng thử lại.";

function refresh() {
  revalidatePath("/crm/content-studio");
  revalidatePath("/crm/content-studio/settings");
}

/** Lưu lịch, ngân sách và tạm dừng tự động hóa. Chỉ người có quyền seo.manage. */
export async function saveStudioSettingsAction(_previous: StudioActionResult, formData: FormData): Promise<StudioActionResult> {
  const gate = await guard("seo.manage");
  if (gate) return { ok: false, message: gate.message };

  const parsed = parseStudioSettings({
    automation_paused: formData.get("automation_paused") as string | null,
    auto_generate_enabled: formData.get("auto_generate_enabled") as string | null,
    weekly_post_target: formData.get("weekly_post_target") as string | null,
    publish_weekdays: formData.getAll("publish_weekdays").map(String),
    run_hour: formData.get("run_hour") as string | null,
    monthly_budget_usd: formData.get("monthly_budget_usd") as string | null,
    ai_model: formData.get("ai_model") as string | null,
  });
  if (!parsed.ok) return { ok: false, message: parsed.errors.join(" ") };

  const session = await getSession();
  try {
    const store = getStore();
    const before = await store.getStudioSettings();
    const after = await store.saveStudioSettings(parsed.values, session?.name ?? null);
    await store.addAuditLog({
      actor_email: session?.email ?? null,
      entity: "content_studio",
      entity_id: "default",
      action: "content_studio.settings_updated",
      before: before ? { ...parsed.values, automation_paused: before.automation_paused, auto_generate_enabled: before.auto_generate_enabled } : null,
      after: { ...parsed.values, automation_paused: after.automation_paused },
    }).catch(() => undefined);
  } catch (error) {
    if (isMissingSchemaError(error)) return { ok: false, message: SCHEMA_MESSAGE };
    console.error("[content-studio] lưu cấu hình thất bại");
    return { ok: false, message: SAVE_FAILED };
  }
  refresh();
  return { ok: true, message: "Đã lưu cấu hình." };
}

/**
 * Dừng khẩn cấp hoặc mở lại. Mở lại bắt buộc tích xác nhận.
 * Dừng khẩn cấp không ảnh hưởng dịch thuật, tin nhắn hay kiểm tra chứng nhận.
 */
export async function setStudioEmergencyStopAction(_previous: StudioActionResult, formData: FormData): Promise<StudioActionResult> {
  const gate = await guard("seo.manage");
  if (gate) return { ok: false, message: gate.message };

  const stop = formData.get("intent") === "stop";
  if (!stop && formData.get("confirm") !== "on") {
    return { ok: false, message: "Tích ô xác nhận trước khi mở lại Content Studio." };
  }

  const session = await getSession();
  const now = new Date().toISOString();
  try {
    const store = getStore();
    await store.saveStudioSettings(
      {
        emergency_stopped: stop,
        emergency_stopped_at: stop ? now : null,
        emergency_stopped_by: stop ? session?.name ?? null : null,
      },
      session?.name ?? null,
    );
    await store.addAuditLog({
      actor_email: session?.email ?? null,
      entity: "content_studio",
      entity_id: "default",
      action: stop ? "content_studio.emergency_stop" : "content_studio.emergency_resume",
      before: null,
      after: { emergency_stopped: stop },
    }).catch(() => undefined);
  } catch (error) {
    if (isMissingSchemaError(error)) return { ok: false, message: SCHEMA_MESSAGE };
    console.error("[content-studio] đổi trạng thái dừng khẩn cấp thất bại");
    return { ok: false, message: SAVE_FAILED };
  }
  refresh();
  return {
    ok: true,
    message: stop ? "Đã dừng khẩn cấp. Mọi yêu cầu AI của Content Studio đang bị chặn." : "Đã mở lại Content Studio.",
  };
}
