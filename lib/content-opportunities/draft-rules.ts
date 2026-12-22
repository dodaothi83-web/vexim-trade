/**
 * Luật thuần cho bước 4A: viết bản nháp AI từ đề cương READY đã duyệt.
 * Không đọc/ghi cơ sở dữ liệu, không gọi mạng. Dùng được ở cả test và máy chủ.
 *
 * Nguyên tắc:
 * - Chỉ đề cương APPROVED + READY, đúng revision, đúng vân tay và đúng phiên bản KB mới được viết.
 * - AI không tự xác nhận claim: mọi claim trong bản nháp đều bắt đầu ở trạng thái "unverified".
 * - Nội dung công khai (blocks) tách khỏi claim, nguồn, blocker và ghi chú duyệt (ai_review).
 * - Bản nháp luôn ở trạng thái draft, không có đường sang published.
 */
import { createHash } from "node:crypto";

import { sanitizeContent } from "@/lib/blog/post-payload";

export const WRITER_PROMPT_VERSION = "writer-4a-1.0";

/** Chỉ dẫn cho bước viết. Phiên bản và băm được lưu cùng bản nháp để truy vết. */
export const WRITER_INSTRUCTIONS = [
  "You write one B2B buyer guide in natural international English for an importer.",
  "Answer the buyer decision in the first paragraph. Keep sentences short.",
  "Use only the claims and sources given in the input. Do not add numbers, prices, dates, certifications, test results, regulatory conclusions, names of experts, or testimonials.",
  "Attribute each listing-based statement to the named listing. Do not generalise one listing to a whole market.",
  "Separate observation from advice. Include a practical question or checklist the buyer can send to a supplier.",
  "Include one limitation sentence. Do not use the words world-class, best price, leading, or guaranteed.",
  "Return only the JSON object. Do not include markup, links, source IDs in prose, or internal notes.",
  "source_ids must list only IDs that appear in the input sources.",
].join("\n");

export const WRITER_PROMPT_HASH = createHash("sha256").update(WRITER_INSTRUCTIONS).digest("hex");

export interface DraftEligibilityInput {
  status: string;
  research_decision: string | null;
  existing_url: string | null;
  blockers: string[];
  revision: number;
  approved_revision: number | null;
  fingerprint: string | null;
  approved_fingerprint: string | null;
  approved_kb_version: string | null;
  currentFingerprint: string;
  currentKbVersion: string;
}

/** Trả về lý do chặn bằng tiếng Việt, hoặc null nếu được phép viết bản nháp. */
export function draftEligibility(input: DraftEligibilityInput): string | null {
  if (input.status !== "APPROVED") return "Chỉ viết bản nháp từ đề cương đã duyệt.";
  if (input.research_decision !== "READY" && input.research_decision !== "UPDATE") return "Chỉ đề cương READY hoặc UPDATE mới được viết bản nháp.";
  if (input.research_decision === "UPDATE" && !input.existing_url) return "Đề cương cập nhật thiếu địa chỉ trang hiện có.";
  if (input.research_decision === "READY" && input.existing_url) return "Đề cương READY không được có trang cũ. Kiểm tra lại quyết định.";
  if (input.blockers.length > 0) return "Đề cương còn việc chặn. Nghiên cứu lại trước khi viết.";
  if (input.approved_revision !== input.revision) return "Đề cương đã đổi sau lần duyệt. Duyệt lại trước khi viết.";
  if (input.fingerprint !== input.approved_fingerprint || input.fingerprint !== input.currentFingerprint) {
    return "Nội dung đề cương đã đổi. Duyệt lại trước khi viết.";
  }
  if (input.approved_kb_version !== input.currentKbVersion) return "Bộ kiến thức đã đổi phiên bản. Nghiên cứu lại và duyệt lại.";
  return null;
}

export interface DraftOutput {
  title: string;
  excerpt: string;
  meta_title: string;
  meta_description: string;
  sections: { heading: string; paragraphs: string[] }[];
  source_ids: string[];
}

/** JSON Schema gửi cho Structured Outputs. Mọi thuộc tính đều bắt buộc, không có thuộc tính thừa. */
export const DRAFT_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["title", "excerpt", "meta_title", "meta_description", "sections", "source_ids"],
  properties: {
    title: { type: "string" },
    excerpt: { type: "string" },
    meta_title: { type: "string" },
    meta_description: { type: "string" },
    sections: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["heading", "paragraphs"],
        properties: {
          heading: { type: "string" },
          paragraphs: { type: "array", items: { type: "string" } },
        },
      },
    },
    source_ids: { type: "array", items: { type: "string" } },
  },
};

