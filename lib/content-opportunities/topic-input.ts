import { classifyIntent, isSearchIntent, SEARCH_INTENTS, type SearchIntent } from "@/lib/content-opportunities/intent";
import { categorySlugFromUrl, keywordKey, normalizeKeyword, PUBLIC_SITE_ORIGIN } from "@/lib/content-opportunities/normalize";

/** Kiểm tra dữ liệu form "Thêm chủ đề" (thuần, dùng chung client/server). Thông báo bằng tiếng Việt, có việc cần làm. */

export const TOPIC_FORMATS = ["guide", "compare", "update"] as const;
export type TopicFormat = (typeof TOPIC_FORMATS)[number];

export const FORMAT_LABELS: Record<TopicFormat, string> = {
  guide: "Hướng dẫn",
  compare: "So sánh",
  update: "Cập nhật",
};

export interface ManualTopicRaw {
  query?: string | null;
  categorySlug?: string | null;
  intent?: string | null;
  format?: string | null;
  buyerQuestion?: string | null;
  requiredEvidence?: string | null;
  ctaLabel?: string | null;
}

export interface ManualTopicInput {
  query: string;
  normalizedKey: string;
  categorySlug: string | null;
  intent: SearchIntent | null;
  format: TopicFormat | null;
  buyerQuestion: string | null;
  requiredEvidence: string | null;
  ctaLabel: string | null;
}

export type ManualTopicResult = { ok: true; value: ManualTopicInput } | { ok: false; errors: string[] };

const MAX_QUERY = 160;
const MAX_TEXT = 300;
const SLUG = /^[a-z0-9-]{2,80}$/;

export function parseManualTopic(raw: ManualTopicRaw, knownCategorySlugs: ReadonlySet<string>): ManualTopicResult {
  const errors: string[] = [];
  const query = normalizeKeyword(raw.query ?? "") ? (raw.query ?? "").trim().replace(/\s+/g, " ") : "";
  if (query.length < 3) errors.push("Nhập từ khóa hoặc chủ đề (ít nhất 3 ký tự).");
  if (query.length > MAX_QUERY) errors.push(`Từ khóa tối đa ${MAX_QUERY} ký tự.`);

  const slug = (raw.categorySlug ?? "").trim() || null;
  if (slug && (!SLUG.test(slug) || !knownCategorySlugs.has(slug))) errors.push("Chọn ngành hàng có trong danh mục đã xuất bản.");

  let format: TopicFormat | null = null;
  if (raw.format) {
    if ((TOPIC_FORMATS as readonly string[]).includes(raw.format)) format = raw.format as TopicFormat;
    else errors.push("Định dạng bài không hợp lệ.");
  }

  let intent: SearchIntent | null = null;
  if (raw.intent && raw.intent !== "auto") {
    if (isSearchIntent(raw.intent)) intent = raw.intent;
    else errors.push("Mục đích tìm kiếm không hợp lệ.");
  }
  if (!intent && errors.length === 0) {
    intent = classifyIntent({ query, buyerQuestion: raw.buyerQuestion ?? null, format });
  }

  const text = (value: string | null | undefined) => {
    const v = (value ?? "").trim().replace(/\s+/g, " ");
    if (v.length > MAX_TEXT) errors.push(`Nội dung tối đa ${MAX_TEXT} ký tự.`);
    return v || null;
  };
  const buyerQuestion = text(raw.buyerQuestion);
  const requiredEvidence = text(raw.requiredEvidence);
  const ctaLabel = text(raw.ctaLabel);

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { query, normalizedKey: keywordKey(query), categorySlug: slug, intent, format, buyerQuestion, requiredEvidence, ctaLabel },
  };
}

/** Đường dẫn danh mục công khai hợp lệ; trả null nếu không phải URL danh mục của Vexim (xử lý nhẹ nhàng, không chặn). */
export function categoryReferenceSlug(url: string | null | undefined): string | null {
  return url ? categorySlugFromUrl(url) : null;
}

export function publicCategoryUrl(slug: string): string {
  return `${PUBLIC_SITE_ORIGIN}/products/${slug}`;
}

export { SEARCH_INTENTS };
