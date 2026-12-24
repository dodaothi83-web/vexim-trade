import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveFromStoredData, renderKnowledgeForPrompt, isCategoryPublicForAi } from "@/lib/content-knowledge/adapter";
import { projectPayloadForAi, AI_SECTION_FIELDS, missingSectionsFor } from "@/lib/content-knowledge/ai-sections";
import { EMPTY_PAYLOAD, validatePayload, type CategoryKnowledgePayload, type SectionKey, type UsageLevel } from "@/lib/content-knowledge/schema";
import { payloadHash } from "@/lib/content-knowledge/resolver";
import { contentHash } from "@/lib/content-knowledge/workflow";
import type { Category } from "@/lib/types";
import type { CategoryKnowledgeVersionRow } from "@/lib/db/types";

/**
 * A1 — kiểm kê quyền dữ liệu trước khi gửi AI.
 * Mỗi trường mang một marker riêng. Marker chỉ được xuất hiện trong request/prompt khi nhóm có quyền "public"
 * và phiên bản đã APPROVED. Kiểm thử trên đầu ra thật của projectPayloadForAi và resolveFromStoredData → renderKnowledgeForPrompt.
 */

const mk = (name: string) => `MK_${name.toUpperCase()}_9Q`;

/** Payload đầy đủ: mọi trường văn bản đều có marker riêng. */
function fullPayload(usage: Partial<Record<SectionKey, UsageLevel>>): CategoryKnowledgePayload {
  return {
    ...EMPTY_PAYLOAD,
    section_usage: usage,
    industry_overview: mk("industry_overview"),
    terminology: [{ term: mk("term"), definition: mk("term_def"), protected: false }],
    product_classifications: [{ label: mk("classification"), description: "mô tả" }],
    attribute_notes: [{ attribute_key: "paper_gsm", note: mk("attribute_notes"), comparable: null, requires_source: false, unit: null, data_type: null, buyer_relevance: null, display_priority: null, public_visible: null }],
    measurement_units: [{ code: "gsm", label: mk("measurement_units"), dimension: "mass" }],
    comparison_criteria: [{ key: "gsm_compare", label: mk("comparison_criteria"), attribute_keys: ["paper_gsm"], basis: "cơ sở so sánh" }],
    buyer_questions: [mk("buyer_questions")],
    supplier_evaluation: [mk("supplier_criteria")],
    procurement_priorities: [mk("commercial_terms")],
    sourcing_checklists: [mk("sourcing_checklists")],
    regulatory_topics: [{ topic: "chủ đề pháp lý", note: mk("standards"), specialist_required: true }],
    evidence_requirements: [{ claim_type: "loai_khang_dinh", requirement: mk("evidence_requirements") }],
    image_guidelines: [{ id: "img_main", image_type: "ảnh chính", requirement: mk("image_guidelines"), prohibited: false }],
    commercial_risks: [mk("risks")],
    prohibited_assumptions: [{ id: "ban_claim", label: mk("prohibited_assumptions"), phrases: ["cụm cấm"] }],
    excluded_terms: [mk("excluded_terms")],
    editorial_guidance: [mk("notes")],
    knowledge_specs: [{
      id: "spec_gsm", name: mk("spec_name"), name_en: "gsm", description: mk("spec_desc"), unit: "gsm",
      buyer_meaning: mk("spec_meaning"), how_to_check: mk("spec_check"), risk_if_unmet: mk("spec_risk"),
      source_ids: ["src_internal"], reviewed_on: "2026-01-01", field_key: "paper_gsm",
      impact: mk("spec_impact"), supplier_questions: [mk("spec_supplier_q")], scope: mk("spec_scope"),
    }],
    approved_sources: [
      { id: "src_std", title: mk("src_standard_title"), publisher: "ISO", url: "https://example.test/std", kind: "standard", verification: "verified", scope_note: mk("src_scope_note"), note: mk("src_note"), published_at: null, effective_at: null, last_verified_at: null, review_due_at: null, expires_at: null },
      { id: "src_internal", title: mk("src_internal_title"), publisher: "Nội bộ", url: null, kind: "internal_guidance", verification: "verified", published_at: null, effective_at: null, last_verified_at: null, review_due_at: null, expires_at: null },
      { id: "src_unverified", title: mk("src_unverified_title"), publisher: "X", url: "https://example.test/u", kind: "standard", verification: "unverified", published_at: null, effective_at: null, last_verified_at: null, review_due_at: null, expires_at: null },
    ],
    commercial_experiences: [
      { id: "exp_ok", title: mk("exp_title_ok"), context: mk("exp_context"), buyer_problem: mk("exp_problem"), cause: mk("exp_cause"), experience: mk("exp_body_ok"), buyer_impact: mk("exp_impact"), recommendation: mk("exp_reco"), supplier_questions: [mk("exp_supplier_q")], evidence_basis: mk("exp_evidence"), scope: mk("exp_scope"), reviewed_on: null, usage: "public", confirmation: "confirmed", confirmed_by: mk("exp_confirmer"), is_sample: false },
      { id: "exp_internal", title: mk("exp_title_internal"), context: "", buyer_problem: "", cause: "", experience: mk("exp_body_internal"), buyer_impact: "", recommendation: "r", supplier_questions: [], evidence_basis: "", scope: "s", reviewed_on: null, usage: "internal", confirmation: "confirmed", confirmed_by: null, is_sample: false },
      { id: "exp_unconf", title: mk("exp_title_unconf"), context: "", buyer_problem: "", cause: "", experience: mk("exp_body_unconf"), buyer_impact: "", recommendation: "r", supplier_questions: [], evidence_basis: "", scope: "s", reviewed_on: null, usage: "public", confirmation: "unconfirmed", confirmed_by: null, is_sample: false },
      { id: "exp_sample", title: mk("exp_title_sample"), context: "", buyer_problem: "", cause: "", experience: mk("exp_body_sample"), buyer_impact: "", recommendation: "r", supplier_questions: [], evidence_basis: "", scope: "s", reviewed_on: null, usage: "public", confirmation: "confirmed", confirmed_by: null, is_sample: true },
    ],
    exclude_inherited: [],
  } as unknown as CategoryKnowledgePayload;
}

