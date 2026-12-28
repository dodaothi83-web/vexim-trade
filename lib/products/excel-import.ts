import * as XLSX from "xlsx";

import type { ProductAttributeField } from "../types";
import { headerCurrency, readMapping, suggestMapping, templateMapping, type ColumnMapping, type SourceColumn } from "./excel-columns.ts";
import { PRICE_CURRENCIES } from "./quantity-pricing.ts";

/**
 * Nhập sản phẩm hàng loạt từ Excel phía nhân viên Vexim.
 *
 * Nguyên tắc: một khung cột cố định dùng chung, cộng thêm cột thuộc tính sinh
 * theo từng danh mục từ cấu hình của danh mục đó. Bảng riêng của nhà cung cấp
 * phải qua bước ghép cột (excel-columns.ts); dòng sai được báo lỗi, không nhập thẳng.
 */

export const MAX_IMPORT_ROWS = 200;

export interface FixedColumn {
  key: string;
  header: string;
  hint: string;
}

export const FIXED_COLUMNS: FixedColumn[] = [
  { key: "name", header: "Tên sản phẩm", hint: "Bắt buộc. Tối đa 250 ký tự." },
  { key: "description", header: "Mô tả", hint: "Tối đa 1500 ký tự." },
  { key: "spec", header: "Quy cách", hint: "Ví dụ: 25kg/bao, độ ẩm tối đa 14%." },
  { key: "moq", header: "MOQ", hint: "Ví dụ: 5 MT hoặc 1 cont 20ft." },
  { key: "unit", header: "Đơn vị tính", hint: "Ví dụ: MT, kg, thùng." },
  { key: "lead_time_days", header: "Thời gian giao hàng (ngày)", hint: "Chỉ nhập một số từ 1 đến 365, ví dụ 30. Không nhập khoảng như 30-45." },
  { key: "packaging", header: "Đóng gói", hint: "Ví dụ: Bao PP 25kg, hút chân không." },
  { key: "monthly_capacity", header: "Công suất mỗi tháng", hint: "Ví dụ: 500 MT/tháng." },
  { key: "oem", header: "Nhận OEM (Có/Không)", hint: "Điền Có hoặc Không." },
  { key: "odm", header: "Nhận ODM (Có/Không)", hint: "Điền Có hoặc Không." },
  { key: "samples", header: "Có mẫu thử (Có/Không)", hint: "Điền Có hoặc Không." },
  { key: "certifications", header: "Chứng nhận (tự khai)", hint: "Chỉ là thông tin tự khai, Vexim kiểm chứng riêng trước khi hiển thị chứng nhận." },
  { key: "export_port", header: "Cảng xuất", hint: "Ví dụ: Cát Lái." },
  { key: "ref_price", header: "Giá tham khảo", hint: "Chỉ nhập một số, ví dụ 1250 hoặc 1.25. Không nhập khoảng giá hay đơn vị. Giá luôn ẩn mặc định, chỉ hiện khi có đồng ý riêng." },
  { key: "currency", header: "Tiền tệ", hint: `Chọn một trong: ${PRICE_CURRENCIES.join(", ")}. Để trống sẽ hiểu là USD khi có giá.` },
];

export interface ImportRow {
  rowNumber: number;
  name: string;
  values: Record<string, string>;
  productAttributes: Record<string, string>;
  price: number | null;
  leadTimeDays: number | null;
  currency: string | null;
  errors: string[];
  warnings: string[];
}

export interface ImportParseResult {
  rows: ImportRow[];
  fatalError: string | null;
  /** File khác mẫu và chưa xác nhận ghép cột: `rows` để trống. */
  needsMapping: boolean;
  columns: SourceColumn[];
  mapping: ColumnMapping;
  sheetName: string;
}

/** Các ô của Vexim mà một cột trong file có thể ghép vào. */
export function importTargets(fields: ProductAttributeField[]): Array<{ key: string; label: string }> {
  return [
    ...FIXED_COLUMNS.map((c) => ({ key: c.key, label: c.header })),
    ...fields.map((f) => ({ key: `attr:${f.key}`, label: f.label })),
  ];
}

