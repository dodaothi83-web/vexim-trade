import { NextRequest, NextResponse } from "next/server";

import { getSession } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { getPublishedNewsBySlug, getPublishedPostBySlug } from "@/lib/blog/queries";
import { VI_EXPORT_BLOG_CATEGORY } from "@/lib/blog/blog-categories";
import { publicSitePageKey } from "@/lib/traffic/site-path";
import { recordSitePage } from "@/lib/traffic/site";
import { recordSourceView } from "@/lib/traffic/server";
import { classifyReferrer } from "@/lib/traffic/source";

export const runtime = "nodejs";

/** Count eligible public browser page opens only. This is approximate, not unique visitors. */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  let sameOrigin = false;
  try { sameOrigin = !!origin && new URL(origin).host === request.headers.get("host"); } catch { /* invalid origin */ }
  if (!sameOrigin || !request.headers.get("content-type")?.startsWith("application/json") ||
    Number(request.headers.get("content-length") || 0) > 600) return new NextResponse(null, { status: 403 });
  const ua = request.headers.get("user-agent") || "";
  if (!ua || /bot|crawler|spider|preview|lighthouse|headless|curl|wget/i.test(ua)) return new NextResponse(null, { status: 204 });
  if (await getSession()) return new NextResponse(null, { status: 204 }); // no staff/supplier self-views
  let path: unknown;
  let ref: unknown;
  try {
    const text = await request.text();
    if (text.length > 600) return new NextResponse(null, { status: 413 });
    ({ path, ref } = JSON.parse(text) ?? {});
  } catch { return new NextResponse(null, { status: 400 }); }
  const key = publicSitePageKey(path);
  if (!key) return new NextResponse(null, { status: 204 }); // excludes CRM, supplier, RFQ status tokens, product details
  try {
    if (key.startsWith("category:")) {
      const category = await getStore().getCategoryBySlug(key.slice(9));
      if (!category || category.status !== "published" || !category.is_published) return new NextResponse(null, { status: 204 });
    }
    if (key.startsWith("article:")) {
      const slug = key.slice(8);
      const article = await getPublishedNewsBySlug(slug) ?? await getPublishedPostBySlug(VI_EXPORT_BLOG_CATEGORY, slug);
      if (!article) return new NextResponse(null, { status: 204 });
    }
    await recordSitePage(key);
    // Nguồn truy cập: chỉ tên miền trang đến (không lưu địa chỉ đầy đủ), xếp vào nhóm Google, mạng xã hội…
    await recordSourceView(null, classifyReferrer(ref, request.headers.get("host"))).catch(() => null);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error("site traffic collection unavailable", error);
    return new NextResponse(null, { status: 503 });
  }
}
