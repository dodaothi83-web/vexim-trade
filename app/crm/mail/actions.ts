"use server";

import { revalidatePath } from "next/cache";

import { getSession } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { getStore } from "@/lib/db";
import { blockKeyFor } from "@/lib/mail/sender-trust";

type Result = { ok: boolean; message: string };

/**
 * "Đánh dấu rác" trong Hộp thư: thêm tên miền người gửi (hoặc đúng địa chỉ nếu là hộp thư miễn phí)
 * vào danh sách rác. Thư cũ và thư sau vẫn được lưu, chỉ không hiện ở hộp chính và không báo nhân viên.
 * Áp cho cả đội nên chỉ quản trị viên được bấm; không chặn tên miền của liên hệ đã có trong hệ thống.
 */
async function admin(): Promise<{ uid: string; email: string | null } | string> {
  const session = await getSession();
  if (!session) return "Phiên đăng nhập đã hết hạn.";
  if (session.role !== "admin" || !hasPermission(session.role, "mail.send")) return "Chỉ quản trị viên được đánh dấu rác.";
  return { uid: session.uid, email: session.email };
}

export async function blockMailSenderAction(from: string): Promise<Result> {
  try {
    const staff = await admin();
    if (typeof staff === "string") return { ok: false, message: staff };
    const key = typeof from === "string" && from.length <= 320 ? blockKeyFor(from) : null;
    if (!key) return { ok: false, message: "Không đọc được địa chỉ người gửi." };
    if (key === "veximtrade.com" || key.endsWith("@veximtrade.com")) return { ok: false, message: "Không chặn được địa chỉ của Vexim." };

    const store = getStore();
    const [buyers, prospects, suppliers] = await Promise.all([
      store.listBuyers(), store.listProspects().catch(() => []), store.listSuppliers(),
    ]);
    const contactKeys = [...buyers, ...prospects, ...suppliers].map((c) => blockKeyFor(c.email ?? null)).filter(Boolean);
    if (contactKeys.includes(key)) {
      return { ok: false, message: "Tên miền này có liên hệ trong hệ thống nên không chặn được." };
    }

    await store.blockMailSender({ pattern: key, sampleFrom: from.slice(0, 320), staffId: staff.uid });
    await store.addAuditLog({
      actor_id: staff.uid, actor_email: staff.email, entity: "mail", entity_id: key,
      action: "mail.sender_blocked", before: null, after: { pattern: key, sample_from: from.slice(0, 320) },
    }).catch((error) => console.error("[mail-block] audit log failed", error));
    revalidatePath("/crm/mail");
    return { ok: true, message: key.includes("@") ? `Đã chặn ${key}.` : `Đã chặn mọi thư từ @${key}.` };
  } catch (error) {
    console.error("[mail-block] block failed", error);
    return { ok: false, message: "Chưa chặn được. Tải lại trang và thử lại." };
  }
}

export async function unblockMailSenderAction(pattern: string): Promise<Result> {
  try {
    const staff = await admin();
    if (typeof staff === "string") return { ok: false, message: staff };
    const key = typeof pattern === "string" ? pattern.trim().toLowerCase().slice(0, 254) : "";
    if (!key) return { ok: false, message: "Thiếu người gửi cần bỏ chặn." };
    const store = getStore();
    const removed = await store.unblockMailSender(key);
    if (!removed) return { ok: false, message: "Người gửi này không còn trong danh sách rác." };
    await store.addAuditLog({
      actor_id: staff.uid, actor_email: staff.email, entity: "mail", entity_id: key,
      action: "mail.sender_unblocked", before: { pattern: key }, after: null,
    }).catch((error) => console.error("[mail-block] audit log failed", error));
    revalidatePath("/crm/mail");
    return { ok: true, message: "Đã bỏ chặn. Thư sẽ hiện lại ở mục Chưa xác định." };
  } catch (error) {
    console.error("[mail-block] unblock failed", error);
    return { ok: false, message: "Chưa bỏ chặn được. Tải lại trang và thử lại." };
  }
}
