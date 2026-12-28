import { NextResponse } from "next/server";

import { createProductAction } from "@/app/actions";
import { getStore } from "@/lib/db";
import { guard } from "@/lib/auth/session";
import { fieldsFor, saveProductAttributes } from "@/lib/product-attributes";
import { flagExistingProducts, importTargets, parseImportWorkbook, rowToProductRaw } from "@/lib/products/excel-import";
import { supplierGate } from "@/lib/auth/supplier-access";
import { isLeafCategory } from "@/lib/categories/tree";
import { readPlanCatalog } from "@/lib/supplier-plan-catalog";
import { SUPPLIER_PLAN_LABELS, supplierPlanRules } from "@/lib/supplier-plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Mỗi sản phẩm cần nhiều lượt đọc ghi CSDL; 200 dòng không kịp trong thời gian mặc định.
export const maxDuration = 300;

// Vercel chặn yêu cầu lớn hơn 4,5 MB trước khi vào tới đây.
const MAX_FILE_BYTES = 4 * 1024 * 1024;

/**
 * Nhập sản phẩm từ Excel phía nhân viên. Hai chế độ dùng chung một lần đọc file:
 * preview chỉ kiểm tra và báo lỗi theo dòng, commit mới tạo sản phẩm nháp qua
 * đúng luồng tạo sản phẩm thủ công để giữ nguyên gán ngành, đồng bộ hồ sơ và
 * trạng thái chưa sẵn sàng gửi buyer.
 */
