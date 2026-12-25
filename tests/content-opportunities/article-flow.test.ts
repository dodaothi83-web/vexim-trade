import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { StudioAiRequest, StudioAiResult } from "@/lib/ai/studio-openai";
import type { DataStore } from "@/lib/db/types";
import type { Post } from "@/lib/types";
import { cleanDraftText, draftContentJson, parseDraftOutput } from "@/lib/content-opportunities/draft-rules";
import { hasHarvest, industryReadiness, inferCategorySlugs, pickEvidenceProducts } from "@/lib/content-opportunities/industry";
import { subtopicsFor } from "@/lib/content-opportunities/clusters";
import { keywordKey } from "@/lib/content-opportunities/normalize";
import { parseWebFacts } from "@/lib/content-opportunities/web-research";
import { decideReview, runDeterministicChecks, unsupportedNumbers, type ReviewInput } from "@/lib/content-studio/editorial-rules";
import { extractWebSources } from "@/lib/content-studio/ai-core";
import { blocksToHTML } from "@/lib/blocks-to-html";
import { DEFAULT_BLOG_CATEGORY } from "@/lib/blog/blog-categories";

let store: DataStore;
let flow: typeof import("@/lib/content-opportunities/article-flow");
let service: typeof import("@/lib/content-opportunities/service");
let suggestions: typeof import("@/lib/content-opportunities/topic-suggestions");
let kb: ReturnType<typeof import("@/lib/seo-kb/kb-loader").loadKnowledgeBase>;
const who = { email: "qa@vexim.test", name: "QA" };

before(async () => {
  const repoRoot = process.cwd();
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "co-flow-")));
  kb = (await import("@/lib/seo-kb/kb-loader")).loadKnowledgeBase(path.join(repoRoot, "docs/seo-knowledge-base"));
  store = (await import("@/lib/db/local")).localStore;
  service = await import("@/lib/content-opportunities/service");
  flow = await import("@/lib/content-opportunities/article-flow");
  suggestions = await import("@/lib/content-opportunities/topic-suggestions");
});

const para = (text: string) => ({ type: "paragraph", text, items: [] as string[], rows: [] as string[][] });
const BASE = {
  title: "Kraft paper bag specification for a first order",
  excerpt: "What to write in the purchase request so quotes can be compared.",
  meta_title: "Kraft paper bag specification",
  meta_description: "How to write a kraft paper bag specification so that quotes from two suppliers can be compared on one basis.",
  source_ids: ["P1"],
};

test("Bài viết có bảng, danh sách, câu hỏi thường gặp và liên kết thật trên trang công khai", () => {
  const parsed = parseDraftOutput(JSON.stringify({
    ...BASE,
    sections: [
      { heading: "Compare paper weights", blocks: [para("Compare suppliers and listings before you ask for a sample."), { type: "table", text: "", items: [], rows: [["Bag", "Load"], ["Small", "2 kg"]] }] },
      { heading: "Send the request", blocks: [{ type: "steps", text: "", rows: [], items: ["State the size.", "State the paper weight."] }] },
    ],
    faq: [{ question: "What does gsm mean?", answer: "Grams per square metre of paper." }],
    links: [{ anchor: "Compare suppliers and listings", url: "/products/kraft" }, { anchor: "sample", url: "https://not-allowed.example" }],
  }), ["P1"], ["/products/kraft"]);
  assert.equal(parsed.ok, true, JSON.stringify(parsed));
  if (!parsed.ok) return;
  const html = blocksToHTML(JSON.parse(draftContentJson(parsed.value)));
  assert.match(html, /<table/);
  assert.match(html, /<ol/);
  assert.match(html, /<h3[^>]*>[^<]*What does gsm mean/);
  assert.match(html, /<a href="\/products\/kraft"[^>]*>Compare suppliers and listings<\/a>/);
  assert.doesNotMatch(html, /not-allowed|\]\(/);
});

test("Làm sạch câu chữ: bỏ gạch ngang dài, giữ khoảng số, không mất đơn vị tiền", () => {
  assert.equal(cleanDraftText("W320 means 300–320 kernels — per pound."), "W320 means 300 to 320 kernels, per pound.");
  assert.equal(cleanDraftText("From $1,500 to $1,900 per ton"), "From USD 1,500 to USD 1,900 per ton");
});

test("Điều kiện dữ liệu dùng chung cho mọi ngành: thiếu gì báo rõ cái đó", () => {
  const full = (s: string) => ({ supplier_id: s, spec: "80 gsm", packaging: "carton", moq: "5000 pcs" });
  assert.equal(industryReadiness([full("a"), full("a"), full("b")], 5).ready, true);
  const oneSupplier = industryReadiness([full("a"), full("a"), full("a")], 5);
  assert.equal(oneSupplier.ready, false);
  assert.match(oneSupplier.missing.join(" "), /2 nhà cung cấp/);
  const noMoq = industryReadiness(Array.from({ length: 20 }, () => ({ ...full("a"), moq: null })), 0);
  assert.match(noMoq.missing.join(" "), /20 sản phẩm thiếu MOQ/);
  const picked = pickEvidenceProducts([full("a"), full("a"), { ...full("c"), moq: null }, full("b")], 3);
  assert.deepEqual(picked.map((p) => p.supplier_id), ["a", "b", "c"]);
});

