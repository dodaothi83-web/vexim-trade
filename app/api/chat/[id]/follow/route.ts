import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { chatViewer, sameOrigin } from "@/lib/chat/viewer";
import { ChatError, ownedConversation } from "@/lib/chat/service";
import { setChatFollow } from "@/lib/chat/rfq-quote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Nhà cung cấp bật hoặc tắt "Nhận tin nhắn từ người mua" cho cuộc chat RFQ này (xem lib/chat/rfq-quote.ts). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return json({ error: "origin" }, 403);
  const viewer = await chatViewer("supplier");
  if (!viewer || viewer.side !== "supplier") return json({ error: "auth" }, 401);
  let body: { on?: unknown };
  try { body = await request.json(); } catch { return json({ error: "invalid" }, 400); }
  if (typeof body?.on !== "boolean") return json({ error: "invalid" }, 400);
  try {
    const conversation = await ownedConversation(viewer.store, (await params).id, { side: "supplier", supplierId: viewer.supplierId });
    const follow = await setChatFollow(viewer.store, conversation, viewer.supplierId, body.on);
    if (!follow) return json({ error: "unavailable" }, 409);
    revalidatePath("/supplier/portal/rfqs");
    return json({ follow });
  } catch (error) {
    if (error instanceof ChatError) return json({ error: error.code }, 404);
    console.error("[chat-follow] update failed", error);
    return json({ error: "unknown" }, 503);
  }
}
