/**
 * Dựng ngữ cảnh brief từ dữ liệu ĐÃ CÔNG KHAI (file thuần; phần đọc dữ liệu ở lib/seo-agent/evidence.ts).
 *
 * - Nguồn nội bộ: chỉ trường công khai của listing (lớp public catalog) và nhãn xác thực tính bằng
 *   logic công khai hiện có (verifiedAttributes). Không dùng `verified_at` của NCC làm huy hiệu.
 * - Không có RFQ, tin nhắn, liên hệ, file chứng nhận hay ghi chú nội bộ.
 * - Nguồn ngoài: văn bản máy chủ vừa tải qua lớp URL an toàn; bị coi là dữ liệu không tin cậy.
 */

import { createHash } from "node:crypto";
import type { BriefContext, DuplicateAssessment, EvidenceSource } from "@/lib/seo-agent/brief";
import { detectInjection } from "@/lib/seo-agent/brief";
import { categoryUrl, normalizeQuery, querySimilarity, SITE_ORIGIN, veximPublicUrl } from "@/lib/seo-agent/keywords";

export interface PublicListing {
  id: string;
  name: string;
  grades: string[];
  moq: string;
  moqUnit: string | null;
  moqMtEquivalent: number | null;
  leadTimeText: string;
  incoterm: string | null;
  attributes: Record<string, string>;
  province: string;
  rawMaterialRegion: string;
  samples: boolean;
  supplierName: string;
  supplierSlug: string | null;
  /** Nhãn đã xác thực theo logic công khai (verifiedAttributes). */
  verifiedLabels: string[];
  /** Tên chứng nhận đã công khai, còn hạn (do lớp public catalog trả). */
  certificates: string[];
  isDemo: boolean;
}

export interface ExternalPage {
  url: string;
  title: string;
  text: string;
  fetchedAt: string;
}

export interface PostRef {
  id: string;
  title: string;
  focus_keyword: string | null;
  status: string;
  url: string | null;
}

export interface KeywordRef {
  id: string;
  query: string;
  language: string;
  editorial_status: string;
}

export interface ContextInput {
  keyword: { id: string; topic_id: string | null; query: string; format: string; language: string; buyer_question: string | null; required_evidence: string | null; assigned_url: string | null };
  category: { slug: string; name: string } | null;
  listings: PublicListing[];
  posts: PostRef[];
  otherKeywords: KeywordRef[];
  externalPages: ExternalPage[];
  unreachable: string[];
  today: string;
  maxListings?: number;
}

const SIMILAR = 0.5;

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** JSON có thứ tự khoá cố định để băm bằng chứng ổn định. */
export function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  return `{${Object.keys(value as Record<string, unknown>).sort().map((k) => `${JSON.stringify(k)}:${stableJson((value as Record<string, unknown>)[k])}`).join(",")}}`;
}

/** Cửa sổ văn bản quanh các từ của truy vấn, tối đa `max` ký tự (giảm token, giảm bề mặt chèn lệnh). */
export function relevantExcerpt(text: string, query: string, max = 3000): string {
  const words = normalizeQuery(query).split(" ").filter((w) => w.length >= 3);
  const sentences = text.split(/(?<=[.!?])\s+/);
  const scored = sentences.map((s, i) => ({ i, s, score: words.filter((w) => s.toLowerCase().includes(w)).length })).filter((x) => x.score > 0);
  const picked = new Set<number>();
  for (const x of scored.sort((a, b) => b.score - a.score)) {
    picked.add(x.i);
    if ([...picked].reduce((n, i) => n + sentences[i].length, 0) > max) break;
  }
  const out = [...picked].sort((a, b) => a - b).map((i) => sentences[i]).join(" ");
  return (out || text).slice(0, max);
}

