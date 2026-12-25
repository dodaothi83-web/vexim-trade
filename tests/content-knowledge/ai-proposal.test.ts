import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";

import type { DataStore, CategoryKnowledgeVersionRow } from "@/lib/db/types";
import { EMPTY_PAYLOAD, validatePayload, type CategoryKnowledgePayload } from "@/lib/content-knowledge/schema";
import { contentHash } from "@/lib/content-knowledge/workflow";
import { validateProposalOutput, applyProposalItems, type ProposalItem } from "@/lib/content-knowledge/ai-proposal";

/**
 * Đề xuất tri thức bằng AI: 25 kịch bản bắt buộc của B9 + kiểm thuần.
 * Chỉ mock OpenAI (fetch giả). Mọi thứ khác là store Local thật.
 * Kiểm: số lần gọi AI, reserve/settle trong nhật ký, nội dung request đi, trạng thái job, DB không đổi ngoài ý muốn.
 */

const NOTE_MARKER = "NOI-BO-GHI-CHU-7731";
const DRAFT_MARKER = "BAN-NHAP-MO-5512";
const PEPPER_MARKER = "TIEU-DEN-RIENG-9090";
const ACTOR = { email: "manager@vexim.test", role: "admin" };
const SALE = { email: "sale@vexim.test", role: "sale" };
const REQ = (n: number) => `req-${String(n).padStart(8, "0")}`;

let store: DataStore;
let svc: typeof import("@/lib/content-knowledge/ai-proposal-service");

before(async () => {
  svc = await import("@/lib/content-knowledge/ai-proposal-service");
});

// Store Local đọc tệp cố định theo thư mục làm việc lúc nạp module: xóa trạng thái và tệp trước mỗi kịch bản.
// Thư mục riêng, để không giẫm lên tệp dữ liệu của các tệp test chạy song song.
process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "ck-proposal-")));
const DB_FILE = path.join(process.cwd(), "data", "local-db.json");
after(() => { fs.rmSync(DB_FILE, { force: true }); });

async function newStore(): Promise<DataStore> {
  const g = globalThis as Record<string, unknown>;
  delete g.__veximLocal;
  delete g.__veximLocalMigrated;
  fs.rmSync(DB_FILE, { force: true });
  store = (await import("@/lib/db/local")).localStore;
  return store;
}

function approvedPayload(): CategoryKnowledgePayload {
  const p = structuredClone(EMPTY_PAYLOAD);
  p.industry_overview = "Hạt điều được mua theo lô và phân loại theo số hạt trên kilogram.";
  p.buyer_questions = ["Tỷ lệ nhân nguyên hạt cần đạt là bao nhiêu?"];
  p.commercial_risks = ["Giá thay đổi theo mùa vụ."];
  p.editorial_guidance = [NOTE_MARKER];
  p.approved_sources = [
    { id: "src-std", title: "Tiêu chuẩn phân loại mẫu", publisher: "Cơ quan mẫu", url: "https://example.org/std", kind: "standard", verification: "verified", scope_note: "Áp dụng cho nhân điều", published_at: null, effective_at: null, last_verified_at: null, review_due_at: null, expires_at: null },
    { id: "src-unv", title: "Tài liệu chưa kiểm", publisher: "Không rõ", url: null, kind: "other", verification: "unverified", scope_note: "", published_at: null, effective_at: null, last_verified_at: null, review_due_at: null, expires_at: null },
  ];
  p.section_usage = { overview: "public", buyer_questions: "public", risks: "public", sources: "public", notes: "internal" };
  const checked = validatePayload(p);
  if (!checked.ok) throw new Error(`fixture sai: ${checked.errors.join("; ")}`);
  return checked.value;
}

interface Seed { cashew: string; child: string; grand: string; pepper: string; archived: string; unclassified: string }

