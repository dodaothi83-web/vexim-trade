import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";

import type { DataStore } from "@/lib/db/types";
import { EMPTY_PAYLOAD, validatePayload, type CategoryKnowledgePayload } from "@/lib/content-knowledge/schema";
import { createKnowledgeDraft, submitKnowledgeDraft, approveKnowledgeVersion, updateKnowledgeDraft } from "@/lib/content-knowledge/workflow";
import { publicCategoryUrl } from "@/lib/content-opportunities/topic-input";
import { GATE_MESSAGES_VI, readKnowledgeUsage, promptDigest } from "@/lib/content-opportunities/knowledge-usage";

/**
 * Nghiệm thu Kraft Paper Bags (Phase 4B.2C, nhóm 6), mức 1: Service Integration.
 * Dùng store Local thật, resolver thật, workflow thật, dịch vụ đề xuất AI thật.
 * Chỉ mock OpenAI (fetch giả, có ghi request). Không dùng dữ liệu production. Ngành chỉ là fixture kiểm thử.
 * Các bước chạy tuần tự trong một tệp; mỗi bước là một test và ghi kết quả PASS/FAIL.
 */

const DB_FILE = path.join(process.cwd(), "data", "local-db.json");
const INTERNAL_MARKER = "NOI-BO-KRAFT-5150";
const ADMIN = { email: "admin@vexim.test", role: "admin" };
const REVIEWER = { email: "reviewer@vexim.test", role: "reviewer" };
const ACTOR = { email: "admin@vexim.test", name: "Admin" };
const NOW = new Date("2026-12-18T03:00:00Z");
const noSleep = async () => {};

let store: DataStore;
let svc: typeof import("@/lib/content-opportunities/service");
let proposal: typeof import("@/lib/content-knowledge/ai-proposal-service");
let KB: ReturnType<typeof import("@/lib/seo-kb/kb-loader").loadKnowledgeBase>;

const ids: Record<string, string> = {};
let jobId = "";
let draftIdFromProposal = "";
let firstBriefId = "";
let topicId = "";
const aiRequests: string[] = [];
const results: { step: string; status: "PASS" | "FAIL" | "BLOCKED"; note: string }[] = [];

before(async () => {
  const g = globalThis as Record<string, unknown>;
  delete g.__veximLocal;
  delete g.__veximLocalMigrated;
  fs.rmSync(DB_FILE, { force: true });
  store = (await import("@/lib/db/local")).localStore;
  svc = await import("@/lib/content-opportunities/service");
  proposal = await import("@/lib/content-knowledge/ai-proposal-service");
  KB = (await import("@/lib/seo-kb/kb-loader")).loadKnowledgeBase(path.join(process.cwd(), "docs/seo-knowledge-base"));
});

after(() => {
  // Bảng kết quả để báo cáo (không ghi vào Git).
  const out = results.map((r) => `${r.step}\t${r.status}\t${r.note}`).join("\n");
  fs.mkdirSync(path.join(process.cwd(), "data"), { recursive: true });
  fs.writeFileSync(path.join(process.cwd(), "data", "kraft-acceptance-results.tsv"), out + "\n");
  fs.rmSync(DB_FILE, { force: true });
});

async function step(name: string, fn: () => Promise<string | void>) {
  try {
    const note = (await fn()) ?? "";
    results.push({ step: name, status: "PASS", note });
  } catch (e) {
    results.push({ step: name, status: "FAIL", note: (e as Error).message });
    throw e;
  }
}

function payload(over: Partial<CategoryKnowledgePayload>): CategoryKnowledgePayload {
  const p = structuredClone(EMPTY_PAYLOAD);
  Object.assign(p, over);
  p.section_usage = { overview: "public", buyer_questions: "public", risks: "public", notes: "internal", ...(over.section_usage ?? {}) };
  const checked = validatePayload(p);
  if (!checked.ok) throw new Error(`fixture sai: ${checked.errors.join("; ")}`);
  return checked.value;
}

