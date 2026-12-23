import { test, before } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

import {
  BLOCK_EDIT_OPS, blockText, buildBlockEditInput, commercialTokens, editableBlocksFromContent,
  missingCommercialData, newNumericClaims, parseBlockEditOutput, replaceBlockText,
} from "@/lib/content-studio/block-edit";
import type { StudioAiResult } from "@/lib/ai/studio-openai";

const CONTENT = JSON.stringify([
  { id: "h1", type: "heading", data: { level: 2, text: "What the listing states" } },
  { id: "p1", type: "paragraph", data: { text: "The W320 listing states a MOQ of 1000 kg per order." } },
  { id: "img", type: "image", data: { url: "https://example.com/x.jpg" } },
  { id: "p2", type: "paragraph", data: { text: "Ask whether the minimum applies per pack size." } },
]);

// ---------- Lõi thuần ----------

test("Chỉ đoạn văn và tiêu đề được chỉnh sửa; ảnh và khối khác bị bỏ qua", () => {
  const ids = editableBlocksFromContent(CONTENT).map((b) => b.id);
  assert.deepEqual(ids, ["h1", "p1", "p2"]);
});

test("Đầu vào gửi AI chỉ gồm đoạn đang sửa và tiêu đề, không lộ đoạn khác", () => {
  const input = buildBlockEditInput({ op: "rewrite", text: "The W320 listing states a MOQ of 1000 kg per order.", title: "W320 check" });
  assert.match(input, /MOQ of 1000 kg/);
  assert.doesNotMatch(input, /Ask whether the minimum/);
  assert.doesNotMatch(input, /example\.com/);
});

test("Phân tích đầu ra: từ chối HTML, rỗng, sai cấu trúc và quá dài", () => {
  const orig = "A short paragraph.";
  assert.equal(parseBlockEditOutput(JSON.stringify({ text: "<b>x</b>", new_facts: [] }), orig).ok, false);
  assert.equal(parseBlockEditOutput(JSON.stringify({ text: "   ", new_facts: [] }), orig).ok, false);
  assert.equal(parseBlockEditOutput(JSON.stringify({ text: "x" }), orig).ok, false);
  assert.equal(parseBlockEditOutput("nope", orig).ok, false);
  assert.equal(parseBlockEditOutput(JSON.stringify({ text: "y".repeat(2000), new_facts: [] }), orig).ok, false);
  const ok = parseBlockEditOutput(JSON.stringify({ text: "A clear paragraph.", new_facts: ["  fact  ", ""] }), orig);
  assert.equal(ok.ok && ok.value.new_facts.length, 1);
});

test("Số liệu thương mại: đổi 1000 kg thành 1 ton bị phát hiện là mất dữ liệu", () => {
  const lost = missingCommercialData("MOQ of 1000 kg per order.", "MOQ of 1 ton per order.");
  assert.ok(lost.includes("1000kg"), JSON.stringify(lost));
  assert.deepEqual(missingCommercialData("MOQ of 1000 kg.", "The MOQ is 1000 kg, clearly stated."), []);
});

test("Số liệu mới xuất hiện trong đề xuất được đánh dấu để kiểm tra lại", () => {
  assert.deepEqual(newNumericClaims("Ask about the MOQ.", "Ask about the MOQ of 500 kg."), ["500kg"]);
  assert.deepEqual(newNumericClaims("MOQ 1000 kg.", "MOQ 1000 kg, clearly."), []);
});

test("Thay khối chỉ đổi đúng khối đó; các khối khác giữ nguyên từng ký tự", () => {
  const out = replaceBlockText(CONTENT, "p1", "New text.");
  assert.ok(out);
  const before = JSON.parse(CONTENT), after = JSON.parse(out!);
  assert.equal(after[1].data.text, "New text.");
  assert.deepEqual(after[2], before[2]);
  assert.deepEqual(after[3], before[3]);
  assert.equal(replaceBlockText(CONTENT, "missing", "x"), null);
});

