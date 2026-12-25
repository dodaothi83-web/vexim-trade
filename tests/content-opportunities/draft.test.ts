import { test, before } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

import type { DataStore } from "@/lib/db/types";
import { briefFingerprint, type BriefContract } from "@/lib/content-opportunities/brief-rules";
import { draftEligibility, parseDraftOutput, publishBlockers, draftContentJson, WRITER_PROMPT_VERSION } from "@/lib/content-opportunities/draft-rules";
import { knowledgeMetaFor } from "./knowledge-meta";

let store: DataStore;
let service: typeof import("@/lib/content-opportunities/service");
let draft: typeof import("@/lib/content-opportunities/draft-service");
let kb: ReturnType<typeof import("@/lib/seo-kb/kb-loader").loadKnowledgeBase>;
const actor = { email: "qa@vexim.test", name: "QA" };
const CAT = "https://www.veximtrade.com/products/raw-cashew-kernels";
const DAY = 24 * 60 * 60 * 1000;

/** Đoạn văn theo cấu trúc khối của bước viết. */
function paras(texts: string[]) {
  return texts.map((text) => ({ type: "paragraph", text, items: [], rows: [] }));
}

before(async () => {
  const repoRoot = process.cwd();
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "co-draft-")));
  kb = (await import("@/lib/seo-kb/kb-loader")).loadKnowledgeBase(path.join(repoRoot, "docs/seo-knowledge-base"));
  store = (await import("@/lib/db/local")).localStore;
  service = await import("@/lib/content-opportunities/service");
  draft = await import("@/lib/content-opportunities/draft-service");
});

