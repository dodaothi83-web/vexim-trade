/**
 * Cron SLA cho RFQ — gọi bởi cron-job.org (hoặc Vercel Cron / GitHub Actions).
 *
 * Thiết lập cron-job.org:
 *   - URL:      https://www.veximtrade.com/api/cron/rfq-sla
 *   - Method:   GET
 *   - Schedule: 0 2 * * * (09:00 ICT mỗi ngày, Hobby), hoặc 0 * * * * (mỗi giờ, Pro)
 *   - Headers:  Authorization: Bearer <CRON_SECRET>
 *
 * Logic IDEMPOTENT: dù cron gọi bao lâu 1 lần cũng không spam:
 *   - unassigned_4h:     gửi khi RFQ chưa assigned và tuổi ≥ 4h; đánh dấu
 *                        specs.sla_unassigned_alerted_at để không gửi lại.
 *   - response_due_4h:   gửi khi RFQ chưa first_response_at, tuổi ≥ 20h, trạng thái active;
 *                        đánh dấu specs.sla_due_alerted_at để không gửi lại.
 * Khi trạng thái thay đổi (đã phân công / đã trả lời buyer), cờ được giữ lại làm lịch sử.
 */
import { NextResponse } from "next/server";

import { getStore } from "@/lib/db";
import { sendSlaAlert } from "@/lib/email/rfq";
import { rfqChannel } from "@/lib/rfq/channel";
import { runDirectRfqFollowUps } from "@/lib/rfq/direct-followup";
import { sendCertificateExpiryReminders } from "@/lib/certificate-service";
import { sendSupplierProgressReminders } from "@/lib/supplier-portal/reminders";
import { sendSupplierInactivityReminders } from "@/lib/supplier-portal/inactivity";
import { sendFirstProductReminders } from "@/lib/supplier-portal/lifecycle-mail";
import { sendSignupReminders } from "@/lib/supplier-portal/signup-mail";
import { runStaffDigest } from "@/lib/crm/staff-digest";
import { cleanupPendingUploads } from "@/lib/supplier-portal/pending-media";
import { runIntroductionMail } from "@/lib/buyer/introductions-server";
import { runBuyerDigest } from "@/lib/buyer/digest-server";
import { runBuyerAlerts } from "@/lib/buyer/alerts-server";
import { runSupplierWeeklyReport } from "@/lib/supplier-portal/weekly-report";
import { runPlanExpiry } from "@/lib/supplier-portal/plan-expiry-server";
import { runBoardDigest } from "@/lib/rfq/board-mail";
import { runSlotReminders } from "@/lib/rfq/slot-reminders";

export const dynamic = "force-dynamic";

function isAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (token.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= token.charCodeAt(i) ^ secret.charCodeAt(i);
  return diff === 0;
}

