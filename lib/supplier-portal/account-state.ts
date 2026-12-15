import type { Supplier } from "@/lib/types";

/**
 * Trạng thái hồ sơ của một tài khoản nhà cung cấp, để trang Người dùng & phân quyền cho admin
 * biết tài khoản nào đã được duyệt, đang chờ, chưa có hồ sơ hay hồ sơ đã bị xoá.
 * Nhãn dùng cùng chữ với bảng "Quyền cổng" ở trang nhà cung cấp.
 */
export type SupplierAccountStateKey = "approved" | "pending" | "changes_requested" | "no_profile" | "suspended" | "deleted";
export type SupplierAccountTone = "ok" | "wait" | "stop";

export interface SupplierAccountState {
  key: SupplierAccountStateKey;
  label: string;
  hint: string;
  tone: SupplierAccountTone;
  supplierId: string | null;
  supplierName: string | null;
}

const STOREFRONT_LABEL: Record<string, string> = {
  suspended: "Gian hàng tạm ẩn",
  paused: "Gian hàng tạm ngưng",
  archived: "Hồ sơ đã lưu trữ",
};

export function supplierAccountState(
  user: { supplier_id?: string | null },
  supplier: Pick<Supplier, "id" | "name" | "onboarding_status" | "status"> | null | undefined,
  deletedProfile?: { at: string; name: string | null } | null,
): SupplierAccountState {
  if (!user.supplier_id || !supplier) {
    if (deletedProfile || user.supplier_id) return {
      key: "deleted", label: "Hồ sơ đã xoá", tone: "stop", supplierId: null, supplierName: deletedProfile?.name ?? null,
      hint: "Hồ sơ nhà cung cấp gắn với tài khoản này đã bị xoá khỏi CRM.",
    };
    return {
      key: "no_profile", label: "Chưa nộp hồ sơ", tone: "wait", supplierId: null, supplierName: null,
      hint: "Đã đăng ký tài khoản nhưng chưa gửi hồ sơ doanh nghiệp. Hệ thống tự gửi email nhắc.",
    };
  }
  const base = { supplierId: supplier.id, supplierName: supplier.name || null };
  // Cùng điều kiện với storefrontSuspended (onboarding.ts); viết lại để file chạy được trong script node.
  if (supplier.status in STOREFRONT_LABEL) return {
    ...base, key: "suspended", tone: "stop", label: STOREFRONT_LABEL[supplier.status] ?? "Gian hàng tạm ngưng",
    hint: "Gian hàng không hiện trên web; nhà cung cấp chưa xem được yêu cầu mua hàng.",
  };
  switch (supplier.onboarding_status) {
    case "approved":
      return { ...base, key: "approved", tone: "ok", label: "Đã mở cổng", hint: "Hồ sơ đã được duyệt, nhà cung cấp dùng được cổng." };
    case "pending":
      return { ...base, key: "pending", tone: "wait", label: "Chờ Vexim xác nhận", hint: "Hồ sơ đã gửi, chờ Vexim mở cổng hoặc yêu cầu bổ sung." };
    case "changes_requested":
      return { ...base, key: "changes_requested", tone: "wait", label: "Chờ nhà cung cấp bổ sung", hint: "Vexim đã yêu cầu sửa hồ sơ, chờ nhà cung cấp gửi lại." };
    default:
      return { ...base, key: "no_profile", tone: "wait", label: "Chưa nộp hồ sơ", hint: "Đã có hồ sơ nháp nhưng chưa gửi cho Vexim xét duyệt." };
  }
}

/** Nhóm lọc trên trang Người dùng: chỉ cần phân biệt đã duyệt, đang chờ và cần xử lý. */
export const SUPPLIER_ACCOUNT_FILTERS = [
  { key: "all", label: "Tất cả" },
  { key: "approved", label: "Đã mở cổng" },
  { key: "waiting", label: "Chưa duyệt" },
  { key: "stopped", label: "Tạm ngưng hoặc đã xoá" },
] as const;
export type SupplierAccountFilter = (typeof SUPPLIER_ACCOUNT_FILTERS)[number]["key"];

export function matchesSupplierAccountFilter(state: SupplierAccountState | undefined, filter: SupplierAccountFilter): boolean {
  if (filter === "all") return true;
  if (!state) return false;
  if (filter === "approved") return state.tone === "ok";
  if (filter === "waiting") return state.tone === "wait";
  return state.tone === "stop";
}
