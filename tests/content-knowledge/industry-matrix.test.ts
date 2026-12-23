import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { resolveFromStoredData, renderKnowledgeForPrompt } from "@/lib/content-knowledge/adapter";
import { EMPTY_PAYLOAD, type CategoryKnowledgePayload, type SectionKey, type UsageLevel } from "@/lib/content-knowledge/schema";
import type { Category } from "@/lib/types";
import type { CategoryKnowledgeVersionRow } from "@/lib/db/types";

/**
 * A4 — kiểm thử đa ngành bằng hành vi: 8 ngành fixture ĐỘC LẬP (không phải dữ liệu production).
 * Mỗi ngành đi qua cùng đường resolver → prompt như mọi ngành khác. Không có nhánh theo tên ngành.
 * Kiểm: nội dung công khai có mặt; nháp, nội bộ, chưa phân loại vắng mặt; không lẫn sang ngành khác;
 * catalog đúng ngành; kế thừa đúng; thiếu kiến thức thì báo thiếu, không lấy ngành khác.
 */

type Spec = {
  key: string; name: string; parent: string | null; slug: string; fields: { key: string; label: string; type: "select" | "text"; options?: string[] }[];
  overview: string; questions: string[]; experience?: { title: string; body: string; confirmed: boolean }; approved: boolean; parentApproved?: boolean;
};

const SPECS: Spec[] = [
  { key: "cashew", name: "Cashew Kernels", parent: "nuts", slug: "cashew-kernels", approved: true, overview: "Hạt điều nhân dùng cho bánh kẹo và đóng gói bán lẻ.", questions: ["Cỡ hạt W320 hay W240?", "Tỷ lệ hạt vỡ tối đa?"], fields: [{ key: "grade", label: "Cỡ hạt điều", type: "select", options: ["W180", "W240", "W320"] }], experience: { title: "Hạt vỡ tăng khi đóng gói lại", body: "Đóng gói lại làm tăng tỷ lệ hạt vỡ.", confirmed: true } },
  { key: "pepper", name: "Black Pepper", parent: "spices", slug: "black-pepper", approved: true, overview: "Hồ tiêu đen sấy khô dùng làm gia vị.", questions: ["Độ cay ASTA đạt bao nhiêu?", "Độ ẩm tối đa?"], fields: [{ key: "asta", label: "Độ cay ASTA", type: "select", options: ["ASTA 500", "ASTA 550"] }] },
  { key: "kraft", name: "Kraft Paper Bags", parent: "packaging", slug: "kraft-paper-bags", approved: true, overview: "Túi giấy kraft cho bán lẻ và thực phẩm khô.", questions: ["Định lượng giấy bao nhiêu gsm?", "Có in logo không?"], fields: [{ key: "paper_gsm", label: "Định lượng giấy", type: "text" }], experience: { title: "In logo làm MOQ tăng", body: "In logo riêng thường làm MOQ cao hơn bao bì trung tính.", confirmed: true } },
  { key: "cotton", name: "Cotton T-shirts", parent: "textiles", slug: "cotton-t-shirts", approved: true, overview: "Áo thun cotton cho thương hiệu và đồng phục.", questions: ["Thành phần sợi cotton bao nhiêu phần trăm?", "Co rút sau giặt?"], fields: [{ key: "fabric_gsm", label: "Định lượng vải", type: "text" }, { key: "composition", label: "Thành phần sợi", type: "select", options: ["100% cotton", "cotton pha polyester"] }] },
  { key: "wood", name: "Wooden Furniture", parent: "furniture", slug: "wooden-furniture", approved: true, overview: "Nội thất gỗ cho nhà hàng và văn phòng.", questions: ["Loại gỗ nào và độ ẩm gỗ khi sấy?", "Có kiểm tra liên kết mộng không?"], fields: [{ key: "wood_type", label: "Loại gỗ", type: "select", options: ["Gỗ cao su", "Gỗ sồi"] }] },
  { key: "tiles", name: "Ceramic Tiles", parent: "building", slug: "ceramic-tiles", approved: true, overview: "Gạch men ốp lát cho công trình thương mại.", questions: ["Độ hút nước của gạch?", "Kích thước và dung sai?"], fields: [{ key: "absorption_class", label: "Nhóm hút nước", type: "select", options: ["Nhóm BIa", "Nhóm BIb"] }] },
  { key: "fasteners", name: "Industrial Fasteners", parent: "hardware", slug: "industrial-fasteners", approved: false, overview: "Ốc vít công nghiệp.", questions: ["Cấp bền của bu lông?"], fields: [{ key: "thread_size", label: "Kích thước ren", type: "text" }] },
  { key: "bamboo", name: "Bamboo Cutting Boards", parent: "kitchen", slug: "bamboo-cutting-boards", approved: true, overview: "Thớt tre cho bếp chuyên nghiệp và bán lẻ.", questions: ["Loại tre nào và độ dày bao nhiêu?", "Có xử lý bề mặt an toàn thực phẩm không?"], fields: [{ key: "bamboo_species", label: "Loài tre", type: "select", options: ["Tre Mạnh Tông", "Tre Bambusa"] }] },
];

