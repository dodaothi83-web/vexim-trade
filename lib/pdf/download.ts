import "server-only";

import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

import { getBuyerSession } from "@/lib/auth/buyer-session";
import { getSession } from "@/lib/auth/session";
import { r2Get, r2PrivateBucket, r2Put } from "@/lib/media/r2";
import { rateLimit } from "@/lib/rfq/rate-limit";

import { renderPdf } from "./render";

/**
 * Tải PDF của trang sản phẩm / hồ sơ doanh nghiệp (chủ dự án duyệt 02/12/2026).
 * - Bắt buộc đăng nhập: người mua, hoặc nhân viên Vexim (để sale mang đi chào).
 * - Máy chủ đọc bản in HTML (app/print/...) rồi băm nội dung: cùng nội dung thì lấy lại PDF đã lưu
 *   trong kho R2 riêng tư, không in lại; nội dung đổi (giá, ảnh, A+...) thì in bản mới.
 * - Không có R2 (máy phát triển) thì in mỗi lần.
 */
export async function pdfDownload(request: Request, input: { printPath: string; fileName: string; footer: string; cacheKey: string }) {
  const [buyer, staff] = await Promise.all([getBuyerSession(), getSession()]);
  // Nhân viên Vexim (sale mang đi chào) và nhà cung cấp (tải hồ sơ của mình) cũng tải được.
  const staffAllowed = Boolean(staff);
  if (!buyer && !staffAllowed) {
    return NextResponse.json({ ok: false, message: "Sign in as a buyer to download this PDF." }, { status: 401 });
  }
  const limit = rateLimit(`page-pdf:${buyer?.uid ?? staff?.uid}`, { windowMs: 60 * 60 * 1000, max: 40 });
  if (!limit.ok) return NextResponse.json({ ok: false, message: "Too many downloads. Please try again later." }, { status: 429 });

  const origin = new URL(request.url).origin;
  const printUrl = `${origin}${input.printPath}`;
  const html = await fetch(printUrl, { cache: "no-store" }).then((r) => (r.ok ? r.text() : null)).catch(() => null);
  if (!html) return NextResponse.json({ ok: false, message: "This page is not available." }, { status: 404 });
  // Bỏ phần đổi theo mỗi lượt tải (mã build, nonce) trước khi băm để bản lưu dùng lại được.
  const fingerprint = createHash("sha256").update(html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/\s(nonce|data-dpl-id)="[^"]*"/g, "")).digest("hex").slice(0, 32);
  const bucket = r2PrivateBucket();
  const key = `pdf-cache/${input.cacheKey}/${fingerprint}.pdf`;

  let pdf: Uint8Array | null = bucket ? await r2Get(bucket, key).catch(() => null) : null;
  if (!pdf) {
    try {
      pdf = await renderPdf(printUrl, input.footer);
    } catch (error) {
      console.error("[page-pdf] render failed", input.printPath, error);
      return NextResponse.json({ ok: false, message: "The PDF could not be created. Please try again." }, { status: 500 });
    }
    if (bucket) await r2Put(bucket, key, pdf, "application/pdf").catch((error) => console.error("[page-pdf] cache write failed", error));
  }
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${input.fileName}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

/** Tên tệp an toàn: chữ thường, gạch nối, tối đa 80 ký tự. */
export function pdfFileName(name: string, suffix: string): string {
  const base = name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "vexim";
  return `${base}-${suffix}.pdf`;
}
