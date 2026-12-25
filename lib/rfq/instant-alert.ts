import "server-only";

import brandColors from "@/lib/brand/colors.json";
import { FROM_ADDRESS } from "@/lib/config";
import { getSupabaseClient } from "@/lib/db/supabase";
import type { DataStore } from "@/lib/db/types";
import { transport } from "@/lib/email/send";
import { escapeHtml, wrapPlainEmail } from "@/lib/email/templates";
import { SITE_URL } from "@/lib/site";
import type { RfqBoardPost } from "@/lib/types";
import { boardAccess } from "@/lib/supplier-portal/onboarding";
import { awaitingBuyerConfirm, isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { demoRfqIds } from "@/lib/rfq/demo";
import { followedCategories } from "@/lib/rfq/board-feed";
import { boardDaysLeft } from "@/lib/rfq/board";
import { readPlanCatalog } from "@/lib/supplier-plan-catalog";
import { instantAlertsPerDayFor } from "@/lib/supplier-plans";
import {
  INSTANT_ALERT_DEFAULTS, instantAlertDecision, vietnamDayStartIso, type InstantAlertSettings,
} from "@/lib/rfq/instant-alert-core";

export type { InstantAlertSettings } from "@/lib/rfq/instant-alert-core";

const BOARD_URL = `${SITE_URL}/supplier/portal/board`;

/** Đọc cấu hình, ném lỗi nếu không đọc được. Dùng cho trang admin để hiện cảnh báo thay vì số giả. */
export async function loadInstantAlertSettings(): Promise<InstantAlertSettings> {
  const db = getSupabaseClient();
  if (!db) throw new Error("Chưa kết nối cơ sở dữ liệu");
  const { data, error } = await db.from("rfq_alert_settings").select("instant_enabled").eq("singleton", true).single();
  if (error || !data) throw new Error(error?.message ?? "Thiếu dòng cấu hình rfq_alert_settings");
  return { enabled: data.instant_enabled === true };
}

/** Đọc cho đường gửi email: lỗi thì coi như tắt, không bao giờ gửi khi chưa biết cấu hình. */
export async function readInstantAlertSettings(): Promise<InstantAlertSettings> {
  try {
    return await loadInstantAlertSettings();
  } catch (error) {
    console.error("[rfq-alert] không đọc được cấu hình, coi như tắt", error);
    return INSTANT_ALERT_DEFAULTS;
  }
}

/** Các bài đã gửi thông báo ngay cho nhà cung cấp này. Digest dùng để không gửi trùng. */
export async function instantAlertedPostIds(supplierId: string): Promise<Set<string>> {
  const db = getSupabaseClient();
  if (!db) return new Set();
  const { data, error } = await db.from("rfq_instant_alerts").select("post_id").eq("supplier_id", supplierId);
  if (error) {
    console.error("[rfq-alert] không đọc được lịch sử thông báo ngay", error);
    return new Set();
  }
  return new Set((data ?? []).map((row) => String(row.post_id)));
}

export function buildInstantAlertMail(input: {
  supplierName: string; to: string[]; post: Pick<RfqBoardPost, "title" | "buyer_label" | "quantity_label" | "incoterm" | "destination_country" | "expires_at">;
  now?: number;
}) {
  const { post } = input;
  const subject = `Yêu cầu mua hàng mới: ${post.title}`;
  const facts = [post.quantity_label, post.incoterm, post.destination_country].filter(Boolean).join(" · ");
  const days = boardDaysLeft(post.expires_at, input.now ?? Date.now());
  const body = `
    <p style="margin:0;font-size:18px;font-weight:700;color:#141C2E;">Chào ${escapeHtml(input.supplierName)},</p>
    <p style="margin:6px 0 0;font-size:14px;color:#141C2E;">Vexim vừa duyệt một yêu cầu mua hàng trong ngành hàng bạn theo dõi. Mỗi yêu cầu có tối đa 8 nhà cung cấp giữ chỗ báo giá, hãy xem sớm.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:12px 0 0;">
      <tr><td style="padding:12px 0;border-bottom:1px solid #DFE5EE;">
        <p style="margin:0;font-size:12px;color:${brandColors.muted};">${escapeHtml(post.buyer_label)}</p>
        <p style="margin:2px 0 0;font-size:16px;font-weight:700;color:#141C2E;">${escapeHtml(post.title)}</p>
        ${facts ? `<p style="margin:2px 0 0;font-size:13px;color:${brandColors.muted};">${escapeHtml(facts)}</p>` : ""}
        <p style="margin:2px 0 0;font-size:12px;color:${brandColors.muted};">Còn ${days} ngày</p>
      </td></tr>
    </table>
    <p style="margin:20px 0 0;"><a href="${escapeHtml(BOARD_URL)}" style="display:inline-block;padding:11px 20px;background:${brandColors.primary};color:#ffffff;border-radius:8px;font-weight:700;text-decoration:none;">Xem yêu cầu mua hàng</a></p>
    <p style="margin:18px 0 0;font-size:12px;color:${brandColors.muted};">Tắt hoặc đổi ngành hàng trong cổng, mục Yêu cầu mua hàng. Số email thông báo ngay mỗi ngày theo gói của bạn.</p>`;
  const text = [`Chào ${input.supplierName},`, "", `Yêu cầu mua hàng mới: ${post.title} (${facts || post.buyer_label})`,
    "", `Xem yêu cầu mua hàng: ${BOARD_URL}`].join("\n");
  return { to: input.to, from: FROM_ADDRESS, subject, html: wrapPlainEmail({ title: subject, body, preheader: subject }), text };
}

export interface InstantAlertReport { disabled: boolean; sent: number; skipped: number; failed: number }

/**
 * Gửi thông báo ngay khi một RFQ chung vừa được duyệt đăng. Chỉ gọi sau khi bài đã published.
 * Không ném lỗi ra ngoài: lỗi từng nhà cung cấp được ghi và bỏ qua, digest hằng ngày vẫn là đường dự phòng.
 */
export async function sendInstantBoardAlerts(store: DataStore, rfqId: string, now = new Date()): Promise<InstantAlertReport> {
  const report: InstantAlertReport = { disabled: false, sent: 0, skipped: 0, failed: 0 };
  const settings = await readInstantAlertSettings();
  if (!settings.enabled) return { ...report, disabled: true };
  // Bản chạy cục bộ không có bảng ghi nhận, nên không gửi: tránh gửi lặp không kiểm soát được.
  const db = getSupabaseClient();
  if (!db) return report;

  const post = await store.getRfqBoardPostByRfq(rfqId).catch(() => null);
  if (!post || post.status !== "published" || !post.category_slug) return report;
  const rfq = await store.getRfq(rfqId).catch(() => null);
  // Người mua chưa xác nhận: chưa mời nhà cung cấp; buyerConfirmAction gọi lại hàm này sau khi xác nhận.
  if (!rfq || !isOpenPolicyRfq(rfq) || awaitingBuyerConfirm(rfq)) return report;
  // RFQ demo không bao giờ gửi cho nhà cung cấp thật.
  if ((await demoRfqIds(store, [{ post, rfq }])).size) return report;

  const [suppliers, users] = await Promise.all([store.listSuppliers(), store.listUsers()]);
  const emails = new Map<string, string[]>();
  for (const user of users) {
    if (!user.is_active || user.role !== "supplier" || !user.supplier_id) continue;
    const email = user.email?.trim().toLowerCase();
    if (email?.includes("@")) emails.set(user.supplier_id, [...(emails.get(user.supplier_id) ?? []), email]);
  }

  // Hạn mức theo gói đang hiệu lực (gói hết hạn là Basic, không nhận ngay).
  const catalog = await readPlanCatalog().catch((error) => { console.error("[rfq-alert] không đọc được bảng gói, coi như không có gói nhận ngay", error); return null; });
  if (!catalog) return report;
  const dayStart = vietnamDayStartIso(now);
  const audit = { sent: 0, skipped: 0, failed: 0 };
  for (const supplier of suppliers) {
    const to = emails.get(supplier.id) ?? [];
    const follows = await store.listSupplierBoardFollows(supplier.id).catch(() => []);
    const claimed = (await store.listRfqMatchesBySupplier(supplier.id).catch(() => [])).some((m) => m.rfq_id === rfq.id);
    const maxPerDay = instantAlertsPerDayFor(supplier, catalog, now);
    if (maxPerDay <= 0) { audit.skipped++; continue; }
    const { data: sentRows, error: countError } = await db.from("rfq_instant_alerts").select("post_id")
      .eq("supplier_id", supplier.id).gte("created_at", dayStart);
    if (countError) { audit.failed++; continue; }
    const decision = instantAlertDecision({
      maxPerDay,
      hasBoardAccess: boardAccess(supplier),
      hasEmail: to.length > 0,
      followedCategories: followedCategories(supplier.requested_category_slugs ?? [], follows),
      alreadyClaimed: claimed,
      alreadyAlerted: (sentRows ?? []).some((row) => String(row.post_id) === post.id),
      sentToday: sentRows?.length ?? 0,
      optedOut: supplier.rfq_instant_alerts_off === true,
    }, post.category_slug);
    if (!decision.send) { audit.skipped++; continue; }

    // Ghi trước để hai lượt đua nhau không gửi trùng; khoá chính chặn bản thứ hai.
    const { error: insertError } = await db.from("rfq_instant_alerts").insert({ supplier_id: supplier.id, post_id: post.id });
    if (insertError) { audit.skipped++; continue; }
    let ok = false;
    try {
      const result = await transport(buildInstantAlertMail({
        supplierName: supplier.display_name || supplier.name, to, post, now: now.getTime(),
      }));
      ok = result.ok;
    } catch (error) {
      console.error("[rfq-alert] gửi thông báo ngay lỗi", supplier.id, error);
    }
    if (ok) { audit.sent++; continue; }
    // Gửi thất bại: xoá ghi nhận để không chiếm hạn mức; digest sẽ nhắc bài này sau.
    await db.from("rfq_instant_alerts").delete().eq("supplier_id", supplier.id).eq("post_id", post.id);
    audit.failed++;
  }

  report.sent = audit.sent; report.skipped = audit.skipped; report.failed = audit.failed;
  await store.addAuditLog({ actor_id: null, actor_email: null, entity: "rfq", entity_id: rfq.id, action: "board_instant_alert",
    after: { ...report } }).catch((error) => console.error("[rfq-alert] không ghi được nhật ký", error));
  return report;
}
