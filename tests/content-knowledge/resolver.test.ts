import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveContentKnowledge, type ResolveInput, type KnowledgeVersionRecord } from "@/lib/content-knowledge/resolver";
import { IDS, NOW, categories, standardVersions, version, payload } from "./fixtures";

function run(key: keyof typeof IDS, extra: Partial<ResolveInput> = {}, versions: KnowledgeVersionRecord[] = standardVersions(), cats = categories()) {
  return resolveContentKnowledge({
    categoryId: IDS[key], taskType: "CONTENT_BRIEF", categories: cats, versions, now: NOW, ...extra,
  });
}

const json = (v: unknown) => JSON.stringify(v);

test("A. Danh mục có kiến thức đã duyệt: trạng thái APPROVED, đường đi gốc → lá, thuộc tính từ product_fields", () => {
  const r = run("cashew");
  assert.equal(r.readiness.status, "APPROVED");
  assert.equal(r.readiness.messageVi, "Đã duyệt kiến thức ngành hàng.");
  assert.deepEqual(r.categoryPath.map((n) => n.id), [IDS.food, IDS.nuts, IDS.cashew]);
  const grade = r.technicalAttributes.find((a) => a.key === "grade");
  assert.ok(grade, "grade phải có trong thuộc tính");
  assert.equal(grade.dataType, "single_selection");
  assert.equal(grade.comparable, true);
  assert.equal(r.claimScope, "category_approved");
});

test("B. Danh mục con kế thừa từ ngành cha, không kế thừa ngành ông không có tri thức", () => {
  const r = run("diningChairs");
  assert.equal(r.readiness.status, "INHERITED");
  assert.ok(r.inheritedFrom.some((x) => x.categoryId === IDS.woodenFurniture));
  assert.ok(!r.inheritedFrom.some((x) => x.categoryId === IDS.furniture));
  assert.ok(r.buyerQuestions.some((q) => q.text.includes("Loại gỗ")), "phải có câu hỏi của nội thất gỗ");
  assert.ok(r.buyerQuestions.every((q) => q.from !== IDS.food), "không lấy câu hỏi của ngành gốc không liên quan");
});

test("C. Ngành gốc mới không có kiến thức: GENERAL_ONLY, chỉ dùng B2B chung, không khẳng định kỹ thuật", () => {
  const r = run("unknown");
  assert.equal(r.readiness.status, "GENERAL_ONLY");
  assert.equal(r.readiness.messageVi, "Danh mục này đang sử dụng kiến thức chung.");
  assert.equal(r.claimScope, "general_b2b");
  assert.ok(r.tradeKnowledge && r.tradeKnowledge.length > 0, "phải có kiến thức B2B chung");
  assert.equal(r.technicalAttributes.length, 0);
  assert.ok(r.missingKnowledge.some((m) => m.includes("Chưa có kiến thức ngành được duyệt")));
  assert.equal(r.found, true);
});

test("D + E. Phân biệt sẵn sàng với tồn kho sản phẩm: không sản phẩm vẫn sẵn sàng; có sản phẩm vẫn có thể chưa có kiến thức", () => {
  const noProducts = run("emptyLeaf", { publicProducts: [] });
  assert.equal(noProducts.publicMarketplaceFacts.publicProductCount, 0);
  assert.equal(noProducts.readiness.status, "INHERITED", "lá không sản phẩm vẫn kế thừa từ food");

  const withProductNoPack = run("diningChairs", {
    publicProducts: [{ id: "p1", name: "Ghế ăn gỗ sồi", categoryId: IDS.diningChairs }],
    versions: standardVersions().filter((v) => v.category_id !== IDS.woodenFurniture),
  });
  assert.equal(withProductNoPack.publicMarketplaceFacts.publicProductCount, 1);
  assert.equal(withProductNoPack.readiness.status, "GENERAL_ONLY");
});

