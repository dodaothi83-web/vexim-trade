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

export const SOURCE_KINDS = ["standard", "regulation", "association", "supplier_public", "internal_guidance", "other", "public_document", "expert_confirmed"] as const;
export const SOURCE_VERIFICATION = ["verified", "unverified"] as const;
export type SourceVerification = (typeof SOURCE_VERIFICATION)[number];
/**
 * Quyền sử dụng kiến thức (tách với trạng thái duyệt, bằng chứng và phạm vi).
 * public = được đưa vào nội dung công khai và AI context khi đã duyệt; internal = chỉ nội bộ;
 * unclassified = mặc định cho dữ liệu chưa phân loại, KHÔNG được dùng công khai.
 * Mức C (hạn chế) không được lưu: validatePayload từ chối nội dung giao dịch/liên hệ.
 */
export const USAGE_LEVELS = ["public", "internal", "unclassified"] as const;
export type UsageLevel = (typeof USAGE_LEVELS)[number];
export const CONFIRMATIONS = ["confirmed", "unconfirmed"] as const;
export type Confirmation = (typeof CONFIRMATIONS)[number];
export type SourceKind = (typeof SOURCE_KINDS)[number];

export interface KnowledgeTerm { term: string; definition: string; protected: boolean }
export interface KnowledgeClassification { label: string; description: string }
export const ATTRIBUTE_DATA_TYPES = ["text", "number", "range", "percentage", "boolean", "single_selection", "multiple_selection", "measurement", "dimension", "weight", "volume", "date", "reference"] as const;
export type AttributeDataType = (typeof ATTRIBUTE_DATA_TYPES)[number];
/**
 * Nhóm dữ liệu kiến thức. Mỗi nhóm có một quyền sử dụng riêng (section_usage).
 * Thiếu quyền = chưa phân loại = không gửi AI. Danh sách trường thuộc nhóm nằm ở ai-sections.ts.
 */
export const SECTION_KEYS = [
  "overview", "terminology", "classifications", "attributes", "specs", "buyer_questions",
  "supplier_criteria", "commercial_terms", "standards", "risks", "sources", "notes", "experiences",
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];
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
/** Thông số bổ sung do người quản lý thêm khi product_fields chưa đủ. Không đổi schema catalog. */
export interface KnowledgeSpec {
  id: string;
  name: string;
  name_en: string;
  description: string;
  unit: string;
  buyer_meaning: string;
  how_to_check: string;
  risk_if_unmet: string;
  source_ids: string[];
  reviewed_on: string | null;
  /** Khóa ổn định của product_fields. Null/thiếu = thông số độc lập. Không đổi giá trị catalog. */
  field_key?: string | null;
  /** Tác động tới lựa chọn sản phẩm. */
  impact?: string;
  /** Câu hỏi nên gửi nhà cung cấp. */
  supplier_questions?: string[];
  /** Phạm vi áp dụng của thông số. */
  scope?: string;
}
/**
 * Kinh nghiệm thương mại thực tế. Không tự gán cho doanh nghiệp; mặc định không công khai.
 * confirmation và confirmed_by chỉ do người đủ thẩm quyền đặt (xem workflow.enforceConfirmation).
 */
export interface CommercialExperience {
  id: string;
  title: string;
  context: string;
  buyer_problem: string;
  cause: string;
  experience: string;
  buyer_impact: string;
  recommendation: string;
  supplier_questions: string[];
  evidence_basis: string;
  scope: string;
  reviewed_on: string | null;
  usage: UsageLevel;
  confirmation: Confirmation;
  confirmed_by: string | null;
  /** Dữ liệu mẫu để kiểm thử. Không bao giờ đưa vào AI context. */
  is_sample: boolean;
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
  /** Tình trạng xác minh. Thiếu trường này = chưa xác minh. Không tự đánh dấu. */
  verification?: SourceVerification;
  /** Phạm vi áp dụng của nguồn và ghi chú. Chỉ có khóa khi người nhập điền (giữ hash cũ). */
  scope_note?: string;
  note?: string;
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
  /** Tùy chọn (thêm sau 4B.2C): rỗng thì không đưa vào canonical để giữ nguyên hash cũ. */
  knowledge_specs: KnowledgeSpec[];
  commercial_experiences: CommercialExperience[];
  /** Quyền sử dụng theo nhóm. Thiếu nhóm = chưa phân loại (không gửi AI). */
  section_usage: Partial<Record<SectionKey, UsageLevel>>;
}

