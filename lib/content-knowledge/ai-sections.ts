/**
 * Allowlist dữ liệu được phép gửi AI (lọc trên máy chủ, trước khi dựng bất kỳ request nào).
 *
 * Nguyên tắc:
 * - Chỉ các trường được liệt kê TƯỜNG MINH ở đây mới có thể đi ra ngoài. Không dựng prompt từ toàn bộ
 *   payload rồi xóa vài trường nhạy cảm.
 * - Mỗi nhóm cần quyền "public" (section_usage) ở phiên bản đang dùng. Thiếu quyền = không gửi.
 * - Mục metadata (người tạo, người duyệt, bằng chứng nội bộ, ghi chú nội bộ, lý do thay đổi) không nằm trong allowlist.
 * - Hàm chiếu chỉ đọc; không ghi lại payload đã lưu, nên hash của phiên bản đã duyệt không đổi.
 */
import {
  EMPTY_PAYLOAD,
  type CategoryKnowledgePayload,
  type KnowledgeSource,
  type KnowledgeSpec,
  type SectionKey,
} from "@/lib/content-knowledge/schema";

export const AI_SECTION_LABEL: Record<SectionKey, string> = {
  overview: "Tổng quan ngành hàng",
  terminology: "Thuật ngữ chuyên ngành",
  classifications: "Phân loại sản phẩm",
  attributes: "Ghi chú thuộc tính và đơn vị",
  specs: "Thông số và quy cách",
  buyer_questions: "Câu hỏi người mua",
  supplier_criteria: "Tiêu chí lựa chọn nhà cung cấp",
  commercial_terms: "Điều kiện thương mại",
  standards: "Tiêu chuẩn và chất lượng",
  risks: "Rủi ro thương mại",
  sources: "Nguồn tham khảo",
  notes: "Lưu ý biên tập",
  experiences: "Kinh nghiệm thương mại",
};

/** Trường payload thuộc từng nhóm. Đây là toàn bộ danh sách được phép đi ra AI. */
export const AI_SECTION_FIELDS: Record<Exclude<SectionKey, "sources" | "experiences" | "specs">, (keyof CategoryKnowledgePayload)[]> = {
  overview: ["industry_overview"],
  terminology: ["terminology"],
  classifications: ["product_classifications"],
  attributes: ["attribute_notes", "measurement_units", "comparison_criteria"],
  buyer_questions: ["buyer_questions"],
  supplier_criteria: ["supplier_evaluation"],
  commercial_terms: ["procurement_priorities", "sourcing_checklists"],
  standards: ["regulatory_topics", "evidence_requirements", "image_guidelines"],
  risks: ["commercial_risks", "prohibited_assumptions"],
  notes: ["editorial_guidance", "excluded_terms"],
};

/** Loại nguồn được phép làm căn cứ khi gửi AI. Nguồn nội bộ và kinh nghiệm chuyên gia không gửi. */
// supplier_public, internal_guidance, expert_confirmed, other: không phải nguồn công khai đủ điều kiện.
export const AI_PUBLIC_SOURCE_KINDS: KnowledgeSource["kind"][] = ["standard", "regulation", "association", "public_document"];

/** Trường của nguồn được gửi. Không có note, scope_note nội bộ, ngày nội bộ. */
export interface AiSourceView { id: string; title: string; publisher: string; url: string | null; kind: KnowledgeSource["kind"] }

/** Thông số: chỉ các trường mô tả, không có reviewed_on, source_ids nội bộ hay field metadata. */
export type AiSpecView = Pick<KnowledgeSpec, "id" | "name" | "name_en" | "unit" | "description" | "buyer_meaning" | "how_to_check" | "risk_if_unmet" | "field_key"> & { impact: string; supplier_questions: string[]; scope: string };

/**
 * Chiếu payload đã duyệt thành payload an toàn để gửi AI.
 * Đầu vào: payload đã kiểm (validatePayload). Đầu ra: payload chỉ chứa các trường được phép; còn lại là rỗng.
 */