export async function GET(req: Request) {
  if (!isAuthorized(req)) return new NextResponse("Unauthorized", { status: 401 });

  const store = getStore();
  const [rfqs, buyers, users] = await Promise.all([
    store.listRfqs(),
    store.listBuyers().catch(() => []),
    store.listUsers().catch(() => []),
  ]);
  const buyerMap = new Map(buyers.map((b) => [b.id, b]));
  const userMap = new Map(users.map((u) => [u.id, u]));
  const now = Date.now();
  const closed = new Set(["won", "lost", "spam"]);
  const activeResponse = new Set(["new", "needs_review", "in_progress", "matching", "quoted"]);

  let unassigned = 0;
  let due = 0;
  const errors: string[] = [];

  for (const rfq of rfqs) {
    // Only Vexim-mediated sourcing enters the staff SLA. A direct RFQ is owned
    // by buyer/supplier; even a no-op mail helper must not mark its specs as
    // "staff alerted" or request a manual assignment.
    if (closed.has(rfq.status) || rfqChannel(rfq) !== "sourcing") continue;
    const buyer = buyerMap.get(rfq.buyer_id);
    if (!buyer) continue;
    const ageHours = (now - new Date(rfq.created_at).getTime()) / 3_600_000;
    const specs = (rfq.specs as Record<string, unknown>) ?? {};
    const assigned = rfq.assigned_to ? userMap.get(rfq.assigned_to) : null;

    // --- Cảnh báo chưa phân công (sau 4 giờ) ---
    if (!rfq.assigned_to && ageHours >= 4 && !specs.sla_unassigned_alerted_at) {
      try {
        await sendSlaAlert({ kind: "unassigned_4h", rfq, buyer });
        const alertedAt = new Date().toISOString();
        await store.updateRfq(rfq.id, { specs: { ...specs, sla_unassigned_alerted_at: alertedAt } });
        // The second alert below may also fire on this run; preserve both markers.
        specs.sla_unassigned_alerted_at = alertedAt;
        unassigned += 1;
      } catch (err) {
        errors.push(`unassigned ${rfq.code}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // --- Cảnh báo sắp hết hạn phản hồi (còn ~4 giờ so với mốc 24 giờ) ---
    if (
      !rfq.first_response_at &&
      activeResponse.has(rfq.status) &&
      ageHours >= 20 &&
      !specs.sla_due_alerted_at
    ) {
      try {
        await sendSlaAlert({
          kind: "response_due_4h",
          rfq,
          buyer,
          assignedToEmail: assigned?.email ?? null,
        });
        await store.updateRfq(rfq.id, {
          specs: { ...specs, sla_due_alerted_at: new Date().toISOString() },
        });
        due += 1;
      } catch (err) {
        errors.push(`due ${rfq.code}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  // RFQ trực tiếp không có nhân viên theo dõi: nhắc NCC trước hạn phản hồi, quá hạn thì
  // chuyển `no_response` và báo người mua. Lỗi ở đây không làm hỏng cảnh báo SLA.
  let directFollowUps: Awaited<ReturnType<typeof runDirectRfqFollowUps>> | null = null;
  try {
    directFollowUps = await runDirectRfqFollowUps(store);
  } catch (err) {
    console.error("[cron] direct RFQ follow-ups failed", err);
  }

  // Chạy gộp luôn kiểm tra nhắc hết hạn chứng nhận L1 (60/30/7/1 ngày, idempotent)
  // để chỉ cần 1 cron job và 1 mã CRON_SECRET duy nhất.
  let certificatesReminded = 0;
  try {
    if (typeof store.listSuppliers === "function" && typeof store.listCertificates === "function") {
      const certReport = await sendCertificateExpiryReminders({ store });
      certificatesReminded = certReport.reminded;
    }
  } catch (err) {
    console.error("[cron] certificate expiry check failed", err);
  }

  // Nhắc nhà cung cấp hoàn thiện hồ sơ xác minh (thư dịch vụ, tối đa 1 lần/14 ngày/NCC).
  // Lỗi ở bước này không được làm hỏng cảnh báo SLA: chỉ ghi log và trả cờ riêng.
  let supplierReminders = 0;
  let supplierReminderError: string | null = null;
  try {
    const reminderReport = await sendSupplierProgressReminders({ store });
    supplierReminders = reminderReport.sent;
    supplierReminderError = reminderReport.error;
  } catch (err) {
    supplierReminderError = err instanceof Error ? err.message : String(err);
    console.error("[cron] supplier reminders failed", err);
  }

  // Tài khoản đã đăng ký mà chưa nộp hồ sơ doanh nghiệp: nhắc sau 1 và 4 ngày.
  let supplierSignup: { sent: number; failed: number; error: string | null } | { error: string };
  try {
    const signup = await sendSignupReminders({ store });
    supplierSignup = { sent: signup.sent, failed: signup.failed, error: signup.error };
  } catch (err) {
    supplierSignup = { error: err instanceof Error ? err.message : String(err) };
    console.error("[cron] supplier signup reminders failed", err);
  }

  // Cổng đã mở mà chưa có sản phẩm: nhắc sau 3 và 10 ngày. Chạy trước thư vắng mặt để không dồn hai thư.
  let supplierFirstProduct: { sent: number; failed: number; error: string | null } | { error: string };
  try {
    const firstProduct = await sendFirstProductReminders({ store });
    supplierFirstProduct = { sent: firstProduct.sent, failed: firstProduct.failed, error: firstProduct.error };
  } catch (err) {
    supplierFirstProduct = { error: err instanceof Error ? err.message : String(err) };
    console.error("[cron] supplier first product reminders failed", err);
  }

  // Nhắc nhà cung cấp lâu không vào cổng: thư 1 sau 5 ngày, thư 2 sau 14 ngày, rồi thôi tới khi họ vào lại.
  let supplierInactivity: { sent: number; failed: number; error: string | null } | { error: string };
  try {
    const inactivity = await sendSupplierInactivityReminders({ store });
    supplierInactivity = { sent: inactivity.sent, failed: inactivity.failed, error: inactivity.error };
  } catch (err) {
    supplierInactivity = { error: err instanceof Error ? err.message : String(err) };
    console.error("[cron] supplier inactivity reminders failed", err);
  }

  // Dọn ảnh A+ và video tải lên cho sản phẩm mới nhưng không được lưu (quá 24 giờ).
  let pendingMedia: { images: number; videos: number; errors: number } | { error: string };
  try {
    pendingMedia = await cleanupPendingUploads();
  } catch (err) {
    pendingMedia = { error: err instanceof Error ? err.message : String(err) };
    console.error("[cron] pending media cleanup failed", err);
  }

  // Người mua: thư chào mừng (sau 24 giờ, kèm lời mời nếu chưa chọn ngành) và thư nhắc lời mời một lần.
  let buyerIntroductions: { welcome: number; reminders: number; failed: number } | { error: string };
  try {
    buyerIntroductions = await runIntroductionMail();
  } catch (err) {
    buyerIntroductions = { error: err instanceof Error ? err.message : String(err) };
    console.error("[cron] buyer introductions mail failed", err);
  }

  // Thư giới thiệu hằng tuần: thứ Ba thư sản phẩm, thứ Sáu thư thị trường (tự tổng hợp, tự gửi).
  let buyerDigest: Awaited<ReturnType<typeof runBuyerDigest>> | { error: string };
  try {
    buyerDigest = await runBuyerDigest();
  } catch (err) {
    buyerDigest = { error: err instanceof Error ? err.message : String(err) };
    console.error("[cron] buyer digest failed", err);
  }

  // Thư theo hành vi của người mua: chạy sau thư hằng tuần để giới hạn 1 thư/ngày tính cả thư đó.
  let buyerAlerts: Awaited<ReturnType<typeof runBuyerAlerts>> | { error: string };
  try {
    buyerAlerts = await runBuyerAlerts();
  } catch (err) {
    buyerAlerts = { error: err instanceof Error ? err.message : String(err) };
    console.error("[cron] buyer alerts failed", err);
  }

  // Email báo cáo hằng tuần cho doanh nghiệp (thứ Hai): lượt xem, RFQ, quốc gia.
  let supplierWeeklyReport: Awaited<ReturnType<typeof runSupplierWeeklyReport>> | { error: string };
  try {
    supplierWeeklyReport = await runSupplierWeeklyReport();
  } catch (err) {
    supplierWeeklyReport = { error: err instanceof Error ? err.message : String(err) };
    console.error("[cron] supplier weekly report failed", err);
  }

  // RFQ chung: trả các chỗ báo giá đã quá hạn 48 giờ mà chưa gửi báo giá (lib/rfq/slots.ts). Chỗ quá hạn
  // đã không còn được tính ngay từ lúc hết hạn; bước này chỉ chốt trạng thái "không phản hồi".
  let slotsReleased: number | { error: string };
  try {
    slotsReleased = (await store.releaseExpiredRfqSlots(new Date().toISOString())).length;
  } catch (err) {
    slotsReleased = { error: err instanceof Error ? err.message : String(err) };
    console.error("[cron] quote slot release failed", err);
  }
  // Nhắc một lần khi chỗ còn dưới 12 giờ mà chưa gửi báo giá.
  let slotReminders: Awaited<ReturnType<typeof runSlotReminders>> | { error: string };
  try {
    slotReminders = await runSlotReminders(store);
  } catch (err) {
    slotReminders = { error: err instanceof Error ? err.message : String(err) };
    console.error("[cron] quote slot reminders failed", err);
  }

  // Yêu cầu mua hàng mới theo ngành hàng nhà cung cấp theo dõi (tối đa một thư mỗi ngày mỗi NCC).
  let boardDigest: Awaited<ReturnType<typeof runBoardDigest>> | { error: string };
  try {
    boardDigest = await runBoardDigest(store);
  } catch (err) {
    boardDigest = { error: err instanceof Error ? err.message : String(err) };
    console.error("[cron] board digest failed", err);
  }

  // Email tổng hợp buổi sáng cho admin và kinh doanh (thứ Hai đến thứ Sáu, từ 8 giờ, mỗi người một thư mỗi ngày).
  // Chạy sau các thư tự động khác để số "email đã gửi" và hàng chờ là số mới nhất.
  let staffDigest: Awaited<ReturnType<typeof runStaffDigest>> | { error: string };
  try {
    staffDigest = await runStaffDigest({ store });
  } catch (err) {
    staffDigest = { error: err instanceof Error ? err.message : String(err) };
    console.error("[cron] staff digest failed", err);
  }

  // Gói trả phí: nhắc gia hạn (30 ngày, 7 ngày, đã hết hạn) và chuyển yêu cầu nâng gói đã hết sang "Hết hạn".
  let planExpiry: Awaited<ReturnType<typeof runPlanExpiry>> | { error: string };
  try {
    planExpiry = await runPlanExpiry();
  } catch (err) {
    planExpiry = { error: err instanceof Error ? err.message : String(err) };
    console.error("[cron] plan expiry failed", err);
  }

  return NextResponse.json({
    ok: errors.length === 0,
    provider: "cron-job.org (external)",
    checked: rfqs.length,
    unassigned,
    due,
    directFollowUps: directFollowUps ?? { error: "unavailable" },
    certificatesReminded,
    supplierReminders,
    supplierReminderError: supplierReminderError ?? undefined,
    supplierFirstProduct,
    supplierSignup,
    supplierInactivity,
    buyerIntroductions,
    buyerDigest,
    buyerAlerts,
    supplierWeeklyReport,
    boardDigest,
    slotsReleased,
    slotReminders,
    planExpiry,
    staffDigest,
    pendingMedia,
    errors: errors.length ? errors : undefined,
  }, { status: errors.length ? 503 : 200 });
}
