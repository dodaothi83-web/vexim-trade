import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { DataStore } from "@/lib/db/types";
import type { Category, Post } from "@/lib/types";
import { parseStudioSettings } from "@/lib/content-studio/settings-core";
import { draftContentJson, type DraftOutput } from "@/lib/content-opportunities/draft-rules";

let store: DataStore;
let roadmap: typeof import("@/lib/content-opportunities/roadmap");
let schedule: typeof import("@/lib/content-opportunities/roadmap-run");
let service: typeof import("@/lib/content-opportunities/service");
let flow: typeof import("@/lib/content-opportunities/article-flow");
let kb: ReturnType<typeof import("@/lib/seo-kb/kb-loader").loadKnowledgeBase>;
const who = { email: "qa@vexim.test", name: "QA" };

before(async () => {
  const repoRoot = process.cwd();
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "co-roadmap-")));
  kb = (await import("@/lib/seo-kb/kb-loader")).loadKnowledgeBase(path.join(repoRoot, "docs/seo-knowledge-base"));
  store = (await import("@/lib/db/local")).localStore;
  service = await import("@/lib/content-opportunities/service");
  roadmap = await import("@/lib/content-opportunities/roadmap");
  schedule = await import("@/lib/content-opportunities/roadmap-run");
  flow = await import("@/lib/content-opportunities/article-flow");
});

const cat = (id: string, parent_id: string | null, en: string) => ({ id, parent_id, slug: id, name_i18n: { en } }) as unknown as Category;

test("Bài đã đăng được xếp đúng bước của người mua; tin thị trường không tính là đã trả lời", () => {
  const stage = (title: string) => roadmap.ROADMAP_STAGES[roadmap.stageIndexOfTitle(title)]?.key ?? null;
  assert.equal(stage("Vietnamese Cashew Kernel Packaging: Bulk Buyer Guide"), "order");
  assert.equal(stage("Vietnam Black Pepper Landed Cost: 2027 Buyer Guide"), "import");
  assert.equal(stage("Vietnam vs Brazil Black Pepper: Bulk Sourcing Guide"), "grade");
  assert.equal(stage("Vietnam Robusta Coffee Quality Yield: 2027 Buyer Guide"), "specification");
  assert.equal(stage("Vietnamese Cinnamon Oil Content: 2027 Bulk Buyer Guide"), "specification");
  assert.equal(stage("Vietnam coffee prices November 2026: Robusta Buyer Guide"), null);
  assert.equal(stage("Vietnam Cinnamon Exports to US 2026: Demand and Safety"), null);
});

test("Đoán ngành theo tiêu đề không lẫn ngành anh em, dùng được cho ngành mới", () => {
  const cats = [
    cat("pepper", null, "Pepper"), cat("black", "pepper", "Black pepper"), cat("ground", "pepper", "Ground & cracked pepper"),
    cat("spice", null, "Cinnamon and star anise"), cat("cassia", "spice", "Cassia cinnamon"), cat("anise", "spice", "Star anise"),
    cat("nuts", null, "Cashew kernels"), cat("raw", "nuts", "Raw cashew kernels"), cat("roasted", "nuts", "Roasted & flavored cashews"),
    cat("bags", null, "Kraft paper bags"),
  ];
  const of = (title: string) => roadmap.leafCategoriesOfTitle(title, cats);
  assert.deepEqual(of("Ground Pepper Trial Order Checklist"), ["ground"]);
  assert.deepEqual(of("500 vs 550 g/L Vietnamese Black Pepper"), ["black"]);
  assert.deepEqual(of("Vietnamese Star Anise Quality Yield"), ["anise"]);
  assert.deepEqual(of("Vietnamese Cinnamon Oil Content"), ["cassia"]);
  assert.deepEqual(of("Vietnam Cashew Kernels Whole vs Broken"), ["raw"]);
  assert.deepEqual(of("Kraft paper bag printing colours"), ["bags"]);
  assert.deepEqual(of("Global Shipping Costs"), []);
});