test("Ngành không có mùa thu hoạch thì không có chủ đề thời vụ", () => {
  assert.equal(subtopicsFor({ hasHarvest: false }).some((s) => s.key === "season"), false);
  assert.equal(subtopicsFor({ hasHarvest: true }).some((s) => s.key === "season"), true);
  const parent = { id: "p", parent_id: null, harvest: { windows: [{}] } };
  const child = { id: "c", parent_id: "p", harvest: null };
  const bag = { id: "b", parent_id: null, harvest: null };
  const all = [parent, child, bag] as unknown as Parameters<typeof hasHarvest>[1];
  assert.equal(hasHarvest(all[1], all), true);
  assert.equal(hasHarvest(all[2], all), false);
});

test("Bài chưa gắn ngành vẫn được nhận ra là cùng ngành, ở cả ngành mới", () => {
  const cats = [
    { id: "1", parent_id: null, slug: "cashew-kernels", name: "Cashew kernels" },
    { id: "2", parent_id: "1", slug: "raw-cashew-kernels", name: "Raw cashew kernels" },
    { id: "3", parent_id: null, slug: "kraft-paper-bags", name: "Kraft paper bags" },
  ];
  assert.deepEqual(inferCategorySlugs(keywordKey("Vietnamese cashew kernel packaging"), cats), ["cashew-kernels", "raw-cashew-kernels"]);
  assert.deepEqual(inferCategorySlugs(keywordKey("Kraft paper bag printing colours"), cats), ["kraft-paper-bags"]);
  assert.deepEqual(inferCategorySlugs(keywordKey("Global shipping costs"), cats), []);
});

test("Nguồn ngoài: chỉ nhận trang công cụ tìm kiếm đã đọc; địa chỉ tự viết và sàn thương mại bị bỏ", () => {
  const visited = extractWebSources({ output: [
    { type: "web_search_call", action: { sources: [{ url: "https://www.iso.org/standard/1.html?utm_source=openai" }, { url: "https://www.alibaba.com/x" }] } },
    { type: "message", content: [{ type: "output_text", text: "", annotations: [{ type: "url_citation", url: "https://agency.example.gov/rule" }] }] },
  ] });
  const facts = [
    { fact: "The standard defines paper weight in grams per square metre.", url: "https://www.iso.org/standard/1.html", title: "Standard", publisher: "ISO" },
    { fact: "The agency publishes the import procedure online.", url: "https://agency.example.gov/rule", title: "Rule", publisher: "Agency" },
    { fact: "This page was never opened by the search tool.", url: "https://made-up.example/page", title: "x", publisher: "y" },
    { fact: "A marketplace page is not accepted as a source.", url: "https://www.alibaba.com/x", title: "x", publisher: "y" },
  ];
  const out = parseWebFacts(JSON.stringify({ facts }), visited, "2026-12-24");
  assert.deepEqual(out.map((e) => e.url), ["https://www.iso.org/standard/1.html", "https://agency.example.gov/rule"]);
});

function review(text: string, extra: Partial<ReviewInput> = {}): ReturnType<typeof runDeterministicChecks> {
  return runDeterministicChecks({
    title: "A title", excerpt: "x", metaTitle: "x", metaDescription: "x".repeat(100), slug: "a-title", blocks: [{ location: "Đoạn 1", kind: "paragraph", text }],
    ctaUrl: "u", allowedUrls: new Set(["u"]), claims: [{ statement: "s", source_id: "P1", scope: "s", status: "SUPPORTED" }], sources: [], expertApproved: false, ...extra,
  });
}

test("Quy tắc duyệt: câu khuyên hỏi và câu giải thích không bị chặn; kết luận thì vẫn chặn", () => {
  for (const ok of [
    "Ask your customs broker which tariff code applies.",
    "Pesticide residue is the first thing a European buyer will raise.",
    "ASTA publishes the cleanliness specification most US spice buyers refer to.",
    "CIF is higher than FOB because it includes freight and insurance.",
    "The HS code for shelled cashew nuts is 0801.32.0000.",
    "One listing states that the product is ISO 22000 certified.",
  ]) assert.equal(review(ok).some((i) => i.severity === "BLOCK"), false, `${ok} ${JSON.stringify(review(ok))}`);
  for (const bad of [
    "The import duty is 0% for this product.",
    "This supplier is certified for the EU market.",
    "The FOB offer is cheaper than the CIF offer.",
    "Call +84 912 345 678 for a quote.",
  ]) assert.equal(review(bad).some((i) => i.severity === "BLOCK"), true, bad);
});