function attributeHeader(label: string, key: string): string {
  return `${label} [${key}]`;
}

/** Sinh file mẫu Excel cho một danh mục: trang dữ liệu, trang hướng dẫn, trang ví dụ. */
export function buildTemplateWorkbook(fields: ProductAttributeField[]): XLSX.WorkBook {
  const headers = [...FIXED_COLUMNS.map((c) => c.header), ...fields.map((f) => attributeHeader(f.label, f.key))];
  const wb = XLSX.utils.book_new();

  const dataSheet = XLSX.utils.aoa_to_sheet([headers]);
  dataSheet["!cols"] = headers.map((h) => ({ wch: Math.min(42, Math.max(16, h.length + 4)) }));
  XLSX.utils.book_append_sheet(wb, dataSheet, "Sản phẩm");

  const guide: string[][] = [
    ["HƯỚNG DẪN ĐIỀN FILE SẢN PHẨM"],
    [""],
    ["1. Điền mỗi sản phẩm một dòng tại trang \"Sản phẩm\", bắt đầu từ dòng 2. Tối đa 200 sản phẩm mỗi file."],
    ["2. Không đổi tên cột, không gộp ô, không thêm dòng trống ở giữa danh sách."],
    ["3. Sản phẩm nhập từ file sẽ ở trạng thái nháp chờ Vexim duyệt. Ảnh sản phẩm bổ sung sau trong hồ sơ sản phẩm."],
    ["4. Giá tham khảo luôn ẩn mặc định trên website, chỉ hiển thị khi nhà cung cấp đồng ý riêng bằng văn bản."],
    [""],
    ["CỘT", "GIẢI THÍCH"],
    ...FIXED_COLUMNS.map((c) => [c.header, c.hint] as [string, string]),
    ...fields.map((f) => [
      attributeHeader(f.label, f.key),
      f.type === "select" ? `Chỉ chọn một trong các giá trị: ${f.options.join(", ")}` : "Điền chữ tự do, tối đa 200 ký tự.",
    ] as [string, string]),
  ];
  const guideSheet = XLSX.utils.aoa_to_sheet(guide);
  guideSheet["!cols"] = [{ wch: 42 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(wb, guideSheet, "Hướng dẫn");

  const exampleValues: Record<string, string> = {
    name: "VÍ DỤ: Hạt điều nhân trắng W320",
    description: "Hạt điều nhân trắng loại W320, sấy khô, đóng bao hút chân không.",
    spec: "W320, độ ẩm tối đa 5%",
    moq: "5 MT",
    unit: "MT",
    lead_time_days: "30",
    packaging: "Thùng carton 50lb, hút chân không",
    monthly_capacity: "200 MT/tháng",
    oem: "Có",
    odm: "Không",
    samples: "Có",
    certifications: "HACCP, ISO 22000",
    export_port: "Cát Lái",
    ref_price: "1250",
    currency: "USD",
  };
  const exampleRow = [
    ...FIXED_COLUMNS.map((c) => exampleValues[c.key] ?? ""),
    ...fields.map((f) => (f.type === "select" ? f.options[0] ?? "" : "Giá trị mẫu")),
  ];
  const exampleSheet = XLSX.utils.aoa_to_sheet([headers, exampleRow]);
  exampleSheet["!cols"] = dataSheet["!cols"];
  XLSX.utils.book_append_sheet(wb, exampleSheet, "Ví dụ");

  return wb;
}

export function workbookToBuffer(wb: XLSX.WorkBook): Buffer {
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return String(value).trim();
}

function parseBool(text: string): boolean | null {
  const v = text.trim().toLowerCase();
  if (!v) return false;
  if (["có", "co", "yes", "y", "true", "1", "x"].includes(v)) return true;
  if (["không", "khong", "no", "n", "false", "0"].includes(v)) return false;
  return null;
}

/** Ô kiểu số của Excel được dùng nguyên: 1.125 là 1,125 chứ không phải 1125. Chỉ ô chữ mới cần đoán dấu ngăn cách. */
function parsePrice(cell: unknown): number | null | "invalid" {
  if (typeof cell === "number") return Number.isFinite(cell) && cell >= 0 ? cell : "invalid";
  const cleaned = cellText(cell).replace(/\s/g, "");
  if (!cleaned) return null;
  // Không lọc bỏ ký tự lạ: "1000-1200" sẽ thành 10001200 và "-5" thành 5.
  if (!/^\d[\d.,]*$/.test(cleaned)) return "invalid";
  let normalized = cleaned;
  if (cleaned.includes(",") && cleaned.includes(".")) {
    // Cả hai dấu cùng xuất hiện: dấu đứng sau là dấu thập phân.
    normalized = cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")
      ? cleaned.replace(/\./g, "").replace(",", ".")
      : cleaned.replace(/,/g, "");
  } else if (cleaned.includes(",")) {
    normalized = /^\d{1,3}(,\d{3})+$/.test(cleaned) ? cleaned.replace(/,/g, "") : cleaned.replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, "");
  }
  const n = Number(normalized);
  if (!Number.isFinite(n) || n < 0) return "invalid";
  return n;
}

function parseLeadTimeDays(text: string): number | null | "invalid" {
  if (!text) return null;
  const match = /^(\d{1,3})\s*(?:ngày|days?)?$/i.exec(text);
  const days = match ? Number(match[1]) : 0;
  return days >= 1 && days <= 365 ? days : "invalid";
}

const HEADER_SCAN_ROWS = 15;
const MAX_COLUMNS = 80;

interface SourceSheet { sheetName: string; aoa: unknown[][]; headerRow: number; headers: string[]; firstRowNumber: number }

/** Tìm trang và dòng tiêu đề: bảng của nhà cung cấp thường có vài dòng tên công ty ở trên. */
function findSourceSheet(wb: XLSX.WorkBook, fields: ProductAttributeField[]): SourceSheet | null {
  let best: (SourceSheet & { score: number }) | null = null;
  for (const sheetName of wb.SheetNames.filter((n) => n !== "Hướng dẫn" && n !== "Ví dụ").slice(0, 20)) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet?.["!ref"]) continue;
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: true, blankrows: true });
    const firstRowNumber = XLSX.utils.decode_range(sheet["!ref"]).s.r + 1;
    for (let r = 0; r < Math.min(HEADER_SCAN_ROWS, aoa.length); r++) {
      const headers = aoa[r].slice(0, MAX_COLUMNS).map((h) => (typeof h === "string" && h.trim().length <= 100 ? h.replace(/\s+/g, " ").trim() : ""));
      const filled = headers.filter(Boolean).length;
      if (!filled) continue;
      const matched = suggestMapping(headers, FIXED_COLUMNS, fields);
      const score = Object.keys(matched).length * 10 + ("name" in matched ? 15 : 0) + (sheetName === "Sản phẩm" ? 5 : 0) + (filled > 1 ? 1 : 0);
      if (!best || score > best.score) best = { sheetName, aoa, headerRow: r, headers, firstRowNumber, score };
    }
  }
  return best;
}