const draft: DraftOutput = {
  title: "t", excerpt: "e", meta_title: "m", meta_description: "d", source_ids: [], links: [],
  sections: [{ heading: "h", blocks: [{ type: "paragraph", text: "Buyers of raw cashew kernels ask for the count first.", items: [], rows: [] }] }],
  faq: [{ question: "q?", answer: "a." }],
} as unknown as DraftOutput;

test("Bài nào cũng dẫn tới danh mục và bài kế tiếp, mỗi trang một lần", () => {
  const follow = [
    { url: "/products/raw", label: "Raw cashew kernels", lead: "Compare suppliers and current listings:" },
    { url: "/blog/moq", label: "Cashew MOQ & packing", lead: "Read next:" },
  ];
  const json = draftContentJson(draft, follow);
  const texts = (JSON.parse(json) as { data: { text?: string } }[]).map((b) => b.data.text ?? "");
  assert.match(texts[1], /<a href="\/products\/raw"[^>]*>raw cashew kernels<\/a>/);
  assert.match(texts[2], /^Read next: <a href="\/blog\/moq"[^>]*>Cashew MOQ &amp; packing<\/a>$/);
  assert.equal(texts[3], "Frequently asked questions");
  const chosen = draftContentJson({ ...draft, links: [{ anchor: "the count", url: "/products/raw" }] }, follow);
  assert.equal(chosen.split("/products/raw").length - 1, 1);
});

test("Lịch chạy: mặc định tắt, đúng ngày giờ Việt Nam, tạm dừng và dừng khẩn cấp được tôn trọng", () => {
  const base = { auto_generate_enabled: true, emergency_stopped: false, automation_paused: false, publish_weekdays: [4], run_hour: 7 };
  const thursday7 = new Date("2026-12-24T00:00:00Z");
  assert.equal(schedule.scheduleState(null, thursday7), "off");
  assert.equal(schedule.scheduleState({ ...base, auto_generate_enabled: false }, thursday7), "off");
  assert.equal(schedule.scheduleState(base, thursday7), "due");
  assert.equal(schedule.scheduleState(base, new Date("2026-12-23T23:59:00Z")), "not_due");
  assert.equal(schedule.scheduleState(base, new Date("2026-12-24T17:00:00Z")), "not_due", "đã sang thứ Sáu ở Việt Nam");
  assert.equal(schedule.scheduleState({ ...base, automation_paused: true }, thursday7), "paused");
  assert.equal(schedule.scheduleState({ ...base, emergency_stopped: true }, thursday7), "stopped");
  const form = { weekly_post_target: "1", publish_weekdays: ["4"], run_hour: "7", monthly_budget_usd: "20" };
  const off = parseStudioSettings(form);
  assert.equal(off.ok && off.values.auto_generate_enabled, false);
  const on = parseStudioSettings({ ...form, auto_generate_enabled: "on" });
  assert.equal(on.ok && on.values.auto_generate_enabled, true);
});

/* ---------- Cả lượt chạy theo lịch, AI giả lập ---------- */

const para = (text: string) => ({ type: "paragraph", text, items: [] as string[], rows: [] as string[][] });
const LONG = [
  "Before you decide the order size, confirm the grade, the moisture limit and the lot the supplier will ship.",
  "Compare each supplier on the same basis: the same grade, the same packaging, the same port and the same lead time.",
  "The main risk is a dispute over a lot that was never described. Ask for a sample. Which test method applies? Who pays for the test?",
  "For example, 100 x 25 kg = 2,500 kg. Next step: send the request to two suppliers and confirm the answers in writing.",
];