test("Mọi thao tác đều có hướng dẫn và nhãn", () => {
  assert.equal(BLOCK_EDIT_OPS.length, 6);
  assert.equal(blockText(CONTENT, "p2"), "Ask whether the minimum applies per pack size.");
  assert.ok(commercialTokens("MOQ 25 kg and 5%").includes("25kg"));
});

// ---------- Dịch vụ, mock AI ----------

let store: any;
let svc: typeof import("@/lib/content-studio/block-edit-service");
let ser: typeof import("@/lib/content-studio/editorial-service");
const who = { email: "ed@vexim.test", name: "Editor" };

before(async () => {
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "co-blockedit-")));
  store = (await import("@/lib/db/local")).localStore;
  svc = await import("@/lib/content-studio/block-edit-service");
  ser = await import("@/lib/content-studio/editorial-service");
});

async function newPost(slug: string, content = CONTENT) {
  return store.createPost({
    title: "W320 cashew MOQ check", slug, excerpt: "Check the minimum.", content, category: "", featured_image: null,
    featured_image_alt: null, meta_title: null, meta_description: null, focus_keyword: null, author_name: null,
    reviewer_name: null, status: "draft", published_at: null, origin: "ai", created_by: null, updated_by: null,
    published_by: null, ai_review: null,
  });
}
const ok = (text: string): StudioAiResult => ({ ok: true, text, costUsd: 0.001, usageId: "u" });

