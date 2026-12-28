import { flagExistingProducts, importTargets, parseImportWorkbook, type ImportOptions, type ImportRow } from "@/lib/products/excel-import";
import type { ProductImportMessages } from "@/lib/i18n/portal/product-import";
import type { ProductAttributeField, SupplierProduct } from "@/lib/types";

// Vercel chặn yêu cầu lớn hơn 4,5 MB trước khi vào tới đây.
const MAX_FILE_BYTES = 4 * 1024 * 1024;

export type ImportStop = { status: number; body: Record<string, unknown> };
const stop = (status: number, message: string): ImportStop => ({ status, body: { ok: false, message } });

/** File người dùng gửi lên: đúng loại, không rỗng, không quá lớn. */
export function readImportFile(form: FormData, server: ProductImportMessages["server"]): { file: File } | { stop: ImportStop } {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { stop: stop(400, server.noFile) };
  if (!/\.xlsx$/i.test(file.name)) return { stop: stop(400, server.onlyXlsx) };
  if (file.size > MAX_FILE_BYTES) return { stop: stop(413, server.tooLarge) };
  return { file };
}

/**
 * Đọc file, đối chiếu với sản phẩm đã có và số chỗ còn lại của gói. Không ghi dữ liệu.
 * Trả `stop` khi file lỗi hoặc cần người nhập ghép cột trước.
 */
export async function readImportRows(input: {
  form: FormData; file: File; fields: ProductAttributeField[]; commit: boolean;
  existing: SupplierProduct[]; maxProducts: number | null;
  options: Required<ImportOptions>; server: ProductImportMessages["server"];
  planNotice: (remaining: number, count: number) => string;
}): Promise<{ stop: ImportStop } | { validRows: ImportRow[]; summary: Record<string, unknown> }> {
  const { form, fields, options, server } = input;
  let confirmedMapping: unknown;
  const rawMapping = form.get("mapping");
  if (typeof rawMapping === "string" && rawMapping) {
    try { confirmedMapping = JSON.parse(rawMapping.slice(0, 8000)); }
    catch { return { stop: stop(400, options.copy.issues.badMapping) }; }
  }
  const parsed = parseImportWorkbook(new Uint8Array(await input.file.arrayBuffer()), fields, confirmedMapping, options);
  if (parsed.fatalError) return { stop: stop(400, parsed.fatalError) };
  if (parsed.needsMapping) {
    if (input.commit) return { stop: stop(400, server.mapFirst) };
    return { stop: { status: 200, body: {
      ok: true, mode: "map",
      columns: parsed.columns, mapping: parsed.mapping, sheetName: parsed.sheetName, targets: importTargets(fields, options),
    } } };
  }

  flagExistingProducts(parsed.rows, input.existing, fields, options);
  const remaining = input.maxProducts === null ? null : Math.max(0, input.maxProducts - input.existing.length);
  const validRows = parsed.rows.filter((r) => !r.errors.length);
  return {
    validRows,
    summary: {
      ok: true, mode: input.commit ? "commit" : "preview",
      total: parsed.rows.length,
      validCount: validRows.length,
      errorCount: parsed.rows.length - validRows.length,
      rows: parsed.rows.map((r) => ({ rowNumber: r.rowNumber, name: r.name || server.noName, errors: r.errors, warnings: r.warnings })),
      ...(input.commit ? {} : {
        importCount: remaining === null ? validRows.length : Math.min(remaining, validRows.length),
        planNotice: remaining !== null && remaining < validRows.length ? input.planNotice(remaining, validRows.length) : null,
      }),
    },
  };
}