async function seed(opts: { approvedCashew?: boolean; pepperApproved?: boolean } = {}): Promise<Seed> {
  const s = await newStore();
  const cashew = await s.createCategory({ slug: "cashew", name_i18n: { vi: "Hạt điều", en: "Cashew" }, status: "published", is_published: true, parent_id: null });
  const child = await s.createCategory({ slug: "cashew-roasted", name_i18n: { vi: "Hạt điều rang muối" }, status: "published", is_published: true, parent_id: cashew.id });
  const grand = await s.createCategory({ slug: "cashew-dried", name_i18n: { vi: "Hạt điều sấy" }, status: "published", is_published: true, parent_id: child.id });
  const pepper = await s.createCategory({ slug: "pepper", name_i18n: { vi: "Tiêu đen" }, status: "published", is_published: true, parent_id: null });
  const archived = await s.createCategory({ slug: "old-nuts", name_i18n: { vi: "Hạt cũ" }, status: "archived", is_published: false, parent_id: null });
  const unclassified = await s.createCategory({ slug: "unclassified", name_i18n: { vi: "Chưa phân loại" }, status: "published", is_published: true, parent_id: null });
  if (opts.approvedCashew !== false) await approve(cashew.id, approvedPayload());
  if (opts.pepperApproved) {
    const p = structuredClone(EMPTY_PAYLOAD);
    p.industry_overview = PEPPER_MARKER;
    p.section_usage = { overview: "public" };
    await approve(pepper.id, validOrThrow(p));
  }
  return { cashew: cashew.id, child: child.id, grand: grand.id, pepper: pepper.id, archived: archived.id, unclassified: unclassified.id };
}

function validOrThrow(p: CategoryKnowledgePayload): CategoryKnowledgePayload {
  const checked = validatePayload(p);
  if (!checked.ok) throw new Error(`fixture sai: ${checked.errors.join("; ")}`);
  return checked.value;
}

async function approve(categoryId: string, payload: CategoryKnowledgePayload, state: "APPROVED" | "DRAFT" = "APPROVED", revision = 1) {
  const approved = state === "APPROVED";
  const version = (await store.listCategoryKnowledgeVersions()).filter((v) => v.category_id === categoryId).length + 1;
  const r = await store.insertCategoryKnowledgeVersion({
    category_id: categoryId, version, revision, state, origin: "manual", payload,
    content_hash: contentHash(payload), change_reason: "seed", created_by: "seed@vexim.test", updated_by: null,
    submitted_by: null, submitted_at: null, approved_by: approved ? "reviewer@vexim.test" : null,
    approved_at: approved ? new Date().toISOString() : null, approved_hash: approved ? contentHash(payload) : null,
    approval_scope: approved ? "general" : null,
  });
  if (!r.ok) throw new Error(`seed thất bại: ${r.reason}`);
  return r.row;
}

function responsePayload(text: string, usage = { input_tokens: 2000, output_tokens: 400 }): Response {
  return new Response(JSON.stringify({
    output: [{ type: "message", content: [{ type: "output_text", text }] }],
    usage: { ...usage, input_tokens_details: { cached_tokens: 0 } },
  }), { status: 200, headers: { "content-type": "application/json" } });
}
const okItems = (items: unknown[]) => responsePayload(JSON.stringify({ items }));

function mockFetch(plan: (n: number) => Promise<Response> | Response) {
  const bodies: string[] = [];
  const fetchImpl = (async (_url: string, init?: RequestInit) => {
    bodies.push(String(init?.body ?? ""));
    return plan(bodies.length);
  }) as unknown as typeof fetch;
  return { fetchImpl, bodies };
}

const noSleep = async () => {};
const NOW = new Date("2026-12-18T03:00:00Z");
function deps(fetchImpl: typeof fetch) {
  return { store, fetchImpl, sleep: noSleep, apiKey: "test-key", now: () => NOW };
}

async function usageByStatus(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const r of await store.listAiUsage({ limit: 500 })) {
    if (r.feature !== "knowledge") continue;
    out[r.status] = (out[r.status] ?? 0) + 1;
  }
  return out;
}

