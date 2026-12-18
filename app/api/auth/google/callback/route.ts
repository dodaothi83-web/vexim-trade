import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/db";
import { notifyStaffSupplierAccount, notifySupplierAccountWelcome } from "@/lib/supplier-portal/notify";
import { createSessionToken, SESSION_COOKIE } from "@/lib/auth/session";
import { staffHomePath } from "@/lib/auth/permissions";
import { supplierLoginTarget } from "@/lib/auth/supplier-next";
import { GOOGLE_FLOW_COOKIE, GOOGLE_SIGNUP_COOKIE, googleClient, googleCookieOptions, isVerifiedGoogleUser, parseGoogleFlow, googleRequestOrigin, googleOriginAllowed } from "@/lib/auth/google-oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = googleRequestOrigin(request);
  const target = (path: string) => NextResponse.redirect(new URL(path, origin));
  const clear = (res: NextResponse) => { res.cookies.set(GOOGLE_FLOW_COOKIE, "", googleCookieOptions(origin.startsWith("https:"), 0)); res.headers.set("Cache-Control", "no-store"); return res; };
  if (!googleOriginAllowed(origin)) return clear(target("/login?oauth=origin"));
  const { cookies } = await import("next/headers");
  const flow = parseGoogleFlow((await cookies()).get(GOOGLE_FLOW_COOKIE)?.value);
  const signupIntent = flow?.intent === "signup";
  const retry = signupIntent ? "/supplier/register" : "/login";
  const retryUrl = (reason: string) => {
    const params = new URLSearchParams(signupIntent ? { type: "supplier", oauth: reason } : { oauth: reason });
    return `${retry}?${params.toString()}`;
  };
  const code = url.searchParams.get("code");
  if (!flow || !code || code.length > 2048 || url.searchParams.has("error")) return clear(target(retryUrl("cancelled")));
  const client = googleClient(flow.items);
  if (!client) return clear(target(retryUrl("unavailable")));
  try {
    // PKCE proves the callback belongs to the browser that started this flow; code is single-use.
    const flowId = url.searchParams.get("sb_flow_id") ?? undefined;
    const { data, error } = await client.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
    if (error || !isVerifiedGoogleUser(data.user)) return clear(target(retryUrl("unverified")));
    const google = data.user;
    const store = getStore();
    if (store.mode !== "supabase") return clear(target(retryUrl("unavailable")));
    let user = await store.getUserByEmail(google.email);
    if (flow.intent === "signup") {
      if (user) return clear(target("/login?oauth=existing"));
      // Only an explicit supplier registration with a verified Google identity may create this
      // restricted role. Google login alone never provisions an app account or staff role.
      const admins = await store.listUsers();
      if (!admins.some((a) => a.role === "admin" && a.is_active)) return clear(target(retryUrl("unavailable")));
      user = await store.createUser({ email: google.email.toLowerCase(),
        name: (typeof google.user_metadata?.full_name === "string" ? google.user_metadata.full_name.trim().slice(0, 120) : "") || google.email.split("@")[0],
        role: "supplier", supplier_id: null, auth_provider: "supabase", password_hash: null, is_active: true });
      await store.addAuditLog({ actor_id: user.id, actor_email: user.email, entity: "user", entity_id: user.id,
        action: "supplier.account_registered", before: null, after: { role: "supplier", supplier_id: null, provider: "google" } })
        .catch((error) => console.error("[google-oauth] audit log failed", error));
      await Promise.all([
        notifyStaffSupplierAccount({ email: user.email, name: user.name, provider: "google" })
          .catch((error) => console.error("[google-oauth] staff notification failed", error)),
        // Nhà cung cấp cũng nhận thư chào mừng kèm việc tiếp theo; lỗi thư không chặn đăng nhập.
        notifySupplierAccountWelcome({ email: user.email, provider: "google" })
          .catch((error) => console.error("[google-oauth] welcome mail failed", error)),
      ]);
    }
    if (!user || !user.is_active || user.role === "sourcing") return clear(target("/login?oauth=not_allowed"));
    // Đăng nhập (không phải đăng ký) của NCC: về đúng trang trong cổng đã chọn trước khi đăng nhập.
    const home = staffHomePath(user.role);
    const res = clear(target(flow.intent === "login" ? supplierLoginTarget(home, flow.next) : home));
    res.cookies.set(GOOGLE_SIGNUP_COOKIE, "", googleCookieOptions(origin.startsWith("https:"), 0));
    res.cookies.set(SESSION_COOKIE, createSessionToken({ uid: user.id, email: user.email,
      name: user.name ?? user.email, role: user.role, via: "supabase" }),
      { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https:"), path: "/", maxAge: 7 * 24 * 60 * 60 });
    await store.touchUserLogin(user.id).catch(() => null);
    // Chỉ làm mới khu vực cần phiên; giữ cache 1 giờ của trang công khai (xem auth-actions.ts).
    revalidatePath("/crm", "layout");
    revalidatePath("/supplier/portal", "layout");
    revalidatePath("/buyer", "layout");
    return res;
  } catch (error) {
    console.error("[google-oauth] callback", error);
    return clear(target(retryUrl("failed")));
  }
}