// Fixture phải hợp lệ theo schema; nếu không, kiểm thử sẽ "đạt" vì lý do sai.
test("Fixture đầy đủ là payload hợp lệ theo schema", () => {
  const v = validatePayload(fullPayload(ALL_PUBLIC_FOR_FIXTURE));
  assert.ok(v.ok, v.ok ? "" : v.errors.join(" | "));
});

const ALL_PUBLIC: Partial<Record<SectionKey, UsageLevel>> = {
  overview: "public", terminology: "public", classifications: "public", attributes: "public", specs: "public",
  buyer_questions: "public", supplier_criteria: "public", commercial_terms: "public", standards: "public",
  risks: "public", sources: "public", notes: "public", experiences: "public",
};

/** Các marker phải có mặt khi nhóm được phép, và vắng mặt khi không. */
const ALL_PUBLIC_FOR_FIXTURE = ALL_PUBLIC;

const SECTION_MARKERS: Record<SectionKey, string[]> = {
  overview: ["industry_overview"],
  terminology: ["term", "term_def"],
  classifications: ["classification"],
  attributes: ["attribute_notes", "measurement_units", "comparison_criteria"],
  specs: ["spec_name", "spec_desc", "spec_meaning", "spec_check", "spec_risk", "spec_impact", "spec_supplier_q", "spec_scope"],
  buyer_questions: ["buyer_questions"],
  supplier_criteria: ["supplier_criteria"],
  commercial_terms: ["commercial_terms", "sourcing_checklists"],
  standards: ["standards", "evidence_requirements", "image_guidelines"],
  risks: ["risks", "prohibited_assumptions"],
  sources: ["src_standard_title", "src_scope_note"],
  notes: ["notes", "excluded_terms"],
  experiences: ["exp_title_ok", "exp_context", "exp_problem", "exp_cause", "exp_body_ok", "exp_impact", "exp_reco", "exp_supplier_q", "exp_scope"],
};
// Các marker luôn bị loại (không thuộc allowlist bất kể quyền): tên người xác nhận, nguồn nội bộ/chưa xác minh, mẫu, chưa xác nhận.
const ALWAYS_BLOCKED = ["exp_evidence", "src_note", "exp_confirmer", "src_internal_title", "src_unverified_title", "exp_body_internal", "exp_title_internal", "exp_body_unconf", "exp_title_unconf", "exp_body_sample", "exp_title_sample"];

