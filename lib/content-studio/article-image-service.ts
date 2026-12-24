import "server-only";

import { randomUUID } from "node:crypto";
import sharp from "sharp";

import { generateStudioImage, type StudioImageDeps } from "@/lib/ai/studio-image";
import { runStudioAi, type StudioAiRequest, type StudioAiResult } from "@/lib/ai/studio-openai";
import {
  aiCoverPrompt, articleSections, IMAGE_PICK_INSTRUCTIONS, IMAGE_PICK_SCHEMA, IMAGE_PROMPT_VERSION, insertArticleImages,
  parseImagePick, photoCaption, pickCandidates, type ImageCandidate, type PlacedImage,
} from "@/lib/content-studio/article-images";
import { postFingerprintFromStored } from "@/lib/content-studio/editorial-rules";
import { categoryName, loadOpportunityContext, publicProductsIn } from "@/lib/content-opportunities/service";
import { getStore } from "@/lib/db";
import type { DataStore } from "@/lib/db/types";
import { optimizeBlogImage } from "@/lib/media/blog-image";
import { getObject, putObject } from "@/lib/media/storage";
import type { Post } from "@/lib/types";

/**
 * Hình ảnh cho bài nháp AI. Chỉ chạy với bài nháp, không bao giờ sửa bài đang công khai.
 * Nguồn của từng ảnh được lưu ở `ai_review.images` để tìm lại bài khi nhà cung cấp muốn gỡ ảnh.
 */

export type ImageResult = { ok: true; placed: number; cover: boolean; message: string } | { ok: false; message: string };

export interface ImageDeps {
  store?: DataStore;
  now?: Date;
  runAi?: (req: StudioAiRequest) => Promise<StudioAiResult>;
  readObject?: (path: string) => Promise<{ data: Uint8Array } | null>;
  writeObject?: (path: string, data: Uint8Array, mime: string) => Promise<unknown>;
}

interface Actor { email: string; name: string | null }

/** Nguồn một ảnh đang dùng trong bài. */
export interface ArticleImageRecord {
  role: "cover" | "body";
  url: string;
  source: "product" | "ai";
  media_id?: string;
  product_id?: string;
  supplier_id?: string;
  added_at: string;
}

const PREVIEW_SIDE = 512;

function reviewOf(post: Post): Record<string, unknown> {
  return (post.ai_review ?? {}) as Record<string, unknown>;
}

function fingerprint(post: Post): string {
  const cta = reviewOf(post).cta_url;
  return postFingerprintFromStored(post, [], typeof cta === "string" ? cta : null);
}

function recordsOf(post: Post): ArticleImageRecord[] {
  const list = reviewOf(post).images;
  return Array.isArray(list) ? (list as ArticleImageRecord[]) : [];
}

/** Ghi ảnh vào bài. Nếu bài chưa ai sửa từ lúc AI viết thì mốc so sánh đi theo, để lần viết lại không coi ảnh là người sửa. */
async function savePost(store: DataStore, post: Post, patch: Partial<Pick<Post, "content" | "featured_image" | "featured_image_alt">>, images: ArticleImageRecord[]): Promise<void> {
  const review = reviewOf(post);
  const untouched = review.generated_fingerprint === fingerprint(post);
  const next = { ...post, ...patch } as Post;
  await store.updatePost(post.id, {
    ...patch,
    ai_review: { ...review, images, ...(untouched ? { generated_fingerprint: fingerprint(next) } : {}) },
  });
}

async function editableDraft(store: DataStore, postId: string): Promise<Post | string> {
  const post = await store.getPost(postId);
  if (!post || post.origin !== "ai") return "Không tìm thấy bản nháp AI.";
  if (post.status !== "draft") return "Chỉ thêm ảnh tự động khi bài còn là bản nháp.";
  if (reviewOf(post).state !== "ready") return "Bài đang được viết. Chờ viết xong rồi thử lại.";
  return post;
}