const basicItems = () => [
  { section: "overview", field: "industry_overview", title: "", text: "Ngành này thường có nhiều quy cách hạt.", basis: "verify", source_id: null, verify_note: "Cần đối chiếu với nguồn ngành." },
  { section: "buyer_questions", field: "buyer_questions", title: "", text: "Người mua hỏi về độ ẩm khi bảo quản?", basis: "expert_question", source_id: null, verify_note: "" },
  { section: "risks", field: "commercial_risks", title: "", text: "Rủi ro về nguồn cung theo vụ mùa.", basis: "evidence", source_id: "src-std", verify_note: "" },
];

// ---------------------------------------------------------------- 25 kịch bản bắt buộc

test("S01 thành công: một lần gọi AI, đề xuất có nhãn căn cứ và nguồn hợp lệ, quyết toán đủ", async () => {
  const s = await seed();
  const { fetchImpl, bodies } = mockFetch(() => okItems(basicItems()));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "overall", requestId: REQ(1) });
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(bodies.length, 1);
  assert.equal(out.job.status, "succeeded");
  const items = out.job.result!.items;
  assert.equal(items.length, 3);
  assert.equal(items.find((i) => i.field === "commercial_risks")!.basis, "evidence");
  assert.equal(items.find((i) => i.field === "commercial_risks")!.source?.id, "src-std");
  assert.equal(items.find((i) => i.field === "buyer_questions")!.basis, "expert_question");
  assert.deepEqual(await usageByStatus(), { ok: 1 });
});

test("S02 ít dữ liệu: danh mục chưa có nội dung công khai vẫn đề xuất đủ mọi nhóm", async () => {
  const s = await seed({ approvedCashew: false });
  const { fetchImpl, bodies } = mockFetch(() => okItems([]));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.pepper, scope: "overall", requestId: REQ(2) });
  assert.equal(out.ok, true);
  assert.equal(bodies.length, 1);
  const body = JSON.parse(JSON.parse(bodies[0]).input) as { requested_sections: string[] };
  assert.equal(body.requested_sections.length, 10);
});

test("S03 chưa có sản phẩm công khai: không gửi sản phẩm, vẫn chạy", async () => {
  const s = await seed();
  const { fetchImpl, bodies } = mockFetch(() => okItems(basicItems()));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "missing", requestId: REQ(3) });
  assert.equal(out.ok, true);
  const body = JSON.parse(JSON.parse(bodies[0]).input) as { public_catalog_products: string[] };
  assert.deepEqual(body.public_catalog_products, []);
});

test("S04 kế thừa nhiều cấp: nhóm đã có ở tổ tiên không bị đề xuất lại; con không chép dữ liệu cha", async () => {
  const s = await seed();
  const { fetchImpl, bodies } = mockFetch(() => okItems([
    { section: "classifications", field: "product_classifications", title: "Nhân nguyên hạt", text: "Phân loại theo số hạt.", basis: "verify", source_id: null, verify_note: "" },
  ]));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.grand, scope: "missing", requestId: REQ(4) });
  assert.equal(out.ok, true);
  const body = JSON.parse(JSON.parse(bodies[0]).input) as { requested_sections: string[]; public_current_knowledge: Record<string, unknown> };
  assert.ok(!body.requested_sections.includes("overview"), "overview đã có ở cha");
  assert.ok(!body.requested_sections.includes("risks"), "risks đã có ở cha");
  assert.ok(body.requested_sections.includes("classifications"));
  assert.equal(body.public_current_knowledge.industry_overview, "Hạt điều được mua theo lô và phân loại theo số hạt trên kilogram.");
  if (!out.ok) return;
  const applied = await svc.applyProposal(deps(fetchImpl), ACTOR, { categoryId: s.grand, jobId: out.job.id, itemIds: out.job.result!.items.map((i) => i.id) });
  assert.equal(applied.ok, true);
  const draft = (await store.listCategoryKnowledgeVersions()).find((v) => v.category_id === s.grand && v.state === "DRAFT")!;
  assert.equal((draft.payload as CategoryKnowledgePayload).industry_overview, "", "không sao chép tổng quan của cha vào con");
});

