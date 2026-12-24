import { test, before } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

import { suggestInternalLinks, insertLink, replaceLinkUrl, countInternalLinks, type LinkCandidate } from "@/lib/content-studio/internal-links";

const CAND: LinkCandidate[] = [
  { kind: "category", url: "/products/raw-cashew-kernels", title: "Raw cashew kernels", anchors: ["raw cashew kernels"], public: true },
  { kind: "article", url: "/blog/w320-moq-check", title: "W320 MOQ check", anchors: ["W320 MOQ check"], public: true },
  { kind: "article", url: "/blog/draft-only", title: "Draft only", anchors: ["draft article"], public: false },
  { kind: "supplier", url: "/suppliers/acme", title: "Acme", anchors: ["Acme supplier"], public: false },
];
const BLOCKS = [
  { id: "p1", text: "Compare raw cashew kernels before you ask for a quote." },
  { id: "p2", text: "The draft article mentions a draft article. Acme supplier is not public." },
  { id: "p3", text: "Read the W320 MOQ check before a trial order." },
];

test("Chỉ gợi ý URL công khai có trong danh sách; không gợi ý trang nháp hoặc chưa công khai", () => {
  const s = suggestInternalLinks(BLOCKS, CAND);
  assert.ok(s.every((x) => CAND.some((c) => c.url === x.url && c.public)));
  assert.equal(s.some((x) => x.url === "/blog/draft-only"), false);
  assert.equal(s.some((x) => x.url === "/suppliers/acme"), false);
});

test("Anchor phải xuất hiện nguyên văn trong đoạn; mỗi đoạn tối đa một liên kết", () => {
  const s = suggestInternalLinks(BLOCKS, CAND);
  for (const x of s) {
    const block = BLOCKS.find((b) => b.id === x.blockId)!;
    assert.ok(block.text.toLowerCase().includes(x.anchor.toLowerCase()), x.anchor);
  }
  assert.equal(new Set(s.map((x) => x.blockId)).size, s.length);
});

test("Không gợi ý trang chính nó và không gợi ý lặp một URL", () => {
  const s = suggestInternalLinks([{ id: "a", text: "W320 MOQ check and raw cashew kernels." }, { id: "b", text: "Read the W320 MOQ check again." }], CAND, { selfUrl: "/blog/w320-moq-check" });
  assert.equal(s.some((x) => x.url === "/blog/w320-moq-check"), false);
  assert.equal(new Set(s.map((x) => x.url)).size, s.length);
});

test("Giới hạn tổng số gợi ý; không chèn hàng loạt", () => {
  const many: LinkCandidate[] = Array.from({ length: 8 }, (_, i) => ({ kind: "article" as const, url: `/blog/n${i}`, title: `n${i}`, anchors: [`topic ${i}`], public: true }));
  const blocks = many.map((c, i) => ({ id: `b${i}`, text: `Read about ${c.anchors[0]} here.` }));
  assert.ok(suggestInternalLinks(blocks, many).length <= 3);
});

test("Lý do giải thích bằng tiếng Việt; anchor là tiếng Anh", () => {
  const s = suggestInternalLinks(BLOCKS, CAND);
  assert.ok(s.length > 0);
  for (const x of s) {
    assert.match(x.reasonVi, /[À-ỹ]|liên quan|đoạn|trang/i);
    assert.doesNotMatch(x.anchor, /[À-ỹ]/);
  }
});

test("Chèn liên kết: đúng một lần xuất hiện; không lồng vào liên kết sẵn có", () => {
  assert.equal(insertLink("Compare raw cashew kernels now.", "raw cashew kernels", "/products/raw-cashew-kernels"), 'Compare <a href="/products/raw-cashew-kernels">raw cashew kernels</a> now.');
  assert.equal(insertLink("See [raw cashew kernels](/x) here.", "raw cashew kernels", "/y"), null);
  assert.equal(insertLink("Nothing relevant.", "raw cashew kernels", "/y"), null);
});