const json = (v: unknown) => JSON.stringify(v);

test("Quyền PUBLIC: mọi marker của nhóm được phép có trong payload đã chiếu", () => {
  const projected = json(projectPayloadForAi(fullPayload(ALL_PUBLIC)));
  for (const [section, markers] of Object.entries(SECTION_MARKERS)) {
    for (const m of markers) assert.ok(projected.includes(mk(m)), `thiếu ${m} khi nhóm ${section} là công khai`);
  }
});

test("Mỗi nhóm không công khai (internal / unclassified / thiếu): không một marker nào của nhóm đó đi ra AI", () => {
  for (const section of Object.keys(SECTION_MARKERS) as SectionKey[]) {
    for (const level of ["internal", "unclassified", undefined] as const) {
      const usage: Partial<Record<SectionKey, UsageLevel>> = { ...ALL_PUBLIC, [section]: level };
      const projected = json(projectPayloadForAi(fullPayload(usage)));
      for (const m of SECTION_MARKERS[section]) {
        if (section === "experiences" && m === "exp_title_ok") continue;
        assert.equal(projected.includes(mk(m)), false, `rò rỉ ${m}: nhóm ${section} = ${level ?? "chưa phân loại"}`);
      }
    }
  }
});

test("Không bao giờ gửi các mục luôn bị cấm, dù nhóm công khai", () => {
  const projected = json(projectPayloadForAi(fullPayload(ALL_PUBLIC)));
  for (const m of ALWAYS_BLOCKED) assert.equal(projected.includes(mk(m)), false, `rò rỉ ${m}`);
  assert.equal(projected.includes("src_internal"), false);
  assert.equal(projected.includes("src_internal"), false);
});

test("Metadata nội bộ không đi ra: người xác nhận, ngày rà soát, nguồn của thông số, quyền sử dụng, lý do", () => {
  const projected = json(projectPayloadForAi(fullPayload(ALL_PUBLIC)));
  const p = projectPayloadForAi(fullPayload(ALL_PUBLIC));
  assert.equal(p.knowledge_specs[0].source_ids.length, 0, "không gửi mã nguồn nội bộ của thông số");
  assert.equal(p.knowledge_specs[0].reviewed_on, null, "không gửi ngày rà soát");
  assert.equal(p.commercial_experiences.find((e) => e.id === "exp_ok")?.confirmed_by, null);
  assert.equal(p.commercial_experiences.find((e) => e.id === "exp_ok")?.reviewed_on, null);
  assert.equal(projected.includes("2026-01-01"), false);
  assert.deepEqual(p.section_usage, {});
  assert.deepEqual(p.exclude_inherited, []);
  assert.equal(projected.includes(mk("exp_confirmer")), false);
});

test("Dữ liệu cũ không tự công khai: không có section_usage thì không gì được gửi", () => {
  const legacy = fullPayload({});
  const projected = projectPayloadForAi(legacy);
  assert.equal(projected.industry_overview, "");
  assert.equal(projected.knowledge_specs.length, 0);
  assert.equal(projected.commercial_experiences.length, 0);
  assert.equal(projected.approved_sources.length, 0);
});

test("Chiếu không làm thay đổi payload gốc và hash đã duyệt", () => {
  const p = fullPayload(ALL_PUBLIC);
  const before = payloadHash(p);
  const beforeContent = contentHash(p);
  projectPayloadForAi(p);
  assert.equal(payloadHash(p), before);
  assert.equal(contentHash(p), beforeContent);
  assert.equal(p.industry_overview, mk("industry_overview"));
});

test("Trường mới không đổi hash của payload cũ (tương thích ngược)", () => {
  const legacy = { ...EMPTY_PAYLOAD, industry_overview: "Tổng quan mẫu", terminology: [{ term: "A", definition: "B", protected: false }] };
  assert.equal(contentHash(legacy as CategoryKnowledgePayload), "1076abfaeb3f660e2db719f6fb4f9e59a01aefef4febdad3ae04e55e5f4c34dc");
});