/** Khóa tùy chọn: bỏ khỏi bản băm khi rỗng, nên bản ghi cũ không đổi hash. */
export const OPTIONAL_KEYS = ["knowledge_specs", "commercial_experiences", "section_usage"] as const;

export const PAYLOAD_KEYS: readonly (keyof CategoryKnowledgePayload)[] = [
  "industry_overview", "terminology", "product_classifications", "attribute_notes", "measurement_units",
  "procurement_priorities", "buyer_questions", "supplier_evaluation", "comparison_criteria", "commercial_risks",
  "sourcing_checklists", "regulatory_topics", "evidence_requirements", "approved_sources", "image_guidelines",
  "prohibited_assumptions", "excluded_terms", "editorial_guidance", "exclude_inherited",
  "knowledge_specs", "commercial_experiences", "section_usage",
];

export const EMPTY_PAYLOAD: CategoryKnowledgePayload = {
  industry_overview: "", terminology: [], product_classifications: [], attribute_notes: [], measurement_units: [],
  procurement_priorities: [], buyer_questions: [], supplier_evaluation: [], comparison_criteria: [], commercial_risks: [],
  sourcing_checklists: [], regulatory_topics: [], evidence_requirements: [], approved_sources: [], image_guidelines: [],
  prohibited_assumptions: [], excluded_terms: [], editorial_guidance: [], exclude_inherited: [],
  knowledge_specs: [], commercial_experiences: [], section_usage: {},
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

/**
 * Nội dung loại C (hạn chế): email, số điện thoại, giá mua, lợi nhuận. Từ chối khi lưu, không lưu rồi lọc sau.
 * Đây là lớp chặn tối thiểu, không thay thế việc không nhập dữ liệu giao dịch.
 */
export function restrictedText(text: string): string | null {
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(text)) return "có địa chỉ email cá nhân";
  if (/(\+?84|\b0)[\s.-]?\d{2,3}[\s.-]?\d{3}[\s.-]?\d{3,4}\b/.test(text)) return "có số điện thoại";
  if (/lợi nhuận|tỷ suất|profit margin|gross margin|giá mua|buy price|cost price|đơn giá nhà máy|unit cost/i.test(text)) return "có giá mua, lợi nhuận hoặc tỷ suất (dữ liệu hạn chế)";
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
    const bad = unsafeText(t) ?? restrictedText(t);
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
    const verification = s.verification === "verified" || s.verification === "unverified" ? s.verification : undefined;
    return {
      ...(verification ? { verification } : {}),
      ...(typeof s.scope_note === "string" && s.scope_note.trim() ? { scope_note: text(s.scope_note, "Phạm vi áp dụng của nguồn", LIMITS.text) } : {}),
      ...(typeof s.note === "string" && s.note.trim() ? { note: text(s.note, "Ghi chú nguồn", LIMITS.text) } : {}),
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

  const knowledge_specs = arr(raw.knowledge_specs, "Thông số bổ sung").map((k): KnowledgeSpec => ({
    id: id(k.id, "Mã thông số"),
    name: text(k.name, "Tên thông số", LIMITS.term, true),
    name_en: text(k.name_en, "Tên tiếng Anh", LIMITS.term),
    description: text(k.description, "Mô tả thông số", LIMITS.text),
    unit: text(k.unit, "Đơn vị thông số", LIMITS.term),
    buyer_meaning: text(k.buyer_meaning, "Ý nghĩa với người mua", LIMITS.text),
    how_to_check: text(k.how_to_check, "Cách kiểm tra", LIMITS.text),
    risk_if_unmet: text(k.risk_if_unmet, "Rủi ro nếu không đạt", LIMITS.text),
    source_ids: Array.isArray(k.source_ids) ? k.source_ids.map((x) => id(x, "Mã nguồn tham chiếu")) : [],
    reviewed_on: date(k.reviewed_on, "Ngày rà soát thông số"),
    ...(typeof k.field_key === "string" && k.field_key.trim() ? { field_key: id(k.field_key, "Mã trường sản phẩm") } : {}),
    ...(typeof k.impact === "string" && k.impact.trim() ? { impact: text(k.impact, "Tác động tới lựa chọn", LIMITS.text) } : {}),
    ...(typeof k.scope === "string" && k.scope.trim() ? { scope: text(k.scope, "Phạm vi thông số", LIMITS.text) } : {}),
    ...(Array.isArray(k.supplier_questions) && k.supplier_questions.length
      ? { supplier_questions: list(k.supplier_questions, "Câu hỏi gửi nhà cung cấp") }
      : {}),
  }));

  const section_usage: Partial<Record<SectionKey, UsageLevel>> = {};
  if (raw.section_usage !== undefined && raw.section_usage !== null) {
    if (!isObj(raw.section_usage)) errors.push("Quyền sử dụng theo nhóm không đúng định dạng.");
    else {
      for (const [k, v] of Object.entries(raw.section_usage)) {
        if (!(SECTION_KEYS as readonly string[]).includes(k)) { errors.push(`Nhóm "${k}" không được hỗ trợ.`); continue; }
        if (typeof v !== "string" || !(USAGE_LEVELS as readonly string[]).includes(v)) { errors.push(`Quyền sử dụng của nhóm "${k}" không hợp lệ.`); continue; }
        if (v !== "unclassified") section_usage[k as SectionKey] = v as UsageLevel;
      }
    }
  }
  const commercial_experiences = arr(raw.commercial_experiences, "Kinh nghiệm thương mại").map((e): CommercialExperience => {
    const fields = {
      title: text(e.title, "Tiêu đề kinh nghiệm", LIMITS.term, true),
      context: text(e.context, "Bối cảnh áp dụng", LIMITS.text),
      buyer_problem: text(e.buyer_problem, "Vấn đề người mua gặp", LIMITS.text),
      cause: text(e.cause, "Nguyên nhân", LIMITS.text),
      experience: text(e.experience, "Kinh nghiệm hoặc nhận định", LIMITS.text, true),
      buyer_impact: text(e.buyer_impact, "Tác động tới quyết định mua", LIMITS.text),
      recommendation: text(e.recommendation, "Khuyến nghị", LIMITS.text),
      evidence_basis: text(e.evidence_basis, "Cơ sở xác nhận", LIMITS.text),
      scope: text(e.scope, "Phạm vi áp dụng", LIMITS.text),
    };
    for (const [label, v] of Object.entries(fields)) {
      const r = restrictedText(v);
      if (r) errors.push(`${label} ${r}. Không nhập dữ liệu hạn chế vào Content Studio.`);
    }
    const questions = Array.isArray(e.supplier_questions) ? e.supplier_questions.map((q) => text(q, "Câu hỏi nên đặt cho nhà cung cấp", LIMITS.text)).filter(Boolean) : [];
    return {
      id: id(e.id, "Mã kinh nghiệm"),
      ...fields,
      supplier_questions: questions.slice(0, LIMITS.list),
      reviewed_on: date(e.reviewed_on, "Ngày rà soát kinh nghiệm"),
      usage: (USAGE_LEVELS as readonly string[]).includes(String(e.usage)) ? (e.usage as UsageLevel) : "unclassified",
      confirmation: e.confirmation === "confirmed" ? "confirmed" : "unconfirmed",
      confirmed_by: typeof e.confirmed_by === "string" && e.confirmed_by.trim() ? e.confirmed_by.trim().slice(0, 200) : null,
      is_sample: e.is_sample === true,
    };
  });

  const value: CategoryKnowledgePayload = {
    section_usage,
    knowledge_specs,
    commercial_experiences,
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
  for (const key of PAYLOAD_KEYS) {
    const v = p[key];
    if ((OPTIONAL_KEYS as readonly string[]).includes(key)) {
      if (Array.isArray(v) && v.length === 0) continue;
      if (v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0) continue;
    }
    out[key] = v;
  }
  return JSON.parse(JSON.stringify(out)) as CategoryKnowledgePayload;
}
