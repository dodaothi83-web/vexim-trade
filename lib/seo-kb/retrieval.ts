import { findSection, markdownTableRows, paragraphByLabel, sha256, splitSections } from "@/lib/seo-kb/kb-core";
import type { KbFileKey } from "@/lib/seo-kb/kb-core";
import { KB_FILES } from "@/lib/seo-kb/kb-core";
import type { SearchIntent } from "@/lib/content-opportunities/intent";

/**
 * Chọn đoạn Knowledge Base liên quan cho một tác vụ. Có quy tắc cố định, không dùng vector.
 * Không đưa cả thư mục vào mỗi yêu cầu: chỉ quy tắc chung + ghi chú đúng ngành + mục tiêu.
 */

export const DEFAULT_KB_CHAR_BUDGET = 6000;

/** Ghi chú ngành lấy từ bảng "Từ điển và câu hỏi theo ngành" (02-Evidence). Khớp theo slug danh mục. */
const INDUSTRY_TERMS: Array<{ match: RegExp; rows: string[] }> = [
  { match: /cashew/, rows: ["Cashew kernels", "Whole / split / piece"] },
  { match: /pepper/, rows: ["Black pepper"] },
  { match: /cassia|cinnamon/, rows: ["Cassia"] },
  { match: /star-anise|anise/, rows: ["Star anise"] },
];

/** Thuật ngữ dùng chung khi mục đích liên quan đến MOQ, lead time, giá hoặc COA. */
const GENERAL_TERMS_BY_INTENT: Partial<Record<SearchIntent, string[]>> = {
  PURCHASE_PREPARATION: ["MOQ", "Lead time", "COA"],
  PRICE_RESEARCH: ["FOB / CIF", "MOQ"],
  PRODUCT_SPECIFICATION: ["COA", "FAQ / ASTA"],
  IMPORT_GUIDANCE: ["FOB / CIF"],
};

export interface KnowledgeSelection {
  text: string;
  sectionIds: string[];
  truncated: boolean;
  /** Băm nội dung đã chọn, để ghi vào nhật ký prompt. */
  selectionHash: string;
}

interface Piece {
  id: string;
  text: string;
}

export function selectKnowledge(input: {
  texts: Partial<Record<KbFileKey, string>>;
  categorySlug: string;
  intent: SearchIntent | null;
  budget?: number;
}): KnowledgeSelection {
  const budget = input.budget ?? DEFAULT_KB_CHAR_BUDGET;
  const pieces: Piece[] = [];
  const evidence = input.texts.evidence ?? "";
  const agent = input.texts.agent ?? "";
  const playbook = input.texts.playbook ?? "";

  const agentSections = splitSections(agent);
  for (const title of ["Brief planner", "Researcher"]) {
    const s = findSection(agentSections, title);
    if (s) pieces.push({ id: `${KB_FILES.agent}#${title}`, text: s.body });
  }

  const evidenceSections = splitSections(evidence);
  const usage = findSection(evidenceSections, "Quyền sử dụng");
  if (usage) pieces.push({ id: `${KB_FILES.evidence}#Quyền sử dụng`, text: usage.body });
  // Hai mục này là đoạn in đậm, không phải tiêu đề.
  for (const label of ["Trạng thái bằng chứng", "Đọc dữ liệu"]) {
    const para = paragraphByLabel(evidence, label);
    if (para) pieces.push({ id: `${KB_FILES.evidence}#${label}`, text: para });
  }

  const playbookSections = splitSections(playbook);
  const selection = findSection(playbookSections, "Chọn đúng trang");
  if (selection) pieces.push({ id: `${KB_FILES.playbook}#Chọn đúng trang`, text: selection.body });

  // Ghi chú ngành: chỉ dòng của đúng nhóm hàng và thuật ngữ chung theo mục đích.
  const dictionary = findSection(evidenceSections, "Từ điển");
  if (dictionary) {
    const rows = markdownTableRows(dictionary.body);
    const wanted = new Set<string>();
    for (const rule of INDUSTRY_TERMS) if (rule.match.test(input.categorySlug)) rule.rows.forEach((r) => wanted.add(r));
    if (input.intent) for (const term of GENERAL_TERMS_BY_INTENT[input.intent] ?? []) wanted.add(term);
    const picked = rows.filter((cells) => wanted.has(cells[0] ?? ""));
    if (picked.length > 0) {
      pieces.push({
        id: `${KB_FILES.evidence}#Từ điển (${picked.map((c) => c[0]).join(", ")})`,
        text: picked.map((cells) => `- ${cells[0]}: ${cells.slice(1).join(" | ")}`).join("\n"),
      });
    } else {
      pieces.push({ id: `${KB_FILES.evidence}#Từ điển`, text: "Chưa có ghi chú riêng cho nhóm hàng này trong bộ kiến thức." });
    }
  }

  let text = "";
  const sectionIds: string[] = [];
  let truncated = false;
  for (const piece of pieces) {
    const block = `### ${piece.id}\n${piece.text}\n\n`;
    if (text.length + block.length > budget) {
      truncated = true;
      break;
    }
    text += block;
    sectionIds.push(piece.id);
  }
  return { text: text.trim(), sectionIds, truncated, selectionHash: sha256(text) };
}