/**
 * Đọc và kiểm tra file Excel. Không ghi dữ liệu ở bước này.
 * File đúng mẫu được đọc ngay. File khác mẫu trả `needsMapping` kèm gợi ý; chỉ đọc dòng
 * sau khi có `confirmedMapping`, để không cột nào bị bỏ qua mà người nhập không biết.
 */
export function parseImportWorkbook(data: ArrayBuffer | Buffer | Uint8Array, fields: ProductAttributeField[], confirmedMapping?: unknown): ImportParseResult {
  const stop = (fatalError: string): ImportParseResult => ({ rows: [], fatalError, needsMapping: false, columns: [], mapping: {}, sheetName: "" });
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(data, { type: "buffer", cellDates: true });
  } catch {
    return stop("Không đọc được file. Hãy lưu lại file ở định dạng .xlsx rồi thử lại.");
  }
  const source = findSourceSheet(wb, fields);
  if (!source) return stop("File không có dữ liệu.");
  const { aoa, headers, headerRow, sheetName } = source;

  const columns: SourceColumn[] = headers.flatMap((header, index) => {
    const sample = aoa.slice(headerRow + 1).map((cells) => cellText(cells[index])).find(Boolean) ?? "";
    return header || sample ? [{ index, header, sample: sample.slice(0, 80), currency: headerCurrency(header) }] : [];
  });
  const exact = templateMapping(headers, FIXED_COLUMNS, fields);
  const isTemplate = "name" in exact && columns.every((c) => Object.values(exact).includes(c.index));
  let mapping = isTemplate ? exact : suggestMapping(headers, FIXED_COLUMNS, fields);
  if (confirmedMapping !== undefined && confirmedMapping !== null) {
    const confirmed = readMapping(confirmedMapping, headers, importTargets(fields).map((t) => t.key));
    if (!confirmed) return stop("Cách ghép cột không hợp lệ. Hãy kiểm tra lại file.");
    mapping = confirmed;
  } else if (!isTemplate) {
    return { rows: [], fatalError: null, needsMapping: true, columns, mapping, sheetName };
  }
  const outcome = (rows: ImportRow[], fatalError: string | null): ImportParseResult =>
    ({ rows, fatalError, needsMapping: false, columns, mapping, sheetName });

  const get = (cells: unknown[], idx: number | undefined) => (idx === undefined ? "" : cellText(cells[idx]));
  const used = Object.values(mapping);
  // Bảng riêng hay ghi tiền tệ ngay ở tên cột giá ("Giá (VND)") thay vì có cột tiền tệ.
  const priceHeaderCurrency = mapping.ref_price === undefined ? null : headerCurrency(headers[mapping.ref_price]);
  const rows: ImportRow[] = [];
  const seenNames = new Map<string, number>();

  for (let i = headerRow + 1; i < aoa.length; i++) {
    const cells = aoa[i] as unknown[];
    const values: Record<string, string> = {};
    for (const col of FIXED_COLUMNS) values[col.key] = get(cells, mapping[col.key]);
    if (used.every((index) => !cellText(cells[index]))) continue;

    const rowNumber = source.firstRowNumber + i;
    const errors: string[] = [];
    const warnings: string[] = [];

    const name = values.name;
    if (!name) errors.push("Thiếu tên sản phẩm.");
    else if (name.length > 250) errors.push("Tên sản phẩm vượt quá 250 ký tự.");
    else {
      const key = name.toLowerCase();
      if (seenNames.has(key)) warnings.push(`Trùng tên với dòng ${seenNames.get(key)} trong cùng file.`);
      else seenNames.set(key, rowNumber);
    }
    if (values.description.length > 1500) errors.push("Mô tả vượt quá 1500 ký tự.");
    if (values.spec.length > 1000) errors.push("Quy cách vượt quá 1000 ký tự.");
    if (values.moq.length > 120) errors.push("MOQ vượt quá 120 ký tự.");
    if (values.unit.length > 50) errors.push("Đơn vị tính vượt quá 50 ký tự.");
    const leadTimeDays = parseLeadTimeDays(values.lead_time_days);
    if (leadTimeDays === "invalid") errors.push("Thời gian giao hàng chỉ nhập một số ngày từ 1 đến 365, ví dụ 30.");
    for (const key of ["oem", "odm", "samples"] as const) {
      if (parseBool(values[key]) === null) errors.push(`Cột ${key === "oem" ? "OEM" : key === "odm" ? "ODM" : "mẫu thử"} chỉ điền Có hoặc Không.`);
    }
    const priceCell = mapping.ref_price === undefined ? "" : cells[mapping.ref_price];
    const price = parsePrice(priceCell);
    if (price === "invalid") errors.push("Giá tham khảo chỉ nhập một số, ví dụ 1250. Không nhập khoảng giá hay đơn vị.");
    else if (typeof priceCell === "string" && /^\d{1,3}[.,]\d{3}$/.test(priceCell.trim())) {
      warnings.push(`Giá "${priceCell.trim()}" được hiểu là ${price}. Nếu là số lẻ, hãy đổi ô này sang kiểu số trong Excel.`);
    }
    const currency = values.currency.toUpperCase() || (price !== null && price !== "invalid" ? priceHeaderCurrency : null);
    if (currency && !(PRICE_CURRENCIES as readonly string[]).includes(currency)) {
      errors.push(`Tiền tệ chỉ nhận ${PRICE_CURRENCIES.join(", ")}.`);
    }

    const productAttributes: Record<string, string> = {};
    for (const f of fields) {
      const raw = get(cells, mapping[`attr:${f.key}`]);
      if (!raw) continue;
      if (raw.length > 200) { errors.push(`Thuộc tính ${f.label} vượt quá 200 ký tự.`); continue; }
      if (f.type === "select") {
        const canonical = f.options.find((o) => o.toLowerCase() === raw.toLowerCase());
        if (!canonical) { errors.push(`${f.label}: giá trị "${raw}" không nằm trong danh sách cho phép (${f.options.join(", ")}).`); continue; }
        productAttributes[f.key] = canonical;
      } else {
        productAttributes[f.key] = raw;
      }
    }

    rows.push({
      rowNumber, name, values, productAttributes, currency, errors, warnings,
      price: price === "invalid" ? null : price,
      leadTimeDays: leadTimeDays === "invalid" ? null : leadTimeDays,
    });
    if (rows.length > MAX_IMPORT_ROWS) {
      return outcome(rows.slice(0, MAX_IMPORT_ROWS), `File vượt quá ${MAX_IMPORT_ROWS} sản phẩm. Hãy tách thành nhiều file nhỏ hơn.`);
    }
  }

  if (!rows.length) return outcome([], "Không có dòng sản phẩm nào trong file.");
  return outcome(rows, null);
}

