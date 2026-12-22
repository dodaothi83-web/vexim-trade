/**
 * Cấu trúc Gói tri thức ngành hàng (Industry Knowledge Pack) và kiểm tra đầu vào.
 *
 * Nguyên tắc:
 * - Chỉ dữ liệu có cấu trúc. Không nhận HTML, mã JavaScript, SQL hay chỉ dẫn hệ thống trong trường biên tập.
 * - Không có trường `harvest`: lịch mùa vụ thuộc chính danh mục, không được kế thừa.
 * - Không lưu thuộc tính sản phẩm (đã có ở `categories.product_fields`) hay dữ liệu sản phẩm thật.
 * - Thông tin pháp lý, chứng nhận, an toàn luôn cần chuyên gia.
 */

export const DIMENSIONS = ["mass", "volume", "length", "area", "count", "packaging", "percentage", "currency", "other"] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export const APPROVAL_SCOPES = ["general", "specialist"] as const;
export type ApprovalScope = (typeof APPROVAL_SCOPES)[number];

export const SOURCE_KINDS = ["standard", "regulation", "association", "supplier_public", "internal_guidance", "other"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export interface KnowledgeTerm { term: string; definition: string; protected: boolean }
export interface KnowledgeClassification { label: string; description: string }
export const ATTRIBUTE_DATA_TYPES = ["text", "number", "range", "percentage", "boolean", "single_selection", "multiple_selection", "measurement", "dimension", "weight", "volume", "date", "reference"] as const;
export type AttributeDataType = (typeof ATTRIBUTE_DATA_TYPES)[number];
export const BUYER_RELEVANCE = ["high", "medium", "low"] as const;
export type BuyerRelevance = (typeof BUYER_RELEVANCE)[number];
/** Metadata thuộc tính: ghi chú của ngành, không thay thế định nghĩa trường trong `categories.product_fields`. */
export interface KnowledgeAttributeNote {
  attribute_key: string;
  note: string;
  comparable: boolean | null;
  requires_source: boolean;
  unit: string | null;
  data_type: AttributeDataType | null;
  buyer_relevance: BuyerRelevance | null;
  display_priority: number | null;
  public_visible: boolean | null;
}
export interface KnowledgeMeasurementUnit { code: string; label: string; dimension: Dimension }
export interface KnowledgeComparisonCriterion { key: string; label: string; attribute_keys: string[]; basis: string }
export interface KnowledgeEvidenceRequirement { claim_type: string; requirement: string }
export interface KnowledgeSource {
  id: string;
  title: string;
  publisher: string;
  url: string | null;
  kind: SourceKind;
  published_at: string | null;
  effective_at: string | null;
  last_verified_at: string | null;
  review_due_at: string | null;
  expires_at: string | null;
}
export interface KnowledgeRegulatoryTopic { topic: string; note: string; specialist_required: true }
export interface KnowledgeImageGuideline { id: string; image_type: string; requirement: string; prohibited: boolean }
export interface KnowledgeProhibition { id: string; label: string; phrases: string[] }
export interface KnowledgeExclusion { kind: ExclusionKind; key: string }
export const EXCLUSION_KINDS = ["terminology", "attribute_notes", "procurement_priorities", "buyer_questions", "supplier_evaluation", "commercial_risks", "sourcing_checklists", "editorial_guidance", "image_guidelines", "comparison_criteria", "measurement_units", "approved_sources", "excluded_terms"] as const;
export type ExclusionKind = (typeof EXCLUSION_KINDS)[number];

export interface CategoryKnowledgePayload {
  industry_overview: string;
  terminology: KnowledgeTerm[];
  product_classifications: KnowledgeClassification[];
  attribute_notes: KnowledgeAttributeNote[];
  measurement_units: KnowledgeMeasurementUnit[];
  procurement_priorities: string[];
  buyer_questions: string[];
  supplier_evaluation: string[];
  comparison_criteria: KnowledgeComparisonCriterion[];
  commercial_risks: string[];
  sourcing_checklists: string[];
  regulatory_topics: KnowledgeRegulatoryTopic[];
  evidence_requirements: KnowledgeEvidenceRequirement[];
  approved_sources: KnowledgeSource[];
  image_guidelines: KnowledgeImageGuideline[];
  prohibited_assumptions: KnowledgeProhibition[];
  /** Từ thuộc ngành khác hoặc không liên quan; bài của ngành này nhắc tới sẽ bị Reviewer báo. */
  excluded_terms: string[];
  editorial_guidance: string[];
  exclude_inherited: KnowledgeExclusion[];
}

export const PAYLOAD_KEYS: readonly (keyof CategoryKnowledgePayload)[] = [
  "industry_overview", "terminology", "product_classifications", "attribute_notes", "measurement_units",
  "procurement_priorities", "buyer_questions", "supplier_evaluation", "comparison_criteria", "commercial_risks",
  "sourcing_checklists", "regulatory_topics", "evidence_requirements", "approved_sources", "image_guidelines",
  "prohibited_assumptions", "excluded_terms", "editorial_guidance", "exclude_inherited",
];

export const EMPTY_PAYLOAD: CategoryKnowledgePayload = {
  industry_overview: "", terminology: [], product_classifications: [], attribute_notes: [], measurement_units: [],
  procurement_priorities: [], buyer_questions: [], supplier_evaluation: [], comparison_criteria: [], commercial_risks: [],
  sourcing_checklists: [], regulatory_topics: [], evidence_requirements: [], approved_sources: [], image_guidelines: [],
  prohibited_assumptions: [], excluded_terms: [], editorial_guidance: [], exclude_inherited: [],
};

const LIMITS = { overview: 1500, term: 80, text: 400, list: 40, id: 64, phrase: 120 } as const;
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/;

/** Chặn HTML, mã thực thi và chỉ dẫn hệ thống trong nội dung biên tập. */
export function unsafeText(text: string): string | null {
  if (/<\/?[a-z][\s\S]*?>/i.test(text)) return "không được chứa thẻ HTML";
  if (/javascript:|<script|on\w+\s*=/i.test(text)) return "không được chứa mã thực thi";
  if (/\b(select|insert|update|delete|drop|alter)\b[\s\S]{0,40}\b(from|into|table|set)\b/i.test(text) && /;/.test(text)) return "không được chứa câu lệnh cơ sở dữ liệu";
  if (/\{\{|\}\}|\$\{/.test(text)) return "không được chứa mẫu biến";
  if (/ignore (all |the |any )?(previous|above|prior) instructions|bỏ qua (mọi|tất cả|các) (chỉ dẫn|hướng dẫn)|^\s*(system|assistant)\s*:/im.test(text)) return "không được chứa chỉ dẫn gửi tới AI";
  return null;
}

export type ValidationResult = { ok: true; value: CategoryKnowledgePayload } | { ok: false; errors: string[] };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Chuyển đầu vào không tin cậy thành payload đã kiểm tra. Mọi lỗi trả về tiếng Việt, dễ hiểu cho biên tập viên. */
export function validatePayload(raw: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ["Dữ liệu tri thức không đúng định dạng."] };
  for (const key of Object.keys(raw)) {
    if (!(PAYLOAD_KEYS as readonly string[]).includes(key)) errors.push(`Mục "${key}" không được hỗ trợ.`);
  }

  const text = (v: unknown, label: string, max: number, required = false): string => {
    if (v === undefined || v === null) { if (required) errors.push(`${label} còn trống.`); return ""; }
    if (typeof v !== "string") { errors.push(`${label} phải là chữ.`); return ""; }
    const t = v.trim();
    if (required && !t) errors.push(`${label} còn trống.`);
    if (t.length > max) errors.push(`${label} dài quá ${max} ký tự.`);
    const bad = unsafeText(t);
    if (bad) errors.push(`${label} ${bad}.`);
    return t.slice(0, max);
  };
  const list = (v: unknown, label: string, itemMax: number = LIMITS.text): string[] => {
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v)) { errors.push(`${label} phải là danh sách.`); return []; }
    if (v.length > LIMITS.list) errors.push(`${label} có quá ${LIMITS.list} mục.`);
    const out: string[] = [];
    for (const item of v.slice(0, LIMITS.list)) {
      const t = text(item, `Mục trong ${label}`, itemMax);
      if (t) out.push(t);
    }
    return out;
  };
  const arr = (v: unknown, label: string): Obj[] => {
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v)) { errors.push(`${label} phải là danh sách.`); return []; }
    if (v.length > LIMITS.list) errors.push(`${label} có quá ${LIMITS.list} mục.`);
    return v.slice(0, LIMITS.list).filter((x): x is Obj => {
      if (!isObj(x)) { errors.push(`Mục trong ${label} không đúng định dạng.`); return false; }
      return true;
    });
  };
  const id = (v: unknown, label: string): string => {
    const s = typeof v === "string" ? v.trim() : "";
    if (!ID_RE.test(s)) errors.push(`${label} chỉ dùng chữ thường, số, gạch ngang hoặc gạch dưới.`);
    return s;
  };
  const date = (v: unknown, label: string): string | null => {
    if (v === undefined || v === null || v === "") return null;
    if (typeof v !== "string" || !ISO_RE.test(v)) { errors.push(`${label} phải có dạng ngày YYYY-MM-DD.`); return null; }
    return v;
  };
  const dimension = (v: unknown, label: string): Dimension => {
    if (typeof v === "string" && (DIMENSIONS as readonly string[]).includes(v)) return v as Dimension;
    errors.push(`${label} không thuộc các nhóm đo lường được hỗ trợ.`);
    return "other";
  };

  const terminology: KnowledgeTerm[] = arr(raw.terminology, "Thuật ngữ").map((t) => ({
    term: text(t.term, "Thuật ngữ", LIMITS.term, true),
    definition: text(t.definition, "Định nghĩa", LIMITS.text, true),
    protected: t.protected === true,
  }));
  const product_classifications = arr(raw.product_classifications, "Phân loại sản phẩm").map((c) => ({
    label: text(c.label, "Nhãn phân loại", LIMITS.term, true),
    description: text(c.description, "Mô tả phân loại", LIMITS.text),
  }));
  const attribute_notes = arr(raw.attribute_notes, "Ghi chú thuộc tính").map((a) => ({
    attribute_key: id(a.attribute_key, "Mã thuộc tính"),
    note: text(a.note, "Ghi chú thuộc tính", LIMITS.text, true),
    comparable: typeof a.comparable === "boolean" ? a.comparable : null,
    requires_source: a.requires_source === true,
    unit: a.unit === undefined || a.unit === null || a.unit === "" ? null : id(a.unit, "Đơn vị thuộc tính"),
    data_type: typeof a.data_type === "string" && (ATTRIBUTE_DATA_TYPES as readonly string[]).includes(a.data_type) ? (a.data_type as AttributeDataType) : null,
    buyer_relevance: typeof a.buyer_relevance === "string" && (BUYER_RELEVANCE as readonly string[]).includes(a.buyer_relevance) ? (a.buyer_relevance as BuyerRelevance) : null,
    display_priority: typeof a.display_priority === "number" && Number.isFinite(a.display_priority) ? Math.round(a.display_priority) : null,
    public_visible: typeof a.public_visible === "boolean" ? a.public_visible : null,
  }));
  const measurement_units = arr(raw.measurement_units, "Đơn vị đo").map((m) => ({
    code: id(m.code, "Mã đơn vị"),
    label: text(m.label, "Nhãn đơn vị", LIMITS.term, true),
    dimension: dimension(m.dimension, "Đơn vị đo"),
  }));
  const comparison_criteria = arr(raw.comparison_criteria, "Tiêu chí so sánh").map((c) => ({
    key: id(c.key, "Mã tiêu chí so sánh"),
    label: text(c.label, "Nhãn tiêu chí", LIMITS.term, true),
    attribute_keys: Array.isArray(c.attribute_keys) ? c.attribute_keys.map((k, i) => id(k, `Thuộc tính ${i + 1} của tiêu chí`)) : [],
    basis: text(c.basis, "Cơ sở so sánh", LIMITS.text),
  }));
  const evidence_requirements = arr(raw.evidence_requirements, "Yêu cầu bằng chứng").map((e) => ({
    claim_type: id(e.claim_type, "Loại khẳng định"),
    requirement: text(e.requirement, "Yêu cầu bằng chứng", LIMITS.text, true),
  }));
  const approved_sources = arr(raw.approved_sources, "Nguồn tham khảo").map((s): KnowledgeSource => {
    const url = typeof s.url === "string" && s.url.trim() ? s.url.trim() : null;
    if (url && !/^https:\/\/[^\s]+$/.test(url)) errors.push("Đường dẫn nguồn phải bắt đầu bằng https://.");
    const kind = typeof s.kind === "string" && (SOURCE_KINDS as readonly string[]).includes(s.kind) ? (s.kind as SourceKind) : "other";
    return {
      id: id(s.id, "Mã nguồn"),
      title: text(s.title, "Tên nguồn", LIMITS.text, true),
      publisher: text(s.publisher, "Đơn vị phát hành", LIMITS.term),
      url,
      kind,
      published_at: date(s.published_at, "Ngày phát hành"),
      effective_at: date(s.effective_at, "Ngày có hiệu lực"),
      last_verified_at: date(s.last_verified_at, "Ngày kiểm tra gần nhất"),
      review_due_at: date(s.review_due_at, "Hạn rà soát"),
      expires_at: date(s.expires_at, "Ngày hết hạn"),
    };
  });
  const regulatory_topics = arr(raw.regulatory_topics, "Chủ đề pháp lý").map((r): KnowledgeRegulatoryTopic => ({
    topic: text(r.topic, "Chủ đề pháp lý", LIMITS.term, true),
    note: text(r.note, "Ghi chú pháp lý", LIMITS.text),
    specialist_required: true, // Luôn cần chuyên gia; không cho phép tắt.
  }));
  const image_guidelines = arr(raw.image_guidelines, "Hướng dẫn hình ảnh").map((g) => ({
    id: id(g.id, "Mã hướng dẫn ảnh"),
    image_type: text(g.image_type, "Loại ảnh", LIMITS.term, true),
    requirement: text(g.requirement, "Yêu cầu ảnh", LIMITS.text, true),
    prohibited: g.prohibited === true,
  }));
  const prohibited_assumptions = arr(raw.prohibited_assumptions, "Giả định cấm").map((p) => ({
    id: id(p.id, "Mã giả định cấm"),
    label: text(p.label, "Nhãn giả định cấm", LIMITS.term, true),
    phrases: Array.isArray(p.phrases) ? p.phrases.map((x) => text(x, "Cụm từ cấm", LIMITS.phrase)).filter(Boolean) : [],
  }));
  const exclude_inherited = arr(raw.exclude_inherited, "Mục loại trừ").map((e): KnowledgeExclusion => {
    const kind = (EXCLUSION_KINDS as readonly string[]).includes(String(e.kind)) ? (e.kind as ExclusionKind) : null;
    if (!kind) errors.push("Loại mục kế thừa cần loại trừ không hợp lệ.");
    return { kind: kind ?? "editorial_guidance", key: text(e.key, "Khóa loại trừ", LIMITS.id, true) };
  });

  const value: CategoryKnowledgePayload = {
    industry_overview: text(raw.industry_overview, "Tổng quan ngành hàng", LIMITS.overview),
    terminology,
    product_classifications,
    attribute_notes,
    measurement_units,
    procurement_priorities: list(raw.procurement_priorities, "Ưu tiên mua hàng"),
    buyer_questions: list(raw.buyer_questions, "Câu hỏi người mua"),
    supplier_evaluation: list(raw.supplier_evaluation, "Tiêu chí đánh giá nhà cung cấp"),
    comparison_criteria,
    commercial_risks: list(raw.commercial_risks, "Rủi ro thương mại"),
    sourcing_checklists: list(raw.sourcing_checklists, "Checklist tìm nguồn"),
    regulatory_topics,
    evidence_requirements,
    approved_sources,
    image_guidelines,
    prohibited_assumptions,
    excluded_terms: list(raw.excluded_terms, "Thuật ngữ không liên quan", LIMITS.phrase),
    editorial_guidance: list(raw.editorial_guidance, "Hướng dẫn biên tập"),
    exclude_inherited,
  };
  if (errors.length > 0) return { ok: false, errors: Array.from(new Set(errors)) };
  return { ok: true, value };
}

/** Bản sạch để băm: bỏ khoảng trắng thừa, sắp khóa theo thứ tự cố định. Không chứa metadata không liên quan. */
export function canonicalPayload(p: CategoryKnowledgePayload): CategoryKnowledgePayload {
  const out: Record<string, unknown> = {};
  for (const key of PAYLOAD_KEYS) out[key] = p[key];
  return JSON.parse(JSON.stringify(out)) as CategoryKnowledgePayload;
}