const ROOTS: { id: string; name: string; parent: string | null; fields?: Spec["fields"] }[] = [
  { id: "nuts", name: "Hạt khô", parent: null }, { id: "spices", name: "Gia vị", parent: null },
  { id: "packaging", name: "Bao bì công nghiệp", parent: null }, { id: "textiles", name: "Dệt may", parent: null },
  { id: "furniture", name: "Nội thất", parent: null }, { id: "building", name: "Vật liệu xây dựng", parent: null },
  { id: "hardware", name: "Ốc vít và phụ kiện", parent: null }, { id: "kitchen", name: "Đồ bếp", parent: null },
];

const cat = (id: string, parent: string | null, name: string, status: string, isPublished: boolean, fields: Spec["fields"] = []): Category =>
  ({ id, slug: id, parent_id: parent, status, is_published: isPublished, name_i18n: { en: name }, product_fields: fields }) as unknown as Category;

function categories(): Category[] {
  const out: Category[] = ROOTS.map((r) => cat(r.id, r.parent, r.name, "published", true));
  for (const s of SPECS) out.push(cat(s.key, s.parent, s.name, "published", true, s.fields));
  return out;
}

const mark = (ind: string, part: string) => `MK-${ind.toUpperCase()}-${part}-9Q`;

function row(id: string, categoryId: string, state: CategoryKnowledgeVersionRow["state"], payload: Partial<CategoryKnowledgePayload>, usage: Partial<Record<SectionKey, UsageLevel>>, version = 1): CategoryKnowledgeVersionRow {
  return {
    id, category_id: categoryId, version, revision: 1, state, origin: "manual",
    payload: { ...EMPTY_PAYLOAD, section_usage: usage, ...payload }, content_hash: `h-${id}`, change_reason: "fixture",
    created_by: "fixture", updated_by: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z",
    submitted_by: null, submitted_at: null, approved_by: state === "APPROVED" ? "fixture-reviewer" : null,
    approved_at: state === "APPROVED" ? "2026-12-02T00:00:00Z" : null, approved_hash: state === "APPROVED" ? `h-${id}` : null,
    approval_scope: state === "APPROVED" ? "general" : null,
  } as unknown as CategoryKnowledgeVersionRow;
}

const PUBLIC_USAGE: Partial<Record<SectionKey, UsageLevel>> = { overview: "public", buyer_questions: "public", experiences: "public", risks: "public", terminology: "public" };

