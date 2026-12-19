/** Kiểu dữ liệu của SEO Knowledge Base đã tách mục (xem scripts/build-seo-kb.mjs). */

export type KbTask = "select" | "research" | "brief" | "write" | "review";
export type KbSectionKind = "policy" | "glossary" | "operations" | "reference";

export interface KbSection {
  id: string;
  file: string;
  heading: string;
  kind: KbSectionKind;
  tasks: KbTask[];
  /** "*" = mọi ngành; còn lại là mã ngành C/P/K/S. */
  industries: string[];
  text: string;
  sha256: string;
}

export interface KbTopicRow {
  id: string;
  query: string;
  format: string;
  buyer_question: string;
  required_evidence: string;
  cta: string;
  reference: string;
  status: string;
}

export interface KbBundle {
  version: string;
  approvedBy: string;
  approvedOn: string;
  status: string;
  files: Array<{ file: string; kind: string; sha256: string; bytes: number }>;
  sections: KbSection[];
  topics: KbTopicRow[];
  briefSchema: Record<string, unknown>;
  /** Ví dụ minh hoạ: chỉ dùng làm fixture, KHÔNG đưa vào prompt, KHÔNG phải dữ liệu sản phẩm. */
  examples: { c01: Record<string, unknown> };
  /** Tình huống kiểm thử mong đợi (08): không phải kết quả chạy mô hình. */
  evaluation: Array<{ id: number; input: string; expected: string; reason: string }>;
  contentHash: string;
}