test("S05 sai schema: đầu ra không đúng cấu trúc → job thất bại, không ghi nội dung, vẫn quyết toán", async () => {
  const s = await seed();
  const { fetchImpl } = mockFetch(() => responsePayload(JSON.stringify({ foo: 1 })));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "missing", requestId: REQ(5) });
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(out.job.status, "failed");
  assert.equal(out.job.result, null);
  assert.deepEqual(await usageByStatus(), { ok: 1 });
});

test("S06 nguồn không hợp lệ: nguồn chưa xác minh hoặc bịa bị loại; bằng chứng không nguồn bị hạ cấp", async () => {
  const s = await seed();
  const { fetchImpl } = mockFetch(() => okItems([
    { section: "risks", field: "commercial_risks", title: "", text: "Điều kiện A.", basis: "evidence", source_id: "src-unv", verify_note: "" },
    { section: "risks", field: "commercial_risks", title: "", text: "Điều kiện B.", basis: "evidence", source_id: "src-fake-999", verify_note: "" },
    { section: "risks", field: "commercial_risks", title: "", text: "Điều kiện C.", basis: "evidence", source_id: null, verify_note: "" },
  ]));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "group", group: "risks", requestId: REQ(6) });
  assert.equal(out.ok, true);
  if (!out.ok) return;
  const r = out.job.result!;
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].basis, "verify");
  assert.equal(r.items[0].source, null);
  assert.equal(r.rejected.find((x) => x.reason === "invalid_source")?.count, 2);
});

test("S07 AI tự nhận đã xác minh: mục bị loại", async () => {
  const s = await seed();
  const { fetchImpl } = mockFetch(() => okItems([
    { section: "overview", field: "industry_overview", title: "", text: "Nội dung này đã được xác minh bởi chuyên gia.", basis: "verify", source_id: null, verify_note: "" },
    { section: "overview", field: "industry_overview", title: "", text: "Giá đã được duyệt cho lô này.", basis: "verify", source_id: null, verify_note: "" },
  ]));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "group", group: "overview", requestId: REQ(7) });
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(out.job.result!.items.length, 0);
  assert.equal(out.job.result!.rejected.find((x) => x.reason === "claims_verified")?.count, 2);
});

test("S08 AI gán kinh nghiệm cho Vexim: mục bị loại", async () => {
  const s = await seed();
  const { fetchImpl } = mockFetch(() => okItems([
    { section: "risks", field: "commercial_risks", title: "", text: "Vexim đã giao nhiều lô hạt điều cho khách Đức.", basis: "verify", source_id: null, verify_note: "" },
    { section: "risks", field: "commercial_risks", title: "", text: "Kinh nghiệm của chúng tôi cho thấy lỗi ẩm thường gặp.", basis: "verify", source_id: null, verify_note: "" },
  ]));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "group", group: "risks", requestId: REQ(8) });
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(out.job.result!.items.length, 0);
  assert.equal(out.job.result!.rejected.find((x) => x.reason === "vexim_experience")?.count, 2);
});

test("S09 timeout: thử lại tối đa, sau đó job thất bại và chi phí được tính theo ước tính", async () => {
  const s = await seed();
  const { fetchImpl, bodies } = mockFetch(() => { throw Object.assign(new Error("slow"), { name: "TimeoutError" }); });
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "missing", requestId: REQ(9) });
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(bodies.length, 3, "một lần gọi và tối đa 2 lần thử lại");
  assert.equal(out.job.status, "failed");
  assert.ok(out.job.errorMessage, "người dùng thấy thông báo lỗi tiếng Việt");
  assert.deepEqual(await usageByStatus(), { error: 1 });
});

test("S10 rate limit: lỗi 429 được thử lại có giới hạn rồi báo lỗi, không lặp vô hạn", async () => {
  const s = await seed();
  const { fetchImpl, bodies } = mockFetch(() => new Response("", { status: 429 }));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "missing", requestId: REQ(10) });
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(bodies.length, 3);
  assert.equal(out.job.status, "failed");
  assert.deepEqual(await usageByStatus(), { error: 1 });
});