test("Đề xuất được lưu nhưng nội dung bài không đổi", async () => {
  const post = await newPost("be-keep-1");
  const r = await svc.proposeBlockEdit(post.id, "p1", "shorten", who, {
    store, runAi: async () => ok(JSON.stringify({ text: "The W320 listing states a MOQ of 1000 kg.", new_facts: [] })),
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  const after = await store.getPost(post.id);
  assert.equal(after.content, CONTENT);
  assert.equal((after.ai_review as any).block_edits.length, 1);
  assert.equal((after.ai_review as any).block_edits[0].status, "pending");
});

test("AI chỉ nhận đúng đoạn đang sửa", async () => {
  const post = await newPost("be-scope-1");
  let seen = "";
  await svc.proposeBlockEdit(post.id, "p2", "clarify", who, {
    store, runAi: async (req) => { seen = req.input; return ok(JSON.stringify({ text: "Ask whether the minimum applies per pack size.", new_facts: [] })); },
  });
  assert.match(seen, /per pack size/);
  assert.doesNotMatch(seen, /MOQ of 1000 kg/);
});

test("Đề xuất làm mất số liệu thương mại bị từ chối, không lưu", async () => {
  const post = await newPost("be-lost-1");
  const r = await svc.proposeBlockEdit(post.id, "p1", "rewrite", who, {
    store, runAi: async () => ok(JSON.stringify({ text: "The W320 listing states a minimum order.", new_facts: [] })),
  });
  assert.equal(r.ok, false);
  assert.equal(((await store.getPost(post.id)).ai_review as any)?.block_edits, undefined);
});

test("Đề xuất thêm lỗi chặn (cam kết tuyệt đối) bị từ chối", async () => {
  const post = await newPost("be-block-1");
  const r = await svc.proposeBlockEdit(post.id, "p2", "buyer_angle", who, {
    store, runAi: async () => ok(JSON.stringify({ text: "Ask whether the minimum applies per pack size. Our partner is a guaranteed compliance supplier.", new_facts: [] })),
  });
  assert.equal(r.ok, false);
  assert.match(r.ok ? "" : r.message, /lỗi chặn mới/);
});

test("Đề xuất chứa HTML bị từ chối trước khi chạm vào lớp kiểm tra", async () => {
  const post = await newPost("be-html-1");
  const r = await svc.proposeBlockEdit(post.id, "p2", "rewrite", who, {
    store, runAi: async () => ok(JSON.stringify({ text: "<a href=\"https://x.test\">Ask</a> whether the minimum applies per pack size.", new_facts: [] })),
  });
  assert.equal(r.ok, false);
});

test("Ngân sách hết: không lưu đề xuất và thông báo rõ", async () => {
  const post = await newPost("be-budget-1");
  const r = await svc.proposeBlockEdit(post.id, "p1", "rewrite", who, {
    store, runAi: async () => ({ ok: false, code: "budget_exhausted", message: "Đã hết ngân sách AI tháng này." }),
  });
  assert.equal(r.ok, false);
  assert.match(r.ok ? "" : r.message, /ngân sách/);
});

test("Dừng khẩn cấp: runStudioAi không gọi API và không lưu đề xuất", async () => {
  const post = await newPost("be-stop-1");
  await store.saveStudioSettings({ emergency_stopped: true } as never, who.email);
  let calls = 0;
  try {
    const r = await svc.proposeBlockEdit(post.id, "p1", "rewrite", who, {
      store, apiKey: "k", fetchImpl: (async () => { calls += 1; return new Response("{}", { status: 200 }); }) as unknown as typeof fetch,
    });
    assert.equal(r.ok, false);
    assert.equal(calls, 0);
  } finally {
    await store.saveStudioSettings({ emergency_stopped: false } as never, who.email);
  }
});

test("Áp dụng chỉ thay đúng đoạn, thêm số liệu mới vào claim cần kiểm tra lại, và làm đổi vân tay", async () => {
  const post = await newPost("be-apply-1");
  const fpBefore = (await ser.buildReviewInput(post, store)).fingerprint;
  const r = await svc.proposeBlockEdit(post.id, "p2", "deepen", who, {
    store, runAi: async () => ok(JSON.stringify({ text: "Ask whether the minimum applies per pack size of 500 g.", new_facts: ["Minimum applies per pack size."] })),
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  if (!r.ok) return;
  const applied = await svc.applyBlockEdit(post.id, r.proposal.id, { store });
  assert.equal(applied.ok, true);
  const next = await store.getPost(post.id);
  assert.equal(blockText(next.content, "p1"), "The W320 listing states a MOQ of 1000 kg per order.");
  assert.equal(blockText(next.content, "p2"), "Ask whether the minimum applies per pack size of 500 g.");
  const claims = (next.ai_review as any).claims as { status: string; origin?: string }[];
  assert.ok(claims.filter((c) => c.origin === "block_edit").length >= 2);
  assert.ok(claims.filter((c) => c.origin === "block_edit").every((c) => c.status === "UNVERIFIED"));
  const fpAfter = (await ser.buildReviewInput(next, store)).fingerprint;
  assert.notEqual(fpBefore, fpAfter, "vân tay phải đổi để duyệt cũ mất hiệu lực");
});

test("Đoạn đã đổi sau khi có đề xuất: không áp dụng đề xuất cũ", async () => {
  const post = await newPost("be-stale-1");
  const r = await svc.proposeBlockEdit(post.id, "p1", "rewrite", who, {
    store, runAi: async () => ok(JSON.stringify({ text: "The W320 listing states a MOQ of 1000 kg per order, in writing.", new_facts: [] })),
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  if (!r.ok) return;
  await store.updatePost(post.id, { content: replaceBlockText(CONTENT, "p1", "Edited by a person.") });
  const applied = await svc.applyBlockEdit(post.id, r.proposal.id, { store });
  assert.equal(applied.ok, false);
  assert.match(applied.ok ? "" : applied.message, /đã thay đổi/);
});

test("Giữ nguyên: nội dung không đổi và đề xuất không còn hiệu lực", async () => {
  const post = await newPost("be-kept-1");
  const r = await svc.proposeBlockEdit(post.id, "p1", "rewrite", who, {
    store, runAi: async () => ok(JSON.stringify({ text: "The W320 listing states a MOQ of 1000 kg per order, clearly.", new_facts: [] })),
  });
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal((await svc.keepBlockEdit(post.id, r.proposal.id, { store })).ok, true);
  const after = await store.getPost(post.id);
  assert.equal(after.content, CONTENT);
  assert.equal((after.ai_review as any).block_edits[0].status, "kept");
  assert.equal((await svc.applyBlockEdit(post.id, r.proposal.id, { store })).ok, false);
});