function readyPayload(query: string, over: Partial<BriefContract> = {}): BriefContract {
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

/** Tạo chủ đề đã duyệt và đề cương APPROVED đúng revision/vân tay (trừ khi bị ghi đè để thử). */
async function approvedBrief(query: string, opts: { decision?: "READY" | "HOLD" | "UPDATE"; blockers?: string[]; payloadOver?: Partial<BriefContract>; approvedKb?: string; approvedFp?: string | null; status?: string } = {}) {
  const created = await service.createManualTopic({ query, categorySlug: "pepper", format: "guide" }, actor, store);
  if (!created.ok) throw new Error(created.message);
  const topicId = (created as unknown as { value: { id: string } }).value.id;
  await service.setTopicStatus(topicId, "approved", actor, store);
  const payload = readyPayload(query, opts.payloadOver);
  const fp = briefFingerprint(payload, kb.version);
  const decision = opts.decision ?? "READY";
  const r = await store.insertSeoBrief({
    created_by: actor.email, updated_by: actor.email, topic_id: topicId, revision: 1,
    status: (opts.status ?? "APPROVED") as "APPROVED", research_decision: decision, existing_url: null,
    payload: payload as unknown as Record<string, unknown>, meta: await knowledgeMetaFor(store, topicId), blockers: opts.blockers ?? [], fingerprint: fp,
    kb_version: kb.version, prompt_version: null, prompt_hash: null, model: "gpt-6-luna", usage_id: null, reject_reason: null,
    approved_by: actor.email, approved_at: new Date().toISOString(), approved_revision: 1,
    approved_kb_version: opts.approvedKb ?? kb.version, approved_fingerprint: opts.approvedFp === undefined ? fp : opts.approvedFp,
  }, { revision: 1, reason: "generated", status: "APPROVED", research_decision: decision, created_by: actor.email, payload: {} });
  if (!r.ok) throw new Error(r.reason);
  return r.brief;
}

const GOOD = JSON.stringify({
  title: "W320 cashew MOQ: check the minimum order",
  excerpt: "Check whether a minimum applies per pack size before a trial order.",
  meta_title: "W320 cashew MOQ check",
  meta_description: "Check whether a W320 cashew minimum applies to the full order or each pack size.",
  sections: [
    { heading: "What the listing states", blocks: paras(["The W320 listing states a MOQ of 1000 kg."]) },
    { heading: "Ask before ordering", blocks: paras(["Ask whether the minimum applies per pack size.", "Limit: this covers one listing only."]) },
  ],
  source_ids: ["P1"],
  status: "published",
});

function fetchReturning(text: string, calls: { n: number }) {
  return (async () => {
    calls.n += 1;
    return new Response(JSON.stringify({ output_text: text, output: [], usage: { input_tokens: 100, output_tokens: 200, input_tokens_details: { cached_tokens: 0 } } }), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
}

const who = { email: actor.email, name: actor.name };
const deps = (calls: { n: number }, text = GOOD, now?: Date) => ({ store, kb, apiKey: "test-key", fetchImpl: fetchReturning(text, calls), now });

test("Đề cương HOLD không được viết bản nháp; không gọi AI", async () => {
  const b = await approvedBrief("hold brief for draft", { decision: "HOLD", blockers: ["còn thiếu nguồn"] });
  const calls = { n: 0 };
  const r = await draft.createAiDraftFromBrief(b.id, who, deps(calls));
  assert.equal(r.ok, false);
  assert.equal(calls.n, 0);
});

test("Đề cương chưa duyệt hoặc vân tay đã đổi: bị chặn", async () => {
  const pending = await approvedBrief("pending brief for draft", { status: "PENDING_REVIEW" });
  const calls = { n: 0 };
  assert.equal((await draft.createAiDraftFromBrief(pending.id, who, deps(calls))).ok, false);
  const stale = await approvedBrief("stale fingerprint for draft", { approvedFp: "old-fingerprint" });
  assert.equal((await draft.createAiDraftFromBrief(stale.id, who, deps(calls))).ok, false);
  assert.equal(calls.n, 0);
});

test("KB đổi phiên bản sau khi duyệt: bị chặn", async () => {
  const b = await approvedBrief("kb changed for draft", { approvedKb: "0.9" });
  const calls = { n: 0 };
  const r = await draft.createAiDraftFromBrief(b.id, who, deps(calls));
  assert.equal(r.ok, false);
  assert.equal(calls.n, 0);
});

test("Tạo bản nháp: origin=ai, status=draft, chưa xuất bản, claim chưa xác nhận, chặn xuất bản", async () => {
  const before = (await store.listPosts({ status: "published" })).length;
  const b = await approvedBrief("w320 moq draft success");
  const calls = { n: 0 };
  const r = await draft.createAiDraftFromBrief(b.id, who, deps(calls));
  assert.equal(r.ok, true, r.ok ? "" : r.message);
  if (!r.ok) return;
  assert.equal(r.reused, false);
  assert.equal(calls.n, 1);
  const post = (await store.listPosts()).find((p) => p.id === r.postId)!;
  assert.equal(post.status, "draft");
  assert.equal(post.origin, "ai");
  assert.equal(post.published_at, null);
  assert.equal(post.title, "W320 cashew MOQ: check the minimum order");
  assert.match(post.content, /"type":"heading"/);
  assert.doesNotMatch(post.content, /"status"/);
  const review = post.ai_review as Record<string, unknown>;
  assert.equal(review.publish_blocked, true);
  assert.equal(review.requires_human_review, true);
  assert.equal(review.prompt_version, WRITER_PROMPT_VERSION);
  assert.deepEqual((review.claims as { status: string }[]).map((c) => c.status), ["UNVERIFIED"]);
  assert.equal((await store.listPosts({ status: "published" })).length, before);
});

test("Cùng đề cương/revision/vân tay/phiên bản: trả bản nháp cũ, không gọi AI lần hai", async () => {
  const b = await approvedBrief("pepper harvest reuse draft");
  const calls = { n: 0 };
  const later = new Date(Date.now() + DAY); // ngày khác để không vướng giới hạn một bản/ngày
  const first = await draft.createAiDraftFromBrief(b.id, who, deps(calls, GOOD, later));
  const second = await draft.createAiDraftFromBrief(b.id, who, deps(calls, GOOD, later));
  assert.equal(first.ok && second.ok, true);
  assert.equal(calls.n, 1);
  if (first.ok && second.ok) {
    assert.equal(second.postId, first.postId);
    assert.equal(second.reused, true);
  }
});

test("Nhịp viết theo mục tiêu tuần: bài thứ hai trong ngày được viết, vượt mục tiêu tuần thì dừng", async () => {
  const second = await approvedBrief("second brief same day");
  const calls = { n: 0 };
  assert.equal((await draft.createAiDraftFromBrief(second.id, who, deps(calls))).ok, true);
  const target = (await store.getStudioSettings())?.weekly_post_target ?? 3;
  let last: { ok: boolean; message?: string } = { ok: true };
  for (let i = 0; i <= target && last.ok; i += 1) {
    last = await draft.createAiDraftFromBrief((await approvedBrief(`weekly pace brief number ${i}`)).id, who, deps(calls));
  }
  assert.equal(last.ok, false);
  assert.match(last.message ?? "", /trong tuần này/);
});

test("Đầu ra sai cấu trúc hoặc nguồn lạ: không tạo bản nháp", async () => {
  const tomorrow = new Date(Date.now() + 2 * DAY);
  const b1 = await approvedBrief("bad json draft");
  const c1 = { n: 0 };
  const bad = await draft.createAiDraftFromBrief(b1.id, who, deps(c1, "{\"not\":\"a draft\"}", tomorrow));
  assert.equal(bad.ok, false);
  const b2 = await approvedBrief("unknown source draft");
  const c2 = { n: 0 };
  const unknownSource = JSON.parse(GOOD) as { source_ids: string[] };
  unknownSource.source_ids = ["ZZ9"];
  const r2 = await draft.createAiDraftFromBrief(b2.id, who, deps(c2, JSON.stringify(unknownSource), new Date(Date.now() + 3 * DAY)));
  assert.equal(r2.ok, false);
});

test("Trường status=published trong đầu ra AI bị bỏ qua; bài vẫn là nháp", async () => {
  const b = await approvedBrief("ai says published draft");
  const calls = { n: 0 };
  // Mốc xa để không chạm giới hạn 3 bản nháp/tuần đã dùng ở các ca trước.
  const r = await draft.createAiDraftFromBrief(b.id, who, deps(calls, GOOD, new Date(Date.now() + 60 * DAY)));
  assert.equal(r.ok, true, r.ok ? "" : r.message);
  if (r.ok) assert.equal((await store.listPosts()).find((p) => p.id === r.postId)!.status, "draft");
});

test("Luật thuần: đầu ra hợp lệ được chấp nhận, thiếu trường bị từ chối", () => {
  assert.equal(parseDraftOutput(GOOD, ["P1"]).ok, true);
  assert.equal(parseDraftOutput("{}", ["P1"]).ok, false);
  assert.equal(parseDraftOutput("not json", ["P1"]).ok, false);
  const one = JSON.parse(GOOD) as { sections: unknown[] };
  one.sections = [one.sections[0]];
  assert.equal(parseDraftOutput(JSON.stringify(one), ["P1"]).ok, false);
});

test("Luật thuần: HTML trong đoạn văn bị lọc trước khi thành khối", () => {
  const parsed = parseDraftOutput(GOOD.replace("Limit: this covers one listing only.", "<script>x</script>Limit only."), ["P1"]);
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.doesNotMatch(draftContentJson(parsed.value), /<script/);
});

test("Luật thuần: không có nguồn đã kiểm chứng thì chặn xuất bản", () => {
  const blockers = publishBlockers([{ statement: "x", source_id: "P1", scope: "s" }], [{ id: "P1", state: "observed" }]);
  assert.ok(blockers.some((x) => x.includes("chưa có nguồn đã kiểm chứng")));
  assert.ok(blockers.some((x) => x.includes("người duyệt chuyên môn")));
});

test("Luật thuần: đề cương đã duyệt đúng revision và KB mới được phép", () => {
  const base = { status: "APPROVED", research_decision: "READY", existing_url: null, blockers: [], revision: 1, approved_revision: 1, fingerprint: "f", approved_fingerprint: "f", approved_kb_version: "1.0", currentFingerprint: "f", currentKbVersion: "1.0" };
  assert.equal(draftEligibility(base), null);
  assert.notEqual(draftEligibility({ ...base, research_decision: "HOLD" }), null);
  assert.notEqual(draftEligibility({ ...base, approved_revision: 2 }), null);
});