function versionsFor(s: Spec): CategoryKnowledgeVersionRow[] {
  const rows: CategoryKnowledgeVersionRow[] = [];
  const ind = s.key;
  if (s.approved) {
    rows.push(row(`${ind}-approved`, ind, "APPROVED", {
      industry_overview: s.overview,
      buyer_questions: [...s.questions, mark(ind, "BQ")],
      terminology: [{ term: mark(ind, "TERM"), definition: "định nghĩa", protected: false }],
      commercial_risks: [mark(ind, "RISK")],
      commercial_experiences: s.experience ? [{ id: `${ind}-exp`, title: s.experience.title, context: "", buyer_problem: "", cause: "", experience: s.experience.body, buyer_impact: "", recommendation: "Hỏi trước khi chốt", supplier_questions: [], evidence_basis: "", scope: "Một đơn hàng", reviewed_on: null, usage: "public", confirmation: s.experience.confirmed ? "confirmed" : "unconfirmed", confirmed_by: null, is_sample: false }] : [],
    } as Partial<CategoryKnowledgePayload>, PUBLIC_USAGE));
  }
  // Bản nháp (đang soạn) luôn có marker riêng, không được vào prompt.
  rows.push(row(`${ind}-draft`, ind, "DRAFT", { industry_overview: "Nháp", buyer_questions: [mark(ind, "DRAFT")] }, PUBLIC_USAGE, 2));
  // Nội bộ và chưa phân loại: marker riêng.
  rows.push(row(`${ind}-internal`, ind, "DRAFT", { buyer_questions: [mark(ind, "INTERNAL")] }, { buyer_questions: "internal" }, 3));
  return rows.filter((r) => s.approved || r.state !== "APPROVED");
}

function promptFor(s: Spec, all: CategoryKnowledgeVersionRow[], cats: Category[]) {
  const { result, aiExperiences, catalogFields } = resolveFromStoredData({
    categories: cats, versionRows: all,
    request: { categoryId: s.key, taskType: "CONTENT_BRIEF", language: "en", searchIntent: "commercial", audience: "internal" },
  });
  const { text } = renderKnowledgeForPrompt(result, undefined, aiExperiences, catalogFields);
  return { text, readiness: result.readiness.status, catalogFields };
}

const ALL_VERSIONS = SPECS.flatMap(versionsFor);
const CATS = categories();
const RESULTS: Record<string, Record<string, string>> = {};

for (const s of SPECS) {
  test(`${s.name}: nội dung công khai có mặt; nháp, nội bộ không vào; không lẫn ngành khác`, () => {
    const { text, readiness, catalogFields } = promptFor(s, ALL_VERSIONS, CATS);
    const own = mark(s.key, "BQ");
    const row: Record<string, string> = { "Ngành": s.name };
    if (s.approved) {
      assert.ok(text.includes(s.overview), "tổng quan đã duyệt phải có trong prompt");
      assert.ok(text.includes(own), "câu hỏi người mua đã duyệt phải có trong prompt");
      assert.equal(readiness, "APPROVED");
      row["Nội dung công khai"] = "Có";
    } else {
      assert.notEqual(readiness, "APPROVED", "chưa có bản đã duyệt thì không được báo sẵn sàng");
      assert.equal(text.includes(s.overview), false, "không dùng ngành khác hoặc bản nháp thay thế");
      row["Nội dung công khai"] = "Chưa có (báo thiếu)";
    }
    row["Sẵn sàng"] = readiness;
    // Nháp và nội bộ/chưa phân loại: không bao giờ vào prompt.
    assert.equal(text.includes(mark(s.key, "DRAFT")), false, "bản nháp không được vào prompt");
    assert.equal(text.includes(mark(s.key, "INTERNAL")), false, "nội bộ không được vào prompt");
    row["Nháp/nội bộ bị loại"] = "Có";
    // Không lẫn: marker của mọi ngành khác đều vắng mặt.
    const leaks = SPECS.filter((o) => o.key !== s.key).flatMap((o) => [mark(o.key, "BQ"), mark(o.key, "DRAFT"), mark(o.key, "INTERNAL"), o.overview]).filter((m) => text.includes(m));
    assert.deepEqual(leaks, [], "không được lẫn tri thức ngành khác");
    row["Lẫn ngành"] = "0";
    // Catalog: đúng thông số của ngành.
    const expectedFields = s.fields.map((f) => f.label);
    assert.deepEqual(catalogFields.map((f) => f.label), expectedFields, "catalog phải đúng ngành");
    for (const o of SPECS.filter((x) => x.key !== s.key)) for (const f of o.fields) assert.equal(text.includes(f.label), false, `không lẫn thông số ${f.label}`);
    row["Thông số catalog"] = String(expectedFields.length);
    RESULTS[s.name] = row;
  });
}

