/**
 * Đơn vị và so sánh số liệu thương mại.
 *
 * Nguyên tắc:
 * - Giữ nguyên giá trị gốc của nhà cung cấp. Quy đổi chỉ khi cùng chiều đo và có hệ số cơ sở.
 * - Thiếu dữ liệu không bao giờ thành 0. Phân biệt: xác nhận, bằng 0, chưa biết, chưa công bố, không áp dụng.
 * - Không so sánh giá giữa các tiền tệ khi không có tỷ giá được duyệt (có ngày, nguồn, phương pháp).
 * - Không so sánh điều kiện giao hàng khác nhau như thể tương đương.
 * - Đơn vị đếm/đóng gói (cái, bộ, thùng, cuộn) chỉ đổi sang khối lượng/thể tích khi có hệ số đã xác nhận (ví dụ khối lượng tịnh mỗi thùng).
 */
import type { Dimension } from "@/lib/content-knowledge/schema";

export interface UnitDef {
  code: string;
  label: string;
  dimension: Dimension;
  /** Hệ số về đơn vị cơ sở của chiều đo (g, ml, mm, m², m³). Không có = không quy đổi tự động. */
  toBase: number | null;
}

/** Danh mục đơn vị mặc định. Ngành hàng có thể thêm đơn vị qua `measurement_units` mà không sửa mã. */
export const DEFAULT_UNITS: readonly UnitDef[] = [
  { code: "g", label: "g", dimension: "mass", toBase: 1 },
  { code: "kg", label: "kg", dimension: "mass", toBase: 1000 },
  { code: "t", label: "tấn (MT)", dimension: "mass", toBase: 1_000_000 },
  { code: "ml", label: "ml", dimension: "volume", toBase: 1 },
  { code: "l", label: "lít", dimension: "volume", toBase: 1000 },
  { code: "mm", label: "mm", dimension: "length", toBase: 1 },
  { code: "cm", label: "cm", dimension: "length", toBase: 10 },
  { code: "m", label: "m", dimension: "length", toBase: 1000 },
  { code: "m2", label: "m²", dimension: "area", toBase: 1 },
  { code: "m3", label: "m³", dimension: "volume", toBase: 1 },
  { code: "piece", label: "cái", dimension: "count", toBase: null },
  { code: "set", label: "bộ", dimension: "count", toBase: null },
  { code: "carton", label: "thùng", dimension: "packaging", toBase: null },
  { code: "roll", label: "cuộn", dimension: "packaging", toBase: null },
  { code: "percentage", label: "%", dimension: "percentage", toBase: null },
];

export type Measured =
  | { kind: "confirmed"; value: number; unit: string; basis: string | null }
  | { kind: "zero"; unit: string }
  | { kind: "unknown" }
  | { kind: "not_disclosed" }
  | { kind: "not_applicable" };

export type Comparison =
  | { ok: true; a: number; b: number; unit: string; method: "same_unit" | "converted" }
  | { ok: false; reason: "missing" | "incompatible_dimension" | "no_conversion" | "needs_basis" | "unknown_unit" | "incompatible_terms" | "currency_mismatch" };

export interface UnitRegistry {
  get(code: string): UnitDef | undefined;
  all(): UnitDef[];
}

/** Tạo bảng đơn vị cho một ngành: mặc định + đơn vị cấu hình (không ghi đè đơn vị có sẵn). */
export function unitRegistry(extra: { code: string; label: string; dimension: Dimension }[] = []): UnitRegistry {
  const map = new Map<string, UnitDef>();
  for (const u of DEFAULT_UNITS) map.set(u.code, u);
  for (const e of extra) {
    const code = e.code.trim().toLowerCase();
    if (!code || map.has(code)) continue;
    map.set(code, { code, label: e.label, dimension: e.dimension, toBase: null });
  }
  return { get: (c) => map.get(c.trim().toLowerCase()), all: () => Array.from(map.values()) };
}

/** Nhãn hiển thị tiếng Việt cho trạng thái số liệu. Không hiện số 0 cho dữ liệu thiếu. */
export function describeMeasured(m: Measured, label: (unit: string) => string = (u) => u): string {
  switch (m.kind) {
    case "confirmed": return `${m.value.toLocaleString("en-US")} ${label(m.unit)}`.trim();
    case "zero": return `0 ${label(m.unit)}`.trim();
    case "unknown": return "Chưa biết";
    case "not_disclosed": return "Chưa công bố";
    case "not_applicable": return "Không áp dụng";
  }
}

/** Quy đổi giữa hai đơn vị cùng chiều. Trả về null nếu không đủ căn cứ. */
export function convert(value: number, from: UnitDef, to: UnitDef): number | null {
  if (from.dimension !== to.dimension) return null;
  if (from.toBase === null || to.toBase === null) return null;
  return (value * from.toBase) / to.toBase;
}

