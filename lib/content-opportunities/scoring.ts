import { DECISION_INTENTS, INTENT_LABELS, type SearchIntent } from "@/lib/content-opportunities/intent";

/**
 * Điểm ưu tiên biên tập (0–8). Không phải lưu lượng tìm kiếm, không phải dự báo, không phải thứ hạng Google.
 * Mỗi tiêu chí 0–2 điểm, kèm lý do bằng tiếng Việt để người dùng hiểu vì sao.
 * Thiếu bằng chứng cốt lõi thì ưu tiên bị giới hạn ở mức Thấp, bất kể điểm.
 */

export type PriorityLevel = "high" | "medium" | "low";

export const PRIORITY_LABELS: Record<PriorityLevel, string> = {
  high: "Cao",
  medium: "Trung bình",
  low: "Thấp",
};

export interface OpportunityFacts {
  intent: SearchIntent | null;
  /** Số sản phẩm công khai thuộc ngành hàng (đã lọc theo quy tắc hiển thị). */
  productCount: number;
  /** Số nhà cung cấp công khai có sản phẩm thuộc ngành hàng. */
  supplierCount: number;
  duplicate: "none" | "similar" | "exact";
  /** Có trang đích công khai để gắn CTA (danh mục đang hoạt động). */
  hasCategoryPage: boolean;
  /** Có nguồn đã đối chiếu cho kết luận chính (không phải chỉ có tên ngành). */
  hasCheckedEvidence: boolean;
}

export interface CriterionScore {
  key: "decision" | "evidence" | "distinct" | "action";
  label: string;
  points: 0 | 1 | 2;
  reason: string;
}

export interface OpportunityScore {
  score: number;
  priority: PriorityLevel;
  criteria: CriterionScore[];
  /** Vì sao nên viết chủ đề này (lý do dễ đọc). */
  reasons: string[];
  /** Thông tin còn thiếu, hiển thị ở mục "Cần bổ sung thông tin". */
  missing: string[];
  /** Ưu tiên đã bị giới hạn do thiếu bằng chứng. */
  capped: boolean;
}

export function priorityFromScore(score: number): PriorityLevel {
  if (score >= 6) return "high";
  if (score >= 4) return "medium";
  return "low";
}

export function scoreOpportunity(facts: OpportunityFacts): OpportunityScore {
  const criteria: CriterionScore[] = [];
  const missing: string[] = [];

  const decisionPoints: 0 | 1 | 2 = facts.intent && DECISION_INTENTS.has(facts.intent) ? 2 : facts.intent ? 1 : 0;
  criteria.push({
    key: "decision",
    label: "Gần quyết định mua",
    points: decisionPoints,
    reason: facts.intent
      ? `Mục đích: ${INTENT_LABELS[facts.intent]}.`
      : "Chưa xác định mục đích tìm kiếm.",
  });

  const evidencePoints: 0 | 1 | 2 = facts.productCount >= 2 && facts.supplierCount >= 1 ? 2 : facts.productCount >= 1 ? 1 : 0;
  criteria.push({
    key: "evidence",
    label: "Có bằng chứng từ Vexim",
    points: evidencePoints,
    reason:
      facts.productCount > 0
        ? `${facts.productCount} sản phẩm công khai, ${facts.supplierCount} nhà cung cấp công khai trong ngành hàng.`
        : "Chưa có sản phẩm công khai trong ngành hàng.",
  });
  if (facts.productCount === 0) missing.push("Sản phẩm công khai trong ngành hàng");

  const distinctPoints: 0 | 1 | 2 = facts.duplicate === "none" ? 2 : facts.duplicate === "similar" ? 1 : 0;
  criteria.push({
    key: "distinct",
    label: "Khác nội dung hiện có",
    points: distinctPoints,
    reason:
      facts.duplicate === "none"
        ? "Chưa có bài nào trả lời cùng câu hỏi."
        : facts.duplicate === "similar"
          ? "Có nội dung gần giống. Cần so sánh trước khi viết mới."
          : "Đã có trang trả lời câu hỏi này.",
  });

  const actionPoints: 0 | 1 | 2 = facts.hasCategoryPage && facts.productCount > 0 ? 2 : facts.hasCategoryPage ? 1 : 0;
  criteria.push({
    key: "action",
    label: "Có bước tiếp theo rõ ràng",
    points: actionPoints,
    reason: facts.hasCategoryPage
      ? "Có trang danh mục để gắn liên kết và lời kêu gọi."
      : "Chưa có trang danh mục công khai để gắn liên kết.",
  });

  if (!facts.hasCheckedEvidence) missing.push("Nguồn đã đối chiếu cho kết luận chính");

  const score = criteria.reduce((sum, c) => sum + c.points, 0);
  let priority = priorityFromScore(score);
  let capped = false;
  // Thiếu bằng chứng cốt lõi thì không để chủ đề lên mức cao.
  if ((facts.productCount === 0 || !facts.hasCheckedEvidence) && priority !== "low") {
    priority = "low";
    capped = true;
  }

  const reasons: string[] = [];
  if (facts.productCount > 0) reasons.push("Có sản phẩm phù hợp trên Vexim Trade.");
  if (facts.intent && DECISION_INTENTS.has(facts.intent)) reasons.push("Người mua cần thông tin này trước khi gửi yêu cầu báo giá.");
  if (facts.duplicate === "none") reasons.push("Website chưa có bài giải đáp đầy đủ.");
  if (facts.hasCategoryPage) reasons.push("Có thể liên kết trực tiếp tới danh mục liên quan.");

  return { score, priority, criteria, reasons, missing, capped };
}