async function candidatesFor(store: DataStore, post: Post, today: string): Promise<{ productName: string; candidates: ImageCandidate[] }> {
  const ctx = await loadOpportunityContext(store);
  const category = ctx.categories.find((c) => (post.related_categories ?? []).includes(c.id));
  if (!category) return { productName: "", candidates: [] };
  const products = publicProductsIn(ctx, category.slug).map((p) => ({
    id: p.id, path: `/products/${category.slug}/${p.id}`, name: (p.display_name || p.name).trim(),
    supplierId: p.supplier_id, supplierName: ctx.supplierNames.get(p.supplier_id) ?? "",
  })).filter((p) => p.supplierName);
  if (products.length === 0) return { productName: categoryName(category), candidates: [] };
  const media = await store.listMediaForProducts(products.map((p) => p.id));
  const cited = products.filter((p) => post.content.includes(p.id)).map((p) => p.id);
  return { productName: categoryName(category), candidates: pickCandidates(products, media as Parameters<typeof pickCandidates>[1], cited, today) };
}

/** Để AI xem ảnh sản phẩm cùng ngành, chọn ảnh hợp từng mục, rồi chèn vào bản nháp. */
export async function addProductPhotos(postId: string, actor: Actor, deps: ImageDeps = {}): Promise<ImageResult> {
  const store = deps.store ?? getStore();
  const now = deps.now ?? new Date();
  const read = deps.readObject ?? getObject;
  const write = deps.writeObject ?? putObject;
  const post = await editableDraft(store, postId);
  if (typeof post === "string") return { ok: false, message: post };

  const { productName, candidates } = await candidatesFor(store, post, now.toISOString().slice(0, 10));
  const previews = (await Promise.all(candidates.map(async (candidate) => {
    try {
      const object = await read(candidate.previewPath);
      if (!object) return null;
      const jpeg = await sharp(object.data).rotate().resize({ width: PREVIEW_SIDE, height: PREVIEW_SIDE, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 75 }).toBuffer();
      return { candidate, dataUrl: `data:image/jpeg;base64,${jpeg.toString("base64")}` };
    } catch {
      return null;
    }
  }))).filter((p): p is NonNullable<typeof p> => p !== null);
  if (previews.length === 0) return { ok: false, message: "Ngành này chưa có ảnh sản phẩm đủ lớn. Tải ảnh lên, hoặc tạo ảnh bìa minh họa bằng AI." };

  const sections = articleSections(post.content);
  const usable = previews.map((p) => p.candidate);
  const ai = await (deps.runAi ?? ((req) => runStudioAi(req, { store })))({
    feature: "writing",
    instructions: IMAGE_PICK_INSTRUCTIONS,
    input: JSON.stringify({
      article: post.title, summary: post.excerpt, product: productName,
      sections: sections.map((heading, i) => ({ section: i + 1, heading })),
      photos: usable.map((c, i) => ({ label: `I${i + 1}`, listing: c.productName })),
    }),
    images: previews.map((p, i) => ({ label: `I${i + 1}`, dataUrl: p.dataUrl })),
    schemaName: "article_photos",
    schema: IMAGE_PICK_SCHEMA,
    maxOutputTokens: 4000,
    timeoutMs: 60_000,
    noRetry: true,
    postId,
    actorName: actor.name,
  });
  if (!ai.ok) return { ok: false, message: ai.message };
  const pick = parseImagePick(ai.text, usable, sections.length);
  if (!pick) return { ok: false, message: "AI chọn ảnh chưa đúng định dạng. Vui lòng thử lại." };
  if (!pick.cover && pick.placements.length === 0) return { ok: false, message: "AI đã xem ảnh sản phẩm nhưng không có ảnh nào đủ rõ cho bài này. Hãy tự tải ảnh lên." };

  // Chép ảnh sang kho ảnh bài viết: đổi sang WebP, bỏ dữ liệu vị trí trong ảnh, và ảnh không mất khi sản phẩm bị sửa.
  const copy = async (candidate: ImageCandidate): Promise<{ url: string; width: number; height: number } | null> => {
    try {
      const object = await read(candidate.storagePath);
      if (!object) return null;
      const image = await optimizeBlogImage(object.data, "image/jpeg");
      const { width, height } = await sharp(image.data).metadata();
      const rel = `blog/${randomUUID()}.${image.ext}`;
      await write(rel, image.data, image.mime);
      return { url: `/blog-media/${rel}`, width: width ?? 0, height: height ?? 0 };
    } catch {
      return null;
    }
  };
  const added_at = now.toISOString();
  const record = (role: ArticleImageRecord["role"], url: string, c: ImageCandidate): ArticleImageRecord =>
    ({ role, url, source: "product", media_id: c.mediaId, product_id: c.productId, supplier_id: c.supplierId, added_at });

  const placed: PlacedImage[] = [];
  const records: ArticleImageRecord[] = [];
  for (const p of pick.placements) {
    const copied = await copy(p.candidate);
    if (!copied) continue;
    placed.push({ section: p.section, url: copied.url, width: copied.width, height: copied.height, alt: p.alt, caption: photoCaption(p.candidate.supplierName), href: p.candidate.productPath });
    records.push(record("body", copied.url, p.candidate));
  }

  // Đọc lại bài: người dùng có thể đã sửa trong lúc AI xem ảnh.
  const latest = await editableDraft(store, postId);
  if (typeof latest === "string") return { ok: false, message: latest };
  if (latest.content !== post.content) return { ok: false, message: "Bài vừa được sửa nên chưa chèn ảnh. Tải lại trang rồi thử lại." };
  const oldCover = recordsOf(latest).find((r) => r.role === "cover");
  const mayReplaceCover = !latest.featured_image || (oldCover?.source === "product" && oldCover.url === latest.featured_image);
  const cover = pick.cover && mayReplaceCover ? await copy(pick.cover.candidate) : null;
  if (cover && pick.cover) records.push(record("cover", cover.url, pick.cover.candidate));
  else if (oldCover) records.push(oldCover);
  if (placed.length === 0 && !cover) return { ok: false, message: "Không đọc được ảnh gốc của sản phẩm. Vui lòng thử lại." };

  await savePost(store, latest, {
    content: insertArticleImages(latest.content, placed),
    ...(cover && pick.cover ? { featured_image: cover.url, featured_image_alt: pick.cover.alt } : {}),
  }, records);
  await store.addAuditLog({
    actor_email: actor.email, entity: "post", entity_id: postId, action: "content_studio.product_photos_added",
    before: null, after: { placed: placed.length, cover: Boolean(cover), prompt_version: IMAGE_PROMPT_VERSION },
  }).catch(() => undefined);
  return { ok: true, placed: placed.length, cover: Boolean(cover), message: `Đã chèn ${placed.length} ảnh sản phẩm${cover ? " và ảnh bìa" : ""}. Xem lại từng ảnh trước khi duyệt.` };
}