test("F. Quy tắc kế thừa xung đột: không ghép ngầm, đánh dấu và chuyển REVIEW_REQUIRED", () => {
  const versions = [
    ...standardVersions().filter((v) => v.category_id !== IDS.spices && v.category_id !== IDS.blackPepper),
    version("spices", { attribute_notes: [{ attribute_key: "density", note: "Đo bằng g/L.", comparable: true, requires_source: false, unit: "g/L", data_type: "measurement", buyer_relevance: "high", display_priority: 1, public_visible: true }] }),
    version("blackPepper", { attribute_notes: [{ attribute_key: "density", note: "Đo bằng g/100ml.", comparable: true, requires_source: false, unit: "g/100ml", data_type: "measurement", buyer_relevance: "high", display_priority: 1, public_visible: true }] }),
  ];
  const r = run("blackPepper", {}, versions);
  assert.ok(r.conflicts.some((c) => c.kind === "attribute_notes" && c.key === "density"));
  const density = r.technicalAttributes.filter((a) => a.key === "density");
  assert.ok(density.length === 0 || density.every((a) => a.conflict), "thuộc tính xung đột không được dùng tự động");
  assert.equal(r.readiness.status, "REVIEW_REQUIRED");
  assert.ok(r.missingKnowledge.some((m) => m.includes("xung đột")));
});

test("G. Kiến thức chuyên ngành hết hạn: nguồn hết hạn không dùng làm bằng chứng, trạng thái cần xác nhận", () => {
  const later = new Date("2028-03-01T00:00:00Z");
  const r = run("seafood", { now: later });
  assert.ok(r.expiredSources.some((s) => s.id === "sea-std"));
  assert.ok(!r.approvedSources.some((s) => s.id === "sea-std"), "nguồn hết hạn không được đưa vào approvedSources");
  assert.equal(r.readiness.status, "REVIEW_REQUIRED");
  assert.equal(r.claimScope, "specialist_required");

  const fresh = run("seafood", { now: NOW });
  assert.ok(fresh.approvedSources.some((s) => s.id === "sea-std"));
  assert.equal(fresh.readiness.status, "APPROVED");
});

test("G2. Thông tin pháp lý chỉ duyệt ở mức chung (không phải chuyên gia): cần xác nhận", () => {
  const versions = standardVersions().map((v) => (v.category_id === IDS.seafood ? { ...v, approval_scope: "general" as const } : v));
  const r = run("seafood", {}, versions);
  assert.equal(r.readiness.status, "REVIEW_REQUIRED");
  assert.equal(r.claimScope, "specialist_required");
});

test("H. Đổi cha: kế thừa theo cây mới, không còn kế thừa từ cha cũ", () => {
  const moved = categories({ diningChairs: { parent_id: IDS.furniture } });
  const r = run("diningChairs", {}, standardVersions(), moved);
  assert.ok(!r.inheritedFrom.some((x) => x.categoryId === IDS.woodenFurniture));
  assert.equal(r.readiness.status, "GENERAL_ONLY");
});

test("I. Đổi slug giữ nguyên ID: kết quả và vân tay không đổi", () => {
  const shared = standardVersions();
  const before = run("cashew", {}, shared);
  const after = run("cashew", {}, shared, categories({ cashew: { slug: "raw-cashew-kernels-renamed" } }));
  assert.equal(after.knowledgeFingerprint, before.knowledgeFingerprint);
  assert.equal(after.readiness.status, before.readiness.status);
  assert.equal(after.technicalAttributes.length, before.technicalAttributes.length);
});

test("J. Cha bị thiếu: không lỗi, coi như gốc và báo rõ", () => {
  const r = run("missingChild");
  assert.equal(r.found, true);
  assert.equal(r.categoryPath.length, 1);
  assert.ok(r.missingKnowledge.some((m) => m.includes("Thiếu danh mục cha")));
});

test("K. Vòng lặp cha: không treo, báo cần sửa cây", () => {
  const r = run("cycleA");
  assert.equal(r.found, true);
  assert.ok(r.missingKnowledge.some((m) => m.includes("vòng lặp")));
});

