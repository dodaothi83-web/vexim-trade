import type { KbBundle, KbSection, KbTask } from "@/lib/seo-kb/types";

/**
 * Chọn đúng phần Knowledge Base cho một tác vụ (file thuần, kiểm thử được).
 *
 * - Chỉ lấy chính sách và từ điển; bỏ ví dụ, fixture, ghi chú vận hành, danh sách trang tham chiếu.
 * - Từ điển theo ngành: chỉ dòng của ngành đang làm và dòng dùng chung ("*").
 * - Không bao giờ trả toàn bộ KB.
 */

export interface KbContext {
  version: string;
  contentHash: string;
  task: KbTask;
  industry: string | null;
  sections: Array<Pick<KbSection, "id" | "heading" | "sha256">>;
  text: string;
}

export function selectKbContext(bundle: KbBundle, options: { task: KbTask; industry: string | null }): KbContext {
  const picked = bundle.sections.filter((s) =>
    (s.kind === "policy" || s.kind === "glossary") &&
    s.tasks.includes(options.task) &&
    (s.industries.includes("*") || (options.industry !== null && s.industries.includes(options.industry))));
  const text = picked.map((s) => `### ${s.heading}\n${s.text}`).join("\n\n");
  return {
    version: bundle.version,
    contentHash: bundle.contentHash,
    task: options.task,
    industry: options.industry,
    sections: picked.map(({ id, heading, sha256 }) => ({ id, heading, sha256 })),
    text,
  };
}

/** Mã ngành (C/P/K/S) từ slug danh mục; null nếu KB chưa có ghi chú cho ngành đó. */
export function industryForCategory(slug: string | null | undefined, industries: Record<string, { category_slugs: readonly string[] }>): string | null {
  if (!slug) return null;
  for (const [code, def] of Object.entries(industries)) if (def.category_slugs.includes(slug)) return code;
  return null;
}

/** Mã ngành từ topic ID trong 03-Topics.csv (C01 → C). */
export function industryForTopicId(topicId: string | null | undefined, industries: Record<string, unknown>): string | null {
  const code = /^([A-Z])\d+$/.exec(topicId ?? "")?.[1] ?? null;
  return code && code in industries ? code : null;
}
