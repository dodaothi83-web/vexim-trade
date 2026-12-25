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
  /** Mã để gửi yêu cầu mua hàng (form /rfq) hay để đăng nhập: thư nói đúng việc người mua đang làm. */
  purpose?: "request" | "sign-in";
}

/** Người mới nhận đúng thư này, nên thư phải tự nói Vexim là gì và tài khoản dùng để làm gì. */
const ABOUT = "Vexim Trade is a B2B marketplace for food and agricultural products from Vietnam. Your buyer account is free.";
/** Lợi ích viết theo điều người mua được, mỗi ý chỉ nói điều nền tảng đang làm thật. */
const BENEFITS: { lead: string; text: string }[] = [
  { lead: "Know who you are dealing with.", text: "Vexim staff check supplier documents, review factories by video call and look at delivery history. Each profile shows what was checked." },
  { lead: "Compare offers without chasing suppliers.", text: "Post one buying request and get quotes from several suppliers." },
  { lead: "Get help finding a match.", text: "Send your requirements and Vexim looks for suppliers that fit." },
  { lead: "Deal directly with the supplier.", text: "You agree samples, price, contract and payment with them." },
  { lead: "Keep your contact details private.", text: "Suppliers see them only if you agree to share them." },
];

function buildMail(input: BuyerSignInMailInput) {
  const request = input.purpose === "request";
  const subject = request ? `${input.code} is your code to send your Vexim Trade request` : `${input.code} is your Vexim Trade sign-in code`;
  const intro = request ? "Enter this code on the request form to send your request." : "Use this code to sign in.";
  const body = `
    <p style="margin:0 0 14px;">${intro} It expires in ${input.minutes} minutes:</p>
    <p style="margin:0 0 18px;font-size:30px;font-weight:800;letter-spacing:8px;font-family:'SFMono-Regular',Consolas,monospace;">${escapeHtml(input.code)}</p>
    <p style="margin:0 0 18px;">Or open this link on the same device:</p>
    <p style="margin:0 0 20px;"><a href="${escapeHtml(input.linkUrl)}" style="display:inline-block;padding:11px 20px;background:${brandColors.primary};color:#ffffff;border-radius:8px;font-weight:700;text-decoration:none;">Sign in</a></p>
    <p style="margin:0 0 8px;font-weight:700;">Why buyers source on Vexim Trade</p>
    <p style="margin:0 0 8px;">${ABOUT}</p>
    <ul style="margin:0 0 20px;padding-left:20px;">${BENEFITS.map((b) => `<li style="margin:0 0 6px;"><strong>${b.lead}</strong> ${b.text}</li>`).join("")}</ul>
    <p style="margin:0 0 10px;color:${brandColors.muted};font-size:13px;">The link and the code both work once, and both expire in ${input.minutes} minutes. If the link has already been opened by your email security scanner, use the code above.</p>
    <p style="margin:0;color:${brandColors.muted};font-size:13px;">Didn't request this? You can ignore this email. Nothing happens until the code or link is used.</p>`;
  const text = [
    "Sign in to Vexim Trade",
    "",
    `Your code (expires in ${input.minutes} minutes): ${input.code}`,
    "",
    `Or open this link: ${input.linkUrl}`,
    "",
    "Why buyers source on Vexim Trade",
    ABOUT,
    ...BENEFITS.map((b) => `- ${b.lead} ${b.text}`),
    "",
    "The link and the code both work once, and both expire.",
    "If the link was already opened by your email security scanner, use the code above.",
    "Didn't request this? Ignore this email. Nothing happens until the code or link is used.",
  ].join("\n");

  return {
    to: [input.email],
    from: FROM_ADDRESS,
    subject,
    html: wrapPlainEmail({ title: request ? "Send your request" : "Sign in to Vexim Trade", body, preheader: `${input.code} expires in ${input.minutes} minutes` }),
    text,
  };
}

export async function sendBuyerSignInEmail(input: BuyerSignInMailInput): Promise<TransportResult> {
  return transport(buildMail(input));
}
