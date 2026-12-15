import { getBuyerSession } from "@/lib/auth/buyer-session";
import { getSession } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { sourcingStore } from "@/lib/sourcing/store";
import { sourcingFilename, sourcingUuid } from "@/lib/sourcing/files";
import { rfqFileKey } from "@/lib/rfq/buyer-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const failure = (status: number) => new Response("File unavailable", { status, headers: { "Cache-Control": "private, no-store" } });

/** Tải tệp người mua đính kèm RFQ: chỉ chính người mua hoặc nhân viên có quyền xem RFQ. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const { id, fileId } = await params;
  if (!sourcingUuid(id) || !sourcingUuid(fileId)) return failure(404);
  const [buyerSession, staff] = await Promise.all([getBuyerSession(), getSession()]);
  if (!buyerSession && !staff) return failure(401);
  try {
    const store = sourcingStore();
    const rfq = await store.getRfq(id);
    if (!rfq) return failure(404);
    const staffOk = !!staff && hasPermission(staff.role, "rfq.view");
    let buyerOk = false;
    if (!staffOk && buyerSession) {
      const buyer = await store.getBuyer(rfq.buyer_id);
      buyerOk = !!buyer && (buyer.email ?? "").trim().toLowerCase() === buyerSession.email.trim().toLowerCase();
    }
    if (!staffOk && !buyerOk) return failure(404);
    const file = (await store.listRfqAttachments(id)).find((a) => a.id === fileId && a.bucket === "rfq-attachments" && a.storage_path === rfqFileKey(id, fileId));
    if (!file) return failure(404);
    const bytes = await store.getRfqFile(file.storage_path);
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": file.mime_type, "Content-Length": String(bytes.length),
      "Content-Disposition": `attachment; filename="attachment"; filename*=UTF-8''${encodeURIComponent(sourcingFilename(file.file_name)).replace(/'/g, "%27")}`,
      "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store", "Content-Security-Policy": "sandbox",
    } });
  } catch (cause) { console.error("[rfq] buyer file unavailable", cause); return failure(503); }
}
