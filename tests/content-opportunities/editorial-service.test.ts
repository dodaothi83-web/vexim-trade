import { test, before } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

import type { DataStore } from "@/lib/db/types";
import type { Post } from "@/lib/types";
import type { StudioAiRequest, StudioAiResult } from "@/lib/ai/studio-openai";
import { briefFingerprint, type BriefContract } from "@/lib/content-opportunities/brief-rules";
import { PUBLIC_SITE_ORIGIN } from "@/lib/content-opportunities/normalize";
import { knowledgeMetaFor } from "./knowledge-meta";

let store: DataStore;
let service: typeof import("@/lib/content-opportunities/service");
let draft: typeof import("@/lib/content-opportunities/draft-service");
let editorial: typeof import("@/lib/content-studio/editorial-service");
let kb: ReturnType<typeof import("@/lib/seo-kb/kb-loader").loadKnowledgeBase>;
const actor = { email: "qa@vexim.test", name: "QA" };
const who = { email: actor.email, name: actor.name };
const CAT = "https://www.veximtrade.com/products/raw-cashew-kernels";
const DAY = 24 * 60 * 60 * 1000;

/** Đoạn văn theo cấu trúc khối của bước viết. */
function paras(texts: string[]) {
  return texts.map((text) => ({ type: "paragraph", text, items: [], rows: [] }));
}

before(async () => {
  const repoRoot = process.cwd();
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "co-editorial-")));
  kb = (await import("@/lib/seo-kb/kb-loader")).loadKnowledgeBase(path.join(repoRoot, "docs/seo-knowledge-base"));
  store = (await import("@/lib/db/local")).localStore;
  service = await import("@/lib/content-opportunities/service");
  draft = await import("@/lib/content-opportunities/draft-service");
  editorial = await import("@/lib/content-studio/editorial-service");
});

function payload(query: string, over: Partial<BriefContract> = {}): BriefContract {
  return {
    version: "1.0", topic_id: "x", status: "READY", existing_url: null, category_url: CAT,
    query, related_queries: [], buyer: "Importer testing a first order", decision: "Can I split a trial order?",
    h1: "W320 cashew MOQ: check the minimum order",
    outline: [{ heading: "What the listing states", answer_goal: "a" }, { heading: "Ask before ordering", answer_goal: "b" }],
    sources: [{ id: "P1", url: `${CAT}/w320-a`, locator: "MOQ", accessed: "2026-12-18", state: "checked" }],
    claims: [{ statement: "The W320 listing states a MOQ of 1000 kg.", source_id: "P1", scope: "This listing only" }],
    cta: { label: "Compare raw cashew listings", url: CAT },
    blockers: [],
    ...over,
  } as BriefContract;
}

async function approvedBrief(query: string, over: Partial<BriefContract> = {}, decision: "READY" | "UPDATE" = "READY") {
  const created = await service.createManualTopic({ query, categorySlug: "pepper", format: "guide" }, actor, store);
  if (!created.ok) throw new Error(created.message);
  const topicId = (created as unknown as { value: { id: string } }).value.id;
  await service.setTopicStatus(topicId, "approved", actor, store);
  const p = payload(query, over);
  const fp = briefFingerprint(p, kb.version);
  const r = await store.insertSeoBrief({
    created_by: actor.email, updated_by: actor.email, topic_id: topicId, revision: 1, status: "APPROVED", research_decision: decision,
    existing_url: p.existing_url, payload: p as unknown as Record<string, unknown>, meta: await knowledgeMetaFor(store, topicId), blockers: [], fingerprint: fp,
    kb_version: kb.version, prompt_version: null, prompt_hash: null, model: "gpt-6-luna", usage_id: null, reject_reason: null,
    approved_by: actor.email, approved_at: new Date().toISOString(), approved_revision: 1, approved_kb_version: kb.version, approved_fingerprint: fp,
  }, { revision: 1, reason: "generated", status: "APPROVED", research_decision: decision, created_by: actor.email, payload: {} });
  if (!r.ok) throw new Error(r.reason);
  return r.brief;
}

