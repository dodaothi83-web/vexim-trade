import { createHash } from "node:crypto";

/**
 * Lõi thuần của Knowledge Base SEO (không đọc đĩa, không gọi mạng).
 * Bộ KB nằm ở docs/seo-knowledge-base/ và được nạp ở lib/seo-kb/kb-loader.ts (chỉ máy chủ).
 */

export const KB_FILES = {
  readme: "00-README.md",
  playbook: "01-Playbook.md",
  evidence: "02-Evidence.md",
  topics: "03-Topics.csv",
  agent: "04-Agent.md",
  briefSchema: "05-Brief.schema.json",
  example: "06-C01.example.json",
  editorial: "07-C01-Editorial.md",
  evaluation: "08-Evaluation.json",
  claudeCode: "09-Claude-Code.md",
} as const;

export type KbFileKey = keyof typeof KB_FILES;

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Tên file manifest phiên bản (băm từng file). Nằm cùng thư mục KB. */
export const KB_MANIFEST_FILE = "VERSION.json";

export interface KbManifest {
  kb_version: string;
  /** Băm toàn bộ bộ KB theo kbHashOf. Thay đổi khi bất kỳ file nào đổi. */
  kb_hash: string;
  files: Record<string, string>;
}

/** Băm bộ KB theo thứ tự tên file cố định. Cùng đầu vào luôn cho cùng kết quả. */
export function kbHashOf(files: { name: string; text: string }[]): string {
  const ordered = [...files].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return sha256(ordered.map((f) => `${f.name}\n${f.text}`).join("\n\u0001\n"));
}

/** So sánh file thực tế với manifest. Trả danh sách file lệch hoặc thiếu so với manifest. */
export function compareWithManifest(
  manifest: KbManifest,
  files: { name: string; text: string }[],
): { ok: boolean; changed: string[]; unexpected: string[] } {
  const actual = new Map(files.map((f) => [f.name, sha256(f.text)]));
  const changed: string[] = [];
  for (const [name, hash] of Object.entries(manifest.files)) {
    if (actual.get(name) !== hash) changed.push(name);
  }
  const unexpected = [...actual.keys()].filter((name) => !(name in manifest.files));
  return { ok: changed.length === 0 && unexpected.length === 0, changed, unexpected };
}

/** Phân tích CSV: bỏ BOM, hỗ trợ CRLF, trích dẫn và dấu nháy kép lặp. */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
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

export const KB_TOPIC_COLUMNS = ["id", "query", "format", "buyer_question", "required_evidence", "cta", "reference", "status"] as const;

/** Đọc bảng chủ đề có tiêu đề. Trả về lỗi nếu thiếu cột bắt buộc. */
export function parseTopicTable(text: string): { ok: true; rows: KbTopicRow[] } | { ok: false; missing: string[] } {
  const [header, ...body] = parseCsv(text);
  if (!header) return { ok: false, missing: [...KB_TOPIC_COLUMNS] };
  const names = header.map((h) => h.trim().replace(/^\uFEFF/, ""));
  const missing = KB_TOPIC_COLUMNS.filter((c) => !names.includes(c));
  if (missing.length > 0) return { ok: false, missing: [...missing] };
  const rows = body.map((cells) => {
    const get = (name: string) => (cells[names.indexOf(name)] ?? "").trim();
    return {
      id: get("id"),
      query: get("query"),
      format: get("format"),
      buyer_question: get("buyer_question"),
      required_evidence: get("required_evidence"),
      cta: get("cta"),
      reference: get("reference"),
      status: get("status"),
    };
  });
  return { ok: true, rows };
}

/** Số phiên bản KB lấy từ dòng tiêu đề README, ví dụ "... SEO Master Knowledge Base | 1.0". */
export function parseKbVersion(readme: string): string | null {
  const firstLine = readme.split(/\r?\n/, 1)[0] ?? "";
  const match = /\|\s*(\d+\.\d+)\s*$/.exec(firstLine.trim());
  return match ? match[1] : null;
}

export interface MarkdownSection {
  title: string;
  body: string;
}

/** Tách Markdown theo tiêu đề cấp 2 (##). Nội dung trước tiêu đề đầu tiên bỏ qua. */
export function splitSections(markdown: string): MarkdownSection[] {
  const sections: MarkdownSection[] = [];
  let current: MarkdownSection | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) {
      current = { title: heading[1].replace(/^\d+\.\s*/, "").trim(), body: "" };
      sections.push(current);
    } else if (current) {
      current.body += `${line}\n`;
    }
  }
  return sections.map((s) => ({ title: s.title, body: s.body.trim() }));
}

export function findSection(sections: MarkdownSection[], titlePart: string): MarkdownSection | null {
  const needle = titlePart.toLowerCase();
  return sections.find((s) => s.title.toLowerCase().includes(needle)) ?? null;
}

/** Dòng bảng Markdown (không tính dòng phân cách) thành mảng ô. */
export function markdownTableRows(body: string): string[][] {
  return body
    .split(/\r?\n/)
    .filter((line) => line.trim().startsWith("|") && !/^\|\s*-/.test(line.trim()))
    .map((line) => line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim()))
    .slice(1);
}

export function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const entries = Object.keys(value as Record<string, unknown>)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`);
  return `{${entries.join(",")}}`;
}

/**
 * Đoạn in đậm mở đầu bằng nhãn (ví dụ "**Đọc dữ liệu.** ..."), đến dòng trống kế tiếp.
 * Dùng cho các mục không có tiêu đề ##.
 */
export function paragraphByLabel(markdown: string, label: string): string | null {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim().startsWith(`**${label}`));
  if (start < 0) return null;
  const out: string[] = [];
  for (let i = start; i < lines.length; i += 1) {
    if (i > start && lines[i].trim() === "") break;
    out.push(lines[i]);
  }
  return out.join("\n").replace(/^\*\*(.+?)\*\*\s*/, "$1 ").trim();
}
