import "server-only";

import { createHash } from "node:crypto";
import { readPublicHtml, publicHttpUrl } from "@/lib/ai/site-signals";
import { blogPostPath } from "@/lib/blog/blog-categories";
import { getStore } from "@/lib/db";
import { listPublicCategoryProducts } from "@/lib/public/product-catalog";
import { buildBriefContext, type ExternalPage, type PublicListing } from "@/lib/seo-agent/brief-context";
import { categorySlugFromUrl, SITE_ORIGIN, type KeywordRecord } from "@/lib/seo-agent/keywords";
import { listKeywords, listSources, upsertSource, type SourceRecord } from "@/lib/seo-agent/phase3-store";
import { verifiedAttributes } from "@/lib/verification-attributes";
import type { Category } from "@/lib/types";

/**
 * Đọc dữ liệu công khai cho Brief Engine.
 *
 * Chỉ dùng lớp public catalog (giống trang /products) và logic xác thực công khai. Không đọc RFQ,
 * tin nhắn, chứng nhận gốc hay hồ sơ riêng. Nguồn ngoài chỉ là các URL do admin thêm ở mục
 * "Nguồn nghiên cứu", được tải lại qua lớp URL an toàn (chặn IP nội bộ, giới hạn redirect,
 * dung lượng, timeout). URL nội bộ của Vexim không được tải theo cách này.
 */

const EXTERNAL_LIMIT = 4;

export function categoryName(category: Pick<Category, "slug" | "name_i18n">): string {
  return category.name_i18n?.en || category.name_i18n?.vi || category.slug;
}

export async function resolveKeywordCategory(keyword: Pick<KeywordRecord, "category_id" | "reference_url">): Promise<Category | null> {
  const store = getStore();
  const categories = await store.listCategories({ publishedOnly: true });
  if (keyword.category_id) {
    const byId = categories.find((c) => c.id === keyword.category_id);
    if (byId) return byId;
  }
  const slug = categorySlugFromUrl(keyword.reference_url);
  return slug ? categories.find((c) => c.slug === slug) ?? null : null;
}

export async function loadListings(category: Category): Promise<PublicListing[]> {
  const products = await listPublicCategoryProducts(category);
  return products.map((p) => ({
    id: p.id,
    name: p.name,
    grades: p.grades,
    moq: p.moq,
    moqUnit: p.moqUnit ?? null,
    moqMtEquivalent: p.moqMtEquivalent,
    leadTimeText: p.leadTimeText,
    incoterm: p.incoterm,
    attributes: p.attributes,
    province: p.province,
    rawMaterialRegion: p.rawMaterialRegion,
    samples: p.samples,
    supplierName: p.supplierName,
    supplierSlug: p.supplierSlug,
    verifiedLabels: verifiedAttributes({ levels: p.verificationSteps, l2Scope: p.l2Scope, certificates: p.certificates }).map((a) => a.label),
    certificates: p.certificates ?? [],
    isDemo: p.isDemo || p.isDemoSupplier,
  }));
}

export function urlHash(url: string): string {
  return createHash("sha256").update(url).digest("hex");
}

/** URL nguồn ngoài hợp lệ: https công khai, không phải domain Vexim (trang Vexim lấy từ database). */
export function externalSourceUrl(raw: string): URL | null {
  const url = publicHttpUrl(raw);
  if (!url || url.protocol !== "https:") return null;
  if (/(^|\.)veximtrade\.com$/i.test(url.hostname)) return null;
  url.hash = "";
  return url;
}

/** Tải lại một nguồn ngoài và cập nhật trạng thái do MÁY CHỦ đặt. */
export async function refreshSource(raw: string, title?: string | null): Promise<{ source: SourceRecord | null; page: ExternalPage | null; error: string | null }> {
  const url = externalSourceUrl(raw);
  if (!url) return { source: null, page: null, error: "URL không hợp lệ: chỉ nhận https công khai, không nhận địa chỉ nội bộ hay trang của Vexim." };
  const page = await readPublicHtml(url.href);
  const fetchedAt = new Date().toISOString();
  const source = await upsertSource({
    url: url.href, url_hash: urlHash(url.href), domain: url.hostname, kind: "external",
    title: (title ?? page?.title ?? null)?.slice(0, 300) ?? null,
    state: page ? "checked" : "pending",
    http_status: page ? 200 : null,
    content_hash: page ? createHash("sha256").update(page.text).digest("hex") : null,
    fetched_at: page ? fetchedAt : null,
    source_updated_at: null,
    last_error: page ? null : "Không tải được trang (link hỏng, bị chặn hoặc không phải HTML).",
  });
  return { source, page: page ? { url: page.url, title: page.title, text: page.text, fetchedAt } : null, error: page ? null : source.last_error };
}

/** Dựng ngữ cảnh + băm bằng chứng cho một keyword từ dữ liệu công khai hiện tại. */
export async function loadBriefContext(keyword: KeywordRecord, options: { fetchExternal: boolean }) {
  const store = getStore();
  const category = await resolveKeywordCategory(keyword);
  const [listings, posts, keywords, sources] = await Promise.all([
    category ? loadListings(category) : Promise.resolve([]),
    store.listPosts(),
    listKeywords(),
    listSources(),
  ]);
  const externalPages: ExternalPage[] = [];
  const unreachable: string[] = [];
  if (options.fetchExternal) {
    const picked = sources.rows.filter((s) => s.kind === "external" && s.state !== "conflict").slice(0, EXTERNAL_LIMIT);
    for (const s of picked) {
      const refreshed = await refreshSource(s.url, s.title);
      if (refreshed.page) externalPages.push(refreshed.page);
      else unreachable.push(s.url);
    }
  }
  const today = new Date().toISOString().slice(0, 10);
  return buildBriefContext({
    keyword,
    category: category ? { slug: category.slug, name: categoryName(category) } : null,
    listings,
    posts: posts.map((p) => ({ id: p.id, title: p.title, focus_keyword: p.focus_keyword, status: p.status, url: p.status === "published" ? `${SITE_ORIGIN}${blogPostPath(p)}` : null })),
    otherKeywords: keywords.rows.map((k) => ({ id: k.id, query: k.query, language: k.language, editorial_status: k.editorial_status })),
    externalPages,
    unreachable,
    today,
  });
}