export async function POST(request: Request) {
  const gate = await guard("products.manage");
  if (gate) return NextResponse.json({ ok: false, message: gate.message }, { status: 403 });

  let form: FormData;
  try { form = await request.formData(); }
  catch { return NextResponse.json({ ok: false, message: "Không đọc được dữ liệu gửi lên." }, { status: 400 }); }

  const supplierId = String(form.get("supplier_id") ?? "").trim();
  const categorySlug = String(form.get("category") ?? "").trim();
  const mode = String(form.get("mode") ?? "preview") === "commit" ? "commit" : "preview";
  const file = form.get("file");
  if (!supplierId || !categorySlug) {
    return NextResponse.json({ ok: false, message: "Hãy chọn nhà cung cấp và danh mục trước." }, { status: 400 });
  }
  const scopeDenied = await supplierGate(supplierId);
  if (scopeDenied) return NextResponse.json({ ok: false, message: scopeDenied.message }, { status: 403 });
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ ok: false, message: "Chưa chọn file Excel." }, { status: 400 });
  }
  if (!/\.xlsx$/i.test(file.name)) {
    return NextResponse.json({ ok: false, message: "Chỉ nhận file .xlsx. Hãy lưu lại file ở định dạng này." }, { status: 400 });
  }
  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json({ ok: false, message: "File vượt quá 4 MB. Hãy xoá ảnh trong file hoặc tách nhỏ file." }, { status: 413 });
  }

  const store = getStore();
  const [supplier, category] = await Promise.all([store.getSupplier(supplierId), store.getCategoryBySlug(categorySlug)]);
  if (!supplier) return NextResponse.json({ ok: false, message: "Không tìm thấy nhà cung cấp." }, { status: 404 });
  if (!category) return NextResponse.json({ ok: false, message: "Không tìm thấy danh mục." }, { status: 404 });

  if (!isLeafCategory(category, await store.listCategories({ publishedOnly: false }))) {
    return NextResponse.json({ ok: false, message: "Danh mục này đã chia nhóm nhỏ. Hãy chọn nhóm nhỏ." }, { status: 400 });
  }

  const fields = fieldsFor(category);
  let confirmedMapping: unknown;
  const rawMapping = form.get("mapping");
  if (typeof rawMapping === "string" && rawMapping) {
    try { confirmedMapping = JSON.parse(rawMapping.slice(0, 8000)); }
    catch { return NextResponse.json({ ok: false, message: "Cách ghép cột không hợp lệ. Hãy kiểm tra lại file." }, { status: 400 }); }
  }
  const parsed = parseImportWorkbook(new Uint8Array(await file.arrayBuffer()), fields, confirmedMapping);
  if (parsed.fatalError) return NextResponse.json({ ok: false, message: parsed.fatalError }, { status: 400 });
  if (parsed.needsMapping) {
    if (mode === "commit") return NextResponse.json({ ok: false, message: "Hãy ghép cột và kiểm tra file trước khi nhập." }, { status: 400 });
    return NextResponse.json({
      ok: true, mode: "map",
      columns: parsed.columns, mapping: parsed.mapping, sheetName: parsed.sheetName, targets: importTargets(fields),
    });
  }

  const [ownProducts, planCatalog] = await Promise.all([store.listProductsBySupplier(supplierId), readPlanCatalog()]);
  const existing = ownProducts.filter((p) => p.supplier_id === supplierId);
  flagExistingProducts(parsed.rows, existing, fields);
  const plan = supplierPlanRules(supplier, new Date(), planCatalog);
  const remaining = plan.maxProducts === null ? null : Math.max(0, plan.maxProducts - existing.length);

  const validRows = parsed.rows.filter((r) => !r.errors.length);
  const previewRows = parsed.rows.map((r) => ({
    rowNumber: r.rowNumber,
    name: r.name || "(thiếu tên)",
    errors: r.errors,
    warnings: r.warnings,
  }));

  if (mode === "preview") {
    return NextResponse.json({
      ok: true, mode,
      total: parsed.rows.length,
      validCount: validRows.length,
      errorCount: parsed.rows.length - validRows.length,
      importCount: remaining === null ? validRows.length : Math.min(remaining, validRows.length),
      planNotice: remaining !== null && remaining < validRows.length
        ? `Gói ${SUPPLIER_PLAN_LABELS[plan.plan]} còn thêm được ${remaining} sản phẩm, file có ${validRows.length} dòng hợp lệ. Nâng gói trong hồ sơ nhà cung cấp để nhập đủ.`
        : null,
      rows: previewRows,
    });
  }

  const created: Array<{ rowNumber: number; name: string; id: string }> = [];
  const failed: Array<{ rowNumber: number; name: string; message: string; id?: string }> = [];
  for (const row of validRows) {
    // Thông số được lưu ở bước ghim danh mục bên dưới. Không gửi ở đây vì luồng tạo có thể
    // đoán ra danh mục khác từ tên và từ chối lựa chọn hợp lệ của danh mục đã chọn.
    const result = await createProductAction({ ...rowToProductRaw(row, supplierId, category.slug), product_attributes: {} });
    if (!result.ok || !result.id) {
      failed.push({ rowNumber: row.rowNumber, name: row.name, message: result.message ?? "Không tạo được sản phẩm." });
      continue;
    }
    // Ghim quyết định danh mục theo đúng file mẫu đã chọn, kể cả khi suy đoán
    // từ tên sản phẩm trỏ sang ngành khác, và lưu thuộc tính theo danh mục này.
    try {
      const product = await store.getProduct(result.id);
      if (!product) throw new Error("created product not found");
      await store.updateProduct(product.id, {
        category: category.slug,
        reviewed_category_slug: category.slug,
        specs: saveProductAttributes(category, row.productAttributes, product.specs ?? {}),
      });
    } catch (error) {
      console.error("[product-import] pin category", error instanceof Error ? error.message : error);
      failed.push({ rowNumber: row.rowNumber, name: row.name, id: result.id,
        message: "Đã tạo nháp nhưng chưa lưu được danh mục và thông số. Mở sản phẩm để bổ sung." });
      continue;
    }
    created.push({ rowNumber: row.rowNumber, name: row.name, id: result.id });
  }

  return NextResponse.json({
    ok: true, mode,
    total: parsed.rows.length,
    validCount: validRows.length,
    errorCount: parsed.rows.length - validRows.length,
    rows: previewRows,
    created,
    failed,
    message: `Đã nhập ${created.length} sản phẩm nháp cho ${supplier.display_name || supplier.name}. Mở từng sản phẩm để thêm ảnh hoặc catalogue rồi duyệt.`,
  });
}
