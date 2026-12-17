import brandColors from "@/lib/brand/colors.json";
import "server-only";

import { FROM_ADDRESS } from "@/lib/config";
import { transport, type TransportResult } from "@/lib/email/send";
import { escapeHtml, wrapPlainEmail } from "@/lib/email/templates";

/**
 * Thư đăng nhập của người mua.
 *
 * Gửi qua `transport()` — cửa gửi duy nhất của hệ thống — để thư đăng nhập cũng được
 * kiểm danh sách ngừng nhận (bounce cứng, báo cáo thư rác) như mọi thư khác. Gọi thẳng
 * Resend ở đây sẽ tạo một đường thứ hai không ai kiểm soát.
 *
 * Nội dung tiếng Anh vì người mua là người mua quốc tế; nhân viên không nhận thư này.
 */

export interface BuyerSignInMailInput {
  email: string;
  /** URL tuyệt đối tới `/buyer/sign-in/verify?t=…` */
  linkUrl: string;
  code: string;
  /** Số phút còn hiệu lực, in vào thư để người đọc biết phải làm nhanh. */
  minutes: number;
}

/** Người mới nhận đúng thư này, nên thư phải tự nói Vexim là gì và tài khoản dùng để làm gì. */
const ABOUT = "Vexim Trade connects buyers with verified Vietnamese food and agricultural suppliers. Your buyer account is free.";
const BENEFITS = [
  "Request a quote from a supplier you choose.",
  "Post an open RFQ and let suppliers quote you.",
  "Keep your requests and quotes in one place.",
  "Suppliers only see the contact details you agree to share.",
];

function buildMail(input: BuyerSignInMailInput) {
  const subject = `${input.code} is your Vexim Trade sign-in code`;
  const body = `
    <p style="margin:0 0 14px;">Use this code to sign in. It expires in ${input.minutes} minutes:</p>
    <p style="margin:0 0 18px;font-size:30px;font-weight:800;letter-spacing:8px;font-family:'SFMono-Regular',Consolas,monospace;">${escapeHtml(input.code)}</p>
    <p style="margin:0 0 18px;">Or open this link on the same device:</p>
    <p style="margin:0 0 20px;"><a href="${escapeHtml(input.linkUrl)}" style="display:inline-block;padding:11px 20px;background:${brandColors.primary};color:#ffffff;border-radius:8px;font-weight:700;text-decoration:none;">Sign in</a></p>
    <p style="margin:0 0 8px;font-weight:700;">About Vexim Trade</p>
    <p style="margin:0 0 8px;">${ABOUT}</p>
    <ul style="margin:0 0 20px;padding-left:20px;">${BENEFITS.map((b) => `<li style="margin:0 0 4px;">${b}</li>`).join("")}</ul>
    <p style="margin:0 0 10px;color:${brandColors.muted};font-size:13px;">The link and the code both work once, and both expire in ${input.minutes} minutes. If the link has already been opened by your email security scanner, use the code above.</p>
    <p style="margin:0;color:${brandColors.muted};font-size:13px;">Didn't request this? You can ignore this email. Nothing happens until the code or link is used.</p>`;
  const text = [
    "Sign in to Vexim Trade",
    "",
    `Your code (expires in ${input.minutes} minutes): ${input.code}`,
    "",
    `Or open this link: ${input.linkUrl}`,
    "",
    "About Vexim Trade",
    ABOUT,
    ...BENEFITS.map((b) => `- ${b}`),
    "",
    "The link and the code both work once, and both expire.",
    "If the link was already opened by your email security scanner, use the code above.",
    "Didn't request this? Ignore this email. Nothing happens until the code or link is used.",
  ].join("\n");

  return {
    to: [input.email],
    from: FROM_ADDRESS,
    subject,
    html: wrapPlainEmail({ title: "Sign in to Vexim Trade", body, preheader: `${input.code} expires in ${input.minutes} minutes` }),
    text,
  };
}

export async function sendBuyerSignInEmail(input: BuyerSignInMailInput): Promise<TransportResult> {
  return transport(buildMail(input));
}