test("Con số không có trong dữ liệu nguồn bị nêu ra; giá tiền lạ bị chặn; ví dụ tính toán thì không", () => {
  assert.deepEqual(unsupportedNumbers("The bag holds 5 kg and the minimum is 10,000 pieces.", "holds 5 kg"), ["10,000 pieces"]);
  assert.deepEqual(unsupportedNumbers("For example, 40 bags weigh 200 kg.", ""), []);
  const issues = review("The price is USD 1,500 per ton.", { evidenceText: "nothing" });
  assert.equal(issues.some((i) => i.code === "NUMBER_NOT_IN_SOURCE" && i.severity === "BLOCK"), true);
  const soft = review("The bag holds 7 kg.", { evidenceText: "nothing" });
  assert.equal(decideReview(soft, { buyer_decision: 2, evidence_quality: 2, industry_knowledge: 2, practical_value: 1, reading_experience: 1 }), "HUMAN_REVIEW");
});

/* ---------- Cả luồng, AI giả lập ---------- */

const ok = (value: unknown, webSources: string[] = []): StudioAiResult => ({ ok: true, text: JSON.stringify(value), costUsd: 0.001, usageId: "u", webSources });

const LONG = [
  "Before you decide the order size, confirm the grade, the moisture limit and the lot the supplier will ship.",
  "Compare each supplier on the same basis: the same grade, the same packaging, the same port and the same lead time.",
  "The main risk is a dispute over a lot that was never described. Ask for a sample. Which test method applies? Who pays for the test?",
  "For example, 100 x 25 kg = 2,500 kg. Next step: send the request to two suppliers and confirm the answers in writing.",
];

function articleFor(extra: string) {
  return { ...BASE, title: "Pepper specification for a first order", sections: [
    { heading: "Write the grade first", blocks: LONG.slice(0, 2).map(para) }, { heading: "Settle the risk", blocks: [...LONG.slice(2), extra].filter(Boolean).map(para) },
  ], faq: [], links: [], source_ids: ["P1"] };
}

/** Trả lời theo từng bước, đúng như dịch vụ AI thật được gọi qua mạng. */
function fakeOpenAi(log: string[], opts: { firstDraftBad?: boolean; models?: Record<string, string> } = {}): typeof fetch {
  let drafts = 0;
  return (async (_url: unknown, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { model: string; input: string; text: { format: { name: string } } };
    const name = body.text.format.name;
    log.push(name);
    if (opts.models) opts.models[name] = body.model;
    const input = JSON.parse(body.input) as Record<string, never>;
    let out: unknown;
    if (name === "web_facts") out = { facts: [{ fact: "The association defines bulk density in grams per litre.", url: "https://assoc.example.org/spec", title: "Spec", publisher: "Association" }] };
    else if (name === "opportunity_brief") {
      const evidence = input.evidence as { id: string; url: string; locator: string; accessed: string }[];
      const p = evidence.find((e) => e.id === "P1")!;
      const w = evidence.find((e) => e.id === "W1")!;
      out = {
        version: "1.0", topic_id: input.topic_id, status: "READY", existing_url: null, category_url: input.category_url, query: input.query, related_queries: [],
        buyer: "Importer", decision: "What to write in the request", h1: "Pepper specification for a first order",
        outline: [{ heading: "Write the grade first", answer_goal: "a" }, { heading: "Settle the risk", answer_goal: "b" }],
        sources: [p, w].map((e) => ({ id: e.id, url: e.url, locator: e.locator, accessed: e.accessed, state: "checked" })),
        claims: [{ statement: "One listing states its minimum order.", source_id: "P1", scope: "This listing only" }],
        cta: { label: "Compare listings", url: input.category_url }, blockers: ["Regulatory limits need specialist review."],
      };
    } else if (name === "seo_draft") {
      drafts += 1;
      out = articleFor(opts.firstDraftBad && drafts === 1 ? "This supplier is certified for every market." : "");
    } else out = { scores: { buyer_decision: 2, evidence_quality: 2, industry_knowledge: 1, practical_value: 2, reading_experience: 1 }, issues: [], claim_notes: [] };
    return new Response(JSON.stringify({
      output: [
        { type: "web_search_call", action: { sources: [{ url: "https://assoc.example.org/spec" }] } },
        { type: "message", content: [{ type: "output_text", text: JSON.stringify(out) }] },
      ],
      usage: { input_tokens: 100, output_tokens: 100 },
    }), { status: 200 });
  }) as unknown as typeof fetch;
}

