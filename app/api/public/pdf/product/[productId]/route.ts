import { NextResponse } from "next/server";

import { pdfDownload, pdfFileName } from "@/lib/pdf/download";
import { loadProductSheet } from "@/lib/pdf/product-sheet-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** PDF "Product sheet": GET /api/public/pdf/product/<id>?category=<slug>. Bắt buộc đăng nhập. */
export async function GET(request: Request, { params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params;
  const slug = new URL(request.url).searchParams.get("category") ?? "";
  if (!/^[A-Za-z0-9-]{1,64}$/.test(productId) || !/^[a-z0-9-]{1,120}$/.test(slug)) {
    return NextResponse.json({ ok: false, message: "Product not found." }, { status: 404 });
  }
  const sheet = await loadProductSheet(slug, productId).catch(() => null);
  if (!sheet) return NextResponse.json({ ok: false, message: "Product not found." }, { status: 404 });
  return pdfDownload(request, {
    printPath: `/print/products/${encodeURIComponent(slug)}/${encodeURIComponent(productId)}`,
    fileName: pdfFileName(sheet.name, "product-sheet"),
    footer: `${sheet.name} · ${sheet.supplier.name}`,
    cacheKey: `product/${productId}`,
  });
}
