/**
 * Chiều sâu nội dung B2B. Thuần, không I/O.
 * Không áp số từ cố định: đếm các tín hiệu hỗ trợ quyết định của người mua trong nội dung.
 * Bài chỉ có định nghĩa chung không được chấm 2/2 ở các tiêu chí chiều sâu.
 * Một bài không có lỗi dữ kiện vẫn có thể thiếu chiều sâu.
 */
import type { Scores } from "@/lib/content-studio/editorial-rules";

export const DEPTH_SIGNALS = [
  "buyer_decision", "procurement_context", "specification", "commercial_implications", "supplier_comparison",
  "purchasing_risks", "practical_calculation", "supplier_questions", "next_action",
] as const;
export type DepthSignal = (typeof DEPTH_SIGNALS)[number];

const PATTERNS: Record<DepthSignal, RegExp> = {
  buyer_decision: /\b(decide|decision|choose between|before you (order|buy|place|commit)|go or no-go)\b/i,
  procurement_context: /\b(procurement|purchase order|\bPO\b|importer|buyer|trial order|sample approval|lot)\b/i,
  specification: /\d[\d,.]*\s*(kg|g|mm|cm|gsm|%|pcs|ctn|pack|count)\b|\b(grade|count per|moisture|size)\b/i,
  commercial_implications: /\b(MOQ|per (pack|sku|order|carton)|lead time|incoterms?|FOB|CIF|payment|freight|price per|unit cost|private label|printing)\b/i,
  supplier_comparison: /\b(compare|comparable|each supplier|two suppliers|like-for-like|same spec)\b/i,
  purchasing_risks: /\b(risk|delay|shortfall|rejected|dispute|shrinkage|inventory|stock-?out|overstock|claim)\b/i,
  practical_calculation: /\d[\d,.]*\s*(x|×|\*)\s*\d[\d,.]*|\b\d[\d,.]*\s*(kg|g|ctn|pcs)\s*(\/|per)\s*\d|=\s*\d[\d,.]*/i,
  supplier_questions: /\?/,
  next_action: /\b(ask|request|confirm|send|next step|shortlist|check the)\b/i,
};

export interface DepthReport {
  present: DepthSignal[];
  missing: DepthSignal[];
  questionCount: number;
}

export function depthReport(text: string): DepthReport {
  const present: DepthSignal[] = [];
  for (const key of DEPTH_SIGNALS) {
    if (key === "supplier_questions") continue;
    if (PATTERNS[key].test(text)) present.push(key);
  }
  const questionCount = (text.match(/\?/g) ?? []).length;
  if (questionCount >= 2) present.push("supplier_questions");
  return { present, missing: DEPTH_SIGNALS.filter((k) => !present.includes(k)), questionCount };
}

/** Số tín hiệu tối thiểu để được chấm 2/2 ở tiêu chí chiều sâu. Đây là một ngưỡng về nội dung, không phải số từ. */
export const DEPTH_MIN_SIGNALS = 5;

/**
 * Hạ điểm chiều sâu khi nội dung chỉ có định nghĩa chung. Không bao giờ tăng điểm; điểm 0 giữ nguyên.
 * Áp cho buyer_decision, practical_value và industry_knowledge.
 */
export function applyDepthCaps(scores: Scores, text: string): { scores: Scores; capped: string[]; report: DepthReport } {
  const report = depthReport(text);
  const shallow = report.present.length < DEPTH_MIN_SIGNALS;
  const capped: string[] = [];
  const next = { ...scores };
  if (shallow) {
    for (const key of ["buyer_decision", "practical_value", "industry_knowledge"] as const) {
      if (next[key] > 1) {
        next[key] = 1;
        capped.push(key);
      }
    }
  }
  return { scores: next, capped, report };
}

/** Lời giải thích tiếng Việt cho người biên tập: thiếu gì, cần thêm gì. */
export function depthHintsVi(report: DepthReport): string[] {
  const hint: Record<DepthSignal, string> = {
    buyer_decision: "Nêu rõ người mua cần quyết định gì và điều kiện để tiến tới đơn hàng.",
    procurement_context: "Nêu bối cảnh mua hàng: đơn mua thử, mẫu, lô hàng, người nhập khẩu.",
    specification: "Thêm thông số cụ thể có đơn vị, lấy từ niêm yết hoặc nguồn.",
    commercial_implications: "Giải thích hệ quả thương mại: MOQ theo đơn, theo SKU, theo bao bì, thời gian giao, điều kiện giao hàng.",
    supplier_comparison: "So sánh các báo giá theo cùng một tiêu chí (cùng quy cách, cùng điều kiện giao).",
    purchasing_risks: "Nêu rủi ro mua hàng: thiếu hàng, trễ, lệch quy cách, tồn kho.",
    practical_calculation: "Thêm một phép tính minh họa; nếu là giả định, ghi rõ là giả định.",
    supplier_questions: "Thêm câu hỏi cụ thể để hỏi nhà cung cấp trước khi đặt hàng.",
    next_action: "Kết thúc bằng hành động tiếp theo rõ ràng cho người mua.",
  };
  return report.missing.map((k) => hint[k]);
}
