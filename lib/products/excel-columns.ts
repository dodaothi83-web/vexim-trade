import type { ProductAttributeField } from "../types";

/**
 * Ghép cột khi nhập sản phẩm từ bảng Excel không theo mẫu Vexim.
 *
 * Hệ thống chỉ GỢI Ý theo tên cột; nhân viên xác nhận trước khi đọc dữ liệu. Khoá của
 * một ô đích là khoá cột cố định ("name", "ref_price"…) hoặc "attr:<mã thông số>".
 */
export type ColumnMapping = Record<string, number>;

export interface SourceColumn {
  index: number;
  header: string;
  sample: string;
  /** Mã tiền tệ ghi trong tên cột, ví dụ "Giá (VND)". */
  currency: string | null;
}

/** Tên cột thường gặp, đã bỏ dấu. Mục có `exactOnly` không được khớp khi chỉ là một phần của tên cột. */
const SYNONYMS: Array<{ key: string; names: string[]; exactOnly?: string[] }> = [
  { key: "name", names: ["ten san pham", "ten hang hoa", "ten hang", "ten mat hang", "product name", "item name", "product title"], exactOnly: ["ten", "san pham", "mat hang", "product", "item", "name"] },
  { key: "description", names: ["mo ta", "dien giai", "description"] },
  { key: "packaging", names: ["quy cach dong goi", "dong goi", "bao bi", "packaging", "packing", "package"] },
  { key: "spec", names: ["quy cach", "thong so ky thuat", "tieu chuan", "specification", "specifications"], exactOnly: ["spec", "specs", "thong so"] },
  { key: "moq", names: ["moq", "dat hang toi thieu", "so luong toi thieu", "don hang toi thieu", "minimum order", "min order"] },
  { key: "unit", names: ["don vi tinh"], exactOnly: ["dvt", "don vi", "unit"] },
  { key: "lead_time_days", names: ["thoi gian giao hang", "thoi gian giao", "thoi gian san xuat", "lead time", "delivery time"] },
  { key: "monthly_capacity", names: ["cong suat", "san luong", "nang luc san xuat", "nang luc cung ung", "capacity", "supply ability"] },
  { key: "oem", names: ["nhan oem"], exactOnly: ["oem"] },
  { key: "odm", names: ["nhan odm"], exactOnly: ["odm"] },
  { key: "samples", names: ["mau thu", "hang mau", "sample", "samples"] },
  { key: "certifications", names: ["chung nhan", "chung chi", "certificate", "certificates", "certification", "certifications"] },
  { key: "export_port", names: ["cang xuat", "cang di", "loading port", "port of loading"], exactOnly: ["cang", "port"] },
  { key: "currency", names: ["tien te", "loai tien", "currency"] },
  { key: "ref_price", names: ["gia tham khao", "gia ban", "gia fob", "gia exw", "gia cif", "gia xuat khau", "don gia", "fob price", "unit price", "reference price"], exactOnly: ["gia", "gia usd", "gia vnd", "price", "price usd", "fob", "fob usd"] },
];

export function normalizeHeader(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function headerCurrency(header: string): string | null {
  const code = /(?:^|[^a-z])(usd|vnd|eur|cny|jpy)(?![a-z])/.exec(normalizeHeader(header));
  return code ? code[1].toUpperCase() : null;
}

const has = (mapping: ColumnMapping, index: number) => Object.values(mapping).includes(index);

/** Khớp đúng tên cột của file mẫu Vexim. */
export function templateMapping(headers: string[], fixed: Array<{ key: string; header: string }>, fields: ProductAttributeField[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  for (const col of fixed) {
    const index = headers.findIndex((h) => h.toLowerCase() === col.header.toLowerCase());
    if (index >= 0) mapping[col.key] = index;
  }
  for (const f of fields) {
    const index = headers.findIndex((h, i) => h.includes(`[${f.key}]`) && !has(mapping, i));
    if (index >= 0) mapping[`attr:${f.key}`] = index;
  }
  return mapping;
}

/** Gợi ý ghép cột: tên trong mẫu trước, tên thường gặp sau. Mỗi cột chỉ dùng cho một ô đích. */
export function suggestMapping(headers: string[], fixed: Array<{ key: string; header: string }>, fields: ProductAttributeField[]): ColumnMapping {
  const mapping = templateMapping(headers, fixed, fields);
  const norm = headers.map(normalizeHeader);
  const claim = (key: string, test: (header: string) => boolean) => {
    if (key in mapping) return;
    const index = norm.findIndex((h, i) => !!h && !has(mapping, i) && test(h));
    if (index >= 0) mapping[key] = index;
  };
  for (const s of SYNONYMS) claim(s.key, (h) => s.names.includes(h) || !!s.exactOnly?.includes(h));
  for (const f of fields) claim(`attr:${f.key}`, (h) => h === normalizeHeader(f.label) || h === normalizeHeader(f.key));
  for (const s of SYNONYMS) claim(s.key, (h) => s.names.some((name) => ` ${h} `.includes(` ${name} `)));
  // Cột nhận ra được nhưng nơi nhập này không dùng (vd. giá ở cổng nhà cung cấp) thì để "Không nhập".
  for (const s of SYNONYMS) if (!fixed.some((col) => col.key === s.key)) delete mapping[s.key];
  return mapping;
}

/** Đọc cách ghép gửi từ trình duyệt; sai khoá, sai cột hoặc dùng một cột hai lần thì từ chối. */
export function readMapping(raw: unknown, headers: string[], allowed: string[]): ColumnMapping | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const entries = Object.entries(raw as Record<string, unknown>);
  const used = new Set<number>();
  const mapping: ColumnMapping = {};
  for (const [key, value] of entries) {
    if (!allowed.includes(key) || typeof value !== "number" || !Number.isInteger(value) ||
        value < 0 || value >= headers.length || used.has(value)) return null;
    used.add(value);
    mapping[key] = value;
  }
  return "name" in mapping ? mapping : null;
}
