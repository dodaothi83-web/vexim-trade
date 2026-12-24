/**
 * Fixture cô lập cho ma trận đa ngành (Phase 4B.2E). Không phải dữ liệu production.
 * Các ngành này chỉ là ví dụ kiểm thử. Engine không có danh sách ngành cố định.
 */
import { payloadHash } from "@/lib/content-knowledge/resolver";
import type { CategoryRecord, KnowledgeVersionRecord, VersionState } from "@/lib/content-knowledge/resolver";
import { EMPTY_PAYLOAD, type CategoryKnowledgePayload, type ApprovalScope } from "@/lib/content-knowledge/schema";

export const NOW = new Date("2026-12-18T03:00:00Z");

export const IDS = {
  food: "00000000-0000-4000-8000-000000000001",
  spices: "00000000-0000-4000-8000-000000000002",
  pepper: "00000000-0000-4000-8000-000000000003",
  blackPepper: "00000000-0000-4000-8000-000000000004",
  nuts: "00000000-0000-4000-8000-000000000005",
  cashew: "00000000-0000-4000-8000-000000000006",
  furniture: "00000000-0000-4000-8000-000000000007",
  woodenFurniture: "00000000-0000-4000-8000-000000000008",
  diningChairs: "00000000-0000-4000-8000-000000000009",
  seafood: "00000000-0000-4000-8000-00000000000a",
  textiles: "00000000-0000-4000-8000-00000000000b",
  packaging: "00000000-0000-4000-8000-00000000000c",
  kraftBags: "00000000-0000-4000-8000-00000000000d",
  unknown: "00000000-0000-4000-8000-00000000000e",
  archivedRoot: "00000000-0000-4000-8000-00000000000f",
  missingChild: "00000000-0000-4000-8000-000000000010",
  cycleA: "00000000-0000-4000-8000-000000000011",
  cycleB: "00000000-0000-4000-8000-000000000012",
  emptyLeaf: "00000000-0000-4000-8000-000000000013",
} as const;

const MISSING_PARENT = "00000000-0000-4000-8000-0000000000ff";

/** Danh mục. `name` chỉ để hiển thị; logic không dùng. Slug đổi không làm đổi ID. */
export function categories(overrides: Partial<Record<keyof typeof IDS, Partial<CategoryRecord>>> = {}): CategoryRecord[] {
  const base: CategoryRecord[] = [
    cat("food", "food-and-agriculture", null, "Thực phẩm và nông sản"),
    cat("spices", "spices", "food", "Gia vị"),
    cat("pepper", "pepper", "spices", "Hồ tiêu"),
    cat("blackPepper", "black-pepper", "pepper", "Hồ tiêu đen", { isPublished: true, productFields: [{ key: "grade", label: "Grade", type: "select", options: ["ASTA 500", "ASTA 550"] }] }),
    cat("nuts", "nuts", "food", "Hạt"),
    cat("cashew", "cashew-kernels", "nuts", "Hạt điều nhân", { isPublished: true, productFields: [{ key: "grade", label: "Grade", type: "select", options: ["W320", "W240"] }] }),
    cat("furniture", "furniture", null, "Nội thất"),
    cat("woodenFurniture", "wooden-furniture", "furniture", "Nội thất gỗ"),
    cat("diningChairs", "dining-chairs", "woodenFurniture", "Ghế ăn", { isPublished: true }),
    cat("seafood", "seafood", null, "Thủy sản", { isPublished: true }),
    cat("textiles", "textiles", null, "Dệt may"),
    cat("packaging", "industrial-packaging", null, "Bao bì công nghiệp"),
    cat("kraftBags", "kraft-paper-bags", "packaging", "Túi giấy kraft", { isPublished: false }),
    cat("unknown", "unknown-category", null, "Ngành mới chưa có kiến thức"),
    cat("archivedRoot", "archived-root", null, "Ngành đã lưu trữ", { archived: true }),
    cat("missingChild", "orphan-child", null, "Con có cha bị thiếu"),
    cat("cycleA", "cycle-a", "cycleB", "Vòng A"),
    cat("cycleB", "cycle-b", "cycleA", "Vòng B"),
    cat("emptyLeaf", "empty-leaf", "food", "Lá không sản phẩm", { isPublished: false }),
  ];
  return base.map((c) => ({ ...c, ...(overrides[keyOf(c.id)] ?? {}) }));
}

