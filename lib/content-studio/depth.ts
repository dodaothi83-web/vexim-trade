/**
 * Chiều sâu nội dung theo mục đích tìm kiếm (thuần, không I/O).
 *
 * - Nền là 9 tín hiệu hỗ trợ quyết định của người mua. Đây không phải checklist bắt buộc cho mọi bài.
 * - Mỗi mục đích (SearchIntent của Phase 3, không tạo bảng phân loại mới) có một tập tín hiệu ưu tiên và ngưỡng riêng.
 * - Thiếu mục đích hoặc chưa phân loại: dùng fallback B2B chung (9 tín hiệu, ngưỡng 5).
 * - Phát hiện bằng mẫu từ khóa (heuristic). Đây là tín hiệu thô để hạ điểm, không thay thế đánh giá của người duyệt.
 * - Không dùng số từ. Không bao giờ tăng điểm.
 */
import type { ScoreKey, Scores } from "@/lib/content-studio/editorial-rules";
import type { SearchIntent } from "@/lib/content-opportunities/intent";

export const DEPTH_SIGNALS = [
  "buyer_decision", "procurement_context", "specification", "commercial_implications", "supplier_comparison",
  "purchasing_risks", "practical_calculation", "supplier_questions", "next_action",
] as const;
export type DepthSignal = (typeof DEPTH_SIGNALS)[number];

const PATTERNS: Record<Exclude<DepthSignal, "supplier_questions">, RegExp> = {
  buyer_decision: /\b(decide|decision|choose between|before you (order|buy|place|commit)|go or no-go|selection criteria)\b/i,
  procurement_context: /\b(procurement|purchase order|\bPO\b|importer|buyer|trial order|sample approval|lot|region|harvest|season|reporting period|data source)\b/i,
  specification: /\d[\d,.]*\s*(kg|g|mm|cm|gsm|%|pcs|ctn|pack|count)\b|\b(grade|count per|moisture|size|measurement basis|terminology|unit)\b/i,
  commercial_implications: /\b(MOQ|minimum order|per (pack|sku|order|carton|format)|lead time|incoterms?|FOB|CIF|payment terms?|freight|unit price|price per|private label|printing|packaging|setup cost|currency|USD|VND|quotation|quote basis|delivery terms|cost)\b/i,
  supplier_comparison: /\b(compare|comparable|each supplier|two suppliers|like-for-like|same spec|same basis)\b/i,
  purchasing_risks: /\b(risk|delay|shortfall|rejected|dispute|shrinkage|inventory|stock-?out|overstock|claim|limitation|limits? of|not (stated|confirmed)|unknown)\b/i,
  practical_calculation: /\d[\d,.]*\s*(x|×|\*)\s*\d[\d,.]*|\b\d[\d,.]*\s*(kg|g|ctn|pcs)\s*(\/|per)\s*\d|=\s*\d[\d,.]*/i,
  next_action: /\b(ask|request|confirm|send|next step|shortlist|check the)\b/i,
};

const QUESTION_MIN = 2;

export type DepthProfileKey = SearchIntent | "FALLBACK";

interface DepthProfile {
  label: string;
  signals: readonly DepthSignal[];
  minimum: number;
}

const ALL = DEPTH_SIGNALS;

/** Tập tín hiệu ưu tiên theo mục đích. Ánh xạ từ nhóm yêu cầu sang SearchIntent của Phase 3. */
export const DEPTH_PROFILES: Record<DepthProfileKey, DepthProfile> = {
  // So sánh: khác biệt, thông số so được, hệ quả thương mại, tiêu chí chọn, ứng dụng thực tế.
  PRODUCT_COMPARISON: { label: "So sánh sản phẩm", signals: ["supplier_comparison", "specification", "commercial_implications", "buyer_decision", "procurement_context"], minimum: 3 },
  // Hướng dẫn chuẩn bị mua (MOQ, bao bì, điều kiện thương mại, câu hỏi NCC, rủi ro).
  PURCHASE_PREPARATION: { label: "Chuẩn bị mua hàng", signals: ["procurement_context", "commercial_implications", "supplier_questions", "purchasing_risks", "next_action"], minimum: 4 },
  IMPORT_GUIDANCE: { label: "Hướng dẫn nhập khẩu", signals: ["procurement_context", "commercial_implications", "purchasing_risks", "next_action"], minimum: 3 },
  // Đánh giá NCC: phạm vi xác minh, rủi ro, câu hỏi thẩm định, hành động.
  SUPPLIER_VERIFICATION: { label: "Đánh giá nhà cung cấp", signals: ["buyer_decision", "purchasing_risks", "supplier_questions", "next_action"], minimum: 3 },
  SUPPLIER_DISCOVERY: { label: "Tìm nhà cung cấp", signals: ["supplier_comparison", "supplier_questions", "buyer_decision", "next_action"], minimum: 3 },
  // Quy cách: thuật ngữ, đơn vị đo, thuộc tính, hệ quả thực tế, xác nhận NCC.
  PRODUCT_SPECIFICATION: { label: "Tìm hiểu quy cách", signals: ["specification", "procurement_context", "commercial_implications", "supplier_questions"], minimum: 3 },
  // Giá và báo giá: đơn vị, số lượng, bao bì, điều kiện giao, cơ sở so sánh, chi phí.
  PRICE_RESEARCH: { label: "Khảo sát giá và báo giá", signals: ["commercial_implications", "supplier_comparison", "practical_calculation", "specification", "supplier_questions"], minimum: 4 },
  // Thị trường, mùa vụ: phương pháp dữ liệu, phạm vi, nguồn, hệ quả, giới hạn.
  MARKET_RESEARCH: { label: "Tìm hiểu thị trường và mùa vụ", signals: ["procurement_context", "purchasing_risks", "commercial_implications", "practical_calculation", "buyer_decision"], minimum: 3 },
  // Fallback B2B chung khi thiếu mục đích.
  FALLBACK: { label: "B2B chung", signals: ALL, minimum: 5 },
};

