import { findCountry } from "@/lib/countries";

/**
 * Tên nước người mua (đã lưu theo danh sách lib/countries.ts, hoặc dữ liệu cũ gõ tự do) sang mã ISO 2 chữ
 * để vẽ cờ, và tên tiếng Anh ngắn cho thẻ (UAE, USA, UK) để dòng chữ không xuống hàng.
 * Không nhận ra tên thì trả null: chỉ hiện chữ, không đoán cờ. "EU", "Middle East" không có cờ.
 */
const SHORT_EN: Record<string, string> = { AE: "UAE", US: "USA", GB: "UK" };

export function countryCode(country: string | null | undefined): string | null {
  return findCountry(country)?.code ?? null;
}

/** Tên tiếng Anh hiển thị trên thẻ: rút gọn vài tên dài; nhận ra thì dùng tên chuẩn, không thì giữ như đã gõ. */
export function countryShortEn(country: string | null | undefined): string {
  const value = (country ?? "").trim();
  const found = findCountry(value);
  return (found && (SHORT_EN[found.code] ?? found.name)) || value;
}
