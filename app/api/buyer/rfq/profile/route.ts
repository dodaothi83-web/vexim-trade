import { NextResponse } from "next/server";

import { getBuyerSession } from "@/lib/auth/buyer-session";
import { getStore } from "@/lib/db";
import { latestRfqContact } from "@/lib/rfq/buyer-profile";

export const runtime = "nodejs";

/** Liên hệ người mua đã nhập ở RFQ trước, chỉ cho chính phiên đó; form RFQ dùng để bỏ qua bước Liên hệ. */
export async function GET() {
  const session = await getBuyerSession();
  const headers = { "Cache-Control": "no-store" };
  if (!session) return NextResponse.json({ profile: null }, { status: 401, headers });
  const rfqs = await getStore().listBuyerRfqsByEmail(session.email).catch(() => []);
  return NextResponse.json({ profile: latestRfqContact(rfqs, session.email) }, { headers });
}