/** Bản nông: chỉ nêu lại một khẳng định, không có phân tích cho người mua. Dùng để kiểm chiều sâu. */
const SHALLOW_DRAFT = JSON.stringify({
  title: "W320 cashew MOQ: check the minimum order",
  excerpt: "Check whether a minimum applies per pack size before a trial order.",
  meta_title: "W320 cashew MOQ check",
  meta_description: "Check whether a W320 cashew minimum applies to the full order or each pack size before you order.",
  sections: [
    { heading: "What the listing states", blocks: paras(["The W320 listing states a MOQ of 1000 kg."]) },
    { heading: "Ask before ordering", blocks: paras(["Ask whether the minimum applies per pack size.", "Limit: this covers one listing only."]) },
  ],
  source_ids: ["P1"],
});

/** Bản có đủ tín hiệu chiều sâu cho mục đích chung: quyết định, bối cảnh, thông số, hệ quả thương mại, so sánh, rủi ro, phép tính, câu hỏi, hành động. */
const DRAFT = JSON.stringify({
  title: "W320 cashew MOQ: check the minimum order",
  excerpt: "Check whether a minimum applies per pack size before a trial order.",
  meta_title: "W320 cashew MOQ check",
  meta_description: "Check whether a W320 cashew minimum applies to the full order or each pack size before a trial order.",
  sections: [
    { heading: "Decide the trial order size first", blocks: paras([
      "Before you decide the size of a trial order, confirm how the supplier applies the minimum: per order, per pack size, or per SKU.",
      "The listing states a MOQ of 1000 kg per order. That figure does not tell you whether a 250 g pack and a 500 g pack can each meet the minimum on their own.",
    ]) },
    { heading: "Compare the terms each supplier states", blocks: paras([
      "Compare each supplier on the same specification: W320 grade, a 1000 kg order, and the same delivery basis.",
      "Ask each supplier three questions before you request a quote: does the minimum apply per pack size? What is the lead time in working days? Which packaging is included in the price?",
    ]) },
    { heading: "Price the split with a simple calculation", blocks: paras([
      "Example, assumed for illustration: 2,400 bags x 250 g = 600 kg, and 800 bags x 500 g = 400 kg, so the split totals 1,000 kg.",
      "Check the same arithmetic against each supplier's pack list before you assume the split is allowed.",
    ]) },
    { heading: "Commercial and inventory risks", blocks: paras([
      "Risk to check: a split order can leave you with stock in two pack sizes, which raises inventory cost if one size sells slowly.",
      "Printing and setup costs for private label packaging are usually charged per format. Confirm these costs in writing before you approve a sample.",
    ]) },
    { heading: "Sample approval and next step", blocks: paras([
      "Ask for a sample of each pack size and confirm the approval basis in writing. Lot consistency is a separate question from the sample.",
      "Next step: send the three questions above to the shortlisted suppliers, then compare their written quotes on the same basis.",
      "Limitation: this covers one listing and one date. Confirm the current terms before you place an order.",
    ]) },
  ],
  source_ids: ["P1"],
});

const SCORES_OK = JSON.stringify({
  scores: { buyer_decision: 2, evidence_quality: 2, industry_knowledge: 2, practical_value: 2, reading_experience: 2 },
  issues: [], claim_notes: ["Đối chiếu MOQ với niêm yết."],
});