test("Thay URL giữ nguyên chữ anchor; URL không có thì không thay", () => {
  assert.equal(replaceLinkUrl("See [W320](/blog/old) now.", "/blog/old", "/blog/new"), "See [W320](/blog/new) now.");
  assert.equal(replaceLinkUrl("See W320 now.", "/blog/old", "/blog/new"), null);
});

test("Đếm liên kết nội bộ trong đoạn", () => {
  assert.equal(countInternalLinks("a [x](/a) b [y](https://ext.test) c [z](/c)"), 2);
});

// ---------- Service với store thật (local) ----------
let store: any;
let svc: typeof import("@/lib/content-studio/internal-link-service");
let CONTENT: string;
before(async () => {
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "co-links-")));
  store = (await import("@/lib/db/local")).localStore;
  svc = await import("@/lib/content-studio/internal-link-service");
  CONTENT = JSON.stringify([{ id: "p1", type: "paragraph", data: { text: "Read the W320 MOQ check before a trial order." } }]);
});

async function publishedPost(slug: string, title: string) {
  return store.createPost({
    title, slug, excerpt: "x", content: CONTENT, category: "", featured_image: null, featured_image_alt: null,
    meta_title: null, meta_description: null, focus_keyword: null, author_name: null, reviewer_name: null, status: "published",
    published_at: new Date().toISOString(), origin: "manual", created_by: null, updated_by: null, published_by: null, ai_review: null,
  });
}

test("Ứng viên từ dữ liệu thật: chỉ bài đã đăng; bài nháp không xuất hiện", async () => {
  await publishedPost("pub-linked-1", "Publicly known guide");
  await store.createPost({ title: "Secret draft", slug: "secret-draft-zz", excerpt: null, content: "[]", category: "", featured_image: null, featured_image_alt: null, meta_title: null, meta_description: null, focus_keyword: null, author_name: null, reviewer_name: null, status: "draft", published_at: null, origin: "manual", created_by: null, updated_by: null, published_by: null, ai_review: null });
  const c = await svc.buildLinkCandidates(store);
  assert.ok(c.some((x) => x.title === "Publicly known guide"));
  assert.equal(c.some((x) => x.title === "Secret draft"), false);
});

test("Chèn liên kết: URL không có trong danh sách bị từ chối; URL đúng được chèn", async () => {
  const post = await store.createPost({ title: "Host", slug: "host-links-1", excerpt: null, content: CONTENT, category: "", featured_image: null, featured_image_alt: null, meta_title: null, meta_description: null, focus_keyword: null, author_name: null, reviewer_name: null, status: "draft", published_at: null, origin: "ai", created_by: null, updated_by: null, published_by: null, ai_review: null });
  const bad = await svc.insertInternalLink(post.id, "p1", "W320 MOQ check", "/blog/invented-by-ai", { store });
  assert.equal(bad.ok, false);
  const pub = (await svc.buildLinkCandidates(store)).find((c) => c.anchors.includes("Publicly known guide"))!;
  const ok = await svc.insertInternalLink(post.id, "p1", "W320 MOQ check", pub.url, { store });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  const after = await store.getPost(post.id);
  assert.match(JSON.parse(after.content)[0].data.text, /<a href="[^"]+">W320 MOQ check<\/a>/);
});

test("Thay liên kết: URL mới phải công khai", async () => {
  const post = await store.createPost({ title: "Host2", slug: "host-links-2", excerpt: null, content: JSON.stringify([{ id: "p1", type: "paragraph", data: { text: "See [W320](/blog/old-one) today." } }]), category: "", featured_image: null, featured_image_alt: null, meta_title: null, meta_description: null, focus_keyword: null, author_name: null, reviewer_name: null, status: "draft", published_at: null, origin: "manual", created_by: null, updated_by: null, published_by: null, ai_review: null });
  const r = await svc.replaceInternalLink(post.id, "p1", "/blog/old-one", "/blog/not-published", { store });
  assert.equal(r.ok, false);
});
