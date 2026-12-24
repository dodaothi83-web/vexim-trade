import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

import { classifyIntent } from "@/lib/content-opportunities/intent";
import { normalizeKeyword, keywordKey, keyOverlap, categorySlugFromUrl } from "@/lib/content-opportunities/normalize";
import { scoreOpportunity } from "@/lib/content-opportunities/scoring";
import { assessDuplicateIntent, type CorpusItem } from "@/lib/content-opportunities/duplicates";
import { classifyContent, type InventoryPost } from "@/lib/content-opportunities/inventory";
import { previewTopicCsv } from "@/lib/content-opportunities/csv-import";

const KB = path.join(process.cwd(), "docs", "seo-knowledge-base");
const csv = readFileSync(path.join(KB, "03-Topics.csv"), "utf8");
const categories = [
  { id: "cat-cashew", slug: "raw-cashew-kernels", name: "Raw cashew kernels" },
  { id: "cat-pepper", slug: "black-pepper", name: "Black pepper" },
  { id: "cat-cassia", slug: "cassia-cinnamon", name: "Cassia cinnamon" },
  { id: "cat-anise", slug: "star-anise", name: "Star anise" },
];

test("Mục đích: C01 là chuẩn bị đơn hàng; so sánh là PRODUCT_COMPARISON", () => {
  assert.equal(classifyIntent({ query: "W320 cashew MOQ Vietnam", buyerQuestion: "Can I place a trial order?", format: "guide" }), "PURCHASE_PREPARATION");
  assert.equal(classifyIntent({ query: "W240 vs W320 cashews", format: "compare" }), "PRODUCT_COMPARISON");
  assert.equal(classifyIntent({ query: "Vietnam cashew suppliers" }), "SUPPLIER_DISCOVERY");
  assert.equal(classifyIntent({ query: "zzz" }), null);
});

test("Chuẩn hóa từ khóa: không phân biệt hoa thường, dấu câu, thứ tự từ không quan trọng", () => {
  assert.equal(normalizeKeyword("  W320   Cashew, MOQ!  "), normalizeKeyword("w320 cashew moq"));
  assert.equal(keywordKey("W320 cashew MOQ Vietnam"), keywordKey("cashew moq vietnam w320"));
  assert.ok(keyOverlap("W320 cashew MOQ Vietnam", "Vietnam W320 cashew minimum order") > 0);
});

test("Chỉ nhận URL danh mục https của veximtrade.com", () => {
  assert.equal(categorySlugFromUrl("https://www.veximtrade.com/products/raw-cashew-kernels"), "raw-cashew-kernels");
  assert.equal(categorySlugFromUrl("http://www.veximtrade.com/products/raw-cashew-kernels"), null);
  assert.equal(categorySlugFromUrl("https://evil.example.com/products/raw-cashew-kernels"), null);
  assert.equal(categorySlugFromUrl("https://www.veximtrade.com/products/"), null);
});

test("Ưu tiên: ngành chưa có sản phẩm thì không lên mức cao; không có số liệu tìm kiếm trong kết quả", () => {
  const strong = scoreOpportunity({ intent: "PURCHASE_PREPARATION", productCount: 5, supplierCount: 3, duplicate: "none", hasCategoryPage: true, hasCheckedEvidence: true });
  assert.ok(strong.score >= 6);
  assert.equal(strong.priority, "high");
  assert.equal(strong.criteria.length, 4);
  const weak = scoreOpportunity({ intent: "PURCHASE_PREPARATION", productCount: 0, supplierCount: 0, duplicate: "none", hasCategoryPage: true, hasCheckedEvidence: false });
  assert.equal(weak.capped, true);
  assert.notEqual(weak.priority, "high");
  assert.ok(weak.score <= 8);
  const serialized = JSON.stringify(strong);
  assert.ok(!/search_volume|keyword_difficulty|\bcpc\b|ranking/i.test(serialized));
});