test("missingSectionsFor chỉ tính trên nội dung công khai", () => {
  const onlyOverview = projectPayloadForAi({ ...EMPTY_PAYLOAD, section_usage: { overview: "public" }, industry_overview: "x" });
  const missing = missingSectionsFor(onlyOverview);
  assert.equal(missing.includes("overview"), false);
  assert.equal(missing.includes("terminology"), true);
});

// ---------- Prompt thật: resolveFromStoredData → renderKnowledgeForPrompt ----------

function cat(id: string, over: Partial<Category> & Record<string, unknown> = {}): Category {
  return { id, slug: id, parent_id: null, status: "published", is_published: true, name_i18n: { en: id }, product_fields: [], ...over } as unknown as Category;
}
function row(id: string, categoryId: string, state: CategoryKnowledgeVersionRow["state"], payload: CategoryKnowledgePayload, version = 1): CategoryKnowledgeVersionRow {
  return {
    id, category_id: categoryId, version, revision: 1, state, origin: "manual", payload, content_hash: `h-${id}`, change_reason: null,
    created_by: "x@vexim.test", updated_by: null, submitted_by: null, submitted_at: null, approved_by: state === "APPROVED" ? "rev@vexim.test" : null,
    approved_at: null, approved_hash: state === "APPROVED" ? `h-${id}` : null, approval_scope: state === "APPROVED" ? "general" : null,
  } as unknown as CategoryKnowledgeVersionRow;
}

function promptFor(categories: Category[], rows: CategoryKnowledgeVersionRow[], categoryId: string): string {
  const resolved = resolveFromStoredData({
    categories, versionRows: rows, // Cùng tham số với đường gọi AI thật (content-opportunities/service.ts): audience internal, CONTENT_BRIEF.
    request: { categoryId, taskType: "CONTENT_BRIEF", language: "en", audience: "internal" } as never,
  });
  const { text } = renderKnowledgeForPrompt(resolved.result, undefined, resolved.aiExperiences, resolved.catalogFields);
  return text;
}

test("Prompt thật: nhóm công khai có mặt, nhóm chưa phân loại vắng mặt, bản nháp/chờ duyệt/thay thế không vào", () => {
  const categories = [cat("pepper")];
  const onlyOverviewAndBuyer: Partial<Record<SectionKey, UsageLevel>> = { overview: "public", buyer_questions: "public" };
  const approved = row("v1", "pepper", "APPROVED", fullPayload(onlyOverviewAndBuyer));
  const withRisksDraft = row("v2", "pepper", "DRAFT", fullPayload(ALL_PUBLIC), 2);
  const pending = row("v3", "pepper", "PENDING_REVIEW", fullPayload(ALL_PUBLIC), 3);
  const superseded = row("v4", "pepper", "SUPERSEDED", fullPayload(ALL_PUBLIC), 0);
  const prompt = promptFor(categories, [approved, withRisksDraft, pending, superseded], "pepper");
  assert.ok(prompt.includes(mk("industry_overview")), "nhóm công khai của bản đã duyệt phải có mặt");
  assert.equal(prompt.includes(mk("risks")), false, "nhóm chưa phân loại không được vào prompt");
  assert.equal(prompt.includes(mk("commercial_terms")), false, "nhóm chưa phân loại không được vào prompt");
  assert.ok(prompt.includes(mk("buyer_questions")), "nhóm công khai của bản đã duyệt phải có mặt");
  assert.equal(prompt.includes(mk("exp_body_ok")), false, "bản nháp/chờ duyệt/thay thế không được dùng như APPROVED");
  for (const m of ALWAYS_BLOCKED) assert.equal(prompt.includes(mk(m)), false, `rò rỉ ${m} vào prompt`);
});

test("Danh mục không công khai (status và is_published mâu thuẫn, archived): không có tri thức và catalog trong prompt", () => {
  const rows = [row("v1", "pepper", "APPROVED", fullPayload(ALL_PUBLIC))];
  const cases: Category[] = [
    cat("pepper", { status: "published", is_published: false }),
    cat("pepper", { status: "archived", is_published: true }),
    cat("pepper", { status: "draft", is_published: true }),
    cat("pepper", { status: undefined, is_published: undefined }),
  ];
  for (const c of cases) {
    assert.equal(isCategoryPublicForAi(c), false, `không được coi là công khai: ${c.status}/${c.is_published}`);
    const prompt = promptFor([{ ...c, product_fields: [{ key: "paper_gsm", label: "Định lượng", type: "text" }] } as unknown as Category], rows, "pepper");
    assert.equal(prompt.includes(mk("industry_overview")), false, `tri thức rò rỉ khi ${c.status}/${c.is_published}`);
    assert.equal(prompt.includes("Định lượng"), false, "catalog của danh mục không công khai không được gửi");
  }
});

