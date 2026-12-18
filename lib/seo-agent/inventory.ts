/**
 * Kiểm kê nội dung (Content Inventory) – CHỈ ĐỌC, quy tắc cố định, không gọi AI.
 *
 * Đọc bài đã xuất bản và trả gợi ý KEEP / OPTIMIZE / EXPAND / MERGE / REVIEW kèm lý do.
 * Không sửa, xoá, gỡ, redirect hay gộp bài: gợi ý chỉ để người biên tập quyết định.
 * Không có dữ liệu traffic/thứ hạng: các tín hiệu chỉ lấy từ nội dung và cấu trúc trang.
 */

import type { Block } from "@/components/block-editor/types";
import { intentOverlap, normalizeQuery, querySimilarity, suggestIntent, type KeywordIntent } from "@/lib/seo-agent/keywords";

export type InventoryAction = "KEEP" | "OPTIMIZE" | "EXPAND" | "MERGE" | "REVIEW";

export const ACTION_LABELS: Record<InventoryAction, string> = {
  KEEP: "Giữ nguyên",
  OPTIMIZE: "Tối ưu",
  EXPAND: "Mở rộng",
  MERGE: "Cân nhắc gộp",
  REVIEW: "Cần người xem",
};

export interface InventoryPost {
  id: string;
  title: string;
  slug: string;
  category: string;
  content: string;
  excerpt: string | null;
  meta_title: string | null;
  meta_description: string | null;
  focus_keyword: string | null;
  related_categories?: string[];
  published_at: string | null;
  updated_at: string;
}

export interface InventoryCategory {
  id: string;
  slug: string;
  name: string;
}

export interface InventoryContext {
  /** Đường dẫn công khai của bài (blogPostPath). */
  pathOf: (post: { slug: string; category: string }) => string;
  /** Ngôn ngữ của mục blog. */
  languageOf: (category: string) => string;
  categories: InventoryCategory[];
  /** Keyword đã có trong Keyword Manager để ghép bài ↔ chủ đề. */
  keywords: Array<{ id: string; query: string; topic_id: string | null; language: string; assigned_url: string | null }>;
  now: Date;
  /** Đường dẫn mà khuôn trang bài luôn có sẵn (ví dụ khối CTA /rfq cuối bài Tin tức). */
  templatePaths?: (category: string) => string[];
}

export interface InventoryRow {
  id: string;
  title: string;
  url: string;
  language: string;
  primaryKeyword: string;
  primaryKeywordSource: "focus_keyword" | "title";
  intent: KeywordIntent;
  categories: string[];
  buyerRelevance: "high" | "medium" | "low";
  words: number;
  h2Count: number;
  internalLinks: { total: number; products: number; suppliers: number; rfq: number; blog: number };
  externalLinks: number;
  /** Đường dẫn nội bộ bài đang trỏ tới (không gồm domain). */
  linkedPaths: string[];
  duplicateOf: Array<{ id: string; title: string; similarity: number }>;
  matchedKeywords: Array<{ id: string; query: string; topic_id: string | null }>;
  conversionGaps: string[];
  ageDays: number | null;
  freshness: "fresh" | "aging" | "stale" | "unknown";
  action: InventoryAction;
  reasons: string[];
}

const SITE = "https://www.veximtrade.com";

