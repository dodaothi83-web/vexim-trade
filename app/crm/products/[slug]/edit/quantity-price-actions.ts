"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { getSupabaseClient, supabaseStore } from "@/lib/db/supabase";
import { cleanSupplierGrade, matchStandardGrade, mergeSupplierGradeOptions, standardGradesForCategory, SUPPLIER_GRADE_LIMIT, supplierGradeOptions } from "@/lib/products/grade-pricing";
import { readQuantityPricingPolicy } from "@/lib/products/quantity-price-config";
import { entryCurrencyIssue, validateQuantityPricing } from "@/lib/products/quantity-pricing";
import { validateV2Form, v2StagingEnabled } from "@/lib/products/quantity-v2-validation";
import { productGate } from "@/lib/auth/supplier-access";
import { revalidateProductEdit } from "@/lib/public/revalidate-public";
import { revalidateRfqForm } from "@/lib/public/revalidate-rfq";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Result = { ok: boolean; message: string };

/** Nhân viên đang hoạt động và có quyền quản lý sản phẩm, đối chiếu lại với cơ sở dữ liệu. */
async function staffAccess() {
  const session = await getSession();
  if (!session || !hasPermission(session.role, "products.manage")) return { ok: false as const, message: "Bạn không có quyền quản lý sản phẩm." };
  const db = getSupabaseClient();
  const actor = db ? await supabaseStore.getUser(session.uid) : null;
  if (!db || !actor?.is_active || actor.role !== session.role || actor.email.trim().toLowerCase() !== session.email.trim().toLowerCase() || !UUID.test(actor.id)) {
    return { ok: false as const, message: "Không xác nhận được quyền quản lý sản phẩm." };
  }
  return { ok: true as const, db, actor };
}

/**
 * Thêm grade cho nhóm hàng của sản phẩm, ngay trong ô Grade của tab Giá.
 *
 * Cổng nhà cung cấp đã có mục này. Thiếu ở CRM thì sản phẩm thuộc danh mục chưa có grade không
 * lưu được giá. Grade lưu chung danh sách với grade nhà cung cấp thêm, nên gỡ ở cùng một nơi
 * (Cài đặt, Giá theo số lượng).
 */
export async function addStaffGradeOptionAction(input: { productId?: unknown; grade?: unknown }): Promise<Result & { grades?: string[] }> {
  try {
    const access = await staffAccess();
    if (!access.ok) return access;
    const id = String(input?.productId ?? "");
    if (!UUID.test(id)) return { ok: false, message: "Sản phẩm không hợp lệ." };
    const scopeDenied = await productGate(id);
    if (scopeDenied) return { ok: false, message: scopeDenied.message };
    const grade = cleanSupplierGrade(input?.grade);
    if (!grade) return { ok: false, message: "Nhập grade từ 2 đến 40 ký tự, không kèm link hay số điện thoại." };
    const product = await supabaseStore.getProduct(id);
    const slug = product?.reviewed_category_slug || product?.supplier_category_proposal || product?.category;
    const category = slug ? await supabaseStore.getCategoryBySlug(slug) : null;
    if (!category || category.status !== "published" || !category.is_published) return { ok: false, message: "Danh mục sản phẩm chưa được xuất bản." };
    const current = standardGradesForCategory(category);
    if (matchStandardGrade(grade, current)) return { ok: true, message: `Danh mục đã có grade ${grade}.`, grades: current };
    const before = supplierGradeOptions(category);
    if (before.length >= SUPPLIER_GRADE_LIMIT) {
      return { ok: false, message: `Danh mục đã có ${SUPPLIER_GRADE_LIMIT} grade tự thêm. Gỡ bớt trong Cài đặt, Giá theo số lượng.` };
    }
    const pool = mergeSupplierGradeOptions(before, [grade]);
    const updated = await supabaseStore.updateCategory(category.id, { supplier_grade_options: pool });
    await supabaseStore.addAuditLog({ actor_id: access.actor.id, actor_email: access.actor.email, entity: "category", entity_id: category.id,
      action: "staff.grade_option_added", before: { supplier_grade_options: before }, after: { supplier_grade_options: pool, grade },
    }).catch((error) => console.error("[quantity-pricing] staff grade option audit", error));
    revalidatePath(`/crm/products/${id}/edit`);
    revalidatePath("/crm/settings/quantity-pricing");
    revalidatePath("/supplier/portal/products", "layout");
    revalidateRfqForm();
    return { ok: true, message: `Đã thêm grade ${grade}. Dùng được cho mọi sản phẩm cùng danh mục.`, grades: standardGradesForCategory(updated) };
  } catch (error) {
    console.error("[quantity-pricing] staff grade option", error);
    return { ok: false, message: "Chưa lưu được grade. Kiểm tra kết nối rồi thử lại." };
  }
}

