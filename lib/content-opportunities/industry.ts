import type { Category, SupplierProduct } from "@/lib/types";
import { keywordKey } from "@/lib/content-opportunities/normalize";

/**
 * Điều kiện dữ liệu để viết bài cho một ngành hàng, dùng chung cho mọi ngành (kể cả ngành mới thêm).
 * Thiếu dữ liệu thì báo rõ còn thiếu gì thay vì viết bài chung chung.
 */

export const MIN_COMPLETE_PRODUCTS = 3;
export const MIN_SUPPLIERS = 2;
export const MIN_BUYER_QUESTIONS = 5;

export interface IndustryReadiness {
  ready: boolean;
  completeProducts: number;
  publicProducts: number;
  suppliers: number;
  buyerQuestions: number;
  /** Việc bắt buộc phải bổ sung trước khi viết. */
  missing: string[];
  /** Việc nên bổ sung để bài sâu hơn. Không chặn. */
  suggestions: string[];
}

type ProductFacts = Pick<SupplierProduct, "supplier_id" | "spec" | "packaging" | "moq">;

function filled(value: string | null | undefined): boolean {
  return Boolean(value?.trim());
}

/** Sản phẩm đủ ba thông tin người mua cần để so sánh: quy cách, đóng gói, MOQ. */
export function isCompleteProduct(p: ProductFacts): boolean {
  return filled(p.spec) && filled(p.packaging) && filled(p.moq);
}

export function industryReadiness(products: ProductFacts[], buyerQuestions: number): IndustryReadiness {
  const complete = products.filter(isCompleteProduct);
  const suppliers = new Set(complete.map((p) => p.supplier_id)).size;
  const missing: string[] = [];
  if (complete.length < MIN_COMPLETE_PRODUCTS) {
    const need = MIN_COMPLETE_PRODUCTS - complete.length;
    const lacking = (["spec", "packaging", "moq"] as const)
      .map((field) => ({ field, count: products.filter((p) => !filled(p[field])).length }))
      .filter((x) => x.count > 0)
      .map((x) => `${x.count} sản phẩm thiếu ${x.field === "spec" ? "quy cách" : x.field === "packaging" ? "đóng gói" : "MOQ"}`);
    missing.push(`Cần thêm ${need} sản phẩm có đủ quy cách, đóng gói và MOQ${lacking.length ? ` (hiện ${lacking.join(", ")})` : ""}.`);
  }
  if (suppliers < MIN_SUPPLIERS) missing.push(`Cần sản phẩm đủ thông tin từ ít nhất ${MIN_SUPPLIERS} nhà cung cấp (hiện có ${suppliers}).`);
  const suggestions: string[] = [];
  if (buyerQuestions < MIN_BUYER_QUESTIONS) suggestions.push(`Nên có ít nhất ${MIN_BUYER_QUESTIONS} câu hỏi thật của người mua (hiện có ${buyerQuestions}).`);
  return {
    ready: missing.length === 0, completeProducts: complete.length, publicProducts: products.length,
    suppliers, buyerQuestions, missing, suggestions,
  };
}

/** Chọn sản phẩm làm dữ liệu: đủ thông tin đi trước, xen kẽ nhà cung cấp để không lệch về một bên. */
export function pickEvidenceProducts<T extends ProductFacts>(products: T[], max: number): T[] {
  const bySupplier = new Map<string, T[]>();
  for (const p of [...products].sort((a, b) => Number(isCompleteProduct(b)) - Number(isCompleteProduct(a)))) {
    bySupplier.set(p.supplier_id, [...(bySupplier.get(p.supplier_id) ?? []), p]);
  }
  const queues = [...bySupplier.values()].sort((a, b) => Number(isCompleteProduct(b[0])) - Number(isCompleteProduct(a[0])));
  const out: T[] = [];
  for (let round = 0; out.length < max && queues.some((q) => q[round]); round += 1) {
    for (const q of queues) if (q[round] && out.length < max) out.push(q[round]);
  }
  return out;
}

/** Ngành có lịch thu hoạch riêng hoặc thừa hưởng từ ngành cha. */
export function hasHarvest(category: Category, categories: Category[]): boolean {
  let node: Category | undefined = category;
  for (let depth = 0; node && depth < 6; depth += 1) {
    if ((node.harvest?.windows ?? []).length > 0) return true;
    const parentId: string | null = node.parent_id;
    node = parentId ? categories.find((c) => c.id === parentId) : undefined;
  }
  return false;
}

/** Câu hỏi thường gặp tiếng Anh đã công khai trên trang ngành hàng. */
export function categoryFaqQuestions(category: Pick<Category, "faq_i18n">): string[] {
  const list = Array.isArray(category.faq_i18n) ? category.faq_i18n : [];
  return list.map((raw) => {
    const item = (raw ?? {}) as { q?: unknown; en?: { q?: unknown } };
    if (typeof item.q === "string") return item.q;
    if (item.q && typeof item.q === "object") return String((item.q as { en?: unknown }).en ?? "");
    return typeof item.en?.q === "string" ? item.en.q : "";
  }).map((q) => q.trim()).filter((q) => q.length >= 10 && q.length <= 300);
}

/** Đoán ngành của một bài chưa gắn ngành từ các từ trong tiêu đề, gồm cả ngành con của ngành khớp. */
export function inferCategorySlugs(textKey: string, categories: { id: string; parent_id: string | null; slug: string; name: string }[]): string[] {
  const tokens = new Set(textKey.split(" ").filter(Boolean));
  const matched = new Set<string>();
  for (const c of categories) {
    const own = keywordKey(c.name).split(" ").filter(Boolean);
    if (own.length === 0) continue;
    if (own.filter((t) => tokens.has(t)).length / own.length >= 0.6) matched.add(c.id);
  }
  for (let grew = true; grew;) {
    grew = false;
    for (const c of categories) {
      if (c.parent_id && matched.has(c.parent_id) && !matched.has(c.id)) { matched.add(c.id); grew = true; }
    }
  }
  return categories.filter((c) => matched.has(c.id)).map((c) => c.slug);
}
