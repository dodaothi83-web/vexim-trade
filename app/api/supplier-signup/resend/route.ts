import { NextResponse } from "next/server";
import { getSupabaseAuthClient } from "@/lib/db/supabase";
import { checkAuthRateLimit } from "@/lib/auth/abuse-protection";
import { getSession } from "@/lib/auth/session";
import { signupEmailRedirect } from "@/lib/auth/supplier-signup-redirect";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NO_STORE = { "Cache-Control": "no-store" };
const fail = (message: string, status = 400) => NextResponse.json({ ok: false, message }, { status, headers: NO_STORE });

/**
 * Gửi lại email xác nhận đăng ký nhà cung cấp. Chỉ có tác dụng với tài khoản Supabase còn chờ xác nhận;
 * Supabase tự bỏ qua với tài khoản đã xác nhận. Phản hồi thành công chỉ nghĩa là yêu cầu đã được Supabase nhận,
 * không khẳng định thư đã tới hộp thư. Giới hạn theo IP và email qua checkAuthRateLimit.
 */
export async function POST(request: Request) {
  if (await getSession()) return fail("Bạn đã đăng nhập.", 409);
  let body: { email?: unknown };
  try { body = await request.json(); } catch { return fail("Không đọc được yêu cầu."); }
  const email = String(body.email ?? "").trim().toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) return fail("Email không hợp lệ.");

  const rate = await checkAuthRateLimit({ flow: "supplier-resend", headers: request.headers, email });
  if (rate.status === "limited") return fail("Bạn đã yêu cầu gửi lại nhiều lần. Vui lòng thử lại sau ít phút.", 429);

  const emailRedirectTo = signupEmailRedirect();
  const auth = getSupabaseAuthClient();
  if (!emailRedirectTo || !auth) return fail("Chưa gửi được email. Vui lòng thử lại sau.", 503);

  const { error } = await auth.auth.resend({ type: "signup", email, options: { emailRedirectTo } });
  if (error) {
    const code = (error as { code?: string; status?: number }).code ?? "";
    if (code === "over_email_send_rate_limit" || (error as { status?: number }).status === 429) {
      return fail("Vừa gửi email xong. Vui lòng đợi một lát rồi thử lại.", 429);
    }
    console.error("[supplier-resend] Supabase resend failed", code || "unknown");
    return fail("Chưa gửi được email. Vui lòng thử lại sau.", 503);
  }
  return NextResponse.json({ ok: true, message: "Đã gửi yêu cầu gửi lại email xác nhận." }, { headers: NO_STORE });
}
