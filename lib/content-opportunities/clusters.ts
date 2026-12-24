import type { SearchIntent } from "@/lib/content-opportunities/intent";

/**
 * Nhóm chủ đề mở rộng từ một ngành hàng (ví dụ Hạt điều → Quy cách, So sánh grade, Đóng gói, MOQ...).
 * Chỉ là danh sách có cấu trúc, không phải đồ thị. Mỗi mục sinh một chủ đề ứng viên.
 */
export interface ClusterSubtopic {
  key: string;
  label: string;
  intent: SearchIntent;
  /** Mẫu truy vấn tiếng Anh; {category} thay bằng tên ngành hàng tiếng Anh. */
  queryTemplate: string;
  buyerQuestion: string;
  requiredEvidence: string;
  ctaLabel: string;
  format: "guide" | "compare" | "update";
  /** Chỉ dùng cho ngành có lịch thu hoạch (nông sản). */
  needsHarvest?: boolean;
}

export const CLUSTER_SUBTOPICS: ClusterSubtopic[] = [
  {
    key: "specification", label: "Quy cách", intent: "PRODUCT_SPECIFICATION", format: "guide",
    queryTemplate: "{category} specification and grades",
    buyerQuestion: "What specification should I write into my purchase request?",
    requiredEvidence: "Published product specifications for the category",
    ctaLabel: "Compare published listings",
  },
  {
    key: "grade", label: "So sánh grade", intent: "PRODUCT_COMPARISON", format: "compare",
    queryTemplate: "{category} grade comparison",
    buyerQuestion: "Which grade fits my use case?",
    requiredEvidence: "Grade definitions from a written specification, and offers on one basis",
    ctaLabel: "Compare listed grades",
  },
  {
    key: "packaging", label: "Đóng gói", intent: "PURCHASE_PREPARATION", format: "guide",
    queryTemplate: "{category} packaging and carton weight",
    buyerQuestion: "How many cartons and what net weight should I request?",
    requiredEvidence: "Packaging and net weight stated on published listings",
    ctaLabel: "Check packaging on listings",
  },
  {
    key: "moq", label: "MOQ", intent: "PURCHASE_PREPARATION", format: "guide",
    queryTemplate: "{category} MOQ Vietnam",
    buyerQuestion: "Can I place a trial order?",
    requiredEvidence: "Public MOQ and units for at least two distinct listings",
    ctaLabel: "Compare minimum orders",
  },
  {
    key: "verification", label: "Xác thực NCC", intent: "SUPPLIER_VERIFICATION", format: "guide",
    queryTemplate: "how to verify {category} suppliers in Vietnam",
    buyerQuestion: "Which checks apply to this supplier, and what do they not prove?",
    requiredEvidence: "Verification scope as published on the platform",
    ctaLabel: "Review supplier verification",
  },
  {
    key: "season", label: "Thời vụ", intent: "MARKET_RESEARCH", format: "guide", needsHarvest: true,
    queryTemplate: "{category} harvest season Vietnam",
    buyerQuestion: "When is the harvest and when should I order?",
    requiredEvidence: "Harvest calendar from an official statistics source or association",
    ctaLabel: "Compare current listings",
  },
  {
    key: "import", label: "Thủ tục nhập khẩu", intent: "IMPORT_GUIDANCE", format: "guide",
    queryTemplate: "{category} import requirements",
    buyerQuestion: "What import steps and documents should I plan for?",
    requiredEvidence: "Official import rules for the destination market (specialist review required)",
    ctaLabel: "Request a quotation",
  },
];

/** Chủ đề mẫu hợp với ngành: ngành không có mùa thu hoạch thì không gợi ý bài về thời vụ. */
export function subtopicsFor(category: { hasHarvest: boolean }): ClusterSubtopic[] {
  return CLUSTER_SUBTOPICS.filter((s) => !s.needsHarvest || category.hasHarvest);
}

export function clusterQuery(template: string, categoryName: string): string {
  return template.replace("{category}", categoryName.trim());
}