type ExistingProduct = { name: string; spec?: string | null; specs?: Record<string, unknown> | null };

/**
 * Đối chiếu với sản phẩm nhà cung cấp đã có, để nhập lại cùng file (hoặc nhập tiếp sau khi
 * bị ngắt giữa chừng) không tạo bản trùng. Cùng tên nhưng khác quy cách hay grade vẫn được nhập.
 */
export function flagExistingProducts(rows: ImportRow[], existing: ExistingProduct[], fields: ProductAttributeField[]): void {
  const norm = (value: unknown) => String(value ?? "").trim().toLowerCase();
  for (const row of rows) {
    if (!row.name) continue;
    const sameName = existing.filter((p) => norm(p.name) === norm(row.name));
    if (!sameName.length) continue;
    const identical = sameName.some((p) => norm(p.spec) === norm(row.values.spec) &&
      fields.every((f) => norm(p.specs?.[f.key]) === norm(row.productAttributes[f.key])));
    if (identical) row.errors.push("Nhà cung cấp đã có sản phẩm này (cùng tên, quy cách và thông số).");
    else row.warnings.push("Nhà cung cấp đã có sản phẩm cùng tên nhưng khác quy cách hoặc thông số.");
  }
}

/** Chuyển một dòng đã kiểm tra thành dữ liệu tạo sản phẩm. Dòng có lỗi không được gọi hàm này. */
export function rowToProductRaw(row: ImportRow, supplierId: string, categorySlug: string): Record<string, unknown> {
  const v = row.values;
  return {
    supplier_id: supplierId,
    category: categorySlug,
    name: row.name,
    description: v.description || null,
    spec: v.spec || null,
    moq: v.moq || null,
    unit: v.unit || null,
    lead_time_days: row.leadTimeDays,
    packaging: v.packaging || null,
    monthly_capacity: v.monthly_capacity || null,
    oem: parseBool(v.oem) === true,
    odm: parseBool(v.odm) === true,
    samples: parseBool(v.samples) === true,
    certifications: v.certifications || null,
    export_port: v.export_port || null,
    ref_price: row.price,
    currency: row.currency ?? (row.price !== null ? "USD" : null),
    product_attributes: row.productAttributes,
  };
}