function blocksOf(content: string): Block[] {
  try {
    const parsed = JSON.parse(content || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function stripTags(html: string): string {
  return String(html ?? "").replace(/<[^>]{0,1000}>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

function blockHtml(block: Block): string {
  const d = block.data ?? {};
  if (block.type === "list") return (d.items ?? []).join(" ");
  if (block.type === "table") return (d.content ?? []).flat().join(" ");
  return typeof d.text === "string" ? d.text : "";
}

export function linksOf(blocks: Block[]): string[] {
  const out: string[] = [];
  const re = /<a\s[^>]*href="([^"]+)"/gi;
  for (const block of blocks) {
    const html = blockHtml(block);
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) out.push(m[1]);
  }
  return out;
}

function internalPath(href: string): string | null {
  if (href.startsWith("/")) return href;
  try {
    const url = new URL(href);
    return /(^|\.)veximtrade\.com$/i.test(url.hostname) ? url.pathname : null;
  } catch {
    return null;
  }
}

const BUYER_TERMS = /\b(moq|incoterm|fob|cif|sample|grade|w\d{3}|ww\d{3}|g\/l|asta|packing|packaging|lead time|supplier|exporter|import|buyer|specification|coa|haccp|harvest|crop|price|quotation|rfq|container|shipment)\b/;

export function analyzeInventory(posts: readonly InventoryPost[], ctx: InventoryContext): InventoryRow[] {
  const catById = new Map(ctx.categories.map((c) => [c.id, c]));
  const prepared = posts.map((post) => {
    const blocks = blocksOf(post.content);
    const text = blocks.map((b) => stripTags(blockHtml(b))).join(" ");
    const primaryKeyword = (post.focus_keyword ?? "").trim() || post.title;
    return { post, blocks, text, primaryKeyword, language: ctx.languageOf(post.category) };
  });

  return prepared.map(({ post, blocks, text, primaryKeyword, language }) => {
    const reasons: string[] = [];
    const url = `${SITE}${ctx.pathOf(post)}`;
    const words = text ? text.split(/\s+/).length : 0;
    const h2Count = blocks.filter((b) => b.type === "heading" && Number(b.data?.level) === 2).length;
    const hrefs = linksOf(blocks);
    const internal = hrefs.map(internalPath).filter((p): p is string => p !== null);
    const internalLinks = {
      total: internal.length,
      products: internal.filter((p) => p.startsWith("/products")).length,
      suppliers: internal.filter((p) => p.startsWith("/suppliers")).length,
      rfq: internal.filter((p) => p.startsWith("/rfq")).length,
      blog: internal.filter((p) => p.startsWith("/blog")).length,
    };
    const externalLinks = hrefs.length - internal.length;
    const intent = suggestIntent(primaryKeyword, /\bvs\b/i.test(primaryKeyword) ? "compare" : "guide");
    const categories = (post.related_categories ?? []).map((id) => catById.get(id)?.slug).filter((s): s is string => Boolean(s));

    const lowered = normalizeQuery(`${post.title} ${text}`);
    const buyerHits = (lowered.match(new RegExp(BUYER_TERMS.source, "g")) ?? []).length;
    const buyerRelevance: InventoryRow["buyerRelevance"] = language !== "en" ? "low" : buyerHits >= 8 || categories.length > 0 ? "high" : buyerHits >= 3 ? "medium" : "low";

    // Gần trùng ý định: Jaccard ≥ 0,6 VÀ ít nhất 3 từ có nghĩa chung (tiêu đề hoặc từ khoá chính).
    const duplicateOf = prepared
      .filter((o) => o.post.id !== post.id && o.language === language)
      .map((o) => {
        const best = [intentOverlap(o.post.title, post.title), intentOverlap(o.primaryKeyword, primaryKeyword)].sort((x, y) => y.similarity - x.similarity)[0];
        return { id: o.post.id, title: o.post.title, similarity: best.similarity, shared: best.shared };
      })
      .filter((d) => d.similarity >= 0.6 && d.shared >= 3)
      .sort((a, b) => b.similarity - a.similarity)
      .map(({ id, title, similarity }) => ({ id, title, similarity: Math.round(similarity * 100) / 100 }));

    const matchedKeywords = ctx.keywords
      .filter((k) => k.language === language && (k.assigned_url === url || querySimilarity(k.query, primaryKeyword) >= 0.5 || querySimilarity(k.query, post.title) >= 0.5))
      .map((k) => ({ id: k.id, query: k.query, topic_id: k.topic_id }));

    const conversionGaps: string[] = [];
    if (language === "en") {
      if (internalLinks.products === 0) conversionGaps.push("Chưa có liên kết tới trang sản phẩm/danh mục.");
      const templateRfq = (ctx.templatePaths?.(post.category) ?? []).some((p) => p.startsWith("/rfq"));
      if (internalLinks.rfq === 0 && !templateRfq) conversionGaps.push("Chưa có liên kết gửi yêu cầu báo giá (/rfq).");
      if (categories.length === 0) conversionGaps.push("Chưa gắn ngành hàng liên quan.");
    }

    const ref = post.published_at ?? post.updated_at;
    const ageDays = ref ? Math.floor((ctx.now.getTime() - new Date(ref).getTime()) / 86_400_000) : null;
    const updatedDays = Math.floor((ctx.now.getTime() - new Date(post.updated_at).getTime()) / 86_400_000);
    const freshness: InventoryRow["freshness"] = ageDays === null ? "unknown" : updatedDays <= 90 ? "fresh" : updatedDays <= 270 ? "aging" : "stale";
    const timeSensitive = /\b(20\d{2}|harvest|crop|season|price|update|outlook|market)\b/i.test(post.title);

    // Quy tắc theo thứ tự ưu tiên; mọi lý do đều được ghi lại để người biên tập kiểm.
    let action: InventoryAction = "KEEP";
    if (!post.meta_description || !post.focus_keyword) reasons.push("Thiếu meta description hoặc từ khoá chính.");
    if (words < 300) reasons.push(`Bài ngắn (${words} từ).`);
    if (h2Count < 2) reasons.push("Ít hơn 2 tiêu đề H2.");
    if (duplicateOf.length) reasons.push(`Ý định gần trùng với ${duplicateOf.length} bài khác.`);
    if (timeSensitive && freshness !== "fresh") reasons.push("Chủ đề theo thời điểm nhưng đã lâu chưa cập nhật.");
    reasons.push(...conversionGaps);

    if (blocks.length === 0) {
      action = "REVIEW";
      reasons.unshift("Không đọc được nội dung khối.");
    } else if (duplicateOf.length > 0) action = "MERGE";
    else if (timeSensitive && freshness === "stale") action = "REVIEW";
    else if (words < 300 || h2Count < 2) action = "EXPAND";
    else if (!post.meta_description || !post.focus_keyword || conversionGaps.length > 0 || (timeSensitive && freshness === "aging")) action = "OPTIMIZE";

    if (action === "KEEP") reasons.push("Đủ cấu trúc, có liên kết chuyển đổi, không trùng ý định.");

    return {
      id: post.id, title: post.title, url, language, primaryKeyword,
      primaryKeywordSource: post.focus_keyword?.trim() ? "focus_keyword" : "title",
      intent, categories, buyerRelevance, words, h2Count, internalLinks, externalLinks, linkedPaths: [...new Set(internal.map((p) => p.replace(/[?#].*$/, "").replace(/\/$/, "") || "/"))],
      duplicateOf, matchedKeywords, conversionGaps, ageDays, freshness, action, reasons,
    };
  });
}

export function summarizeInventory(rows: readonly InventoryRow[]) {
  const by = <K extends string>(pick: (r: InventoryRow) => K) => rows.reduce<Record<string, number>>((acc, r) => {
    acc[pick(r)] = (acc[pick(r)] ?? 0) + 1;
    return acc;
  }, {});
  return {
    total: rows.length,
    byAction: by((r) => r.action),
    byLanguage: by((r) => r.language),
    byRelevance: by((r) => r.buyerRelevance),
    byFreshness: by((r) => r.freshness),
    withoutProductLinks: rows.filter((r) => r.language === "en" && r.internalLinks.products === 0).length,
    /** Không có /rfq trong thân bài (khuôn trang có thể vẫn có khối CTA riêng). */
    withoutRfqLinks: rows.filter((r) => r.language === "en" && r.internalLinks.rfq === 0).length,
    duplicateIntent: rows.filter((r) => r.duplicateOf.length > 0).length,
  };
}
