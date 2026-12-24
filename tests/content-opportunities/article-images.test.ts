import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

import type { DataStore } from "@/lib/db/types";
import type { PostInput } from "@/lib/types";
import type { StudioAiRequest } from "@/lib/ai/studio-openai";
import {
  articleSections, insertArticleImages, isAiCover, parseImagePick, photoCaption, pickCandidates, type ImageCandidate, type PlacedImage,
} from "@/lib/content-studio/article-images";
import { buildResponsesBody } from "@/lib/content-studio/ai-core";
import { sanitizeContent } from "@/lib/blog/post-payload";
import { blocksToHTML } from "@/lib/blocks-to-html";
import { normalizeBlocksFromStorage } from "@/lib/blog/blocks-from-storage";

const product = (id: string, supplierId: string) => ({ id, path: `/products/pepper/${id}`, name: `Product ${id}`, supplierId, supplierName: `Supplier ${supplierId}` });
const media = (id: string, productId: string, over: Record<string, unknown> = {}) => ({
  id, product_id: productId, owner_type: "product", kind: "image", audience: "buyer", storage_path: `products/${id}.webp`, thumb_path: null, width: 1200, expires_on: null, sort_order: 0, ...over,
});
const candidate = (n: number): ImageCandidate => ({ mediaId: `m${n}`, productId: `p${n}`, productPath: `/products/pepper/p${n}`, productName: `P${n}`, supplierId: "s", supplierName: "ACME", storagePath: `products/m${n}.webp`, previewPath: `products/m${n}.webp` });
const CONTENT = JSON.stringify([
  { id: "h_0", type: "heading", data: { level: 2, text: "Which grade" } }, { id: "p_0_0", type: "paragraph", data: { text: "First." } }, { id: "p_0_1", type: "paragraph", data: { text: "Second." } },
  { id: "h_1", type: "heading", data: { level: 2, text: "Packing" } }, { id: "p_1_0", type: "list", data: { items: ["a", "b"] } },
  { id: "h_faq", type: "heading", data: { level: 2, text: "Frequently asked questions" } },
]);
const placed = (section: number): PlacedImage => ({ section, url: `/blog-media/blog/x${section}.webp`, alt: "Pepper berries in a bowl", caption: photoCaption("ACME"), href: "/products/pepper/p1", width: 1200, height: 900 });

test("Ứng viên: bỏ ảnh nhỏ, nội bộ, hết hạn; sản phẩm bài đã nhắc đứng đầu", () => {
  const out = pickCandidates([product("a", "1"), product("b", "2")], [
    media("a1", "a"), media("small", "a", { width: 500 }), media("internal", "a", { audience: "internal" }), media("old", "a", { expires_on: "2026-01-01" }),
    media("b1", "b"), media("b2", "b", { sort_order: 1 }),
  ], ["b"], "2026-12-24");
  assert.deepEqual(out.map((c) => c.mediaId), ["b1", "a1", "b2"]);
});

test("Lựa chọn của AI: bỏ nhãn lạ, mục sai, ảnh trùng; tối đa một ảnh mỗi mục", () => {
  const pick = parseImagePick(JSON.stringify({ cover: "I1", cover_alt: "Pepper on a table", placements: [
    { image: "I1", section: 1, alt: "reused cover" }, { image: "I2", section: 1, alt: "ok" }, { image: "I3", section: 1, alt: "same section" },
    { image: "I9", section: 2, alt: "unknown" }, { image: "I3", section: 7, alt: "no such section" }, { image: "I3", section: 2, alt: "" },
  ] }), [candidate(1), candidate(2), candidate(3)], 2);
  assert.equal(pick?.cover?.candidate.mediaId, "m1");
  assert.deepEqual(pick?.placements.map((p) => [p.candidate.mediaId, p.section]), [["m2", 1]]);
  assert.equal(parseImagePick("not json", [], 1), null);
});

test("Chèn ảnh sau đoạn đầu của mục, chọn lại không để ảnh trùng, giữ ảnh người dùng thêm", () => {
  assert.deepEqual(articleSections(CONTENT), [{ heading: "Which grade", text: "First." }, { heading: "Packing", text: "" }]);
  const ids = (json: string) => (JSON.parse(json) as { id: string }[]).map((b) => b.id);
  const once = insertArticleImages(CONTENT, [placed(1), placed(2)]);
  assert.deepEqual(ids(once), ["h_0", "p_0_0", "img_auto_1", "p_0_1", "h_1", "p_1_0", "img_auto_2", "h_faq"]);
  const manual = JSON.stringify([...JSON.parse(once), { id: "mine", type: "image", data: { url: "/x.webp" } }]);
  assert.deepEqual(ids(insertArticleImages(manual, [placed(2)])), ["h_0", "p_0_0", "p_0_1", "h_1", "p_1_0", "img_auto_2", "h_faq", "mine"]);
});

test("Ảnh trong bài dẫn tới trang sản phẩm, chỉ nhận đường dẫn sản phẩm của Vexim", () => {
  const html = blocksToHTML(normalizeBlocksFromStorage(sanitizeContent(insertArticleImages(CONTENT, [placed(1)])).json));
  assert.match(html, /<a href="\/products\/pepper\/p1"><img /);
  assert.match(html, /Photo: ACME, from a product listed on Vexim Trade/);
  const bad = sanitizeContent(insertArticleImages(CONTENT, [{ ...placed(1), href: "https://evil.example/products/a/b" }])).json;
  assert.doesNotMatch(bad, /evil/);
});