/**
 * So sánh hai số đo. Chỉ trả về giá trị khi cùng chiều và có căn cứ.
 * `conversion` là hệ số xác nhận riêng (ví dụ thùng → kg), chỉ dùng khi đã có nguồn.
 */
export function compareQuantities(
  a: Measured,
  b: Measured,
  registry: UnitRegistry,
  conversion?: { fromUnit: string; toUnit: string; factor: number; source: string } | null,
): Comparison {
  if (a.kind !== "confirmed" || b.kind !== "confirmed") {
    // Số 0 xác nhận vẫn so sánh được; thiếu dữ liệu thì không.
    if (a.kind === "zero" && b.kind === "zero") return { ok: true, a: 0, b: 0, unit: a.unit, method: "same_unit" };
    return { ok: false, reason: "missing" };
  }
  const ua = registry.get(a.unit);
  const ub = registry.get(b.unit);
  if (!ua || !ub) return { ok: false, reason: "unknown_unit" };
  if (a.unit === b.unit) return { ok: true, a: a.value, b: b.value, unit: a.unit, method: "same_unit" };
  if (ua.dimension !== ub.dimension) {
    if (conversion && conversion.fromUnit === a.unit && conversion.toUnit === b.unit && conversion.source) {
      return { ok: true, a: a.value * conversion.factor, b: b.value, unit: b.unit, method: "converted" };
    }
    return { ok: false, reason: "incompatible_dimension" };
  }
  const converted = convert(a.value, ua, ub);
  if (converted === null) return { ok: false, reason: "no_conversion" };
  return { ok: true, a: converted, b: b.value, unit: b.unit, method: "converted" };
}

export interface Price {
  amount: number;
  currency: string;
  /** Đơn vị tính giá, ví dụ kg, piece, carton. */
  per: string;
  /** Điều kiện giao hàng, ví dụ FOB Ho Chi Minh City. Khác nhau thì không so sánh. */
  terms: string;
}

export interface ExchangeRate { from: string; to: string; rate: number; date: string; method: string; source: string }
export interface UnitConversion { fromUnit: string; toUnit: string; factor: number; source: string }

/**
 * So sánh hai giá. Quy ước: một hệ số `1 fromUnit = factor toUnit`.
 * - Khác điều kiện giao hàng: không so sánh.
 * - Khác tiền tệ: chỉ khi có tỷ giá đúng chiều, có ngày, phương pháp và nguồn.
 * - Khác đơn vị giá: chỉ khi có hệ số xác nhận đúng chiều.
 */
export function comparePrices(
  a: Price,
  b: Price,
  options: { rate?: ExchangeRate | null; unitConversion?: UnitConversion | null } = {},
): { ok: true; a: number; b: number; currency: string; per: string } | { ok: false; reason: "incompatible_terms" | "currency_mismatch" | "unit_mismatch" } {
  if (normalizeTerms(a.terms) !== normalizeTerms(b.terms)) return { ok: false, reason: "incompatible_terms" };

  let amountB = b.amount;
  if (a.currency !== b.currency) {
    const r = options.rate;
    const usable = !!r && r.from === b.currency && r.to === a.currency && !!r.date && !!r.method && !!r.source && r.rate > 0;
    if (!usable) return { ok: false, reason: "currency_mismatch" };
    amountB = b.amount * (r as ExchangeRate).rate;
  }

  if (a.per !== b.per) {
    const c = options.unitConversion;
    if (!c || !c.source || !(c.factor > 0)) return { ok: false, reason: "unit_mismatch" };
    if (c.fromUnit === a.per && c.toUnit === b.per) {
      // 1 a.per = f b.per  →  giá b tính theo a.per = giá b × f
      amountB = amountB * c.factor;
    } else if (c.fromUnit === b.per && c.toUnit === a.per) {
      // 1 b.per = f a.per  →  giá b tính theo a.per = giá b ÷ f
      amountB = amountB / c.factor;
    } else {
      return { ok: false, reason: "unit_mismatch" };
    }
  }
  return { ok: true, a: a.amount, b: amountB, currency: a.currency, per: a.per };
}

function normalizeTerms(t: string): string {
  return t.replace(/\s+/g, " ").trim().toLowerCase();
}

/** Tỷ lệ phần trăm phải có cơ sở đo (ví dụ "theo khối lượng", "độ ẩm"). */
export function percentageNeedsBasis(m: Measured): boolean {
  return m.kind === "confirmed" && m.unit === "percentage" && !(m.basis && m.basis.trim());
}