test("S11 thiếu ngân sách: từ chối trước khi tạo job, không gọi AI", async () => {
  const s = await seed();
  await store.saveStudioSettings({ monthly_budget_usd: 0.000001 }, "manager");
  const { fetchImpl, bodies } = mockFetch(() => okItems([]));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "missing", requestId: REQ(11) });
  assert.equal(out.ok, false);
  if (out.ok) return;
  assert.equal(out.code, "budget_exhausted");
  assert.equal(bodies.length, 0);
  assert.equal((await store.listCategoryKnowledgeAiJobs(s.cashew)).length, 0);
});

test("S12 dừng khẩn cấp: không gọi AI, không tạo job", async () => {
  const s = await seed();
  await store.saveStudioSettings({ emergency_stopped: true, emergency_stopped_at: NOW.toISOString(), emergency_stopped_by: "manager" }, "manager");
  const { fetchImpl, bodies } = mockFetch(() => okItems([]));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "missing", requestId: REQ(12) });
  assert.equal(out.ok, false);
  if (out.ok) return;
  assert.equal(out.code, "emergency_stop");
  assert.equal(bodies.length, 0);
  assert.equal((await store.listCategoryKnowledgeAiJobs(s.cashew)).length, 0);
});

test("S13 thiếu quyền: người bán bị từ chối ở lớp dịch vụ, không gọi AI", async () => {
  const s = await seed();
  const { fetchImpl, bodies } = mockFetch(() => okItems([]));
  const out = await svc.requestProposal(deps(fetchImpl), SALE, { categoryId: s.cashew, scope: "missing", requestId: REQ(13) });
  assert.equal(out.ok, false);
  if (out.ok) return;
  assert.equal(out.code, "forbidden");
  assert.equal(bodies.length, 0);
  const none = await svc.requestProposal(deps(fetchImpl), null, { categoryId: s.cashew, scope: "missing", requestId: REQ(13) });
  assert.equal(none.ok, false);
  assert.equal(bodies.length, 0);
});

test("S14 nhấn hai lần: cùng mã yêu cầu chỉ gọi AI một lần", async () => {
  const s = await seed();
  const { fetchImpl, bodies } = mockFetch(() => okItems(basicItems()));
  const first = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "missing", requestId: REQ(14) });
  const second = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "missing", requestId: REQ(14) });
  assert.equal(bodies.length, 1);
  assert.equal(first.ok && second.ok, true);
  if (!first.ok || !second.ok) return;
  assert.equal(first.job.id, second.job.id);
  assert.equal(second.reused, true);
  assert.equal((await store.listCategoryKnowledgeAiJobs(s.cashew)).length, 1);
});

test("S15 hai request cùng lúc: chỉ một job chạy, request còn lại bị từ chối ở DB", async () => {
  const s = await seed();
  const { fetchImpl, bodies } = mockFetch(async () => {
    await new Promise((r) => setTimeout(r, 40));
    return okItems(basicItems());
  });
  const [a, b] = await Promise.all([
    svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "missing", requestId: REQ(15) }),
    svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "missing", requestId: REQ(16) }),
  ]);
  assert.equal(bodies.length, 1, "chỉ một lần gọi AI");
  const oks = [a, b].filter((x) => x.ok);
  const fails = [a, b].filter((x) => !x.ok) as { code: string }[];
  assert.equal(oks.length, 1);
  assert.equal(fails[0].code, "active_exists");
  assert.equal((await store.listCategoryKnowledgeAiJobs(s.cashew)).length, 1);
});

