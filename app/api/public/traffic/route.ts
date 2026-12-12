import { NextRequest, NextResponse } from "next/server";

import { getSession } from "@/lib/auth/session";
import { isSyntheticSupplier } from "@/lib/public/supplier-seo";
import { listPublicCategoryFamilyProducts } from "@/lib/public/product-catalog";
import { getStore } from "@/lib/db";
import { recordCountryView, recordPageView, recordSourceView, verifyTrafficToken } from "@/lib/traffic/server";
import { classifyReferrer } from "@/lib/traffic/source";

export const runtime = "nodejs";

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function readProductRef(value: unknown): { slug: string; productId: string } | null {
  if (!value || typeof value !== "object") return null;
  const { slug, productId } = value as { slug?: unknown; productId?: unknown };
  if (typeof slug !== "string" || !/^[a-z0-9][a-z0-9-]{0,119}$/i.test(slug)) return null;
  if (typeof productId !== "string" || !UUID.test(productId)) return null;
  return { slug, productId };
}

/** Hồ sơ NCC (trang ISR): id nhà cung cấp + slug công khai (slug, hoặc chính id khi chưa có slug). */
function readProfileRef(value: unknown): { supplierId: string; slug: string } | null {
  if (!value || typeof value !== "object") return null;
  const { supplierId, slug } = value as { supplierId?: unknown; slug?: unknown };
  if (typeof supplierId !== "string" || !UUID.test(supplierId)) return null;
  if (typeof slug !== "string" || !/^[a-z0-9][a-z0-9-]{0,159}$/i.test(slug)) return null;
  return { supplierId, slug };
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  let sameOrigin = false;
  try { sameOrigin = !!origin && new URL(origin).host === request.headers.get("host"); } catch { /* Invalid Origin. */ }
  if (!sameOrigin ||
      !request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length") || 0) > 1200) {
    return new NextResponse(null, { status: 403 });
  }
  const ua = request.headers.get("user-agent") || "";
  if (!ua || /bot|crawler|spider|preview|lighthouse|headless|curl|wget/i.test(ua)) return new NextResponse(null, { status: 204 });
  if (await getSession()) return new NextResponse(null, { status: 204 }); // exclude staff/supplier self-views
  let parsed: { token?: unknown; product?: unknown; profile?: unknown; ref?: unknown };
  try {
    const body = await request.text();
    if (body.length > 1200) return new NextResponse(null, { status: 413 });
    parsed = JSON.parse(body) ?? {};
  } catch { return new NextResponse(null, { status: 400 }); }
  const productRef = parsed.product === undefined ? null : readProductRef(parsed.product);
  if (parsed.product !== undefined && !productRef) return new NextResponse(null, { status: 400 });
  const profileRef = productRef || parsed.profile === undefined ? null : readProfileRef(parsed.profile);
  if (!productRef && parsed.profile !== undefined && !profileRef) return new NextResponse(null, { status: 400 });
  const signed = productRef || profileRef ? null : verifyTrafficToken(parsed.token);
  if (!productRef && !profileRef && !signed) return new NextResponse(null, { status: 400 });
  try {
    let page = signed;
    if (productRef) {
      // Trang sản phẩm là bản dựng sẵn (ISR), không mang mã ký có hạn: mọi dữ kiện được tra lại ở đây,
      // nhà cung cấp lấy từ chính thẻ sản phẩm công khai chứ không tin dữ liệu trình duyệt gửi.
      const category = await getStore().getCategoryBySlug(productRef.slug);
      if (!category || category.status !== "published" || !category.is_published) return new NextResponse(null, { status: 204 });
      const card = (await listPublicCategoryFamilyProducts(category)).find((p) => p.id === productRef.productId);
      if (!card || card.isDemo) return new NextResponse(null, { status: 204 });
      const supplier = await getStore().getSupplier(card.supplierId);
      if (!supplier || isSyntheticSupplier(supplier)) return new NextResponse(null, { status: 204 });
      page = { kind: "product", supplierId: card.supplierId, resourceId: card.id, slug: productRef.slug, exp: Date.now() };
    } else if (profileRef) {
      // Trang hồ sơ cũng là bản dựng sẵn: cùng phép kiểm như mã ký "profile" bên dưới, tra lại từ CSDL.
      const supplier = await getStore().getSupplier(profileRef.supplierId);
      if (!supplier || supplier.status !== "published" ||
          (supplier.slug || supplier.id) !== profileRef.slug || isSyntheticSupplier(supplier)) return new NextResponse(null, { status: 204 });
      page = { kind: "profile", supplierId: supplier.id, resourceId: supplier.id, slug: profileRef.slug, exp: Date.now() };
    } else if (signed?.kind === "profile") {
      const supplier = await getStore().getSupplier(signed.supplierId);
      if (!supplier || supplier.status !== "published" ||
          (supplier.slug || supplier.id) !== signed.slug || isSyntheticSupplier(supplier)) return new NextResponse(null, { status: 204 });
    } else if (signed) {
      const category = await getStore().getCategoryBySlug(signed.slug);
      if (!category || category.status !== "published" || !category.is_published) return new NextResponse(null, { status: 204 });
      const card = (await listPublicCategoryFamilyProducts(category)).find((p) => p.id === signed.resourceId);
      if (!card || card.supplierId !== signed.supplierId || card.isDemo) return new NextResponse(null, { status: 204 });
      const supplier = await getStore().getSupplier(signed.supplierId);
      if (!supplier || isSyntheticSupplier(supplier)) return new NextResponse(null, { status: 204 });
    }
    if (!page) return new NextResponse(null, { status: 400 });
    await recordPageView(page);
    // Quốc gia người xem: chỉ mã quốc gia Vercel gắn sẵn, không đọc hay lưu IP.
    await recordCountryView(page.supplierId, request.headers.get("x-vercel-ip-country")).catch(() => null);
    // Nguồn truy cập theo nhóm, từ tên miền trang đến; cộng cả vào số toàn sàn.
    await recordSourceView(page.supplierId, classifyReferrer(parsed.ref, request.headers.get("host"))).catch(() => null);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error("supplier traffic collection unavailable", error);
    return new NextResponse(null, { status: 503 });
  }
}
