"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { getSupabaseClient, supabaseStore } from "@/lib/db/supabase";
import { parseInstantAlertForm, type InstantAlertSettings } from "@/lib/rfq/instant-alert-core";
import { loadInstantAlertSettings } from "@/lib/rfq/instant-alert";
import { getStore } from "@/lib/db";
import { backfillBoardTranslations } from "@/lib/rfq/board-translate-backfill";
import { revalidatePublicBoard } from "@/lib/public/revalidate-board";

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
    const values: InstantAlertSettings = parseInstantAlertForm(
      typeof fd.get("enabled") === "string" ? String(fd.get("enabled")) : null,
    );
    const before = await loadInstantAlertSettings();
    const { error } = await access.db.from("rfq_alert_settings").update({
      instant_enabled: values.enabled,
      updated_at: new Date().toISOString(),
    }).eq("singleton", true);
    if (error) throw new Error(error.message);
    await supabaseStore.addAuditLog({ actor_id: access.user.id, actor_email: access.user.email,
      entity: "settings", entity_id: "rfq_instant_alerts", action: "rfq_instant_alerts.updated",
      before: { enabled: before.enabled }, after: { enabled: values.enabled },
    }).catch((err) => console.error("[rfq-alert] settings audit", err));
    revalidatePath("/crm/settings/rfq-alerts");
    return { ok: true, message: values.enabled
      ? "Đã bật. Số email mỗi ngày theo từng gói, chỉnh ở Gói thành viên."
      : "Đã tắt. RFQ chung mới sẽ không gửi thông báo ngay; bản tổng hợp hằng ngày vẫn chạy." };
  } catch (error) {
    console.error("[rfq-alert] settings update", error);
    return { ok: false, message: "Chưa lưu được cấu hình. Kiểm tra kết nối và migration 20270115." };
  }
}

export type BoardTranslateResult = { ok: boolean; message: string };

/** Dịch lại bài đang mở chưa có bản dịch, tối đa 9 bài mỗi lượt. Chỉ quản trị viên. */
export async function translateOpenBoardPostsAction(_previous: BoardTranslateResult, _fd: FormData): Promise<BoardTranslateResult> {
  try {
    const access = await admin();
    if (!access) return { ok: false, message: "Không xác nhận được quyền quản trị." };
    if (!process.env.OPENAI_API_KEY?.trim()) return { ok: false, message: "Chưa có khoá OPENAI_API_KEY trên môi trường này, chưa dịch được." };
    const result = await backfillBoardTranslations(getStore(), 9);
    await supabaseStore.addAuditLog({ actor_id: access.user.id, actor_email: access.user.email,
      entity: "rfq", entity_id: "board_translations", action: "rfq_board_translations.backfill",
      before: null, after: { translated: result.translated, failed: result.failed, remaining: result.remaining },
    }).catch((err) => console.error("[board-translate] backfill audit", err));
    revalidatePath("/supplier/portal/board");
    revalidatePublicBoard();
    const tail = result.remaining > 0 ? ` Còn ${result.remaining} bài; bấm lại để dịch tiếp.` : " Đã dịch hết bài đang mở.";
    return { ok: true, message: `Đã dịch ${result.translated} bài, lỗi ${result.failed} bài.${tail}` };
  } catch (error) {
    console.error("[board-translate] backfill", error);
    return { ok: false, message: "Chưa dịch được. Kiểm tra kết nối rồi thử lại." };
  }
}
