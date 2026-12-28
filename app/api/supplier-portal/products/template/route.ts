import { NextResponse } from "next/server";

import { isLeafCategory } from "@/lib/categories/tree";
import { fieldsFor } from "@/lib/product-attributes";
import { buildTemplateWorkbook, SUPPLIER_IMPORT, workbookToBuffer } from "@/lib/products/excel-import";
import { supplierPortalAccess } from "@/lib/supplier-portal/access";
import { portalApproved } from "@/lib/supplier-portal/onboarding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Nhà cung cấp tải file mẫu của một danh mục đang mở. Điền xong họ tự tải lên ở trang Nhập từ Excel. */
export async function GET(request: Request) {
  const access = await supplierPortalAccess();
  if (!access || !portalApproved(access.supplier)) return NextResponse.json({ ok: false, message: "Tài khoản chưa được duyệt." }, { status: 403 });

  const slug = new URL(request.url).searchParams.get("category")?.trim();
  const categories = await access.store.listCategories({ publishedOnly: true });
  const category = categories.find((c) => c.slug === slug);
  if (!category || !isLeafCategory(category, categories)) {
    return NextResponse.json({ ok: false, message: "Không tìm thấy danh mục." }, { status: 404 });
  }

  const buffer = workbookToBuffer(buildTemplateWorkbook(fieldsFor(category), SUPPLIER_IMPORT));
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="mau-san-pham-${category.slug}.xlsx"`,
    },
  });
}