export interface DepthAssessment {
  profile: DepthProfileKey;
  label: string;
  priority: DepthSignal[];
  present: DepthSignal[];
  missing: DepthSignal[];
  minimum: number;
  questionCount: number;
  shallow: boolean;
}

function presentSignals(text: string): { present: Set<DepthSignal>; questionCount: number } {
  const present = new Set<DepthSignal>();
  for (const key of DEPTH_SIGNALS) {
    if (key === "supplier_questions") continue;
    if (PATTERNS[key].test(text)) present.add(key);
  }
  const questionCount = (text.match(/\?/g) ?? []).length;
  if (questionCount >= QUESTION_MIN) present.add("supplier_questions");
  return { present, questionCount };
}

/** Đánh giá chiều sâu của một văn bản theo mục đích. Intent null/không hợp lệ dùng fallback. */
export function assessDepth(text: string, intent: SearchIntent | null | undefined): DepthAssessment {
  const profileKey: DepthProfileKey = intent && intent in DEPTH_PROFILES ? intent : "FALLBACK";
  const profile = DEPTH_PROFILES[profileKey];
  const { present, questionCount } = presentSignals(text);
  const priority = [...profile.signals];
  const hits = priority.filter((s) => present.has(s));
  const missing = priority.filter((s) => !present.has(s));
  return {
    profile: profileKey,
    label: profile.label,
    priority,
    present: hits,
    missing,
    minimum: profile.minimum,
    questionCount,
    shallow: hits.length < profile.minimum,
  };
}

/** Tiêu chí bị hạ khi nội dung chỉ ở mức định nghĩa chung. */
export const DEPTH_CAPPED_CRITERIA: readonly ScoreKey[] = ["buyer_decision", "practical_value", "industry_knowledge"];

export interface DepthApplied {
  scores: Scores;
  capped: ScoreKey[];
  assessment: DepthAssessment;
  /** Gợi ý tiếng Việt cho người biên tập, chỉ cho tín hiệu ưu tiên còn thiếu. */
  hintsVi: string[];
}

/**
 * Hạ điểm tối đa xuống 1 cho các tiêu chí chiều sâu khi nội dung dưới ngưỡng của mục đích.
 * Điểm 0 giữ nguyên. Không bao giờ tăng điểm.
 */
export function applyDepthCaps(scores: Scores, text: string, intent?: SearchIntent | null): DepthApplied {
  const assessment = assessDepth(text, intent);
  const next: Scores = { ...scores };
  const capped: ScoreKey[] = [];
  if (assessment.shallow) {
    for (const key of DEPTH_CAPPED_CRITERIA) {
      if (next[key] > 1) {
        next[key] = 1;
        capped.push(key);
      }
    }
  }
  return { scores: next, capped, assessment, hintsVi: depthHintsVi(assessment) };
}

const HINT: Record<DepthSignal, string> = {
  buyer_decision: "Nêu rõ người mua cần quyết định gì và điều kiện để tiến tới đơn hàng.",
  procurement_context: "Nêu bối cảnh mua hàng: đơn mua thử, mẫu, lô hàng, vùng và thời điểm dữ liệu.",
  specification: "Thêm thông số cụ thể có đơn vị và phương pháp đo, lấy từ niêm yết hoặc nguồn.",
  commercial_implications: "Giải thích hệ quả thương mại: MOQ theo đơn, theo SKU hay theo bao bì; thời gian giao; điều kiện giao hàng; tiền tệ.",
  supplier_comparison: "So sánh các báo giá hoặc niêm yết theo cùng một tiêu chí (cùng quy cách, cùng cơ sở giao hàng).",
  purchasing_risks: "Nêu rủi ro mua hàng và giới hạn của dữ liệu: thiếu hàng, trễ giao, lệch quy cách, phạm vi chưa rõ.",
  practical_calculation: "Thêm một phép tính minh họa; nếu là giả định, ghi rõ đó là giả định.",
  supplier_questions: "Thêm câu hỏi cụ thể để hỏi nhà cung cấp trước khi đặt hàng.",
  next_action: "Kết thúc bằng hành động tiếp theo rõ ràng cho người mua.",
};

export function depthHintsVi(assessment: DepthAssessment): string[] {
  return assessment.missing.map((k) => HINT[k]);
}