const MAX_TOTAL_CHARS = 12000;

/** Kiểm tra đầu ra AI ngoài schema. Trường `status`/`published` thừa bị bỏ qua, không ảnh hưởng trạng thái. */
export function parseDraftOutput(text: string, allowedSourceIds: string[]): { ok: true; value: DraftOutput } | { ok: false; reason: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: "Đầu ra không phải JSON hợp lệ." };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, reason: "Đầu ra không đúng cấu trúc." };
  const o = raw as Record<string, unknown>;
  const str = (v: unknown, max: number): string | null => {
    if (typeof v !== "string") return null;
    const t = v.trim();
    return t.length > 0 && t.length <= max ? t : null;
  };
  const title = str(o.title, 120);
  const excerpt = str(o.excerpt, 300);
  const metaTitle = str(o.meta_title, 70);
  const metaDescription = str(o.meta_description, 170);
  if (!title || !excerpt || !metaTitle || !metaDescription) return { ok: false, reason: "Thiếu tiêu đề, mô tả hoặc trích đoạn hợp lệ." };

  if (!Array.isArray(o.sections) || o.sections.length < 2 || o.sections.length > 10) return { ok: false, reason: "Số mục không hợp lệ." };
  const sections: DraftOutput["sections"] = [];
  let total = title.length + excerpt.length;
  for (const s of o.sections as unknown[]) {
    const sec = (s ?? {}) as Record<string, unknown>;
    const heading = str(sec.heading, 120);
    if (!heading || !Array.isArray(sec.paragraphs) || sec.paragraphs.length < 1 || sec.paragraphs.length > 8) {
      return { ok: false, reason: "Mục nội dung không hợp lệ." };
    }
    const paragraphs: string[] = [];
    for (const p of sec.paragraphs as unknown[]) {
      const text = str(p, 1500);
      if (!text) return { ok: false, reason: "Đoạn văn rỗng hoặc quá dài." };
      paragraphs.push(text);
      total += text.length;
    }
    sections.push({ heading, paragraphs });
  }
  if (total > MAX_TOTAL_CHARS) return { ok: false, reason: "Bản nháp quá dài." };

  if (!Array.isArray(o.source_ids)) return { ok: false, reason: "Thiếu danh sách nguồn." };
  const allowed = new Set(allowedSourceIds);
  const sourceIds: string[] = [];
  for (const id of o.source_ids as unknown[]) {
    if (typeof id !== "string" || !allowed.has(id)) return { ok: false, reason: "Bản nháp tham chiếu nguồn không có trong đề cương." };
    if (!sourceIds.includes(id)) sourceIds.push(id);
  }

  return { ok: true, value: { title, excerpt, meta_title: metaTitle, meta_description: metaDescription, sections, source_ids: sourceIds } };
}

/** Chuyển mục nội dung thành khối chuẩn của CMS, đi qua bộ lọc khối hiện có. */
export function draftContentJson(out: DraftOutput): string {
  const blocks: unknown[] = [];
  out.sections.forEach((s, i) => {
    blocks.push({ id: `h_${i}`, type: "heading", data: { level: 2, text: s.heading, align: "left" } });
    s.paragraphs.forEach((p, j) => blocks.push({ id: `p_${i}_${j}`, type: "paragraph", data: { text: p, align: "left" } }));
  });
  return sanitizeContent(blocks).json;
}

export interface BriefClaimLike {
  statement: string;
  source_id: string;
  scope: string;
}

export interface BriefSourceLike {
  id: string;
  state: string;
}

/** Việc chặn xuất bản do hệ thống xác định, không do AI. Danh sách rỗng vẫn cần người duyệt. */
export function publishBlockers(claims: BriefClaimLike[], sources: BriefSourceLike[]): string[] {
  const blockers: string[] = [];
  if (claims.length === 0) blockers.push("Chưa có khẳng định nào được gắn nguồn. Không xuất bản khi chưa có bằng chứng lõi.");
  const checked = new Set(sources.filter((s) => s.state === "checked").map((s) => s.id));
  for (const c of claims) {
    if (!checked.has(c.source_id)) blockers.push(`Khẳng định "${c.statement}" chưa có nguồn đã kiểm chứng.`);
  }
  blockers.push("Bản nháp do AI soạn. Cần người duyệt chuyên môn trước khi xuất bản.");
  return blockers;
}

/** Ngày theo giờ Việt Nam (UTC+7), dạng YYYY-MM-DD. */
export function vietnamDay(date: Date): string {
  return new Date(date.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