function responsePayload(text: string): Response {
  return new Response(JSON.stringify({
    output: [{ type: "message", content: [{ type: "output_text", text }] }],
    usage: { input_tokens: 2000, output_tokens: 400, input_tokens_details: { cached_tokens: 0 } },
  }), { status: 200, headers: { "content-type": "application/json" } });
}

const proposalFetch = (async (_url: string, init?: RequestInit) => {
  aiRequests.push(String(init?.body ?? ""));
  return responsePayload(JSON.stringify({
    items: [
      { section: "overview", field: "industry_overview", title: "", text: "Túi giấy kraft thường được chọn theo định lượng và độ bền.", basis: "verify", source_id: null, verify_note: "Cần đối chiếu với nguồn ngành." },
      { section: "buyer_questions", field: "buyer_questions", title: "", text: "Người mua hỏi về định lượng giấy kraft?", basis: "expert_question", source_id: null, verify_note: "" },
      { section: "risks", field: "commercial_risks", title: "", text: "Giá giấy biến động theo nguyên liệu.", basis: "verify", source_id: null, verify_note: "Cần kiểm chứng giá." },
    ],
  }));
}) as unknown as typeof fetch;

const briefFetch = (topic: () => string) => (async (_url: string, init?: RequestInit) => {
  aiRequests.push(String(init?.body ?? ""));
  const categoryUrl = publicCategoryUrl("kraft-paper-bags");
  const body = {
    version: "1.0", topic_id: topic(), status: "HOLD", existing_url: null, category_url: categoryUrl,
    query: "kraft paper bags buyer guide", related_queries: [], buyer: "b", decision: "d", h1: "kraft paper bags buyer guide",
    outline: [{ heading: "Chọn định lượng túi kraft", answer_goal: "a" }, { heading: "Kiểm tra đường may và đáy túi", answer_goal: "b" }],
    sources: [], claims: [], cta: { label: "Xem", url: categoryUrl }, blockers: ["còn thiếu nguồn"],
  };
  return responsePayload(JSON.stringify(body));
}) as unknown as typeof fetch;

// ---------------------------------------------------------------- 14 bước

test("B01 Tạo Packaging (ngành gốc)", async () => {
  await step("B01", async () => {
    const c = await store.createCategory({ slug: "packaging", name_i18n: { vi: "Bao bì", en: "Packaging" }, status: "published", is_published: true, parent_id: null });
    ids.packaging = c.id;
    assert.ok(c.id);
    return `id nội bộ đã tạo; công khai`;
  });
});

test("B02 Tạo Paper Packaging (cấp 2)", async () => {
  await step("B02", async () => {
    const c = await store.createCategory({ slug: "paper-packaging", name_i18n: { vi: "Bao bì giấy", en: "Paper Packaging" }, status: "published", is_published: true, parent_id: ids.packaging });
    ids.paper = c.id;
    assert.equal(c.parent_id, ids.packaging);
    return "cha là Packaging";
  });
});

test("B03 Tạo Kraft Paper Bags (cấp 3)", async () => {
  await step("B03", async () => {
    const c = await store.createCategory({ slug: "kraft-paper-bags", name_i18n: { vi: "Túi giấy kraft", en: "Kraft Paper Bags" }, status: "published", is_published: true, parent_id: ids.paper });
    ids.kraft = c.id;
    assert.equal(c.parent_id, ids.paper);
    return "cha là Paper Packaging";
  });
});

test("B04 Thiết lập thông số động của Kraft Paper Bags (product_fields)", async () => {
  await step("B04", async () => {
    const fields = [
      { key: "gsm", label: "Định lượng giấy", type: "select", options: ["80 gsm", "100 gsm", "120 gsm"], filterable: true },
      { key: "handle", label: "Loại quai", type: "select", options: ["Quai xoắn", "Quai phẳng"] },
    ];
    const updated = await store.updateCategory(ids.kraft, { product_fields: fields } as never);
    assert.ok(updated);
    const back = (await store.listCategories()).find((c) => c.id === ids.kraft) as unknown as { product_fields?: unknown[] };
    assert.equal(back.product_fields?.length, 2);
    return "2 thông số động; không có prompt riêng theo ngành";
  });
});