test("Trùng mục đích: trùng khóa bài đã đăng → UPDATE, trả URL công khai", () => {
  const corpus: CorpusItem[] = [{
    kind: "post", id: "p1", title: "W320 cashew MOQ", url: "https://www.veximtrade.com/blog/w320-moq",
    keyKey: keywordKey("W320 cashew MOQ Vietnam"), categorySlug: "raw-cashew-kernels", intent: "PURCHASE_PREPARATION", state: "published",
  }];
  const r = assessDuplicateIntent({ keyKey: keywordKey("W320 cashew MOQ Vietnam"), categorySlug: "raw-cashew-kernels", intent: "PURCHASE_PREPARATION" }, corpus);
  assert.equal(r.decision, "UPDATE");
  assert.equal(r.existingUrl, "https://www.veximtrade.com/blog/w320-moq");
});

test("Trùng mục đích: bản nháp cùng chủ đề → HOLD (không tạo thêm)", () => {
  const corpus: CorpusItem[] = [{
    kind: "draft", id: "d1", title: "W320 MOQ draft", url: null,
    keyKey: keywordKey("W320 cashew MOQ Vietnam"), categorySlug: "raw-cashew-kernels", intent: "PURCHASE_PREPARATION", state: "draft",
  }];
  const r = assessDuplicateIntent({ keyKey: keywordKey("W320 cashew MOQ Vietnam"), categorySlug: "raw-cashew-kernels", intent: "PURCHASE_PREPARATION" }, corpus);
  assert.equal(r.decision, "HOLD");
});

test("Khác thật: không có trùng → RESEARCH", () => {
  const r = assessDuplicateIntent({ keyKey: keywordKey("black pepper grade ASTA"), categorySlug: "black-pepper", intent: "PRODUCT_SPECIFICATION" }, []);
  assert.equal(r.decision, "RESEARCH");
});

test("Kiểm kê: bài đã đăng đủ dài và đúng mục đích → KEEP; bản nháp → REVIEW; bài mỏng → EXPAND", () => {
  const base: Omit<InventoryPost, "id" | "title" | "wordCount"> = { status: "published", excerpt: "x", meta_description: "x", focus_keyword: "cashew", categories: ["raw-cashew-kernels"], keyKey: "k1" };
  const full = classifyContent({ ...base, id: "a", title: "A", wordCount: 1200 }, []);
  assert.equal(full.action, "KEEP");
  const thin = classifyContent({ ...base, id: "b", title: "B", wordCount: 120, keyKey: "k2" }, []);
  assert.equal(thin.action, "EXPAND");
  const draft = classifyContent({ ...base, id: "c", title: "C", status: "draft", wordCount: 800, keyKey: "k3" }, []);
  assert.equal(draft.action, "REVIEW");
});

test("Nhập CSV: 24 dòng hợp lệ, không có dòng lỗi; nhập lại không tạo trùng", () => {
  const first = previewTopicCsv(csv, categories, []);
  assert.equal(first.fatal, null);
  assert.equal(first.summary.total, 24);
  assert.equal(first.summary.invalid, 0);
  assert.equal(first.summary.selectable, 24);
  const existing = first.rows.map((r) => ({ sourceKey: `kb:${r.sourceKey?.replace(/^kb:/, "") ?? ""}`, normalizedKey: r.normalizedKey, query: r.query }));
  const again = previewTopicCsv(csv, categories, existing);
  assert.equal(again.summary.selectable, 0);
  assert.equal(again.summary.existing, 24);
});

test("Nhập CSV: URL danh mục sai chỉ là cảnh báo, không chặn cả file", () => {
  const broken = csv.replace("https://www.veximtrade.com/products/raw-cashew-kernels", "https://www.veximtrade.com/products/khong-ton-tai");
  const preview = previewTopicCsv(broken, categories, []);
  assert.equal(preview.fatal, null);
  const c01 = preview.rows.find((r) => r.query.startsWith("W320"));
  assert.ok(c01);
  assert.ok(c01?.warnings.length || c01?.errors.length);
});

test("Nhập CSV: thiếu cột bắt buộc → lỗi toàn file có hướng dẫn", () => {
  const preview = previewTopicCsv("id,query\nC01,abc\n", categories, []);
  assert.ok(preview.fatal);
  assert.equal(preview.rows.length, 0);
});
