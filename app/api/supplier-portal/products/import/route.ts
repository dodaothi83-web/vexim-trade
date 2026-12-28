import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";

import { fill } from "@/lib/i18n/format";
import { getPortalMessages } from "@/lib/i18n/server";
import { fieldsFor, saveProductAttributes } from "@/lib/product-attributes";
import { rowToProductRaw, SUPPLIER_IMPORT, type ImportRow } from "@/lib/products/excel-import";
import { applyLeadTimeToSpecs } from "@/lib/products/grade-pricing";
import { readImportFile, readImportRows } from "@/lib/products/import-request";
import { supplierPortalAccess } from "@/lib/supplier-portal/access";
import { categoryProposalOptions, isProductCategoryChoice } from "@/lib/supplier-portal/category-proposals";
import { portalApproved } from "@/lib/supplier-portal/onboarding";
import { readPlanCatalog } from "@/lib/supplier-plan-catalog";
import { isProductLimitError, SUPPLIER_PLAN_LABELS, supplierPlanRules } from "@/lib/supplier-plans";
import type { Category, SupplierProductInput } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Cùng hình dạng bản nháp với form nhập tay của nhà cung cấp; giá và MOQ nằm ở bảng giá nên để trống. */
function draftFromRow(row: ImportRow, supplierId: string, category: Category): SupplierProductInput {
  const raw = rowToProductRaw(row, supplierId, category.slug);
  const specs = saveProductAttributes(category, row.productAttributes, {});
  const value = (key: string) => (raw[key] as string | null) ?? null;
  return {
    supplier_id: supplierId, name: row.name, slug: null, name_i18n: {}, category: category.slug,
    description: value("description"), spec: value("spec"),
    specs: row.leadTimeDays === null ? specs : applyLeadTimeToSpecs(specs, { value: row.leadTimeDays, unit: "days" }),
    unit: null, moq: null, monthly_capacity: value("monthly_capacity"), lead_time_days: row.leadTimeDays,
    packaging: value("packaging"), oem: raw.oem === true, odm: raw.odm === true, samples: raw.samples === true,
    certifications: null, export_port: value("export_port"),
    ref_price: null, ref_price_max: null, price_publicly_visible: false, currency: null, price_valid_until: null,
    incoterm: null, incoterm_place: null, payment_terms: null,
    ready_for_buyer: false, supplier_review_status: "draft", supplier_review_note: null, supplier_originated: true,
    supplier_category_proposal: category.slug, reviewed_category_slug: null, images: [],
  };
}

/**
 * Nhà cung cấp tự nhập sản phẩm từ Excel: preview chỉ kiểm tra, commit tạo bản nháp.
 * Nhà cung cấp luôn lấy từ phiên đăng nhập, không nhận từ dữ liệu gửi lên.
 */
export async function POST(request: Request) {
  const { m } = await getPortalMessages();
  const copy = m.productImport;
  const refuse = (message: string, status: number) => NextResponse.json({ ok: false, message }, { status });

  const access = await supplierPortalAccess();
  if (!access || !portalApproved(access.supplier)) return refuse(copy.server.noAccess, 403);
  const { store, supplier, user } = access;

  let form: FormData;
  try { form = await request.formData(); } catch { return refuse(copy.server.unreadable, 400); }
  const commit = form.get("mode") === "commit";
  const upload = readImportFile(form, copy.server);
  if ("stop" in upload) return NextResponse.json(upload.stop.body, { status: upload.stop.status });

  const slug = String(form.get("category") ?? "").trim();
  const [categories, ownProducts, planCatalog] = await Promise.all([
    store.listCategories({ publishedOnly: true }), store.listProductsBySupplier(supplier.id), readPlanCatalog(),
  ]);
  const category = categories.find((c) => c.slug === slug);
  if (!category || !isProductCategoryChoice(slug, categoryProposalOptions(categories))) return refuse(copy.server.noCategory, 400);

  const plan = supplierPlanRules(supplier, new Date(), planCatalog);
  const read = await readImportRows({
    form, file: upload.file, fields: fieldsFor(category), commit,
    existing: ownProducts.filter((p) => p.supplier_id === supplier.id), maxProducts: plan.maxProducts,
    options: { profile: SUPPLIER_IMPORT, copy }, server: copy.server,
    planNotice: (remaining, count) => fill(copy.server.plan, { plan: SUPPLIER_PLAN_LABELS[plan.plan], remaining, count }),
  });
  if ("stop" in read) return NextResponse.json(read.stop.body, { status: read.stop.status });
  if (!commit) return NextResponse.json(read.summary);

  const created: Array<{ rowNumber: number; name: string; id: string }> = [];
  const failed: Array<{ rowNumber: number; name: string; message: string }> = [];
  let room = plan.maxProducts === null ? Infinity : plan.maxProducts - ownProducts.length;
  for (const row of read.validRows) {
    if (room <= 0) { failed.push({ rowNumber: row.rowNumber, name: row.name, message: copy.server.planFull }); continue; }
    try {
      const saved = await store.createProduct(draftFromRow(row, supplier.id, category));
      created.push({ rowNumber: row.rowNumber, name: row.name, id: saved.id });
      room -= 1;
      await store.addAuditLog({ actor_id: user.id, actor_email: user.email, entity: "product", entity_id: saved.id,
        action: "supplier.product_created", before: null, after: { review: "draft", ready: false, source: "excel" } })
        .catch((error) => console.error("[supplier-import] audit", error));
    } catch (error) {
      // Trigger CSDL chặn lần cuối khi gói hết chỗ (vd. đang nhập ở hai tab): các dòng sau cũng không vào được.
      const full = isProductLimitError(error);
      if (full) room = 0; else console.error("[supplier-import] create", error);
      failed.push({ rowNumber: row.rowNumber, name: row.name, message: full ? copy.server.planFull : copy.server.rowFailed });
    }
  }
  revalidatePath("/supplier/portal");
  revalidatePath("/supplier/portal/products");
  revalidatePath("/crm/products");

  return NextResponse.json({ ...read.summary, created, failed, message: fill(copy.server.done, { count: created.length }) });
}