export function projectPayloadForAi(p: CategoryKnowledgePayload): CategoryKnowledgePayload {
  const usage = p.section_usage ?? {};
  const allowed = (key: SectionKey) => usage[key] === "public";
  const out: CategoryKnowledgePayload = structuredClone(EMPTY_PAYLOAD);

  for (const key of Object.keys(AI_SECTION_FIELDS) as (keyof typeof AI_SECTION_FIELDS)[]) {
    if (!allowed(key)) continue;
    for (const field of AI_SECTION_FIELDS[key]) {
      (out as unknown as Record<string, unknown>)[field] = structuredClone(p[field]);
    }
  }
  if (allowed("specs")) {
    out.knowledge_specs = p.knowledge_specs.map((k) => ({
      id: k.id, name: k.name, name_en: k.name_en, unit: k.unit, description: k.description,
      buyer_meaning: k.buyer_meaning, how_to_check: k.how_to_check, risk_if_unmet: k.risk_if_unmet,
      field_key: k.field_key ?? null, source_ids: [], reviewed_on: null,
      impact: k.impact ?? "", supplier_questions: k.supplier_questions ?? [], scope: k.scope ?? "",
    }));
  }
  if (allowed("experiences")) {
    out.commercial_experiences = p.commercial_experiences
      .filter((e) => e.usage === "public" && e.confirmation === "confirmed" && !e.is_sample)
      .map((e) => ({
        ...e,
        // Bỏ cơ sở nội bộ, người xác nhận và ngày rà soát. Phần mô tả và khuyến nghị công khai được giữ.
        evidence_basis: "", confirmed_by: null, reviewed_on: null,
      }));
  }
  if (allowed("sources")) {
    // Nguồn chỉ là căn cứ khi đã xác minh VÀ thuộc loại công khai. Nguồn khác bị loại khỏi allowlist.
    out.approved_sources = p.approved_sources
      .filter((s) => s.verification === "verified" && AI_PUBLIC_SOURCE_KINDS.includes(s.kind))
      .map((s) => ({
        id: s.id, title: s.title, publisher: s.publisher, url: s.url, kind: s.kind,
        // Phạm vi áp dụng của nguồn được giữ; ghi chú nội bộ (note) và các ngày nội bộ thì không.
        scope_note: s.scope_note ?? "",
        published_at: null, effective_at: null, last_verified_at: null, review_due_at: null, expires_at: null,
        verification: "verified" as const,
      }));
  }
  // Không đưa quyền sử dụng, lý do, ngày, người tạo hay mục kế thừa vào payload gửi đi.
  out.section_usage = {};
  out.exclude_inherited = [];
  return out;
}

/** Danh sách nhóm còn thiếu dữ liệu CÔNG KHAI (chỉ tính trên phiên bản đã duyệt đã chiếu). Không dùng bản nháp. */
export function missingSectionsFor(projected: CategoryKnowledgePayload): SectionKey[] {
  const has = (key: SectionKey): boolean => {
    if (key === "specs") return projected.knowledge_specs.length > 0;
    if (key === "experiences") return projected.commercial_experiences.length > 0;
    if (key === "sources") return projected.approved_sources.length > 0;
    return AI_SECTION_FIELDS[key].some((f) => {
      const v = projected[f] as unknown;
      if (typeof v === "string") return v.trim().length > 0;
      if (Array.isArray(v)) return v.length > 0;
      return false;
    });
  };
  return (Object.keys(AI_SECTION_LABEL) as SectionKey[]).filter((k) => !has(k));
}

/** Nhóm nào có thể gửi cho AI: đã có nội dung công khai. Dùng để chọn phạm vi đề xuất. */
export function allowedSectionKeys(): SectionKey[] {
  return Object.keys(AI_SECTION_LABEL) as SectionKey[];
}