test("L. Danh mục lưu trữ: ARCHIVED, không dùng kiến thức cho bài mới", () => {
  const r = run("archivedRoot");
  assert.equal(r.readiness.status, "ARCHIVED");
  assert.equal(r.claimScope, "general_b2b");
  assert.equal(r.technicalAttributes.length, 0);
});

test("N. Kiến thức do AI đề xuất (bản nháp) không vào ngữ cảnh", () => {
  const ai = version("unknown", { industry_overview: "AI tạo: thông số kỹ thuật tuyệt đối.", buyer_questions: ["Câu hỏi AI"] }, { state: "DRAFT", origin: "ai_proposal" });
  const r = run("unknown", {}, [...standardVersions(), ai]);
  assert.equal(r.readiness.status, "INCOMPLETE");
  assert.equal(r.buyerQuestions.length, 0);
  assert.equal(r.categoryKnowledge && json(r.categoryKnowledge).includes("AI tạo"), false);
  assert.equal(r.editorialState, "DRAFT");
});

test("O. Bản duyệt mới hơn nhưng chưa duyệt: vẫn dùng bản đã duyệt, không ghi đè", () => {
  const draft = version("cashew", { industry_overview: "Bản nháp chưa duyệt" }, { state: "DRAFT", version: 2 });
  const r = run("cashew", {}, [...standardVersions(), draft]);
  assert.equal(r.knowledgeVersions.find((v) => v.categoryId === IDS.cashew)?.version, 1);
  assert.ok(!json(r.categoryKnowledge).includes("Bản nháp chưa duyệt"));
  assert.equal(r.readiness.status, "APPROVED");
});

test("Q. Ngành khác không lấy đơn vị hay thuộc tính của ngành khác", () => {
  const packaging = run("kraftBags", { taskType: "PRODUCT_COMPARISON" }, standardVersions(), categories());
  assert.equal(packaging.comparisonRules.canCompare, true, "kraft bags kế thừa đơn vị carton và kích thước từ ngành gốc");
  const textile = run("textiles", { taskType: "PRODUCT_COMPARISON" });
  assert.ok(!json(textile.comparisonRules).includes("carton"));
  assert.ok(!json(textile.technicalAttributes).includes("W320"));
});

test("S. Đầu ra công khai không chứa tri thức nội bộ", () => {
  const r = run("cashew", { audience: "public", publicProducts: [{ id: "p1", name: "W320 Cashew", categoryId: IDS.cashew }] });
  assert.equal(r.tradeKnowledge, null);
  assert.equal(r.buyerQuestions.length, 0);
  assert.equal(r.prohibitedAssumptions.length, 0);
  assert.equal(r.excludedTerms.length, 0);
  assert.equal(r.publicMarketplaceFacts.publicProductCount, 1);
  assert.ok(!json(r).includes("Grade W320 có đúng"));
});

test("T. Ngân sách ngữ cảnh: bớt mục không bắt buộc, giữ bảo vệ và giả định cấm", () => {
  const r = run("cashew", { knowledgeBudget: 120 });
  assert.ok(r.truncatedSections.length > 0, "phải có mục bị bớt");
  assert.ok(r.prohibitedAssumptions.length > 0 || r.globalPolicies.safeguards.length > 0);
  assert.equal(r.globalPolicies.safeguards.length, 8);
  assert.ok(r.missingKnowledge.some((m) => m.includes("giới hạn ngữ cảnh")));
});

test("Chính sách bảo vệ toàn cục luôn có mặt, kể cả khi không có tri thức ngành", () => {
  const r = run("unknown", { knowledgeBudget: 1 });
  assert.equal(r.globalPolicies.safeguards.some((g) => g.id === "specialist_for_regulatory"), true);
});

