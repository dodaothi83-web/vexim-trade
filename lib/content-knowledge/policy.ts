/**
 * Chính sách tri thức toàn cục (Phase 4B.2). Đây là lớp 1 và lớp 2 trong kiến trúc bốn lớp.
 *
 * - Lớp 1 (biên tập toàn cục): an toàn bắt buộc. Lớp ngành hàng không được làm yếu đi.
 * - Lớp 2 (thương mại B2B chung): khái niệm chung, không phải luật pháp hay hợp đồng.
 * Dữ liệu ở đây là phiên bản mã; thay đổi phải tăng phiên bản. Không chứa giá, MOQ hay trạng thái xác thực biến động.
 */

export const GLOBAL_POLICY_VERSION = "global-policy-4b2.1";
export const KNOWLEDGE_MODEL_VERSION = "category-knowledge-4b2.1";

export interface GlobalSafeguard {
  id: string;
  /** Câu cấm ngắn để người viết hiểu, bằng tiếng Việt. Không đưa vào bài công khai. */
  rule: string;
}

/** Bảo vệ luôn có hiệu lực. Ngành hàng không thể loại bỏ hay ghi đè các mục này. */
export const GLOBAL_SAFEGUARDS: readonly GlobalSafeguard[] = [
  { id: "no_verification_as_ownership", rule: "Xác thực không có nghĩa là nhà máy do Vexim sở hữu." },
  { id: "no_certification_from_name", rule: "Không suy ra chứng nhận từ tên sản phẩm." },
  { id: "specialist_for_regulatory", rule: "Thông tin pháp lý, chứng nhận và an toàn cần chuyên gia xác nhận." },
  { id: "no_market_wide_from_listing", rule: "Không khái quát một niêm yết thành giá hay điều kiện của cả thị trường." },
  { id: "missing_is_not_zero", rule: "Thiếu dữ liệu không được coi là 0." },
  { id: "no_private_data", rule: "Không đưa RFQ, email, số điện thoại hay thỏa thuận nội bộ vào nội dung công khai." },
  { id: "ai_is_not_evidence", rule: "Văn bản do AI tạo không phải bằng chứng." },
  { id: "knowledge_not_publish", rule: "Tri thức ngành không tự xuất bản hay tự duyệt bài." },
];

/** Khái niệm B2B chung (lớp 2). Định nghĩa ngắn, không tạo quy định pháp lý. */
export const TRADE_KNOWLEDGE: readonly { id: string; term: string; definition: string }[] = [
  { id: "moq", term: "Minimum order quantity (MOQ)", definition: "Số lượng tối thiểu mà nhà cung cấp chấp nhận cho một đơn. Cần xác nhận nó áp dụng theo đơn, theo quy cách hay theo SKU." },
  { id: "quotation", term: "Quotation", definition: "Báo giá bằng văn bản gồm số lượng, quy cách, điều kiện giao hàng và thời hạn hiệu lực." },
  { id: "lead_time", term: "Lead time", definition: "Thời gian từ khi chốt đơn đến khi sẵn sàng giao, tính theo ngày làm việc nếu nhà cung cấp nêu như vậy." },
  { id: "sample", term: "Product sample", definition: "Mẫu để kiểm tra trước khi sản xuất. Duyệt mẫu không chứng minh các lô sau sẽ giống mẫu." },
  { id: "private_label", term: "Private label", definition: "Sản phẩm sản xuất theo nhãn hiệu của người mua, thường có phí in ấn và thiết lập." },
  { id: "oem_odm", term: "OEM / ODM", definition: "OEM là sản xuất theo thiết kế của người mua. ODM là nhà cung cấp phát triển thiết kế; cần làm rõ ai sở hữu thiết kế." },
  { id: "incoterms", term: "Delivery terms (Incoterms)", definition: "Điều kiện giao hàng như FOB hay CIF. So sánh báo giá chỉ hợp lệ khi cùng điều kiện và cùng địa điểm." },
  { id: "payment_terms", term: "Payment terms", definition: "Cách thanh toán và thời điểm thanh toán được thỏa thuận trong đơn hàng." },
  { id: "packaging", term: "Packaging", definition: "Bao bì và cách đóng gói. Có thể phát sinh phí in, phí khuôn hoặc số lượng in tối thiểu." },
  { id: "inspection", term: "Quality inspection", definition: "Kiểm tra chất lượng trước khi giao. Phạm vi và phương pháp cần được ghi bằng văn bản." },
];

export const KNOWLEDGE_TASK_TYPES = [
  "TOPIC_DISCOVERY",
  "RESEARCH",
  "CONTENT_BRIEF",
  "ARTICLE_WRITING",
  "EDITORIAL_REVIEW",
  "CONTEXTUAL_EDITING",
  "PRODUCT_COMPARISON",
  "INTERNAL_LINKING",
  "MEDIA_MATCHING",
  "IMAGE_GENERATION",
  "INFOGRAPHIC_GENERATION",
] as const;
export type KnowledgeTaskType = (typeof KNOWLEDGE_TASK_TYPES)[number];

/** Các task media chỉ có hợp đồng ở phase này, chưa có triển khai. */
export const MEDIA_TASK_TYPES: readonly KnowledgeTaskType[] = ["MEDIA_MATCHING", "IMAGE_GENERATION", "INFOGRAPHIC_GENERATION"];

/** Trường bắt buộc để coi bộ tri thức ngành là đầy đủ. */
export const CRITICAL_FIELDS = ["industry_overview", "buyer_questions"] as const;

export const GLOBAL_SAFEGUARD_IDS: ReadonlySet<string> = new Set(GLOBAL_SAFEGUARDS.map((g) => g.id));