function keyOf(id: string): keyof typeof IDS {
  return (Object.keys(IDS) as (keyof typeof IDS)[]).find((k) => IDS[k] === id)!;
}

function cat(key: keyof typeof IDS, slug: string, parent: keyof typeof IDS | null, name: string, extra: Partial<CategoryRecord> = {}): CategoryRecord {
  return {
    id: IDS[key],
    slug,
    parent_id: parent ? IDS[parent] : key === "missingChild" ? MISSING_PARENT : null,
    name,
    archived: false,
    isPublished: false,
    productFields: [],
    ...extra,
  };
}

export function payload(p: Partial<CategoryKnowledgePayload>): CategoryKnowledgePayload {
  return { ...structuredClone(EMPTY_PAYLOAD), ...p };
}

let seq = 0;
export function version(
  categoryKey: keyof typeof IDS,
  p: Partial<CategoryKnowledgePayload>,
  opts: { state?: VersionState; version?: number; scope?: ApprovalScope | null; origin?: "manual" | "ai_proposal" } = {},
): KnowledgeVersionRecord {
  seq += 1;
  const pl = payload(p);
  return {
    id: `v-${categoryKey}-${seq}`,
    category_id: IDS[categoryKey],
    version: opts.version ?? 1,
    revision: 1,
    state: opts.state ?? "APPROVED",
    origin: opts.origin ?? "manual",
    payload: pl,
    content_hash: payloadHash(pl),
    change_reason: "fixture",
    created_by: "fixture@vexim.test",
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    approved_by: opts.state === "DRAFT" ? null : "approver@vexim.test",
    approved_at: opts.state === "DRAFT" ? null : "2026-12-02T00:00:00Z",
    approved_hash: opts.state === "APPROVED" ? payloadHash(pl) : null,
    approval_scope: opts.scope ?? "general",
  };
}

