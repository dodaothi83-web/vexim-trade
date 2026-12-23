/**
 * Liên kết thông số kiến thức với product_fields của danh mục (A3).
 * - Liên kết bằng khóa ổn định (field_key), không bằng nhãn: đổi tên trường không làm đứt liên kết.
 * - Chỉ đọc: không ghi vào categories.product_fields, không đổi giá trị catalog.
 * - Trường bị xóa hoặc đổi mã: kiến thức vẫn được giữ, chỉ hiện cảnh báo để người quản lý chọn lại.
 * - Trường do nhà cung cấp thêm không phải trường chính thức nên không liên kết được.
 * - Không có trường riêng theo ngành: mọi ngành dùng cùng một cơ chế.
 */
import type { KnowledgeSpec } from "@/lib/content-knowledge/schema";

export interface CatalogFieldLike {
  key: string;
  label: string;
  type: string;
  supplier_added?: boolean;
}

export type SpecLinkState = "linked" | "unlinked" | "missing_field";

export interface SpecLinkView {
  specId: string;
  state: SpecLinkState;
  /** Nhãn hiện tại của trường (lấy từ catalog, nên đổi tên vẫn đúng). Null nếu không liên kết. */
  fieldLabel: string | null;
  /** Thông báo ngắn tiếng Việt cho người quản lý. */
  message: string;
}

export function specLinks(specs: readonly KnowledgeSpec[], fields: readonly CatalogFieldLike[]): SpecLinkView[] {
  const official = new Map(fields.filter((f) => f.supplier_added !== true).map((f) => [f.key, f]));
  const supplierAdded = new Set(fields.filter((f) => f.supplier_added === true).map((f) => f.key));
  return specs.map((s): SpecLinkView => {
    const key = s.field_key ?? null;
    if (!key) {
      return { specId: s.id, state: "unlinked", fieldLabel: null, message: "Thông số bổ sung, không liên kết với trường sản phẩm." };
    }
    const field = official.get(key);
    if (field) {
      return { specId: s.id, state: "linked", fieldLabel: field.label, message: `Liên kết với trường “${field.label}”.` };
    }
    if (supplierAdded.has(key)) {
      return { specId: s.id, state: "missing_field", fieldLabel: null, message: "Trường này do nhà cung cấp thêm, chưa là trường chính thức của danh mục. Kiến thức vẫn được giữ." };
    }
    return { specId: s.id, state: "missing_field", fieldLabel: null, message: "Trường sản phẩm này không còn trong danh mục. Kiến thức vẫn được giữ; chọn lại trường hoặc bỏ liên kết." };
  });
}

/** Các trường có thể liên kết (chính thức, không do nhà cung cấp thêm). */
export function linkableFields(fields: readonly CatalogFieldLike[]): { key: string; label: string }[] {
  return fields.filter((f) => f.supplier_added !== true).map((f) => ({ key: f.key, label: f.label }));
}