test("Nội dung không liên quan: furniture không mang mùa vụ, textiles không mang cấp hạt điều, seafood không mang mật độ tiêu", () => {
  const furniture = run("woodenFurniture", { taskType: "ARTICLE_WRITING" });
  assert.ok(!/mùa vụ|harvest/i.test(json({ ...furniture, globalPolicies: undefined })), "nội thất không kế thừa mùa vụ của ngành nông sản");
  const textiles = run("textiles", { taskType: "ARTICLE_WRITING" });
  assert.ok(!/W320|grade/i.test(json({ ...textiles, globalPolicies: undefined })), "dệt may không kế thừa cấp hạt điều");
  const seafood = run("seafood", { taskType: "ARTICLE_WRITING" });
  assert.ok(!/pepper_density|g\/L/i.test(json({ ...seafood, globalPolicies: undefined })), "thủy sản không kế thừa mật độ hồ tiêu");
});

test("Tác vụ phương tiện chỉ có hợp đồng, không sinh ảnh", () => {
  const r = run("packaging", { taskType: "IMAGE_GENERATION" });
  assert.equal(r.resolverVersion.length > 0, true);
  assert.ok(Array.isArray(r.mediaGuidelines));
  assert.equal(r.technicalAttributes.length, 0, "không đưa thuộc tính kỹ thuật vào tác vụ ảnh");
});

test("Vân tay tất định: cùng đầu vào, cùng kết quả; khác tác vụ thì khác vân tay", () => {
  const shared = standardVersions();
  const a = run("cashew", {}, shared);
  const b = run("cashew", {}, shared);
  assert.equal(a.knowledgeFingerprint, b.knowledgeFingerprint);
  const c = run("cashew", { taskType: "EDITORIAL_REVIEW" }, shared);
  assert.notEqual(c.knowledgeFingerprint, a.knowledgeFingerprint);
});

test("Vân tay không đổi vì metadata không liên quan (tên người tạo, thời gian sửa)", () => {
  const base = standardVersions();
  const touched = base.map((v) => ({ ...v, created_by: "other@vexim.test", updated_at: "2027-01-01T00:00:00Z" }));
  assert.equal(run("cashew", {}, touched).knowledgeFingerprint, run("cashew", {}, base).knowledgeFingerprint);
});

test("Vân tay đổi khi nội dung đã duyệt đổi", () => {
  const base = standardVersions();
  const changed = base.map((v) => (v.category_id === IDS.cashew ? version("cashew", { ...v.payload, buyer_questions: ["Câu hỏi mới"] }, { version: 2 }) : v));
  assert.notEqual(run("cashew", {}, changed).knowledgeFingerprint, run("cashew", {}, base).knowledgeFingerprint);
});

test("Nguồn gốc từng mục được ghi rõ", () => {
  const r = run("diningChairs");
  const q = r.buyerQuestions.find((x) => x.text.includes("Loại gỗ"));
  assert.equal(q?.from, IDS.woodenFurniture);
  assert.equal(q?.inherited, true);
  assert.ok(payload({}).terminology.length === 0);
});

test("Mục đã có trong bản ghi đầu vào không bị thay đổi bởi resolver", () => {
  const versions = standardVersions();
  const snapshot = JSON.stringify(versions);
  run("cashew", {}, versions);
  assert.equal(JSON.stringify(versions), snapshot);
});

test("Tác vụ viết bài trả về thuật ngữ và checklist kèm nguồn gốc (không bị rơi)", () => {
  const r = run("blackPepper", { taskType: "ARTICLE_WRITING" });
  assert.ok(r.categoryKnowledge);
  assert.ok(r.categoryKnowledge.terminology.length > 0, "phải có thuật ngữ");
  const lot = r.categoryKnowledge.terminology.find((t) => (t as { term: string }).term === "Lot") as { from: string; definition: string } | undefined;
  assert.equal(lot?.from, IDS.blackPepper, "định nghĩa riêng của hồ tiêu đen được ưu tiên");
  const food = r.excludedTerms;
  assert.ok(Array.isArray(food));
  assert.ok(r.prohibitedAssumptions.some((p) => p.id === "guaranteed_factory"), "giả định cấm từ ngành gốc vẫn có");
  assert.equal(r.prohibitedAssumptions.find((p) => p.id === "guaranteed_factory")?.from, IDS.food);
});