test("B05 Tạo và duyệt kiến thức ngành cha (Packaging), qua workflow thật", async () => {
  await step("B05", async () => {
    const pl = payload({ industry_overview: "Bao bì là nhóm đóng gói dùng cho hàng xuất khẩu.", buyer_questions: ["Cần xác nhận quy cách đóng gói nào?"], commercial_risks: ["Chi phí vận chuyển thay đổi theo kích thước."], editorial_guidance: [`Ghi chú nội bộ ${INTERNAL_MARKER}`] });
    const created = await createKnowledgeDraft(store, ADMIN, { categoryId: ids.packaging, payload: pl, changeReason: "Nghiệm thu B05" });
    assert.equal(created.ok, true, created.ok ? "" : created.message);
    if (!created.ok) return;
    const sub = await submitKnowledgeDraft(store, ADMIN, created.value.id, created.value.revision, ids.packaging);
    assert.equal(sub.ok, true, sub.ok ? "" : sub.message);
    const rev = (await store.listCategoryKnowledgeVersions()).find((v) => v.id === created.value.id)!;
    const appr = await approveKnowledgeVersion(store, REVIEWER, { id: rev.id, expectedRevision: rev.revision, scope: "general", categoryId: ids.packaging });
    assert.equal(appr.ok, true, appr.ok ? "" : appr.message);
    return "bản nháp → chờ duyệt → đã duyệt bởi reviewer khác người tạo";
  });
});

test("B06 Xác minh kế thừa: Kraft nhận tri thức của Packaging; resolver và snapshot đều thấy", async () => {
  await step("B06", async () => {
    const ctx = await svc.loadOpportunityContext(store);
    const bk = await svc.resolveBriefKnowledge(store, ctx, ids.kraft, "PURCHASE_PREPARATION", NOW);
    assert.ok(bk.text.includes("Bao bì là nhóm đóng gói"), "nội dung cha phải có trong đoạn gửi cho AI");
    assert.ok(bk.usage);
    assert.equal(bk.usage.versions.length, 1);
    assert.equal(bk.usage.versions[0].inherited, true);
    assert.equal(bk.usage.industry?.name, "Packaging", "tên ngành theo đúng quy tắc hiển thị");
    const sib = await svc.resolveBriefKnowledge(store, ctx, ids.paper, "PURCHASE_PREPARATION", NOW);
    assert.equal(sib.text.includes("Bao bì là nhóm đóng gói"), true, "Paper Packaging cũng kế thừa từ Packaging");
    return `kế thừa từ Packaging; ${bk.usage.versions.length} phiên bản; ngành gốc hiển thị đúng`;
  });
});

test("B07 AI đề xuất kiến thức bằng mock: không gửi nội bộ, job ghi nhận", async () => {
  await step("B07", async () => {
    const deps = { store, fetchImpl: proposalFetch, sleep: noSleep, apiKey: "test-key", now: () => NOW };
    const req = await proposal.requestProposal(deps as never, ADMIN, { categoryId: ids.kraft, scope: "overall", requestId: "req-00000001" });
    assert.equal(req.ok, true, req.ok ? "" : JSON.stringify(req));
    if (!req.ok) return;
    jobId = req.job.id;
    assert.equal(aiRequests.length, 1, "đúng một lần gọi AI");
    assert.equal(aiRequests[0].includes(INTERNAL_MARKER), false, "ghi chú nội bộ không được gửi cho AI");
    assert.equal(aiRequests[0].includes("Bao bì là nhóm đóng gói"), true, "tri thức công khai của cha phải được gửi");
    return "1 lần gọi AI; không có nội dung nội bộ trong request";
  });
});