test("S16 refresh sau khi hoàn thành: tải lại trang và gửi lại cùng mã không gọi AI", async () => {
  const s = await seed();
  const { fetchImpl, bodies } = mockFetch(() => okItems(basicItems()));
  const done = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "missing", requestId: REQ(17) });
  assert.equal(done.ok, true);
  // Tải lại trang: chỉ đọc lịch sử, không gọi AI.
  const jobs = await store.listCategoryKnowledgeAiJobs(s.cashew);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].status, "succeeded");
  const again = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "missing", requestId: REQ(17) });
  assert.equal(again.ok && again.reused, true);
  assert.equal(bodies.length, 1);
});

test("S17 sửa khi AI đang chạy: nội dung thay đổi giữa chừng → kết quả không áp dụng được, phải đề xuất lại", async () => {
  const s = await seed();
  const { fetchImpl } = mockFetch(async () => {
    // Người khác tạo bản nháp trong lúc AI đang chạy.
    await approve(s.cashew, approvedPayload(), "DRAFT", 1);
    return okItems(basicItems());
  });
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "missing", requestId: REQ(18) });
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(out.job.stale, false, "trạng thái lúc tạo job chưa đổi, chỉ đổi sau khi AI chạy xong");
  const applied = await svc.applyProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, jobId: out.job.id, itemIds: ["p0"] });
  assert.equal(applied.ok, false);
  if (applied.ok) return;
  assert.ok(["stale", "open_draft"].includes(applied.code));
});

test("S18 bản nháp đổi revision khi AI chạy: áp dụng bị từ chối, yêu cầu xem lại", async () => {
  const s = await seed();
  const draft = await approve(s.cashew, approvedPayload(), "DRAFT", 1);
  const { fetchImpl } = mockFetch(async () => {
    await store.updateCategoryKnowledgeVersion(draft.id, { change_reason: "người khác sửa" }, 1);
    return okItems(basicItems());
  });
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "missing", requestId: REQ(19) });
  assert.equal(out.ok, true);
  if (!out.ok) return;
  const applied = await svc.applyProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, jobId: out.job.id, itemIds: ["p0"] });
  assert.equal(applied.ok, false);
  if (applied.ok) return;
  assert.equal(applied.code, "stale");
});

test("S19 áp dụng một phần: chỉ mục đã chọn vào bản nháp, mục còn lại không bị áp dụng ngầm", async () => {
  const s = await seed();
  const { fetchImpl } = mockFetch(() => okItems(basicItems()));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "overall", requestId: REQ(20) });
  if (!out.ok) throw new Error("setup");
  const applied = await svc.applyProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, jobId: out.job.id, itemIds: ["p1"] });
  assert.equal(applied.ok, true);
  if (!applied.ok) return;
  assert.equal(applied.applied, 1);
  const draft = (await store.listCategoryKnowledgeVersions()).find((v) => v.category_id === s.cashew && v.state === "DRAFT")!;
  const p = draft.payload as CategoryKnowledgePayload;
  assert.equal(p.buyer_questions.length, 2, "giữ câu hỏi cũ và thêm một câu mới");
  assert.equal(p.commercial_risks.length, 1, "mục chưa chọn không vào bản nháp");
  const job = await store.getCategoryKnowledgeAiJob(out.job.id);
  assert.deepEqual((job!.applied as { ids: string[] }).ids, ["p1"]);
});

test("S20 bỏ qua toàn bộ: không tạo bản nháp, không gọi AI thêm", async () => {
  const s = await seed();
  const { fetchImpl, bodies } = mockFetch(() => okItems(basicItems()));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "overall", requestId: REQ(21) });
  if (!out.ok) throw new Error("setup");
  const applied = await svc.applyProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, jobId: out.job.id, itemIds: [] });
  assert.equal(applied.ok, false);
  assert.equal(bodies.length, 1);
  assert.equal((await store.listCategoryKnowledgeVersions()).filter((v) => v.state === "DRAFT").length, 0);
});

