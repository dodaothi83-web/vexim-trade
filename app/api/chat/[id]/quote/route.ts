import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { chatViewer, sameOrigin } from "@/lib/chat/viewer";
import { ChatError, messageViews, ownedConversation } from "@/lib/chat/service";
import { submitChatQuote } from "@/lib/chat/rfq-quote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Nhà cung cấp gửi báo giá từ ô chat của một RFQ (xem lib/chat/rfq-quote.ts). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return json({ error: "origin" }, 403);
  const viewer = await chatViewer("supplier");
  if (!viewer || viewer.side !== "supplier") return json({ error: "auth" }, 401);
  let fields: Record<string, unknown>;
  try { fields = await request.json(); } catch { return json({ error: "invalid" }, 400); }
  if (!fields || typeof fields !== "object") return json({ error: "invalid" }, 400);
  try {
    const conversation = await ownedConversation(viewer.store, (await params).id, { side: "supplier", supplierId: viewer.supplierId });
    const result = await submitChatQuote({ store: viewer.store, conversation, supplierId: viewer.supplierId, actorEmail: viewer.email, fields });
    if (!result.ok) return json({ error: result.error }, result.error === "unavailable" || result.error === "notFound" ? 409 : 400);
    revalidatePath("/supplier/portal/rfqs");
    revalidatePath("/buyer/account");
    revalidatePath(`/buyer/account/requests/${conversation.rfq_id}`);
    return json({ message: result.message ? (await messageViews([result.message], "supplier", viewer.store))[0] : null }, 201);
  } catch (error) {
    if (error instanceof ChatError) return json({ error: error.code }, 404);
    console.error("[chat-quote] send failed", error);
    return json({ error: "unknown" }, 503);
  }
}