test("Kế thừa: ngành con chưa có nội dung riêng nhận nội dung đã duyệt của cha; ngành có nội dung riêng ghi đè; ngành khác nhóm không nhận", () => {
  // Cha "hardware" có tri thức đã duyệt. Industrial Fasteners (con) chưa có bản riêng đã duyệt.
  const parentRow = row("hw-parent", "hardware", "APPROVED", { industry_overview: "Ốc vít: quy tắc chung của nhóm phần cứng." }, PUBLIC_USAGE);
  const rows = [...ALL_VERSIONS, parentRow];
  const fasteners = promptFor(SPECS.find((s) => s.key === "fasteners")!, rows, CATS);
  assert.ok(fasteners.text.includes("Ốc vít: quy tắc chung của nhóm phần cứng."), "con chưa có bản riêng phải nhận nội dung của cha");
  // Ngành con có nội dung riêng đã duyệt (Kraft dưới Bao bì): nội dung riêng được dùng, không bị cha ghi đè.
  const kraftParent = row("pkg-parent", "packaging", "APPROVED", { industry_overview: "Bao bì: quy tắc chung của nhóm." }, PUBLIC_USAGE);
  const kraft = promptFor(SPECS.find((s) => s.key === "kraft")!, [...ALL_VERSIONS, kraftParent], CATS);
  assert.ok(kraft.text.includes(SPECS.find((s) => s.key === "kraft")!.overview), "ngành có nội dung riêng dùng nội dung riêng");
  // Ngành thuộc nhóm khác không nhận nội dung của nhóm phần cứng.
  const tiles = promptFor(SPECS.find((s) => s.key === "tiles")!, rows, CATS);
  assert.equal(tiles.text.includes("Ốc vít: quy tắc chung của nhóm phần cứng."), false, "ngành không thuộc nhóm không được nhận");
});

test("Ngành mới không có kiến thức đã duyệt: báo thiếu, không lấy nội dung ngành khác", () => {
  const brand = { ...SPECS[0], key: "brand-new", name: "Brand New TEST", parent: null, approved: false, fields: [] as Spec["fields"] };
  const cats = [...CATS, cat("brand-new", null, "Brand New TEST", "published", true)];
  const { text, readiness } = promptFor(brand, ALL_VERSIONS, cats);
  assert.notEqual(readiness, "APPROVED");
  for (const o of SPECS) assert.equal(text.includes(mark(o.key, "BQ")), false);
});

test("Mã nguồn không chứa tên ngành cố định (engine không phân nhánh theo ngành)", () => {
  const root = process.cwd();
  const files = ["lib/content-knowledge/resolver.ts", "lib/content-knowledge/adapter.ts", "lib/content-knowledge/schema.ts", "lib/content-knowledge/workflow.ts", "lib/content-knowledge/ai-sections.ts", "lib/content-knowledge/spec-links.ts", "lib/content-knowledge/review-queue.ts"];
  const forbidden = /\b(cashew|black-pepper|kraft|cotton|wooden|ceramic|fastener|bamboo)\b/i;
  for (const f of files) {
    const src = fs.readFileSync(path.join(root, f), "utf8").split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*\*)/.test(l)).join("\n");
    assert.equal(forbidden.test(src), false, `${f} không được chứa tên ngành cố định`);
  }
});

test.after(() => {
  const rows = Object.values(RESULTS);
  if (rows.length) console.log("\nBẢNG ĐA NGÀNH\n" + JSON.stringify(rows));
});
