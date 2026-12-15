import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getBuyerSession } from "@/lib/auth/buyer-session";
import { sourcingStore } from "@/lib/sourcing/store";
import { sourcingFilename, sourcingMime, sourcingUuid } from "@/lib/sourcing/files";
import { RFQ_MAX_BODY_BYTES, RFQ_MAX_FILE_BYTES, RFQ_MAX_FILES, rfqAcceptsBuyerFiles, rfqFileKey } from "@/lib/rfq/buyer-files";

export const runtime = "nodejs";
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Người mua tải tệp quy cách cho RFQ tìm nguồn vừa gửi. Chỉ chủ RFQ, trong 1 giờ sau khi gửi. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!sourcingUuid(id)) return json({ error: "Request not found." }, 404);
  const session = await getBuyerSession();
  if (!session) return json({ error: "Please sign in again.", code: "auth" }, 401);
  let sameOrigin = false;
  try { sameOrigin = new URL(request.headers.get("origin") || "").host === request.headers.get("host"); } catch { /* invalid Origin */ }
  if (!sameOrigin) return json({ error: "Invalid request origin." }, 403);
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) return json({ error: "Invalid form." }, 415);
  if (Number(request.headers.get("content-length")) > RFQ_MAX_BODY_BYTES) return json({ error: "Attach up to 3 files, 2 MB each." }, 413);
  const staged: string[] = [];
  let store: ReturnType<typeof sourcingStore> | undefined;
  try {
    const reader = request.body?.getReader();
    if (!reader) return json({ error: "Empty form." }, 400);
    const chunks: Uint8Array[] = []; let size = 0;
    while (true) {
      const part = await reader.read(); if (part.done) break;
      size += part.value.byteLength;
      if (size > RFQ_MAX_BODY_BYTES) { await reader.cancel(); return json({ error: "Attach up to 3 files, 2 MB each." }, 413); }
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    let form: FormData;
    try { form = await new Response(bytes, { headers: { "Content-Type": request.headers.get("content-type")! } }).formData(); }
    catch { return json({ error: "Invalid form." }, 400); }
    const files = form.getAll("files").filter((f): f is File => typeof f !== "string" && f.size > 0);
    if (!files.length) return json({ error: "No file attached." }, 400);
    if (files.some((f) => f.size > RFQ_MAX_FILE_BYTES)) return json({ error: "Attach up to 3 files, 2 MB each." }, 413);

    store = sourcingStore();
    const rfq = await store.getRfq(id);
    const buyer = rfq ? await store.getBuyer(rfq.buyer_id) : null;
    // Không tiết lộ RFQ của người khác: mọi trường hợp không khớp đều trả 404.
    if (!rfq || !buyer || (buyer.email ?? "").trim().toLowerCase() !== session.email.trim().toLowerCase()) return json({ error: "Request not found." }, 404);
    if (!rfqAcceptsBuyerFiles(rfq)) return json({ error: "Files can no longer be added to this request." }, 409);
    const existing = await store.listRfqAttachments(id);
    if (existing.length + files.length > RFQ_MAX_FILES) return json({ error: "Attach up to 3 files, 2 MB each." }, 400);
    const validated = await Promise.all(files.map(async (f) => {
      const data = new Uint8Array(await f.arrayBuffer());
      return { data, mime: sourcingMime(data), name: sourcingFilename(f.name) };
    }));
    if (validated.some((f) => !f.mime)) return json({ error: "Only PDF, JPG, PNG and WEBP files are supported." }, 400);
    const saved: string[] = [];
    for (const file of validated) {
      const fileId = randomUUID(); const key = rfqFileKey(id, fileId);
      await store.putRfqFile(key, file.data, file.mime!); staged.push(key);
      await store.createRfqAttachment({ id: fileId, rfq_id: id, bucket: "rfq-attachments", storage_path: key,
        file_name: file.name, mime_type: file.mime!, size_bytes: file.data.length, uploaded_by: "buyer" });
      staged.pop(); saved.push(fileId);
    }
    return json({ ids: saved }, 201);
  } catch (cause) {
    // Chỉ xoá tệp đã lên kho mà chưa có dòng trong bảng (lỗi giữa chừng).
    if (store) await Promise.allSettled(staged.map((key) => store!.deleteRfqFile(key)));
    console.error("[rfq] buyer file upload failed", cause);
    return json({ error: "Could not upload the files. Please try again." }, 503);
  }
}
