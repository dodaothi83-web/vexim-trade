/**
 * Bốn điều nhà cung cấp cần để báo giá: quy cách, đóng gói, chứng nhận, mục đích dùng.
 * Form RFQ (công khai và CRM) đánh dấu mục nào người nhập đã nói tới. Chỉ để nhắc: không chặn gửi,
 * không tự điền nội dung. Nhận cả chữ tiếng Anh và tiếng Việt.
 */
export const REQUIREMENT_KEYS = ["spec", "packing", "certs", "use"] as const;
export type RequirementKey = (typeof REQUIREMENT_KEYS)[number];

const word = (list: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`, "iu");

const PATTERNS: Record<RequirementKey, RegExp[]> = {
  spec: [
    /^specification[^:\n]*:\s*\S/imu,
    /\d\s*%/, /\d\s*(?:mm|cm|g\/l|gr?\/l|pcs\/kg|mesh|micron)(?![\p{L}])/iu, /(?<![\p{L}\p{N}])[wls]\s?\d{3}(?!\d)/iu, /\d+\s*\/\s*\d+/,
    word("grades?|moisture|sizes?|broken|purity|density|varieties|variety|screen|glazing|brix|fat content|oil content|hmf|specifications? (?:is|are)|crop year|new crop|sortex|(?:red|white) flesh|whole|peeled|added sugar"),
    word("quy cách|độ ẩm|kích thước|cỡ|tỷ lệ tấm|độ tinh khiết|dung trọng|giống|mùa vụ|vụ mới|ruột đỏ|ruột trắng|nguyên hạt|bóc vỏ|thêm đường"),
  ],
  packing: [
    word("bags?|sacks?|cartons?|vacuum|drums?|jars?|tins?|cans?|boxes|box|pouch(?:es)?|packed|packing|packaging|bulk bags?|jumbo bags?|bottles?|pallets?"),
    word("đóng gói|bao|túi|thùng|hộp|lọ|chai|hút chân không"),
  ],
  certs: [
    word("haccp|brcgs?|iso|halal|kosher|organic|fda|usda|gmp|global ?g\\.?a\\.?p|asc|bap|msc|fssc|ifs|fairtrade|rainforest alliance|phyto(?:sanitary)?|certificates?|certified|certifications?|coa"),
    word("chứng nhận|chứng chỉ|chứng thư|hữu cơ|kiểm dịch"),
  ],
  use: [
    /^(?:intended use|mục đích sử dụng)\s*:\s*\S/imu,
    word("retail|retailers?|supermarkets?|shops?|stores?|wholesale|wholesalers?|distribut(?:e|ion|or|ors)|importers?|restaurants?|hotels?|horeca|food ?service|factory|roast(?:ing|ery|ers?)|repack(?:ing)?|private label|resale|resell|ingredients?|used? (?:for|in|as)|for (?:further )?processing|snacks?"),
    word("bán lẻ|bán buôn|bán sỉ|siêu thị|cửa hàng|nhà hàng|khách sạn|nhà máy|nhập khẩu|phân phối|nhãn riêng|chế biến|rang|dùng để|dùng làm"),
  ],
};

/** Khung "Dùng mẫu" còn để trống ("Packaging: ") thì chưa tính là đã nói. */
function written(text: string): string {
  return text.split("\n").filter((line) => !/:\s*$/.test(line)).join("\n");
}

export function coveredRequirements(text: string): Record<RequirementKey, boolean> {
  const value = written(text);
  return Object.fromEntries(REQUIREMENT_KEYS.map((key) => [key, PATTERNS[key].some((p) => p.test(value))])) as Record<RequirementKey, boolean>;
}

/**
 * Người mua bấm một mục còn thiếu: thêm dòng "Quy cách: " vào cuối yêu cầu để họ viết tiếp. Dòng đó đang
 * để trống sẵn (kể cả dòng từ "Dùng mẫu") thì dùng lại, không thêm dòng thứ hai. `caret` là chỗ đặt con trỏ.
 */
export function addRequirementLine(text: string, label: string): { text: string; caret: number } {
  const lines = text.split("\n");
  const at = lines.findIndex((line) => line.startsWith(label) && /^[^:]*:\s*$/.test(line));
  if (at >= 0) {
    lines[at] = `${lines[at].trimEnd()} `;
    return { text: lines.join("\n"), caret: lines.slice(0, at + 1).join("\n").length };
  }
  const current = text.trimEnd();
  const next = `${current ? `${current}\n` : ""}${label}: `;
  return { text: next, caret: next.length };
}