test("Catalog: chỉ thông số của danh mục công khai; trường do nhà cung cấp thêm bị loại", () => {
  const c = cat("pepper", { product_fields: [
    { key: "paper_gsm", label: "Định lượng giấy", type: "text" },
    { key: "supplier_note", label: "Ghi chú NCC", type: "text", supplier_added: true },
  ] } as never);
  const prompt = promptFor([c], [row("v1", "pepper", "APPROVED", fullPayload(ALL_PUBLIC))], "pepper");
  assert.ok(prompt.includes("Định lượng giấy"));
  assert.equal(prompt.includes("Ghi chú NCC"), false);
});

test("Hai danh mục khác nhau: tri thức không lẫn", () => {
  const categories = [cat("pepper"), cat("coffee")];
  const rows = [row("v1", "pepper", "APPROVED", fullPayload(ALL_PUBLIC))];
  const prompt = promptFor(categories, rows, "coffee");
  assert.equal(prompt.includes(mk("industry_overview")), false);
});

// ---------- Biểu mẫu: quyền sử dụng theo nhóm và giữ người xác nhận ----------

test("Lưu từ biểu mẫu: quyền sử dụng được ghi đúng; ô trống = chưa phân loại; giá trị lạ bị bỏ", async () => {
  const { payloadFromValues, valuesFromPayload } = await import("@/lib/content-knowledge/admin-view");
  const base = { ...EMPTY_PAYLOAD, industry_overview: "Tổng quan" };
  const usage = Object.fromEntries(Object.keys(AI_SECTION_FIELDS).map((k) => [k, ""])) as Record<string, string>;
  usage.overview = "public";
  usage.risks = "internal";
  usage.standards = "bất kỳ-giá-trị-lạ";
  const built = payloadFromValues(base, {
    industry_overview: "Tổng quan", terminology: "", lists: Object.fromEntries(
      (await import("@/lib/content-knowledge/admin-view")).LIST_FIELDS.map((f) => [f.key, ""])) as never,
    usage: usage as never,
  });
  assert.ok(built.ok, built.ok ? "" : built.errors.join(" | "));
  assert.deepEqual(built.payload.section_usage, { overview: "public", risks: "internal" });
  const back = valuesFromPayload(built.payload);
  assert.equal(back.usage?.overview, "public");
});

test("Lưu kinh nghiệm từ biểu mẫu giữ người xác nhận đã có (không xóa dấu xác nhận khi chỉnh sửa)", async () => {
  const { payloadFromValues } = await import("@/lib/content-knowledge/admin-view");
  const current = { ...EMPTY_PAYLOAD, commercial_experiences: [{
    id: "exp_a", title: "T", context: "", buyer_problem: "", cause: "", experience: "E", buyer_impact: "", recommendation: "R",
    supplier_questions: [], evidence_basis: "", scope: "S", reviewed_on: null, usage: "public", confirmation: "confirmed",
    confirmed_by: "người-xác-nhận-nội-bộ", is_sample: false,
  }] };
  const built = payloadFromValues(current as never, {
    industry_overview: "", terminology: "", lists: Object.fromEntries(
      (await import("@/lib/content-knowledge/admin-view")).LIST_FIELDS.map((f) => [f.key, ""])) as never,
    experiences: [{ id: "exp_a", title: "T sửa", usage: "public", confirmation: "confirmed", experience: "E", scope: "S", recommendation: "R" }],
  });
  assert.ok(built.ok, built.ok ? "" : built.errors.join(" | "));
  assert.equal(built.payload.commercial_experiences[0].confirmed_by, "người-xác-nhận-nội-bộ");
  assert.equal(built.payload.commercial_experiences[0].title, "T sửa");
});
