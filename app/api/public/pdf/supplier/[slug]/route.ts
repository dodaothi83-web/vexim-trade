import { NextResponse } from "next/server";

import { loadCompanyProfile } from "@/lib/pdf/company-profile-data";
import { pdfDownload, pdfFileName } from "@/lib/pdf/download";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** PDF "Company profile": GET /api/public/pdf/supplier/<slug hoặc id>. Bắt buộc đăng nhập. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,160}$/i.test(slug)) return NextResponse.json({ ok: false, message: "Supplier not found." }, { status: 404 });
  const profile = await loadCompanyProfile(slug).catch(() => null);
  if (!profile) return NextResponse.json({ ok: false, message: "Supplier not found." }, { status: 404 });
  return pdfDownload(request, {
    printPath: `/print/suppliers/${encodeURIComponent(slug)}`,
    fileName: pdfFileName(profile.name, "company-profile"),
    footer: `${profile.name} · Company profile`,
    cacheKey: `supplier/${slug.toLowerCase()}`,
  });
}