/** Giả lập OpenAI: trả JSON đúng định dạng; đếm số lần gọi. */
function fetchReturning(text: string, calls: { n: number }, delayMs = 0) {
  return (async () => {
    calls.n += 1;
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    return new Response(JSON.stringify({ output_text: text, output: [], usage: { input_tokens: 100, output_tokens: 200, input_tokens_details: { cached_tokens: 0 } } }), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
}

const okAi = (text: string): StudioAiResult => ({ ok: true, text, costUsd: 0.001, usageId: "u-test" });

async function postById(id: string): Promise<Post> {
  const p = await store.getPost(id);
  if (!p) throw new Error("missing post");
  return p;
}

test("Chạy đồng thời: chỉ một bản nháp và một lần gọi AI (chống trùng ở tầng dữ liệu)", async () => {
  const b = await approvedBrief("w320 concurrent draft generation");
  const calls = { n: 0 };
  const deps = { store, kb, apiKey: "test-key", fetchImpl: fetchReturning(DRAFT, calls, 50), now: new Date(Date.now() + 10 * DAY) };
  const [r1, r2] = await Promise.all([
    draft.createAiDraftFromBrief(b.id, who, { ...deps, mode: "generate" }),
    draft.createAiDraftFromBrief(b.id, who, { ...deps, mode: "generate" }),
  ]);
  assert.equal([r1.ok, r2.ok].filter(Boolean).length, 1, JSON.stringify([r1, r2]));
  assert.equal(calls.n, 1);
  const drafts = (await store.listPosts()).filter((p) => p.ai_operation_key && p.ai_operation_key.includes(b.id));
  assert.equal(drafts.length, 1);
});

test("Chống trùng ở tầng dữ liệu: bài thứ hai cùng khóa bị từ chối", async () => {
  const b = await approvedBrief("w320 duplicate key storage check");
  const key = draft.draftOperationKey(b.id, b.revision, b.fingerprint);
  const first = await store.createPost({
    title: "a", slug: "dup-key-a", excerpt: null, content: "[]", category: "", featured_image: null, featured_image_alt: null,
    meta_title: null, meta_description: null, focus_keyword: null, author_name: null, reviewer_name: null, status: "draft",
    published_at: null, origin: "ai", created_by: null, updated_by: null, published_by: null, ai_operation_key: key + "-x", ai_review: {},
  });
  assert.ok(first.id);
  await assert.rejects(() => store.createPost({
    title: "b", slug: "dup-key-b", excerpt: null, content: "[]", category: "", featured_image: null, featured_image_alt: null,
    meta_title: null, meta_description: null, focus_keyword: null, author_name: null, reviewer_name: null, status: "draft",
    published_at: null, origin: "ai", created_by: null, updated_by: null, published_by: null, ai_operation_key: key + "-x", ai_review: {},
  }), /duplicate_operation/);
});

test("Retry không tạo bản mới; regenerate chỉ từ bản đã sẵn sàng và có giới hạn số lần", async () => {
  const b = await approvedBrief("w320 retry and regenerate flow");
  const deps = (ai: (req: StudioAiRequest) => Promise<StudioAiResult>, now: Date) => ({ store, kb, runAi: ai, now });
  const future = (d: number) => new Date(Date.now() + d * DAY);
  // Lần đầu lỗi do ngân sách hết
  const failed = await draft.createAiDraftFromBrief(b.id, who, deps(async () => ({ ok: false, code: "budget_exhausted", message: "Đã hết ngân sách AI tháng này." }), future(20)));
  assert.equal(failed.ok, false);
  const failedPost = (await store.listPosts()).find((p) => p.ai_operation_key === draft.draftOperationKey(b.id, b.revision, b.fingerprint))!;
  assert.equal((failedPost.ai_review as Record<string, unknown>).state, "failed");
  // Generate lại không tạo thêm: báo phải dùng Thử lại
  const again = await draft.createAiDraftFromBrief(b.id, who, deps(async () => okAi(DRAFT), future(21)));
  assert.equal(again.ok, false);
  // Thử lại: cùng một bản, không tạo bản thứ hai
  const count = (await store.listPosts()).filter((p) => p.ai_operation_key === failedPost.ai_operation_key).length;
  const retried = await draft.createAiDraftFromBrief(b.id, who, { ...deps(async () => okAi(DRAFT), future(22)), mode: "retry" });
  assert.equal(retried.ok, true, JSON.stringify(retried));
  assert.equal(retried.ok && retried.postId, failedPost.id);
  assert.equal((await store.listPosts()).filter((p) => p.ai_operation_key === failedPost.ai_operation_key).length, count);
  // Viết bản đã sẵn sàng bằng generate: tái sử dụng, không gọi AI
  let aiCalls = 0;
  const reused = await draft.createAiDraftFromBrief(b.id, who, deps(async () => { aiCalls += 1; return okAi(DRAFT); }, future(23)));
  assert.equal(reused.ok && reused.reused, true);
  assert.equal(aiCalls, 0);
  // Viết lại có chủ đích: một lần gọi AI, vẫn cùng một bản
  const regen = await draft.createAiDraftFromBrief(b.id, who, { ...deps(async () => { aiCalls += 1; return okAi(DRAFT); }, future(24)), mode: "regenerate" });
  assert.equal(regen.ok, true, JSON.stringify(regen));
  assert.equal(aiCalls, 1);
  assert.equal(regen.ok && regen.postId, failedPost.id);
  // Đã đủ 3 lần (1 lỗi + thử lại + viết lại = 3): lần nữa bị chặn
  const blocked = await draft.createAiDraftFromBrief(b.id, who, { ...deps(async () => { aiCalls += 1; return okAi(DRAFT); }, future(25)), mode: "regenerate" });
  assert.equal(blocked.ok, false);
  assert.equal(aiCalls, 1);
});

test("Người đã sửa trong lúc AI chạy: không ghi đè, lưu đề xuất riêng để so sánh", async () => {
  const b = await approvedBrief("w320 human edit during generation");
  const future = new Date(Date.now() + 30 * DAY);
  const r = await draft.createAiDraftFromBrief(b.id, who, {
    store, kb, now: future,
    runAi: async () => {
      // Trong lúc AI chạy, người biên tập sửa tiêu đề.
      const p = (await store.listPosts()).find((x) => x.ai_operation_key === draft.draftOperationKey(b.id, b.revision, b.fingerprint))!;
      await store.updatePost(p.id, { title: "Tiêu đề do người biên tập viết" });
      return okAi(DRAFT);
    },
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  if (!r.ok) return;
  const post = await postById(r.postId);
  assert.equal(post.title, "Tiêu đề do người biên tập viết");
  const review = post.ai_review as Record<string, unknown>;
  assert.ok(review.pending_proposal, "phải có đề xuất riêng");
  assert.equal(r.proposal, true);
});

test("UPDATE: bản nháp là đề xuất riêng; bài đang công khai không đổi", async () => {
  const live = await store.createPost({
    title: "Live W320 guide", slug: "live-w320-guide-4b", excerpt: "Live excerpt", content: JSON.stringify([{ id: "1", type: "paragraph", data: { text: "Live content stays as published." } }]),
    category: "", featured_image: null, featured_image_alt: null, meta_title: null, meta_description: null, focus_keyword: null,
    author_name: null, reviewer_name: null, status: "published", published_at: new Date().toISOString(), origin: "manual",
    created_by: null, updated_by: null, published_by: null, ai_review: null,
  });
  const existingUrl = `${PUBLIC_SITE_ORIGIN}/blog/live-w320-guide-4b`;
  const b = await approvedBrief("w320 update proposal flow", { existing_url: existingUrl, status: "READY" as never }, "UPDATE");
  const calls = { n: 0 };
  const r = await draft.createAiDraftFromBrief(b.id, who, { store, kb, apiKey: "test-key", fetchImpl: fetchReturning(DRAFT, calls), now: new Date(Date.now() + 40 * DAY) });
  assert.equal(r.ok, true, JSON.stringify(r));
  if (!r.ok) return;
  assert.notEqual(r.postId, live.id);
  const target = await postById(live.id);
  assert.equal(target.title, "Live W320 guide");
  assert.equal(target.content, live.content);
  assert.equal(target.status, "published");
  const proposal = await postById(r.postId);
  assert.equal(proposal.status, "draft");
  assert.equal((proposal.ai_review as Record<string, unknown>).kind, "update_proposal");
  assert.equal((proposal.ai_review as Record<string, unknown>).target_post_id, live.id);
});

test("Dừng khẩn cấp: không gọi AI và bản nháp không bị ghi nội dung", async () => {
  const b = await approvedBrief("w320 emergency stop check");
  await store.saveStudioSettings({ emergency_stopped: true } as never, actor.email);
  const calls = { n: 0 };
  try {
    const r = await draft.createAiDraftFromBrief(b.id, who, { store, kb, apiKey: "test-key", fetchImpl: fetchReturning(DRAFT, calls), now: new Date(Date.now() + 50 * DAY) });
    assert.equal(r.ok, false);
    assert.equal(calls.n, 0);
  } finally {
    await store.saveStudioSettings({ emergency_stopped: false } as never, actor.email);
  }
});

test("Ngân sách: hai giữ chỗ đồng thời không vượt trần (local)", async () => {
  const base = {
    feature: "writing" as const, model: "gpt-6-luna", estimateUsd: 15, limitUsd: 20, monthStart: "2000-01-01T00:00:00.000Z",
    postId: null, actorName: null, priceVersion: "test", promptVersion: "test",
  };
  const results = await Promise.all([store.reserveAiBudget({ ...base }), store.reserveAiBudget({ ...base })]);
  assert.equal(results.filter((r) => r.ok).length, 1);
});

test("Kiểm duyệt: AI không chạy khi còn lỗi chặn; bài sạch đạt HUMAN_REVIEW; duyệt rồi đăng được", async () => {
  const b = await approvedBrief("w320 review pipeline clean");
  const future = new Date(Date.now() + 60 * DAY);
  const gen = await draft.createAiDraftFromBrief(b.id, who, { store, kb, runAi: async () => okAi(DRAFT), now: future });
  assert.equal(gen.ok, true, JSON.stringify(gen));
  if (!gen.ok) return;

  // 1) Thêm câu có lỗi chặn: AI không được gọi.
  let aiCalls = 0;
  const bad = await postById(gen.postId);
  const originalContent = bad.content;
  const badBlocks = JSON.stringify([{ id: "x", type: "paragraph", data: { text: "Our supplier is a guaranteed compliance partner." } }]);
  await store.updatePost(bad.id, { content: badBlocks });
  const blocked = await editorial.runEditorialReview(bad.id, who, { store, runAi: async () => { aiCalls += 1; return okAi(SCORES_OK); } });
  assert.equal(blocked.ok && blocked.decision, "BLOCK", JSON.stringify(blocked));
  assert.equal(aiCalls, 0);

  // 2) Khôi phục nội dung sạch rồi kiểm duyệt: đạt HUMAN_REVIEW.
  await store.updatePost(bad.id, { content: originalContent });
  const clean = await postById(gen.postId);
  let sent = "";
  const ok = await editorial.runEditorialReview(clean.id, who, { store, now: future, runAi: async (req) => { aiCalls += 1; sent = req.input; return okAi(SCORES_OK); } });
  // Người chấm phải biết ngày hôm nay, nếu không sẽ coi ngày truy cập nguồn là ngày trong tương lai.
  assert.equal(JSON.parse(sent).today, future.toISOString().slice(0, 10));
  assert.equal(Array.isArray(JSON.parse(sent).links), true);
  assert.equal(ok.ok, true, JSON.stringify(ok));
  if (!ok.ok) return;
  assert.equal(aiCalls, 1);
  assert.equal(ok.decision, "HUMAN_REVIEW", JSON.stringify(ok.issues.filter((i) => i.severity !== "INFO")));
  assert.equal(ok.issues.some((i) => i.code === "VISUAL_PENDING"), true);

  // 3) Duyệt biên tập ghi nhận cho đúng vân tay; bài vẫn là nháp.
  const approved = await editorial.recordHumanApproval(clean.id, who, { store });
  assert.equal(approved.ok, true);
  const afterApprove = await postById(clean.id);
  assert.equal(afterApprove.status, "draft");

  // 4) Đăng đúng nội dung đã duyệt: được phép.
  assert.equal(await editorial.publishGateForSave(afterApprove, { ...afterApprove }), null);
  // 5) Sửa tiêu đề rồi đăng: bị chặn cho đến khi kiểm lại.
  const gate = await editorial.publishGateForSave(afterApprove, { ...afterApprove, title: "Tiêu đề mới" });
  assert.notEqual(gate, null);
});

test("Claim do người xác nhận làm đổi vân tay: duyệt cũ không còn hiệu lực", async () => {
  const b = await approvedBrief("w320 claim verification invalidates approval");
  const gen = await draft.createAiDraftFromBrief(b.id, who, { store, kb, runAi: async () => okAi(DRAFT), now: new Date(Date.now() + 70 * DAY) });
  assert.equal(gen.ok, true);
  if (!gen.ok) return;
  const r1 = await editorial.runEditorialReview(gen.postId, who, { store, runAi: async () => okAi(SCORES_OK) });
  assert.equal(r1.ok && r1.decision, "HUMAN_REVIEW");
  assert.equal((await editorial.recordHumanApproval(gen.postId, who, { store })).ok, true);
  const before = await postById(gen.postId);
  assert.equal(await editorial.publishGateForSave(before, before), null);
  assert.equal((await editorial.recordClaimVerification(gen.postId, 0, { email: "lead@vexim.test", name: "Lead" }, { store })).ok, true);
  const after = await postById(gen.postId);
  assert.notEqual(await editorial.publishGateForSave(after, after), null);
  assert.equal((after.ai_review as Record<string, unknown[]>).claims.length > 0, true);
});

test("Không có bước nào tự chuyển trạng thái xuất bản", async () => {
  const b = await approvedBrief("w320 no self publish");
  const gen = await draft.createAiDraftFromBrief(b.id, who, { store, kb, runAi: async () => okAi(DRAFT), now: new Date(Date.now() + 80 * DAY) });
  assert.equal(gen.ok, true);
  if (!gen.ok) return;
  await editorial.runEditorialReview(gen.postId, who, { store, runAi: async () => okAi(SCORES_OK) });
  await editorial.recordHumanApproval(gen.postId, who, { store });
  assert.equal((await postById(gen.postId)).status, "draft");
  assert.equal((await postById(gen.postId)).published_at, null);
});

test("Bài thủ công không bị cổng AI ảnh hưởng", async () => {
  const manual = await store.createPost({
    title: "Manual", slug: "manual-4b-check", excerpt: null, content: "[]", category: "", featured_image: null, featured_image_alt: null,
    meta_title: null, meta_description: null, focus_keyword: null, author_name: null, reviewer_name: null, status: "draft",
    published_at: null, origin: "manual", created_by: null, updated_by: null, published_by: null, ai_review: null,
  });
  assert.equal(await editorial.publishGateForSave(manual, { ...manual, status: "published" }), null);
});

test("Kiểm duyệt từ chối bài không phải AI và bản đang sinh", async () => {
  const manual = await store.createPost({
    title: "Manual 2", slug: "manual-4b-check-2", excerpt: null, content: "[]", category: "", featured_image: null, featured_image_alt: null,
    meta_title: null, meta_description: null, focus_keyword: null, author_name: null, reviewer_name: null, status: "draft",
    published_at: null, origin: "manual", created_by: null, updated_by: null, published_by: null, ai_review: null,
  });
  const r = await editorial.runEditorialReview(manual.id, who, { store, runAi: async () => okAi(SCORES_OK) });
  assert.equal(r.ok, false);
});

test("Chiều sâu trong pipeline: bài nông bị hạ điểm, quyết định đổi, điểm AI gốc vẫn được lưu", async () => {
  const b = await approvedBrief("w320 depth shallow pipeline check");
  const gen = await draft.createAiDraftFromBrief(b.id, who, { store, kb, runAi: async () => okAi(SHALLOW_DRAFT), now: new Date(Date.now() + 90 * DAY) });
  assert.equal(gen.ok, true, JSON.stringify(gen));
  if (!gen.ok) return;
  let aiCalls = 0;
  const r = await editorial.runEditorialReview(gen.postId, who, { store, runAi: async () => { aiCalls += 1; return okAi(SCORES_OK); } });
  assert.equal(aiCalls, 1, "AI vẫn chạy vì không có lỗi chặn");
  assert.equal(r.ok && r.decision, "REVISE", JSON.stringify(r.ok ? r.issues : r));
  if (!r.ok) return;
  // Điểm cuối cùng đã bị hạ; điểm AI gốc là 2/2 và vẫn được lưu để đối chiếu.
  assert.equal(r.scores?.buyer_decision, 1);
  assert.equal(r.scores?.practical_value, 1);
  assert.equal(r.scores?.industry_knowledge, 1);
  assert.equal(r.scores?.evidence_quality, 2);
  const depthIssue = r.issues.find((i) => i.code === "DEPTH_SHALLOW");
  assert.ok(depthIssue, "phải có lỗi chiều sâu");
  assert.match(depthIssue!.explanation, /Nội dung mới đạt/);
  assert.match(depthIssue!.correction, /[À-ỹ]/, "gợi ý phải bằng tiếng Việt");

  const stored = (await postById(gen.postId)).ai_review as { editorial: Record<string, unknown> };
  assert.deepEqual(stored.editorial.scores_raw, { buyer_decision: 2, evidence_quality: 2, industry_knowledge: 2, practical_value: 2, reading_experience: 2 });
  assert.equal((stored.editorial.depth as { shallow: boolean }).shallow, true);
  assert.equal(stored.editorial.reviewer_policy, "editorial-policy-5.0");

  // Không ghi nhận duyệt được khi quyết định là REVISE.
  const approval = await editorial.recordHumanApproval(gen.postId, who, { store });
  assert.equal(approval.ok, false);

  // Xác nhận chuyên gia (nếu có) không được làm mất lỗi chiều sâu và đổi quyết định sai.
  const expert = await editorial.recordExpertApproval(gen.postId, who, { store });
  assert.equal(expert.ok && expert.decision, "REVISE");
});

test("Chiều sâu theo mục đích: intent của chủ đề được truyền vào pipeline", async () => {
  const b = await approvedBrief("w320 moq split trial order");
  const topic = await store.getSeoTopic(b.topic_id);
  assert.equal(topic?.intent, "PURCHASE_PREPARATION");
  const gen = await draft.createAiDraftFromBrief(b.id, who, { store, kb, runAi: async () => okAi(DRAFT), now: new Date(Date.now() + 95 * DAY) });
  assert.equal(gen.ok, true, JSON.stringify(gen));
  if (!gen.ok) return;
  const r = await editorial.runEditorialReview(gen.postId, who, { store, runAi: async () => okAi(SCORES_OK) });
  assert.equal(r.ok, true, JSON.stringify(r));
  const stored = (await postById(gen.postId)).ai_review as { editorial: { depth: { profile: string; minimum: number } } };
  assert.equal(stored.editorial.depth.profile, "PURCHASE_PREPARATION");
  assert.equal(stored.editorial.depth.minimum, 4);
});

test("Panel CRM đọc đúng kết quả chiều sâu và trạng thái ảnh chưa kiểm tra", async () => {
  const panel = await import("@/lib/content-studio/editorial-panel-data");
  const b = await approvedBrief("w320 depth panel display check");
  const gen = await draft.createAiDraftFromBrief(b.id, who, { store, kb, runAi: async () => okAi(SHALLOW_DRAFT), now: new Date(Date.now() + 100 * DAY) });
  assert.equal(gen.ok, true);
  if (!gen.ok) return;
  await editorial.runEditorialReview(gen.postId, who, { store, runAi: async () => okAi(SCORES_OK) });
  const data = await panel.buildEditorialPanelData(await postById(gen.postId), store);
  assert.equal(data.decisionTone, "revise");
  assert.equal(data.depth?.shallow, true);
  assert.equal(data.depth?.label, "B2B chung");
  assert.ok((data.depth?.cappedLabels ?? []).length === 3);
  assert.equal(data.visualPending, true);
  // Không lộ khóa nội bộ hay vân tay ra giao diện.
  const text = JSON.stringify(data);
  assert.equal(text.includes("fingerprint"), false);
  assert.equal(text.includes("DEPTH_SHALLOW"), false);
});