/** Staff enter a price the supplier gave Vexim; like a supplier update, it applies at once. */
export async function submitStaffQuantityPriceAction(form: FormData): Promise<Result> {
  try {
    const access = await staffAccess();
    if (!access.ok) return access;
    const { db, actor } = access;
    const id = String(form.get("product_id") ?? "");
    if (!UUID.test(id)) return { ok: false, message: "Sản phẩm không hợp lệ." };
    const scopeDenied = await productGate(id);
    if (scopeDenied) return { ok: false, message: scopeDenied.message };
    const product = await supabaseStore.getProduct(id);
    if (!product || !["draft", "approved", "changes_requested", "paused"].includes(product.supplier_review_status ?? "approved")) {
      return { ok: false, message: "Sản phẩm không ở trạng thái cho phép gửi bảng giá." };
    }
    if (!product.updated_at || form.get("expected_product_updated_at") !== product.updated_at) return { ok: false, message: "Sản phẩm đã thay đổi. Hãy tải lại trang." };
    if (product.price_publicly_visible && form.get("confirm_quantity_price_consent") !== "yes") {
      return { ok: false, message: "Hãy xác nhận đã nhận cam kết giá của nhà cung cấp trước khi gửi." };
    }
    const slug = product.reviewed_category_slug || product.supplier_category_proposal || product.category;
    const category = slug ? await supabaseStore.getCategoryBySlug(slug) : null;
    if (!category || category.status !== "published" || !category.is_published) return { ok: false, message: "Danh mục sản phẩm chưa được xuất bản." };
    const version = form.get("quantity_version");
    if (version !== null && version !== "1" && version !== "2") return { ok: false, message: "Phiên bản bảng giá không hợp lệ." };
    let checked: ReturnType<typeof validateQuantityPricing> | ReturnType<typeof validateV2Form>;
    const policy = await readQuantityPricingPolicy(category.id);
    if (version === "2") {
      if (!v2StagingEnabled()) return { ok: false, message: "Đơn vị mới chưa sẵn sàng để sử dụng." };
      checked = validateV2Form(form, product.name, standardGradesForCategory(category), policy);
    } else {
      const raw = form.get("quantity_tiers_json");
      if (typeof raw !== "string" || raw.length > 12_000) return { ok: false, message: "Bảng giá không hợp lệ." };
      let tiers: unknown;
      try { tiers = JSON.parse(raw); } catch { return { ok: false, message: "Bảng giá không hợp lệ." }; }
      if (!Array.isArray(tiers) || tiers.length > 100 || tiers.some((row) => !row || typeof row !== "object" ||
        typeof (row as { minKg?: unknown }).minKg !== "string" || typeof (row as { priceUsdPerKg?: unknown }).priceUsdPerKg !== "string" ||
        (row as { minKg: string }).minKg.length > 32 || (row as { priceUsdPerKg: string }).priceUsdPerKg.length > 32)) {
        return { ok: false, message: "Bảng giá không hợp lệ." };
      }
      const currency = String(form.get("quantity_currency") ?? "").trim().slice(0, 3) || "USD";
      const currencyIssue = entryCurrencyIssue(currency);
      if (currencyIssue) return { ok: false, message: currencyIssue };
      const salesUnit = String(form.get("quantity_sales_unit") ?? "").trim().slice(0, 20) || "kg";
      checked = validateQuantityPricing({ grade: String(form.get("grade") ?? "").trim().slice(0, 180),
        incoterm: String(form.get("incoterm") ?? "").trim().slice(0, 20),
        currency, unit: salesUnit, nameVi: product.name,
        nameEn: "", tiers }, standardGradesForCategory(category), policy);
    }
    if (!checked.value) return { ok: false, message: checked.errors[0]?.message ?? "Bảng giá không hợp lệ." };
    const { data, error } = await db.rpc("submit_quantity_price_revision", {
      p_product_id: id, p_supplier_id: product.supplier_id, p_expected_pending_id: null,
      p_expected_product_updated_at: product.updated_at, p_grade: checked.value.grade, p_incoterm: checked.value.incoterm,
      p_tiers: checked.value.tiers, p_warnings: checked.warnings,
    });
    if (error) throw new Error(error.message);
    // "pending" only while the database still runs the pre-20261127 function.
    if (!data || typeof data !== "object" || !["approved", "pending"].includes(data.status) || typeof data.revision_id !== "string" || !UUID.test(data.revision_id)) {
      return { ok: false, message: "Phiên bản giá hoặc sản phẩm đã thay đổi. Hãy tải lại trang." };
    }
    await supabaseStore.addAuditLog({ actor_id: actor.id, actor_email: actor.email, entity: "product", entity_id: id,
      action: "staff.quantity_price_updated", before: null,
      after: { revision_id: data.revision_id, warnings: checked.warnings.map((issue) => issue.code), supplier_confirmation_attested: product.price_publicly_visible === true },
    }).catch((error) => console.error("[quantity-pricing] staff submission audit", error));
    revalidatePath(`/crm/products/${id}/edit`);
    revalidatePath(`/supplier/portal/products/${id}`);
    revalidateProductEdit(id);
    revalidatePath("/suppliers", "layout");
    return { ok: true, message: "Đã cập nhật bảng giá." };
  } catch (error) {
    console.error("[quantity-pricing] staff submission", error);
    return { ok: false, message: "Không lưu được bảng giá. Kiểm tra kết nối và cấu hình trước khi thử lại." };
  }
}