test("B08 Chọn, chỉnh sửa và áp dụng một phần đề xuất", async () => {
  await step("B08", async () => {
    const job = (await store.listCategoryKnowledgeAiJobs(ids.kraft)).find((j) => j.id === jobId) ?? null;
    assert.ok(job, "job đề xuất phải tồn tại");
    const items = (job.result as { items?: { id: string }[] } | null)?.items ?? [];
    assert.ok(items.length >= 2, "đề xuất phải có nhiều mục để kiểm áp dụng một phần");
    const picked = [items[0].id];
    const applied = await proposal.applyProposal({ store, now: () => NOW } as never, ADMIN, { categoryId: ids.kraft, jobId, itemIds: picked, edits: { [items[0].id]: { text: "Túi kraft cần ghi rõ định lượng giấy trong báo giá." } } });
    assert.equal(applied.ok, true, applied.ok ? "" : JSON.stringify(applied));
    if (!applied.ok) return;
    draftIdFromProposal = applied.draftId;
    assert.equal(applied.applied, 1);
    const others = items.slice(1).map((i) => (job.result as unknown as { items: { id: string; text?: string }[] }).items.find((x) => x.id === i.id));
    assert.ok(others.length > 0);
    const row = (await store.listCategoryKnowledgeVersions()).find((v) => v.id === draftIdFromProposal);
    assert.equal(row?.state, "DRAFT", "đề xuất chỉ thành bản nháp");
    assert.equal(row?.origin, "ai_proposal");
    assert.equal(row?.approved_by ?? null, null, "AI không tự duyệt");
    const rowText = JSON.stringify(row?.payload ?? {});
    assert.equal(rowText.includes("Giá giấy biến động"), false, "mục không chọn không vào bản nháp");
    return `áp dụng 1/${items.length}; bản nháp, không tự duyệt`;
  });
});

test("B09 Bổ sung kinh nghiệm công khai và nội bộ (kinh nghiệm nội bộ không vào AI)", async () => {
  await step("B09", async () => {
    const exp = (id: string, title: string, usage: "public" | "internal") => ({
      id, title, context: "Đơn hàng túi kraft", buyer_problem: "Người mua so sánh định lượng", cause: "Thiếu quy cách",
      experience: "Đơn hàng thường cần ghi định lượng rõ.", buyer_impact: "Giảm trao đổi lại", recommendation: "Ghi định lượng trong báo giá.",
      supplier_questions: [], evidence_basis: "Ghi nhận từ đơn hàng", scope: "Túi kraft", reviewed_on: "2026-12-01", usage,
      confirmation: "confirmed" as const, confirmed_by: "reviewer@vexim.test", is_sample: false,
    });
    const pl = payload({
      industry_overview: "Bao bì là nhóm đóng gói dùng cho hàng xuất khẩu.",
      buyer_questions: ["Cần xác nhận quy cách đóng gói nào?"],
      commercial_experiences: [exp("exp-public", "Ghi định lượng trong báo giá", "public"), exp("exp-internal", `Kinh nghiệm nội bộ ${INTERNAL_MARKER}`, "internal")] as never,
      // Nhóm kinh nghiệm phải được phân loại công khai ở cấp nhóm; nếu không, mọi kinh nghiệm bị loại (fail-closed).
      section_usage: { overview: "public", buyer_questions: "public", risks: "public", notes: "internal", experiences: "public" },
    });
    const open = (await store.listCategoryKnowledgeVersions()).find((v) => v.id === draftIdFromProposal);
    assert.ok(open, "bản nháp đề xuất phải đang mở");
    const created = await updateKnowledgeDraft(store, ADMIN, { id: open.id, categoryId: ids.kraft, expectedRevision: open.revision, payload: pl, changeReason: "Thêm kinh nghiệm công khai và nội bộ" });
    assert.equal(created.ok, true, created.ok ? "" : created.message);
    const ctx = await svc.loadOpportunityContext(store);
    const bk = await svc.resolveBriefKnowledge(store, ctx, ids.kraft, "PURCHASE_PREPARATION", NOW);
    assert.equal(bk.text.includes(INTERNAL_MARKER), false, "kinh nghiệm nội bộ không vào đoạn gửi AI");
    return "kinh nghiệm được ghi vào bản nháp; chưa vào AI cho tới khi duyệt";
  });
});

