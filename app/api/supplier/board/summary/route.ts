import { NextResponse } from "next/server";

import { supplierPortalAccess } from "@/lib/supplier-portal/access";
import { portalApproved } from "@/lib/supplier-portal/onboarding";
import { recentBoardPostsForSupplier } from "@/lib/rfq/board-feed";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Số đếm trên menu: chỉ trả mốc giờ đăng của bài mới trong ngành theo dõi, không trả nội dung bài. */
export async function GET() {
  const access = await supplierPortalAccess();
  if (!access) return json({ error: "auth" }, 401);
  if (!portalApproved(access.supplier)) return json({ published: [] });
  try {
    const posts = await recentBoardPostsForSupplier(access.store, access.supplier);
    return json({ published: posts.map((p) => p.published_at).filter(Boolean) });
  } catch (error) {
    console.error("[supplier-portal] board summary unavailable", error);
    return json({ published: [] }, 503);
  }
}
