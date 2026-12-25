import { NextResponse } from "next/server";
import { verifyBuyerCodeAction } from "@/app/(public)/buyer/sign-in/actions";
import { sameOrigin } from "@/lib/chat/viewer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Nhập mã 6 số ngay trong form RFQ: cùng kiểm tra và cùng phiên với verifyBuyerCodeAction, nhưng gọi
 * bằng fetch để trang không bị tải lại giữa lúc gửi yêu cầu (app/(public)/rfq/rfq-form.tsx).
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ ok: false, errorKey: "generic" }, 403);
  let payload: { email?: unknown; code?: unknown } | null;
  try { payload = await request.json(); } catch { payload = null; }
  if (typeof payload?.email !== "string" || typeof payload.code !== "string") return json({ ok: false, errorKey: "generic" }, 400);
  try {
    const result = await verifyBuyerCodeAction({ email: payload.email.slice(0, 320), code: payload.code.slice(0, 20) });
    return json({ ok: result.ok, errorKey: result.errorKey }, result.ok ? 200 : 400);
  } catch (error) {
    console.error("[buyer-sign-in] code verification failed", error);
    return json({ ok: false, errorKey: "generic" }, 503);
  }
}
