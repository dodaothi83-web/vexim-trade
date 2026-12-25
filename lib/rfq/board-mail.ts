import "server-only";

import brandColors from "@/lib/brand/colors.json";
import { FROM_ADDRESS } from "@/lib/config";
import type { DataStore } from "@/lib/db/types";
import { transport } from "@/lib/email/send";
import { escapeHtml, wrapPlainEmail } from "@/lib/email/templates";
import { SITE_URL } from "@/lib/site";
import { boardAccess } from "@/lib/supplier-portal/onboarding";
import { listOpenBoardPosts, followedCategories, type BoardFeedPost } from "./board-feed";
import { boardDaysLeft } from "./board";
import { instantAlertedPostIds } from "./instant-alert";

const BOARD_URL = `${SITE_URL}/supplier/portal/board`;
export const BOARD_DIGEST_MAX_POSTS = 5;

/** Ngày theo giờ Việt Nam (YYYY-MM-DD) để giới hạn một thư mỗi ngày. */
export function vietnamDay(now: Date): string {
  return new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * Chọn bài cho một nhà cung cấp: đăng trong 24 giờ qua (lần chạy hằng ngày), thuộc ngành theo dõi,
 * chưa mở RFQ. Thứ tự theo ngày đăng, không theo gói hay xác thực.
 */
export function pickDigestPosts(posts: BoardFeedPost[], categories: string[], claimedRfqs: Set<string>, now: Date, max = BOARD_DIGEST_MAX_POSTS): BoardFeedPost[] {
  const since = now.getTime() - 24 * 3_600_000;
  const wanted = new Set(categories);
  return posts
    .filter((p) => p.category_slug && wanted.has(p.category_slug) && !claimedRfqs.has(p.rfq_id) && Date.parse(p.published_at ?? "") >= since)
    .slice(0, max);
}

export function buildBoardDigestMail(supplierName: string, to: string[], posts: BoardFeedPost[], now = Date.now()) {
  const subject = posts.length === 1
    ? `Yêu cầu mua hàng mới: ${posts[0].title}`
    : `${posts.length} yêu cầu mua hàng mới trong ngành của bạn`;
  const items = posts.map((p) => {
    const facts = [p.quantity_label, p.incoterm, p.destination_country].filter(Boolean).join(" · ");
    const days = boardDaysLeft(p.expires_at, now);
    return `<tr><td style="padding:12px 0;border-bottom:1px solid #DFE5EE;">
      <p style="margin:0;font-size:12px;color:${brandColors.muted};">${escapeHtml(p.buyer_label)}</p>
      <p style="margin:2px 0 0;font-size:16px;font-weight:700;color:#141C2E;">${escapeHtml(p.title)}</p>
      ${facts ? `<p style="margin:2px 0 0;font-size:13px;color:${brandColors.muted};">${escapeHtml(facts)}</p>` : ""}
      <p style="margin:2px 0 0;font-size:12px;color:${brandColors.muted};">Còn ${days} ngày</p></td></tr>`;
  }).join("");
  const body = `
    <p style="margin:0;font-size:18px;font-weight:700;color:#141C2E;">Chào ${escapeHtml(supplierName)},</p>
    <p style="margin:6px 0 0;font-size:14px;color:#141C2E;">Vexim vừa duyệt yêu cầu mua hàng mới trong ngành hàng bạn theo dõi. Mỗi yêu cầu có tối đa 8 nhà cung cấp mở; bấm "Mở RFQ" trong cổng để xem liên hệ và chat với người mua.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:12px 0 0;">${items}</table>
    <p style="margin:20px 0 0;"><a href="${escapeHtml(BOARD_URL)}" style="display:inline-block;padding:11px 20px;background:${brandColors.primary};color:#ffffff;border-radius:8px;font-weight:700;text-decoration:none;">Xem yêu cầu mua hàng</a></p>
    <p style="margin:18px 0 0;font-size:12px;color:${brandColors.muted};">Bản tổng hợp tối đa một email mỗi ngày. Tắt hoặc đổi ngành hàng trong cổng, mục Yêu cầu mua hàng.</p>`;
  const text = [`Chào ${supplierName},`, "", ...posts.map((p) => `- ${p.title} (${[p.quantity_label, p.incoterm, p.destination_country].filter(Boolean).join(", ")})`),
    "", `Xem yêu cầu mua hàng: ${BOARD_URL}`].join("\n");
  return { to, from: FROM_ADDRESS, subject, html: wrapPlainEmail({ title: subject, body, preheader: subject }), text };
}

/** Chạy trong cron hằng ngày. Mỗi nhà cung cấp tối đa một thư mỗi ngày (khoá theo bảng rfq_board_digests). */
export async function runBoardDigest(store: DataStore, now = new Date()) {
  const result = { sent: 0, skipped: 0, failed: 0 };
  // Tin người mua chưa xác nhận thì chưa mở được, nên không gửi email mời báo giá.
  const posts = (await listOpenBoardPosts(store, now.getTime())).filter((post) => !post.awaiting_buyer);
  if (!posts.some((p) => Date.parse(p.published_at ?? "") >= now.getTime() - 24 * 3_600_000)) return result;
  const [suppliers, users] = await Promise.all([store.listSuppliers(), store.listUsers()]);
  const emails = new Map<string, string[]>();
  for (const user of users) {
    if (!user.is_active || user.role !== "supplier" || !user.supplier_id) continue;
    const email = user.email?.trim().toLowerCase();
    if (email?.includes("@")) emails.set(user.supplier_id, [...(emails.get(user.supplier_id) ?? []), email]);
  }
  const day = vietnamDay(now);
  for (const supplier of suppliers) {
    const to = emails.get(supplier.id);
    if (!to?.length || !boardAccess(supplier)) continue;
    const follows = await store.listSupplierBoardFollows(supplier.id).catch(() => []);
    const categories = followedCategories(supplier.requested_category_slugs ?? [], follows);
    const claimed = new Set((await store.listRfqMatchesBySupplier(supplier.id).catch(() => [])).map((m) => m.rfq_id));
    // Bài đã gửi thông báo ngay cho nhà cung cấp này thì không đưa vào bản tổng hợp, tránh trùng.
    const alerted = await instantAlertedPostIds(supplier.id);
    const picked = pickDigestPosts(posts.filter((p) => !alerted.has(p.id)), categories, claimed, now);
    if (!picked.length) { result.skipped++; continue; }
    if (!(await store.claimRfqBoardDigest(supplier.id, day, picked.map((p) => p.id)))) { result.skipped++; continue; }
    const sent = await transport(buildBoardDigestMail(supplier.display_name || supplier.name, to, picked, now.getTime())).catch(() => null);
    await store.finishRfqBoardDigest(supplier.id, day, sent?.ok ? "sent" : "failed");
    if (sent?.ok) result.sent++; else result.failed++;
  }
  return result;
}