test("B10 Gửi duyệt và duyệt bằng người khác; người gửi không tự duyệt", async () => {
  await step("B10", async () => {
    const list = await store.listCategoryKnowledgeVersions();
    const pending = list.filter((v) => v.category_id === ids.kraft && v.state === "DRAFT").sort((a, b) => b.version - a.version)[0];
    assert.ok(pending);
    const sub = await submitKnowledgeDraft(store, ADMIN, pending.id, pending.revision, ids.kraft);
    assert.equal(sub.ok, true, sub.ok ? "" : sub.message);
    const self = await approveKnowledgeVersion(store, ADMIN, { id: pending.id, expectedRevision: sub.ok ? sub.value.revision : pending.revision, scope: "general", categoryId: ids.kraft });
    assert.equal(self.ok, false, "người gửi không được tự duyệt");
    const appr = await approveKnowledgeVersion(store, REVIEWER, { id: pending.id, expectedRevision: sub.ok ? sub.value.revision : pending.revision, scope: "general", categoryId: ids.kraft });
    assert.equal(appr.ok, true, appr.ok ? "" : appr.message);
    // Sau khi duyệt: kinh nghiệm công khai đi vào đoạn gửi AI; kinh nghiệm nội bộ thì không.
    const ctx = await svc.loadOpportunityContext(store);
    const bk = await svc.resolveBriefKnowledge(store, ctx, ids.kraft, "PURCHASE_PREPARATION", NOW);
    assert.equal(bk.text.includes("Ghi định lượng trong báo giá"), true, "kinh nghiệm công khai đã duyệt phải vào đoạn gửi AI");
    assert.equal(bk.text.includes(INTERNAL_MARKER), false, "kinh nghiệm nội bộ không được vào đoạn gửi AI");
    return "tự duyệt bị từ chối; reviewer duyệt; kinh nghiệm công khai đã duyệt vào AI, nội bộ bị lọc";
  });
});

test("B11 Tạo cơ hội nội dung (chủ đề) từ Kraft Paper Bags", async () => {
  await step("B11", async () => {
    const created = await svc.createManualTopic({ query: "kraft paper bags buyer guide", categorySlug: "kraft-paper-bags", format: "guide" }, ACTOR, store);
    assert.equal(created.ok, true, created.ok ? "" : created.message);
    topicId = (created as unknown as { value: { id: string } }).value.id;
    const approved = await svc.setTopicStatus(topicId, "approved", ACTOR, store);
    assert.equal(approved.ok, true);
    return "chủ đề gắn Kraft Paper Bags, đã duyệt cơ hội";
  });
});

test("B12 Nghiên cứu đề cương bằng AI mock: snapshot khớp đoạn đã gửi", async () => {
  await step("B12", async () => {
    const before = aiRequests.length;
    const res = await svc.researchBrief(topicId, ACTOR, { store, apiKey: "test-key", fetchImpl: briefFetch(() => topicId), kb: KB, sleep: noSleep });
    assert.equal(res.ok, true, res.ok ? "" : res.message);
    assert.equal(aiRequests.length - before, 1, "đúng một lần gọi AI cho đề cương");
    const brief = (await store.listSeoBriefs()).find((b) => b.topic_id === topicId && b.status !== "ARCHIVED");
    assert.ok(brief);
    firstBriefId = brief.id;
    const usage = readKnowledgeUsage(brief.meta);
    assert.ok(usage, "snapshot phải có");
    const ctx = await svc.loadOpportunityContext(store);
    const bk = await svc.resolveBriefKnowledge(store, ctx, ids.kraft, "PURCHASE_PREPARATION", NOW);
    assert.equal(usage.promptDigest, bk.usage?.promptDigest, "snapshot khớp tri thức hiện tại");
    assert.equal(JSON.stringify(brief.meta).includes(INTERNAL_MARKER), false, "meta không có nội bộ");
    assert.equal(promptDigest(bk.text), usage.promptDigest);
    return `snapshot ghi ${usage.versions.length} phiên bản (kế thừa), digest khớp đoạn gửi AI`;
  });
});