async function readyCategory(): Promise<{ slug: string; id: string }> {
  const ctx = await service.loadOpportunityContext(store);
  const category = ctx.categories.find((c) => c.slug === "pepper")!;
  const suppliers = await store.listSuppliers();
  for (let i = 0; i < 4; i += 1) {
    await store.createProduct({
      supplier_id: suppliers[i % 2].id, name: `Pepper listing ${i}`, category: null, spec: "500 g/l", unit: null, moq: "1 MT", packaging: "25 kg bag",
      ready_for_buyer: true, supplier_review_status: "approved", reviewed_category_slug: category.slug, supplier_originated: false,
    } as never);
  }
  return { slug: category.slug, id: category.id };
}

test("Một lần bấm: lập dàn ý, viết, tự sửa một lần rồi dừng ở chờ người duyệt", async () => {
  const category = await readyCategory();
  const topic = await service.createManualTopic({ query: "how to write a pepper purchase specification", categorySlug: category.slug, format: "guide" }, who, store);
  assert.equal(topic.ok, true, JSON.stringify(topic));
  if (!topic.ok) return;
  const log: string[] = [];
  const models: Record<string, string> = {};
  const deps = { store, kb, apiKey: "k", fetchImpl: fakeOpenAi(log, { firstDraftBad: true, models }) };
  const outline = await flow.prepareOutline(topic.value.id, who, {}, deps);
  assert.equal(outline.ok, true, JSON.stringify(outline));
  if (!outline.ok) return;
  const brief = await store.getSeoBrief(outline.briefId);
  assert.equal(brief?.status, "APPROVED");
  assert.deepEqual(brief?.meta.model_notes, ["Regulatory limits need specialist review."]);
  const written = await flow.writeArticle(outline.briefId, who, deps);
  assert.equal(written.ok, true, JSON.stringify(written));
  if (!written.ok) return;
  const checked = await flow.checkArticle(written.postId, who, deps);
  assert.equal(checked.ok, true, JSON.stringify(checked));
  if (!checked.ok) return;
  assert.equal(checked.rewritten, true);
  const post = (await store.getPost(written.postId)) as Post;
  assert.equal(checked.decision, "HUMAN_REVIEW", JSON.stringify((post.ai_review as { editorial: { issues: unknown } }).editorial.issues));
  assert.deepEqual(log, ["web_facts", "opportunity_brief", "seo_draft", "seo_draft", "editorial_review"]);
  assert.deepEqual(models, { web_facts: "gpt-6-luna", opportunity_brief: "gpt-6-luna", seo_draft: "gpt-6.1-terra", editorial_review: "gpt-6-luna" }, "chỉ bước viết dùng model mạnh hơn");
  assert.equal(post.status, "draft");
  assert.equal(post.category, DEFAULT_BLOG_CATEGORY, "sai mục thì bài đăng xong không mở được");
  assert.deepEqual(post.related_categories, [category.id]);
  assert.equal((post.ai_review as { pending_proposal: unknown }).pending_proposal, null);
  assert.doesNotMatch(post.content, /certified for every market/);
});

test("Ngành thiếu dữ liệu: báo thiếu gì, không gọi AI", async () => {
  const ctx = await service.loadOpportunityContext(store);
  const thin = ctx.categories.find((c) => c.is_published && !service.readinessFor(ctx, c).ready)!;
  const topic = await service.createManualTopic({ query: "unusual question about finishing options", categorySlug: thin.slug, format: "guide" }, who, store);
  assert.equal(topic.ok, true, JSON.stringify(topic));
  if (!topic.ok) return;
  const log: string[] = [];
  const r = await flow.prepareOutline(topic.value.id, who, {}, { store, kb, apiKey: "k", fetchImpl: fakeOpenAi(log) });
  assert.equal(r.ok, false);
  assert.match(r.ok ? "" : r.message, /chưa đủ dữ liệu/);
  assert.deepEqual(log, []);
});

test("Gợi ý chủ đề theo ngành: thêm chủ đề riêng của ngành, bỏ chủ đề trùng", async () => {
  const runAi = async (req: StudioAiRequest) => {
    assert.equal(req.schemaName, "topic_suggestions");
    assert.ok(req.webSearch);
    return ok({ topics: [
      { query: "black pepper density loss after cleaning", buyer_question: "How much weight do I lose if I clean FAQ pepper myself?", intent: "PRODUCT_SPECIFICATION", format: "guide", required_evidence: "x" },
      { query: "how to write a pepper purchase specification", buyer_question: "How do I write the pepper specification?", intent: "PRODUCT_SPECIFICATION", format: "guide", required_evidence: "x" },
      { query: "x", buyer_question: "y", intent: "PRODUCT_SPECIFICATION", format: "guide", required_evidence: "x" },
    ] });
  };
  const r = await suggestions.suggestTopics("pepper", who, { store, runAi });
  assert.deepEqual(r, { ok: true, created: 1, skipped: 2 });
});