function fakeOpenAi(log: string[], inputs: Record<string, unknown>[] = []): typeof fetch {
  return (async (_url: unknown, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { input: string; text: { format: { name: string } } };
    const name = body.text.format.name;
    log.push(name);
    const input = JSON.parse(body.input) as Record<string, never>;
    if (name === "seo_draft") inputs.push(input);
    let out: unknown;
    if (name === "web_facts") out = { facts: [{ fact: "The association defines bulk density in grams per litre.", url: "https://assoc.example.org/spec", title: "Spec", publisher: "Association" }] };
    else if (name === "opportunity_brief") {
      const evidence = input.evidence as { id: string; url: string; locator: string; accessed: string }[];
      out = {
        version: "1.0", topic_id: input.topic_id, status: "READY", existing_url: null, category_url: input.category_url, query: input.query, related_queries: [],
        buyer: "Importer", decision: "What to write in the request", h1: "Pepper specification for a first order",
        outline: [{ heading: "Write the grade first", answer_goal: "a" }, { heading: "Settle the risk", answer_goal: "b" }],
        sources: evidence.filter((e) => e.id === "P1" || e.id === "W1").map((e) => ({ id: e.id, url: e.url, locator: e.locator, accessed: e.accessed, state: "checked" })),
        claims: [{ statement: "One listing states its minimum order.", source_id: "P1", scope: "This listing only" }],
        cta: { label: "Compare listings", url: input.category_url }, blockers: [],
      };
    } else if (name === "seo_draft") out = {
      title: "Pepper specification for a first order", excerpt: "What to write in the purchase request.", meta_title: "Pepper specification",
      meta_description: "How to write a pepper specification so that quotes from two suppliers can be compared on one basis.", source_ids: ["P1"], links: [], faq: [],
      sections: [{ heading: "Write the grade first", blocks: LONG.slice(0, 2).map(para) }, { heading: "Settle the risk", blocks: LONG.slice(2).map(para) }],
    };
    else out = { scores: { buyer_decision: 2, evidence_quality: 2, industry_knowledge: 1, practical_value: 2, reading_experience: 1 }, issues: [], claim_notes: [] };
    return new Response(JSON.stringify({
      output: [
        { type: "web_search_call", action: { sources: [{ url: "https://assoc.example.org/spec" }] } },
        { type: "message", content: [{ type: "output_text", text: JSON.stringify(out) }] },
      ],
      usage: { input_tokens: 100, output_tokens: 100 },
    }), { status: 200 });
  }) as unknown as typeof fetch;
}

