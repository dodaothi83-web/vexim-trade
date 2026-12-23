/**
 * Khám phá thuộc tính động từ định nghĩa đã có: `categories.product_fields`.
 * Không đọc `spec_rows` (đó là nội dung tham khảo của trang, không phải thuộc tính sản phẩm).
 * Thuộc tính do nhà cung cấp tự thêm (`supplier_added`) không được coi là chính thức.
 */
import type { Item, KnowledgeLevel } from "@/lib/content-knowledge/merge";
import type { AttributeDataType, BuyerRelevance, KnowledgeAttributeNote } from "@/lib/content-knowledge/schema";

export interface ProductFieldLike {
  key: string;
  label: string;
  type: "select" | "text";
  options: string[];
  filterable?: boolean;
  showWhen?: { key: string; value: string };
  supplier_added?: boolean;
}

export interface AttributeDefinition {
  key: string;
  label: string;
  description: string | null;
  dataType: AttributeDataType;
  unit: string | null;
  comparable: boolean;
  buyerRelevance: BuyerRelevance | null;
  displayPriority: number | null;
  publicVisible: boolean;
  requiresSource: boolean;
  /** `product_form`: có trường nhập sẵn. `knowledge_only`: chỉ khai báo trong tri thức, chưa có trường nhập. */
  scope: "product_form" | "knowledge_only";
  from: string;
  inherited: boolean;
  /** Kiểu dữ liệu của tri thức khác với biểu mẫu. Không tự chọn; cần biên tập viên xem. */
  conflict: boolean;
}

export interface CategoryFieldSource {
  categoryId: string;
  fields: ProductFieldLike[];
}

/**
 * Gộp định nghĩa thuộc tính theo chuỗi (gốc → lá). Danh mục con ghi đè nhãn và lựa chọn cùng khóa.
 * Ghi chú tri thức (`notes`) bổ sung metadata; ghi chú không tạo trường nhập mới.
 */
export function discoverAttributes(
  levels: readonly CategoryFieldSource[],
  notes: readonly Item<KnowledgeAttributeNote>[],
  leafId: string,
): AttributeDefinition[] {
  const byKey = new Map<string, { field: ProductFieldLike; from: string }>();
  for (const level of levels) {
    for (const f of level.fields) {
      if (f.supplier_added) continue; // Chưa được Vexim công bố thành trường chính thức.
      if (!f.key || !f.label) continue;
      byKey.set(f.key, { field: f, from: level.categoryId });
    }
  }
  const noteByKey = new Map<string, Item<KnowledgeAttributeNote>>();
  for (const n of notes) if (!n.conflict) noteByKey.set(n.value.attribute_key, n);

  const out: AttributeDefinition[] = [];
  const seen = new Set<string>();
  for (const [key, { field, from }] of byKey) {
    seen.add(key);
    const note = noteByKey.get(key);
    const formType: AttributeDataType = field.type === "select" ? "single_selection" : "text";
    const noteType = note?.value.data_type ?? null;
    out.push({
      key,
      label: field.label,
      description: note?.value.note ?? null,
      dataType: formType,
      unit: note?.value.unit ?? null,
      comparable: note?.value.comparable ?? (formType === "single_selection" && field.options.length >= 2),
      buyerRelevance: note?.value.buyer_relevance ?? null,
      displayPriority: note?.value.display_priority ?? null,
      publicVisible: note?.value.public_visible ?? true,
      requiresSource: note?.value.requires_source ?? false,
      scope: "product_form",
      from,
      inherited: from !== leafId,
      conflict: noteType !== null && noteType !== formType,
    });
  }
  for (const [key, n] of noteByKey) {
    if (seen.has(key)) continue;
    out.push({
      key,
      label: key,
      description: n.value.note,
      dataType: n.value.data_type ?? "text",
      unit: n.value.unit,
      comparable: n.value.comparable ?? false,
      buyerRelevance: n.value.buyer_relevance,
      displayPriority: n.value.display_priority,
      publicVisible: n.value.public_visible ?? false,
      requiresSource: n.value.requires_source,
      scope: "knowledge_only",
      from: n.from,
      inherited: n.inherited,
      conflict: n.conflict,
    });
  }
  return out.sort((a, b) => (a.displayPriority ?? 999) - (b.displayPriority ?? 999) || a.key.localeCompare(b.key));
}

/** Thuộc tính có thể dùng để so sánh sản phẩm: có khả năng so sánh, không xung đột. */
export function comparableAttributes(defs: readonly AttributeDefinition[]): AttributeDefinition[] {
  return defs.filter((d) => d.comparable && !d.conflict);
}

export type { KnowledgeLevel };
