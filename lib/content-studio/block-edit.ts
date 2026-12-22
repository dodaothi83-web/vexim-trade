/**
 * Chỉnh sửa theo ngữ cảnh: lõi thuần (không I/O). Dùng cho một khối nội dung mỗi lần.
 * Quy tắc: không gửi cả bài, giữ dữ liệu thương mại, khẳng định mới phải kiểm tra lại,
 * không đưa HTML hay URL do AI tự tạo vào nội dung.
 */

export const BLOCK_EDIT_OPS = [
  "rewrite", "shorten", "clarify", "deepen", "buyer_angle", "check_facts",
] as const;
export type BlockEditOp = (typeof BLOCK_EDIT_OPS)[number];

export const BLOCK_EDIT_LABELS: Record<BlockEditOp, string> = {
  rewrite: "Viết lại đoạn này",
  shorten: "Rút gọn",
  clarify: "Làm rõ nội dung",
  deepen: "Phân tích sâu hơn",
  buyer_angle: "Bổ sung góc nhìn người mua",
  check_facts: "Kiểm tra thông tin",
};

/** Hướng dẫn cho AI theo từng thao tác. Chỉ tiếng Anh vì bài là tiếng Anh. */
export const BLOCK_EDIT_INSTRUCTIONS: Record<BlockEditOp, string> = {
  rewrite: "Rewrite this single paragraph in clear B2B English. Keep every number, unit, price, MOQ and date exactly as given.",
  shorten: "Shorten this single paragraph to about half its length. Keep every number, unit, price, MOQ and date exactly as given.",
  clarify: "Make this single paragraph easier to understand for an importer. Do not add facts that are not in the paragraph.",
  deepen: "Explain the reasoning behind this paragraph in more depth. Do not add new numbers, certifications or claims.",
  buyer_angle: "Rewrite this paragraph from the buyer's decision point: what to check and what to ask the supplier. Do not add new numbers or claims.",
  check_facts: "Check each factual statement in this paragraph. Rewrite only to remove wording that goes beyond the text. List every statement that still needs a source in new_facts.",
};

export interface BlockEditOutput {
  text: string;
  /** Khẳng định mới (chưa có nguồn) mà AI đưa vào; phải được kiểm tra lại trước khi xuất bản. */
  new_facts: string[];
}

export const BLOCK_EDIT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["text", "new_facts"],
  properties: {
    text: { type: "string" },
    new_facts: { type: "array", items: { type: "string" } },
  },
} as const;

export type EditableBlock = { id: string; type: string; text: string };

/** Lấy các khối có thể chỉnh sửa (đoạn văn và tiêu đề). Các khối khác bị bỏ qua. */
export function editableBlocksFromContent(content: string): EditableBlock[] {
  let parsed: unknown;
  try { parsed = JSON.parse(content); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const out: EditableBlock[] = [];
  for (const raw of parsed) {
    const b = (raw ?? {}) as { id?: unknown; type?: unknown; data?: { text?: unknown } };
    if (typeof b.id !== "string" || (b.type !== "paragraph" && b.type !== "heading")) continue;
    out.push({ id: b.id, type: b.type, text: String(b.data?.text ?? "") });
  }
  return out;
}

/** Đầu vào tối thiểu gửi AI: chỉ đoạn này, tiêu đề bài và thao tác. Không có ghi chú nội bộ, không có RFQ, không có toàn bộ bài. */
export function buildBlockEditInput(args: { op: BlockEditOp; text: string; title: string }): string {
  return JSON.stringify({ operation: args.op, title: args.title, paragraph: args.text });
}

export function stripHtml(s: string): string {
  return s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

/** Số liệu thương mại: số kèm đơn vị, đã chuẩn hóa để so khớp. */
export function commercialTokens(text: string): string[] {
  const re = /(\$|usd|vnd|€)?\s*\d[\d,]*(?:\.\d+)?\s*(%|kg|g|mt|tons?|tonnes?|ctn|cartons?|pcs|pieces?|days?|weeks?|months?|mm|cm|gsm|usd|vnd)?/gi;
  const found: string[] = [];
  for (const m of text.matchAll(re)) found.push(m[0].replace(/[\s,]/g, "").toLowerCase());
  return found;
}

export function parseBlockEditOutput(raw: string, original: string): { ok: true; value: BlockEditOutput } | { ok: false; reason: string } {
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return { ok: false, reason: "Kết quả không đúng định dạng." }; }
  const o = v as Partial<BlockEditOutput> | null;
  if (!o || typeof o !== "object" || typeof o.text !== "string" || !Array.isArray(o.new_facts)) {
    return { ok: false, reason: "Thiếu trường bắt buộc." };
  }
  if (!o.new_facts.every((f) => typeof f === "string")) return { ok: false, reason: "Danh sách khẳng định không hợp lệ." };
  const text = stripHtml(o.text);
  if (!text) return { ok: false, reason: "Đề xuất rỗng." };
  if (text.length > Math.max(400, original.length * 2)) return { ok: false, reason: "Đề xuất dài bất thường so với đoạn gốc." };
  if (/<\s*\/?\s*[a-z][^>]*>/i.test(o.text)) return { ok: false, reason: "Đề xuất chứa thẻ HTML." };
  return { ok: true, value: { text, new_facts: o.new_facts.map((f) => f.trim()).filter(Boolean).slice(0, 10) } };
}

/** Số liệu thương mại của đoạn gốc phải còn nguyên trong đề xuất (đúng số và đúng đơn vị). */
export function missingCommercialData(original: string, proposed: string): string[] {
  const after = new Set(commercialTokens(proposed));
  return commercialTokens(original).filter((t) => !after.has(t));
}

/** Số liệu mới xuất hiện trong đề xuất (không có trong gốc): là khẳng định mới, cần kiểm tra lại. */
export function newNumericClaims(original: string, proposed: string): string[] {
  const before = new Set(commercialTokens(original));
  return [...new Set(commercialTokens(proposed).filter((t) => !before.has(t)))];
}

/** Thay đúng một khối trong nội dung; các khối khác giữ nguyên từng ký tự. */
export function replaceBlockText(content: string, blockId: string, newText: string): string | null {
  let parsed: unknown;
  try { parsed = JSON.parse(content); } catch { return null; }
  if (!Array.isArray(parsed)) return null;
  let found = false;
  const next = parsed.map((raw) => {
    const b = raw as { id?: unknown; data?: Record<string, unknown> };
    if (b && b.id === blockId) {
      found = true;
      return { ...b, data: { ...(b.data ?? {}), text: newText } };
    }
    return raw;
  });
  return found ? JSON.stringify(next) : null;
}

export function blockText(content: string, blockId: string): string | null {
  return editableBlocksFromContent(content).find((b) => b.id === blockId)?.text ?? null;
}
