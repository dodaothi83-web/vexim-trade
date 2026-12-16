/**
 * Tên nước người mua nhập (tự do, từ ô gợi ý của form RFQ hoặc CRM) sang mã ISO 2 chữ để vẽ cờ,
 * và tên tiếng Anh ngắn cho thẻ (UAE, USA, UK) để dòng chữ không xuống hàng.
 * Không nhận ra tên thì trả null: chỉ hiện chữ, không đoán cờ. "EU", "Middle East" không có cờ.
 */
const CODES: Record<string, string> = {
  "united states": "US", "united states of america": "US", usa: "US", us: "US", america: "US",
  "united kingdom": "GB", uk: "GB", "great britain": "GB", britain: "GB", england: "GB",
  germany: "DE", netherlands: "NL", "the netherlands": "NL", holland: "NL", france: "FR", italy: "IT", spain: "ES",
  poland: "PL", belgium: "BE", "united arab emirates": "AE", uae: "AE", "saudi arabia": "SA", qatar: "QA", kuwait: "KW",
  india: "IN", japan: "JP", "south korea": "KR", korea: "KR", "republic of korea": "KR", china: "CN", taiwan: "TW",
  "hong kong": "HK", singapore: "SG", malaysia: "MY", thailand: "TH", indonesia: "ID", philippines: "PH",
  "the philippines": "PH", australia: "AU", "new zealand": "NZ", canada: "CA", brazil: "BR", mexico: "MX",
  "south africa": "ZA", egypt: "EG", turkey: "TR", "türkiye": "TR", turkiye: "TR", russia: "RU", israel: "IL",
  switzerland: "CH", sweden: "SE", denmark: "DK", norway: "NO", finland: "FI", ireland: "IE", portugal: "PT",
  greece: "GR", austria: "AT", "czech republic": "CZ", czechia: "CZ", vietnam: "VN", "viet nam": "VN",
};

const SHORT_EN: Record<string, string> = { AE: "UAE", US: "USA", GB: "UK" };

export function countryCode(country: string | null | undefined): string | null {
  return CODES[(country ?? "").trim().toLowerCase()] ?? null;
}

/** Tên tiếng Anh hiển thị trên thẻ: rút gọn vài tên dài, còn lại giữ nguyên như người mua nhập. */
export function countryShortEn(country: string | null | undefined): string {
  const value = (country ?? "").trim();
  const code = countryCode(value);
  return (code && SHORT_EN[code]) || value;
}