/** Ghi vào tệp ảnh rằng ảnh do AI tạo, theo chuẩn IPTC mà Google và các nền tảng đọc được. */
const AI_XMP = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"><Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType></rdf:Description></rdf:RDF></x:xmpmeta>`;

/** Tạo ảnh bìa minh họa bằng AI. Chỉ chạy khi người dùng bấm. */
export async function createAiCover(postId: string, actor: Actor, deps: ImageDeps & Pick<StudioImageDeps, "fetchImpl" | "apiKey"> = {}): Promise<ImageResult> {
  const store = deps.store ?? getStore();
  const now = deps.now ?? new Date();
  const post = await editableDraft(store, postId);
  if (typeof post === "string") return { ok: false, message: post };
  const categories = await store.listCategories();
  const category = categories.find((c) => (post.related_categories ?? []).includes(c.id));
  if (!category) return { ok: false, message: "Chọn ngành hàng cho bài trước khi tạo ảnh bìa." };

  const image = await generateStudioImage({ prompt: aiCoverPrompt(categoryName(category), post.title), postId, actorName: actor.name }, { store, fetchImpl: deps.fetchImpl, apiKey: deps.apiKey });
  if (!image.ok) return image;
  const webp = new Uint8Array(await sharp(image.bytes).withXmp(AI_XMP).webp({ quality: 82 }).toBuffer());
  const rel = `blog/ai-${randomUUID()}.webp`;
  await (deps.writeObject ?? putObject)(rel, webp, "image/webp");

  const latest = await editableDraft(store, postId);
  if (typeof latest === "string") return { ok: false, message: latest };
  const url = `/blog-media/${rel}`;
  await savePost(store, latest, { featured_image: url, featured_image_alt: `Illustration of ${categoryName(category).toLowerCase()}` }, [
    ...recordsOf(latest).filter((r) => r.role !== "cover"), { role: "cover", url, source: "ai", added_at: now.toISOString() },
  ]);
  await store.addAuditLog({
    actor_email: actor.email, entity: "post", entity_id: postId, action: "content_studio.ai_cover_created",
    before: null, after: { url, cost_usd: image.costUsd, prompt_version: IMAGE_PROMPT_VERSION },
  }).catch(() => undefined);
  return { ok: true, placed: 0, cover: true, message: "Đã tạo ảnh bìa minh họa. Trang bài viết sẽ hiện ghi chú ảnh do AI tạo." };
}