test("S21 không đổi bản đã duyệt: áp dụng chỉ tạo bản nháp mới, bản APPROVED giữ nguyên", async () => {
  const s = await seed();
  const before = (await store.listCategoryKnowledgeVersions()).find((v) => v.category_id === s.cashew && v.state === "APPROVED")!;
  const { fetchImpl } = mockFetch(() => okItems(basicItems()));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "overall", requestId: REQ(22) });
  if (!out.ok) throw new Error("setup");
  await svc.applyProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, jobId: out.job.id, itemIds: ["p0", "p1"] });
  const after = (await store.listCategoryKnowledgeVersions()).find((v) => v.id === before.id)!;
  assert.equal(after.state, "APPROVED");
  assert.equal(after.content_hash, before.content_hash);
  assert.equal(after.revision, before.revision);
  assert.deepEqual(after.payload, before.payload);
});

test("S22 không tự duyệt: bản nháp tạo ra là DRAFT, không có người duyệt, không chuyển sang chờ duyệt", async () => {
  const s = await seed();
  const { fetchImpl } = mockFetch(() => okItems(basicItems()));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "overall", requestId: REQ(23) });
  if (!out.ok) throw new Error("setup");
  await svc.applyProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, jobId: out.job.id, itemIds: ["p1"] });
  const draft = (await store.listCategoryKnowledgeVersions()).find((v) => v.category_id === s.cashew && v.state === "DRAFT")!;
  assert.equal(draft.origin, "ai_proposal");
  assert.equal(draft.approved_by, null);
  assert.equal(draft.approved_at, null);
  assert.equal(draft.submitted_by, null);
});

test("S23 không tự xuất bản: danh mục và bài viết không đổi sau đề xuất và áp dụng", async () => {
  const s = await seed();
  const cat = (await store.listCategories()).find((c) => c.id === s.cashew)!;
  const postsBefore = (await store.listPosts()).length;
  const { fetchImpl } = mockFetch(() => okItems(basicItems()));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "overall", requestId: REQ(24) });
  if (!out.ok) throw new Error("setup");
  await svc.applyProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, jobId: out.job.id, itemIds: ["p0", "p1", "p2"] });
  const catAfter = (await store.listCategories()).find((c) => c.id === s.cashew)!;
  assert.equal(catAfter.status, cat.status);
  assert.equal(catAfter.is_published, cat.is_published);
  assert.equal((await store.listPosts()).length, postsBefore);
});

test("S24 không lộ nội bộ: nội dung nhóm nội bộ, bản nháp, nguồn chưa xác minh không vào request gửi AI", async () => {
  const s = await seed();
  const draftPayload = structuredClone(approvedPayload());
  void s;
  draftPayload.industry_overview = DRAFT_MARKER;
  await approve(s.cashew, draftPayload, "DRAFT", 1);
  const { fetchImpl, bodies } = mockFetch(() => okItems(basicItems()));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "missing", requestId: REQ(25) });
  assert.equal(out.ok, true);
  const all = bodies.join("\n");
  assert.ok(!all.includes(NOTE_MARKER), "nhóm nội bộ không được gửi");
  assert.ok(!all.includes(DRAFT_MARKER), "bản nháp không được dùng làm ngữ cảnh");
  assert.ok(!all.includes("src-unv"), "nguồn chưa xác minh không được gửi");
  assert.ok(!all.includes("Tài liệu chưa kiểm"));
  assert.ok(!all.includes(ACTOR.email), "không gửi email người dùng");
  assert.ok(!all.includes("section_usage"));
  assert.ok(!all.includes("approved_by"));
  assert.ok(!all.includes("reviewer@vexim.test"));
});

test("S25 không lẫn ngành: ngành khác không vào request; nội dung nhắc tới ngành khác bị loại", async () => {
  const s = await seed({ pepperApproved: true });
  const { fetchImpl, bodies } = mockFetch(() => okItems([
    { section: "overview", field: "industry_overview", title: "", text: "Hạt điều thường đi kèm tiêu đen trong cùng lô hàng.", basis: "verify", source_id: null, verify_note: "" },
    { section: "risks", field: "commercial_risks", title: "", text: "Rủi ro về độ ẩm chung cho hạt.", basis: "verify", source_id: null, verify_note: "" },
  ]));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.cashew, scope: "overall", requestId: REQ(26) });
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.ok(!bodies.join("\n").includes(PEPPER_MARKER), "không gửi dữ liệu ngành khác");
  assert.equal(out.job.result!.rejected.find((x) => x.reason === "other_industry")?.count, 1);
  assert.equal(out.job.result!.items.length, 1);
});

