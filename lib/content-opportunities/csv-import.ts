import { parseTopicTable, type KbTopicRow } from "@/lib/seo-kb/kb-core";
import { categorySlugFromUrl, keywordKey } from "@/lib/content-opportunities/normalize";
import { classifyIntent, type SearchIntent } from "@/lib/content-opportunities/intent";

/**
 * Xem trước và kiểm tra CSV chủ đề (định dạng 03-Topics.csv). Không ghi dữ liệu ở đây.
 * Khóa ổn định: "kb:<mã dòng>" (không phụ thuộc phiên bản KB), chống nhập lặp.
 */

export const CSV_FORMATS = ["guide", "compare", "update"] as const;

export interface CategoryRef {
  id: string;
  slug: string;
  name: string;
}

export interface ExistingTopicRef {
  sourceKey: string | null;
  normalizedKey: string;
  query: string;
}

export interface CsvPreviewRow {
  line: number;
  sourceKey: string | null;
  query: string;
  normalizedKey: string;
  format: string;
  intent: SearchIntent | null;
  buyerQuestion: string;
  requiredEvidence: string;
  cta: string;
  referenceUrl: string;
  categoryId: string | null;
  categoryName: string | null;
  errors: string[];
  warnings: string[];
  duplicate: "existing" | "in_file" | null;
  selectable: boolean;
}

export interface CsvPreview {
  fatal: string | null;
  rows: CsvPreviewRow[];
  summary: { total: number; selectable: number; existing: number; invalid: number };
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,20}$/;

export function previewTopicCsv(text: string, categories: CategoryRef[], existing: ExistingTopicRef[]): CsvPreview {
  const parsed = parseTopicTable(text);
  if (!parsed.ok) {
    return {
      fatal: `Thiếu cột: ${parsed.missing.join(", ")}. Dùng đúng tệp 03-Topics.csv.`,
      rows: [],
      summary: { total: 0, selectable: 0, existing: 0, invalid: 0 },
    };
  }
  const bySlug = new Map(categories.map((c) => [c.slug, c]));
  const existingKeys = new Set(existing.map((e) => e.sourceKey).filter((k): k is string => Boolean(k)));
  const existingNorm = new Map(existing.map((e) => [e.normalizedKey, e.query]));
  const seenSource = new Set<string>();
  const seenNorm = new Set<string>();

  const rows = parsed.rows.map((raw, index) => toPreviewRow(raw, index, bySlug, existingKeys, existingNorm, seenSource, seenNorm));
  const selectable = rows.filter((r) => r.selectable).length;
  const existingCount = rows.filter((r) => r.duplicate === "existing").length;
  const invalid = rows.filter((r) => r.errors.length > 0).length;
  return { fatal: null, rows, summary: { total: rows.length, selectable, existing: existingCount, invalid } };
}

function toPreviewRow(
  raw: KbTopicRow,
  index: number,
  bySlug: Map<string, CategoryRef>,
  existingKeys: Set<string>,
  existingNorm: Map<string, string>,
  seenSource: Set<string>,
  seenNorm: Set<string>,
): CsvPreviewRow {
  const errors: string[] = [];
  const warnings: string[] = [];
  const line = index + 2;
  const sourceKey = ID_PATTERN.test(raw.id) ? `kb:${raw.id}` : null;
  if (!sourceKey) errors.push("Mã dòng không hợp lệ.");
  if (!raw.query) errors.push("Thiếu từ khóa chính.");
  if (raw.format && !(CSV_FORMATS as readonly string[]).includes(raw.format)) errors.push(`Định dạng "${raw.format}" không được hỗ trợ.`);
  if (raw.status !== "candidate") errors.push("Dòng này không phải ứng viên nên không nhập.");

  let categoryId: string | null = null;
  let categoryName: string | null = null;
  const slug = categorySlugFromUrl(raw.reference);
  if (!slug) {
    errors.push("Đường dẫn danh mục không đúng dạng veximtrade.com/products/<ngành hàng>.");
  } else {
    const category = bySlug.get(slug);
    if (!category) errors.push("Không tìm thấy ngành hàng công khai cho đường dẫn này.");
    else {
      categoryId = category.id;
      categoryName = category.name;
    }
  }

  const normalizedKey = keywordKey(raw.query);
  let duplicate: CsvPreviewRow["duplicate"] = null;
  if (sourceKey && existingKeys.has(sourceKey)) {
    duplicate = "existing";
    warnings.push("Chủ đề này đã có trong danh sách.");
  } else if (sourceKey && seenSource.has(sourceKey)) {
    duplicate = "in_file";
    errors.push("Mã dòng bị lặp trong cùng tệp.");
  }
  if (normalizedKey && existingNorm.has(normalizedKey) && duplicate !== "existing") {
    warnings.push(`Trùng ý định với chủ đề "${existingNorm.get(normalizedKey)}".`);
  }
  if (normalizedKey && seenNorm.has(normalizedKey) && duplicate === null) {
    warnings.push("Trùng ý định với một dòng khác trong tệp.");
  }
  if (sourceKey) seenSource.add(sourceKey);
  if (normalizedKey) seenNorm.add(normalizedKey);

  return {
    line,
    sourceKey,
    query: raw.query,
    normalizedKey,
    format: raw.format,
    intent: classifyIntent({ query: raw.query, buyerQuestion: raw.buyer_question, format: raw.format }),
    buyerQuestion: raw.buyer_question,
    requiredEvidence: raw.required_evidence,
    cta: raw.cta,
    referenceUrl: raw.reference,
    categoryId,
    categoryName,
    errors,
    warnings,
    duplicate,
    selectable: errors.length === 0 && duplicate === null,
  };
}