test("Ngành mới tự vào lộ trình; lịch viết một bản nháp mỗi ngày, không đăng; viết lại theo góp ý", async () => {
  const ctx0 = await service.loadOpportunityContext(store);
  const parents = new Set(ctx0.categories.map((c) => c.parent_id));
  const category = ctx0.categories.find((c) => c.is_published && !parents.has(c.id) && !service.readinessFor(ctx0, c).ready)!;
  // Chỉ để lại một ngành công khai cho dễ theo dõi thứ tự.
  for (const c of ctx0.categories.filter((x) => x.is_published && x.id !== category.id && x.id !== category.parent_id)) await store.updateCategory(c.id, { is_published: false });
  const inRoadmap = async () => roadmap.buildRoadmap(await service.loadOpportunityContext(store)).industries.find((i) => i.slug === category.slug);
  assert.equal(await inRoadmap(), undefined, "chưa đủ sản phẩm thì chưa có lộ trình");
  const suppliers = await store.listSuppliers();
  for (let i = 0; i < 4; i += 1) {
    await store.createProduct({
      supplier_id: suppliers[i % 2].id, name: `Pepper listing ${i}`, category: null, spec: "500 g/l", unit: null, moq: "1 MT", packaging: "25 kg bag",
      ready_for_buyer: true, supplier_review_status: "approved", reviewed_category_slug: category.slug, supplier_originated: false,
    } as never);
  }
  assert.ok((await inRoadmap())!.stages.some((s) => s.status === "missing"));

  const log: string[] = [];
  const inputs: Record<string, unknown>[] = [];
  const now = new Date();
  const weekday = new Date(now.getTime() + 7 * 3_600_000).getUTCDay() || 7;
  const deps = { store, kb, apiKey: "k", now, fetchImpl: fakeOpenAi(log, inputs) };
  assert.deepEqual(await schedule.runRoadmapStep(deps), { step: "off" });
  assert.deepEqual(log, [], "chưa bật thì không gọi AI");

  await store.saveStudioSettings({ auto_generate_enabled: true, publish_weekdays: [weekday], weekly_post_target: 1, run_hour: 0 }, "QA");
  const outlined = await schedule.runRoadmapStep(deps);
  assert.equal(outlined.step, "outlined", JSON.stringify(outlined));
  assert.equal((await inRoadmap())!.stages.some((s) => s.status === "missing"), false, "ngành mới được thêm đủ chủ đề mẫu");
  const written = await schedule.runRoadmapStep(deps);
  assert.equal(written.step, "written", JSON.stringify(written));
  const checked = await schedule.runRoadmapStep(deps);
  assert.equal(checked.step, "checked", JSON.stringify(checked));
  const calls = log.length;
  assert.deepEqual(await schedule.runRoadmapStep(deps), { step: "done_today" });
  assert.equal(log.length, calls, "xong việc trong ngày thì không gọi AI thêm");

  const mine = (await store.listPosts()).filter((p) => p.created_by === schedule.SCHEDULE_ACTOR.name);
  assert.equal(mine.length, 1);
  const post = mine[0] as Post;
  assert.equal(post.status, "draft");
  assert.ok(post.content.includes(`/products/${category.slug}`), "bài dẫn tới danh mục");
  assert.equal((await inRoadmap())!.stages.find((s) => s.key === "specification")!.status, "draft", "bắt đầu từ bước gần yêu cầu báo giá nhất");
  const queue = roadmap.buildRoadmap(await service.loadOpportunityContext(store)).queue;
  assert.equal(queue[0].stageLabel, "Số lượng và đóng gói");

  const attemptsBefore = Number((post.ai_review as { attempts: number }).attempts);
  const again = await flow.rewriteArticle(post.id, "Add a table that compares two grades.", who, deps);
  assert.equal(again.ok, true, JSON.stringify(again));
  assert.match(JSON.stringify(inputs.at(-1)!.revision_notes), /EDITOR_REQUEST \| Add a table that compares two grades/);
  const rewritten = (await store.getPost(post.id)) as Post;
  assert.equal(Number((rewritten.ai_review as { attempts: number }).attempts), attemptsBefore + 1);
  assert.equal(rewritten.status, "draft");

  await store.updatePost(post.id, { title: "Edited by hand" });
  const refused = await flow.rewriteArticle(post.id, "x", who, deps);
  assert.match(refused.ok ? "" : refused.message, /sửa tay/);
});

test("Bài kế tiếp gần yêu cầu báo giá hơn; bước cuối không có bài kế tiếp", async () => {
  const ctx = await service.loadOpportunityContext(store);
  const category = ctx.categories.find((c) => c.slug === "pepper")!;
  const seed = ctx.posts[0];
  const mk = (title: string) => ({ ...seed, id: title, title, slug: title.toLowerCase().replace(/\W+/g, "-"), category: "tin-tuc", origin: "manual", ai_review: null, status: "published", published_at: "2026-01-01T00:00:00Z", related_categories: [category.id] }) as Post;
  const next = { ...ctx, posts: [mk("Pepper packaging guide"), mk("Pepper import checklist"), mk("Vietnam pepper prices November 2026")] };
  const from = (intent: "PRODUCT_COMPARISON" | "SUPPLIER_VERIFICATION" | "PRODUCT_SPECIFICATION") => roadmap.nextArticleFor(next, { category_id: category.id, intent })?.title ?? null;
  assert.equal(from("PRODUCT_COMPARISON"), "Pepper import checklist");
  assert.equal(from("SUPPLIER_VERIFICATION"), "Pepper packaging guide");
  assert.equal(from("PRODUCT_SPECIFICATION"), null);
});