// ---------------------------------------------------------------- Bổ sung: danh mục lưu trữ và dữ liệu chưa phân loại

test("S26 danh mục lưu trữ không được đề xuất", async () => {
  const s = await seed();
  const { fetchImpl, bodies } = mockFetch(() => okItems([]));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.archived, scope: "missing", requestId: REQ(27) });
  assert.equal(out.ok, false);
  assert.equal(bodies.length, 0);
});

test("S27 dữ liệu chưa phân loại không vào AI: nhóm không có quyền sử dụng công khai bị bỏ", async () => {
  const s = await seed();
  const p = structuredClone(EMPTY_PAYLOAD);
  p.buyer_questions = ["Câu hỏi chưa phân loại CHUA-PHAN-LOAI-42"];
  p.section_usage = {};
  await approve(s.unclassified, validOrThrow(p));
  const { fetchImpl, bodies } = mockFetch(() => okItems([]));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: s.unclassified, scope: "missing", requestId: REQ(28) });
  assert.equal(out.ok, true);
  assert.ok(!bodies.join("\n").includes("CHUA-PHAN-LOAI-42"));
  void s;
});

// ---------------------------------------------------------------- Kiểm thuần (không I/O)

test("kiểm đầu ra: mục đúng nhóm nhưng sai trường bị loại; số liệu thương mại không được coi là bằng chứng", () => {
  const out = validateProposalOutput({
    items: [
      { section: "risks", field: "buyer_questions", title: "", text: "x", basis: "evidence", source_id: null, verify_note: "" },
      { section: "risks", field: "commercial_risks", title: "", text: "MOQ là 500 kg theo quy định.", basis: "evidence", source_id: null, verify_note: "" },
    ],
  }, { requested: ["risks"], validSources: new Map(), catalogKeys: new Set(), foreignNames: [], existing: EMPTY_PAYLOAD });
  assert.equal(out.items.length, 1);
  assert.equal(out.items[0].basis, "verify");
  assert.equal(out.rejected.find((r) => r.reason === "section_mismatch")?.count, 1);
});

test("kiểm đầu ra: nhóm không được yêu cầu bị loại", () => {
  const out = validateProposalOutput({
    items: [{ section: "overview", field: "industry_overview", title: "", text: "abc", basis: "verify", source_id: null, verify_note: "" }],
  }, { requested: ["risks"], validSources: new Map(), catalogKeys: new Set(), foreignNames: [], existing: EMPTY_PAYLOAD });
  assert.equal(out.items.length, 0);
});

test("áp dụng: không ghi đè trường đơn đã có nội dung và không thêm mục trùng", () => {
  const base = structuredClone(EMPTY_PAYLOAD);
  base.industry_overview = "Đã có sẵn";
  base.commercial_risks = ["Đã có rủi ro"];
  const items: ProposalItem[] = [
    { id: "a", section: "overview", field: "industry_overview", title: "", text: "Mới", basis: "verify", source: null, verifyNote: "", duplicate: false },
    { id: "b", section: "risks", field: "commercial_risks", title: "", text: "Đã có rủi ro", basis: "verify", source: null, verifyNote: "", duplicate: false },
    { id: "c", section: "risks", field: "commercial_risks", title: "", text: "Rủi ro mới", basis: "missing", source: null, verifyNote: "", duplicate: false },
  ];
  const r = applyProposalItems(base, items);
  assert.equal(r.payload.industry_overview, "Đã có sẵn");
  assert.deepEqual(r.applied, ["c"]);
  assert.equal(r.payload.commercial_risks[1], "[Thiếu thông tin] Rủi ro mới");
});