export function buildBriefContext(input: ContextInput): { context: BriefContext; evidenceHash: string } {
  const { keyword, category, today } = input;
  const catUrl = category ? categoryUrl(category.slug) : SITE_ORIGIN;
  const listings = input.listings.filter((l) => !l.isDemo).slice(0, input.maxListings ?? 8);

  const sources: EvidenceSource[] = [];
  if (category) {
    sources.push({
      id: "V0", kind: "vexim_public", url: catUrl, locator: `${category.name} category page`, accessed: today, state: "checked",
      facts: { category: category.name, published_listings: listings.length },
    });
  }
  listings.forEach((l, i) => {
    const url = `${SITE_ORIGIN}/products/${category?.slug ?? "all"}/${l.id}`;
    const moqKg = l.moqMtEquivalent !== null && Number.isFinite(l.moqMtEquivalent) ? Math.round(l.moqMtEquivalent * 1000 * 1000) / 1000 : null;
    sources.push({
      id: `V${i + 1}`, kind: "vexim_public", url, locator: `${l.name} / listing`, accessed: today, state: "checked",
      productName: l.name, moqKg, incoterm: l.incoterm, certificates: l.certificates, verified: l.verifiedLabels,
      facts: {
        product: l.name,
        grades: l.grades.length ? l.grades : "not stated",
        moq: l.moq ? `${l.moq} ${l.moqUnit ?? ""}`.trim() : "not stated",
        lead_time: l.leadTimeText || "not stated",
        incoterm: l.incoterm ?? "not stated",
        attributes: l.attributes,
        province: l.province || "not stated",
        raw_material_region: l.rawMaterialRegion || "not stated",
        samples: l.samples ? "samples available" : "not stated",
        supplier: l.supplierName,
        verified_by_vexim: l.verifiedLabels.length ? l.verifiedLabels : "none published",
        certificates_published: l.certificates.length ? l.certificates : "none published",
      },
    });
  });

  const isolatedSources: BriefContext["isolatedSources"] = input.unreachable.map((url) => ({ url, reason: "Không tải được nguồn (link hỏng hoặc bị chặn)." }));
  let e = 0;
  for (const page of input.externalPages) {
    const injected = detectInjection(page.text);
    if (injected) {
      isolatedSources.push({ url: page.url, reason: `Nguồn chứa câu lệnh nhắm vào AI ("${injected}"); đã cách ly.` });
      continue;
    }
    e += 1;
    sources.push({
      id: `E${e}`, kind: "external", url: page.url, locator: page.title.slice(0, 120) || new URL(page.url).hostname,
      accessed: page.fetchedAt.slice(0, 10), state: "checked", excerpt: relevantExcerpt(page.text, keyword.query),
    });
  }

  const published = input.posts.filter((p) => p.status === "published" && p.url);
  const sim = (p: PostRef) => Math.max(querySimilarity(keyword.query, p.title), p.focus_keyword ? querySimilarity(keyword.query, p.focus_keyword) : 0);
  const best = <T,>(items: T[], score: (x: T) => number) => items.map((x) => ({ x, s: score(x) })).filter((v) => v.s >= SIMILAR).sort((a, b) => b.s - a.s)[0];
  const pub = best(published, sim);
  const draft = best(input.posts.filter((p) => p.status !== "published"), sim);
  const queued = best(input.otherKeywords.filter((k) => k.id !== keyword.id && k.language === keyword.language && ["approved", "briefed"].includes(k.editorial_status)), (k) => normalizeQuery(k.query) === normalizeQuery(keyword.query) ? 1 : querySimilarity(k.query, keyword.query) >= 0.8 ? querySimilarity(k.query, keyword.query) : 0);
  const assigned = veximPublicUrl(keyword.assigned_url);
  const duplicate: DuplicateAssessment = {
    checked: true,
    publishedMatch: pub ? { url: pub.x.url!, title: pub.x.title, similarity: Math.round(pub.s * 100) / 100 } : null,
    draftMatch: draft ? { id: draft.x.id, title: draft.x.title, similarity: Math.round(draft.s * 100) / 100 } : null,
    queueMatch: queued ? { keywordId: queued.x.id, query: queued.x.query, reason: queued.s === 1 ? "same normalized query" : "near-identical query" } : null,
    categoryPage: category ? catUrl : null,
  };

  const listingUrls = sources.filter((s) => s.kind === "vexim_public").map((s) => s.url);
  const supplierUrls = listings.filter((l) => l.supplierSlug).map((l) => `${SITE_ORIGIN}/suppliers/${l.supplierSlug}`);
  const approvedCtaUrls = [...new Set([...listingUrls, ...supplierUrls, `${SITE_ORIGIN}/rfq`, ...(assigned ? [assigned] : [])])];
  const internalLinks = [
    ...(category ? [{ url: catUrl, title: category.name }] : []),
    ...published.filter((p) => sim(p) >= 0.25 && p !== pub?.x).slice(0, 5).map((p) => ({ url: p.url!, title: p.title })),
    ...supplierUrls.slice(0, 3).map((url, i) => ({ url, title: listings.filter((l) => l.supplierSlug)[i]?.supplierName ?? url })),
  ];

  const context: BriefContext = {
    topicId: keyword.topic_id ?? `KW-${keyword.id.slice(0, 8)}`,
    query: keyword.query,
    format: keyword.format,
    buyerQuestion: keyword.buyer_question,
    requiredEvidence: keyword.required_evidence,
    categoryUrl: catUrl,
    assignedUrl: assigned,
    sources,
    approvedCtaUrls,
    internalLinks,
    duplicate,
    isolatedSources,
    today,
  };
  // Băm bằng chứng: dữ kiện listing + nội dung nguồn ngoài (không gồm ngày truy cập, để so được giữa hai lần).
  const evidenceHash = sha256(stableJson(sources.map((s) => ({ id: s.id, url: s.url, facts: s.facts ?? null, excerpt: s.excerpt ? sha256(s.excerpt) : null }))));
  return { context, evidenceHash };
}