/** Bộ tri thức chuẩn cho bảy ngành kiểm thử. Ngành mới không có bản ghi nào. */
export function standardVersions(): KnowledgeVersionRecord[] {
  return [
    version("food", {
      industry_overview: "Thực phẩm và nông sản xuất khẩu. Nội dung chung cho mọi nhóm nông sản.",
      terminology: [{ term: "Lot", definition: "Một lô hàng được sản xuất và đóng gói trong cùng đợt.", protected: true, }],
      buyer_questions: ["Nhà cung cấp có xác nhận quy cách đóng gói bằng văn bản không?"],
      prohibited_assumptions: [{ id: "guaranteed_factory", label: "Khẳng định sở hữu nhà máy", phrases: ["our factory", "guaranteed factory"] }],
      editorial_guidance: ["Mô tả mùa vụ chỉ khi có dữ liệu mùa vụ đã duyệt của đúng sản phẩm."],
      approved_sources: [{ id: "food-gen", title: "Tổng quan nông sản xuất khẩu", publisher: "Nội bộ", url: null, kind: "internal_guidance", published_at: null, effective_at: null, last_verified_at: null, review_due_at: null, expires_at: null }],
      commercial_risks: ["Chất lượng lô sau có thể khác mẫu duyệt."],
    }),
    version("spices", {
      industry_overview: "Gia vị: nhóm sản phẩm khô, thường đánh giá theo độ sạch và kích thước hạt.",
      buyer_questions: ["Tỷ lệ tạp chất được đo theo phương pháp nào?"],
      procurement_priorities: ["Độ sạch", "Độ ẩm"],
    }),
    version("pepper", {
      industry_overview: "Hồ tiêu: sản phẩm có mật độ hạt và độ cay khác nhau theo giống.",
      attribute_notes: [{ attribute_key: "pepper_density", note: "Mật độ hạt tính bằng g/L.", comparable: true, requires_source: true, unit: "g/L", data_type: "measurement", buyer_relevance: "high", display_priority: 1, public_visible: false }],
      excluded_terms: ["cashew"],
    }),
    version("blackPepper", {
      terminology: [{ term: "Lot", definition: "Lô tiêu đen cùng đợt thu hoạch và sấy.", protected: false }],
      buyer_questions: ["Mật độ hạt là bao nhiêu g/L theo phiếu kiểm nghiệm?"],
      comparison_criteria: [{ key: "density", label: "Mật độ hạt", attribute_keys: ["pepper_density"], basis: "g/L theo phương pháp đã nêu" }],
      measurement_units: [{ code: "g/L", label: "g/L", dimension: "other" }],
    }),
    version("nuts", {
      industry_overview: "Hạt: sản phẩm sấy hoặc rang, quan tâm đến tỷ lệ mảnh vỡ và độ ẩm.",
      buyer_questions: ["Tỷ lệ mảnh vỡ được kiểm tra theo tiêu chuẩn nào?"],
    }),
    version("cashew", {
      industry_overview: "Hạt điều nhân: đánh giá theo phân loại (grade) và tỷ lệ mảnh vỡ.",
      attribute_notes: [{ attribute_key: "grade", note: "Phân loại theo số hạt trên pound.", comparable: true, requires_source: true, unit: null, data_type: "single_selection", buyer_relevance: "high", display_priority: 1, public_visible: true }],
      comparison_criteria: [{ key: "grade", label: "Grade", attribute_keys: ["grade"], basis: "số hạt trên pound" }],
      buyer_questions: ["Grade W320 có đúng số hạt trên pound đã nêu không?"],
    }),
    version("woodenFurniture", {
      industry_overview: "Nội thất gỗ: quan tâm đến loại gỗ, hoàn thiện bề mặt và kích thước.",
      buyer_questions: ["Loại gỗ và xử lý bề mặt là gì?"],
      attribute_notes: [{ attribute_key: "dimensions", note: "Kích thước tổng thể (dài × rộng × cao).", comparable: true, requires_source: false, unit: "cm", data_type: "dimension", buyer_relevance: "high", display_priority: 2, public_visible: true }],
      measurement_units: [{ code: "piece", label: "cái", dimension: "count" }],
    }),
    version("seafood", {
      industry_overview: "Thủy sản: chuỗi lạnh và hồ sơ truy xuất là điểm người mua hỏi trước.",
      buyer_questions: ["Hồ sơ truy xuất nguồn gốc gồm những gì?"],
      regulatory_topics: [{ topic: "An toàn thực phẩm thủy sản", note: "Cần chuyên gia xác nhận.", specialist_required: true }],
      approved_sources: [{ id: "sea-std", title: "Tiêu chuẩn chuỗi lạnh", publisher: "Hiệp hội", url: "https://example.org/cold-chain", kind: "standard", published_at: "2025-01-01", effective_at: "2025-01-01", last_verified_at: "2026-06-01", review_due_at: "2027-06-01", expires_at: "2027-12-31" }],
    }, { scope: "specialist" }),
    version("textiles", {
      industry_overview: "Dệt may: đánh giá theo thành phần sợi, định lượng vải và độ bền màu.",
      buyer_questions: ["Thành phần sợi và định lượng vải (gsm) là bao nhiêu?"],
      attribute_notes: [{ attribute_key: "gsm", note: "Định lượng vải tính bằng gsm.", comparable: true, requires_source: false, unit: "gsm", data_type: "measurement", buyer_relevance: "high", display_priority: 1, public_visible: true }],
    }),
    version("packaging", {
      industry_overview: "Bao bì công nghiệp: kích thước, định lượng và số lượng đóng gói.",
      buyer_questions: ["Kích thước và định lượng giấy là bao nhiêu?", "Số lượng tối thiểu theo thùng hay theo cái?"],
      measurement_units: [{ code: "carton", label: "thùng", dimension: "packaging" }],
      attribute_notes: [{ attribute_key: "bag_dimensions", note: "Kích thước túi (rộng × cao × đáy).", comparable: true, requires_source: false, unit: "cm", data_type: "dimension", buyer_relevance: "high", display_priority: 1, public_visible: true }],
    }),
  ];
}

export function regulatoryVersionForSeafoodDraft(): KnowledgeVersionRecord {
  return version("seafood", { industry_overview: "Bản nháp mới.", regulatory_topics: [{ topic: "Mới", note: "x", specialist_required: true }] }, { state: "DRAFT", version: 2 });
}
