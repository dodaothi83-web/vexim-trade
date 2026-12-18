import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { staffHomePath } from "@/lib/auth/permissions";
import { checkAuthRateLimit } from "@/lib/auth/abuse-protection";
import { GOOGLE_FLOW_AGE, GOOGLE_FLOW_COOKIE, googleClient, googleCookieOptions, googleRequestOrigin, googleOriginAllowed } from "@/lib/auth/google-oauth";
import { supabaseUrl } from "@/lib/db/supabase";
import { supplierLoginTarget, supplierNextPath } from "@/lib/auth/supplier-next";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = googleRequestOrigin(request);
  const intent = url.searchParams.get("intent");
  if (intent !== "signup" && intent !== "login") return NextResponse.redirect(new URL("/login?oauth=invalid", origin));
  // Đăng ký nhà cung cấp là bước 2 của màn chọn loại tài khoản, nên retry phải mang
  // type=supplier; ghép query qua URLSearchParams để không sinh "?...?...".
  const retry = intent === "signup" ? "/supplier/register" : "/login";
  const retryUrl = (reason: string) => {
    const params = new URLSearchParams(intent === "signup" ? { type: "supplier", oauth: reason } : { oauth: reason });
    return `${retry}?${params.toString()}`;
  };
  // Chỉ đăng nhập (không phải đăng ký) mang đích quay lại, và chỉ trong cổng NCC.
  const next = intent === "login" ? supplierNextPath(url.searchParams.get("next")) : null;
  const session = await getSession();
  if (session) return NextResponse.redirect(new URL(supplierLoginTarget(staffHomePath(session.role), next), origin));
  // Never hand an OAuth code back to an origin supplied by an arbitrary Host header.
  if (!googleOriginAllowed(origin)) return NextResponse.redirect(new URL(retryUrl("origin"), origin));
  const rate = await checkAuthRateLimit({
    flow: intent === "signup" ? "supplier-signup" : "login",
    headers: request.headers,
  });
  if (rate.status === "limited") return NextResponse.redirect(new URL(retryUrl("rate_limited"), origin));
  if (rate.status === "degraded") {
    console.warn(`[google-oauth] distributed rate limit ${rate.reason}; local protection remains active`);
  }
  const items: Record<string, string> = {};
  const client = googleClient(items);
  if (!client) return NextResponse.redirect(new URL(retryUrl("unavailable"), origin));
  const callback = new URL("/api/auth/google/callback", origin).toString();
  try {
    const { data, error } = await client.auth.signInWithOAuth({ provider: "google",
      options: { redirectTo: callback, skipBrowserRedirect: true, scopes: "email profile" } });
    const provider = supabaseUrl();
    if (error || !data.url || !provider || new URL(data.url).origin !== new URL(provider).origin) throw error ?? new Error("OAuth URL missing");
    const res = NextResponse.redirect(data.url);
    res.cookies.set(GOOGLE_FLOW_COOKIE, JSON.stringify(next ? { intent, items, next } : { intent, items }), googleCookieOptions(origin.startsWith("https:"), GOOGLE_FLOW_AGE));
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (error) {
    console.error("[google-oauth] start", error);
    return NextResponse.redirect(new URL(retryUrl("unavailable"), origin));
  }
}