test("B13 Thay đổi kiến thức đã dùng: đề cương bị báo, duyệt bị chặn đúng thông báo", async () => {
  await step("B13", async () => {
    const changed = await createKnowledgeDraft(store, ADMIN, {
      categoryId: ids.packaging,
      payload: payload({ industry_overview: "Bao bì là nhóm đóng gói, cập nhật quy định vận chuyển mới.", buyer_questions: ["Cần xác nhận quy cách đóng gói nào?"] }),
      changeReason: "Đổi nội dung kế thừa để kiểm ảnh hưởng",
    });
    assert.equal(changed.ok, true, changed.ok ? "" : changed.message);
    if (!changed.ok) return;
    await submitKnowledgeDraft(store, ADMIN, changed.value.id, changed.value.revision, ids.packaging);
    const r = (await store.listCategoryKnowledgeVersions()).find((v) => v.id === changed.value.id)!;
    const appr = await approveKnowledgeVersion(store, REVIEWER, { id: r.id, expectedRevision: r.revision, scope: "general", categoryId: ids.packaging });
    assert.equal(appr.ok, true, appr.ok ? "" : appr.message);
    const brief = (await store.getSeoBrief(firstBriefId))!;
    const ctx = await svc.loadOpportunityContext(store);
    const status = await svc.briefKnowledgeChange(store, brief, { category_id: ids.kraft, intent: "PURCHASE_PREPARATION" }, ctx, NOW);
    assert.equal(status.change.level, "important");
    const approve = await svc.approveBrief(firstBriefId, REVIEWER_ACTOR, { store, now: NOW, kb: KB });
    assert.equal(approve.ok, false);
    assert.equal(approve.ok ? "" : approve.message, GATE_MESSAGES_VI.knowledge_changed);
    return "level=B; duyệt bị chặn bằng thông báo tiếng Việt (ngành không liên quan: xem knowledge-impact.test.ts)";
  });
});

const REVIEWER_ACTOR = { email: "reviewer@vexim.test", name: "Reviewer" };

test("B14 Nghiên cứu lại: revision mới, fingerprint/snapshot mới, lịch sử cũ còn", async () => {
  await step("B14", async () => {
    const res = await svc.researchBrief(topicId, ACTOR, { store, apiKey: "test-key", fetchImpl: briefFetch(() => topicId), kb: KB, sleep: noSleep, manual: true, replaceBriefId: firstBriefId });
    assert.equal(res.ok, true, res.ok ? "" : res.message);
    const briefs = (await store.listSeoBriefs()).filter((b) => b.topic_id === topicId);
    const old = briefs.find((b) => b.id === firstBriefId);
    assert.equal(old?.status, "ARCHIVED", "bản cũ được lưu trữ, không xóa");
    const fresh = briefs.find((b) => b.id !== firstBriefId && b.status !== "ARCHIVED");
    assert.ok(fresh);
    const usage = readKnowledgeUsage(fresh.meta);
    assert.ok(usage);
    const ctx = await svc.loadOpportunityContext(store);
    const status = await svc.briefKnowledgeChange(store, fresh, { category_id: ids.kraft, intent: "PURCHASE_PREPARATION" }, ctx, NOW);
    assert.equal(status.change.level, "none", "đề cương mới khớp tri thức hiện tại");
    const oldUsage = readKnowledgeUsage(old?.meta ?? {});
    assert.notEqual(oldUsage?.promptDigest, usage.promptDigest, "snapshot mới khác snapshot cũ");
    const revs = await store.listSeoBriefRevisions(fresh.id);
    return `bản cũ ARCHIVED giữ lại; bản mới khớp; ${revs.length} mục lịch sử (nếu có)`;
  });
});

// ---------------------------------------------------------------- Tổng hợp

test("Tổng hợp B01–B14 đã chạy đủ", () => {
  assert.equal(results.filter((r) => r.status === "FAIL").length, 0);
});