test("Ảnh AI nhận ra từ tên tệp; ảnh thật thì không", () => {
  assert.equal(isAiCover("/blog-media/blog/ai-fe47d122-864c-44ee-ba0a-222889fc3a23.webp"), true);
  assert.equal(isAiCover("/blog-media/blog/fe47d122-864c-44ee-ba0a-222889fc3a23.webp"), false);
  assert.equal(isAiCover(null), false);
});

test("Yêu cầu có ảnh: mỗi ảnh đi sau nhãn của nó; không có ảnh thì giữ dạng chữ", () => {
  const base = { model: "gpt-6-luna", instructions: "i", input: "text", schemaName: "s", schema: {}, maxOutputTokens: 10 };
  assert.equal(buildResponsesBody(base).input, "text");
  const input = buildResponsesBody({ ...base, images: [{ label: "I1", dataUrl: "data:image/jpeg;base64,AA" }] }).input as { content: { type: string }[] }[];
  assert.deepEqual(input[0].content.map((c) => c.type), ["input_text", "input_text", "input_image"]);
});

/* ------------------------- Luồng đầy đủ với kho cục bộ ------------------------- */

let store: DataStore;
let service: typeof import("@/lib/content-studio/article-image-service");
let png: Uint8Array;
const cwd = process.cwd();
const who = { email: "qa@vexim.test", name: "QA" };

before(async () => {
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "article-images-")));
  store = (await import("@/lib/db/local")).localStore;
  service = await import("@/lib/content-studio/article-image-service");
  png = new Uint8Array(await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#886644" } }).png().toBuffer());
});
after(() => process.chdir(cwd));

async function draftIn(categoryId: string, over: Partial<PostInput> = {}) {
  return store.createPost({
    title: "Which pepper to buy", slug: `p-${Math.random().toString(36).slice(2)}`, excerpt: "x", content: CONTENT, category: "news", related_categories: [categoryId],
    featured_image: null, featured_image_alt: null, meta_title: null, meta_description: null, focus_keyword: null, author_name: null, reviewer_name: null,
    status: "draft", published_at: null, origin: "ai", created_by: "QA", updated_by: "QA", published_by: null, ai_operation_key: `k-${Math.random()}`,
    ai_review: { state: "ready" }, ...over,
  } as PostInput);
}

async function categoryWithProducts() {
  const { loadOpportunityContext, publicProductsIn } = await import("@/lib/content-opportunities/service");
  const ctx = await loadOpportunityContext(store);
  const category = ctx.categories.find((c) => publicProductsIn(ctx, c.slug).length > 0);
  assert.ok(category, "dữ liệu mẫu phải có ngành có sản phẩm công khai");
  return { category, products: publicProductsIn(ctx, category.slug) };
}

test("Chọn ảnh sản phẩm: chép ảnh, chèn vào bài, lưu nguồn, không đụng bài đã đăng", async () => {
  const { category, products } = await categoryWithProducts();
  const fake = { ...store, listMediaForProducts: async () => [media("m1", products[0].id), media("m2", products[0].id, { sort_order: 1 })] } as unknown as DataStore;
  Object.setPrototypeOf(fake, store);
  const written: string[] = [];
  let request: StudioAiRequest | null = null;
  const deps = {
    store: fake, readObject: async () => ({ data: png }), writeObject: async (p: string) => { written.push(p); },
    runAi: async (req: StudioAiRequest) => {
      request = req;
      return { ok: true as const, costUsd: 0.001, usageId: "u", text: JSON.stringify({ cover: "I1", cover_alt: "Pepper berries on a table", placements: [{ image: "I2", section: 1, alt: "Pepper berries close up" }] }) };
    },
  };
  const post = await draftIn(category.id);
  const r = await service.addProductPhotos(post.id, who, deps);
  assert.equal(r.ok, true, r.message);
  const saved = await store.getPost(post.id);
  assert.equal(request!.images?.length, 2);
  assert.equal(request!.noRetry, true);
  assert.equal(written.length, 2);
  assert.ok(saved?.featured_image?.startsWith("/blog-media/blog/"));
  assert.match(saved!.content, /img_auto_1/);
  const images = (saved!.ai_review as { images: { role: string; product_id: string }[] }).images;
  assert.deepEqual(images.map((i) => i.role).sort(), ["body", "cover"]);
  assert.ok(images.every((i) => i.product_id === products[0].id));

  const live = await draftIn(category.id, { status: "published", published_at: new Date().toISOString() });
  assert.equal((await service.addProductPhotos(live.id, who, deps)).ok, false);
});

test("Ảnh bìa AI: tên tệp có dấu ai-, có siêu dữ liệu nguồn AI, ghi chi phí thật; 403 báo cách xử lý", async () => {
  const { category } = await categoryWithProducts();
  const post = await draftIn(category.id);
  let bytes: Uint8Array | null = null;
  const ok = (async () => new Response(JSON.stringify({ data: [{ b64_json: Buffer.from(png).toString("base64") }], usage: { input_tokens: 200, output_tokens: 1000 } }))) as unknown as typeof fetch;
  const r = await service.createAiCover(post.id, who, { store, fetchImpl: ok, apiKey: "k", writeObject: async (_p, data) => { bytes = data; } });
  assert.equal(r.ok, true, r.message);
  assert.equal(isAiCover((await store.getPost(post.id))?.featured_image), true);
  assert.match(Buffer.from(bytes!).toString("latin1"), /trainedAlgorithmicMedia/);

  const denied = (async () => new Response("{}", { status: 403 })) as unknown as typeof fetch;
  const d = await service.createAiCover(post.id, who, { store, fetchImpl: denied, apiKey: "k", writeObject: async () => undefined });
  assert.equal(d.ok, false);
  assert.match(d.message, /xác minh/);
});
