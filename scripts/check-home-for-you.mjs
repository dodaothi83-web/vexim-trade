#!/usr/bin/env node
// node --experimental-strip-types --no-warnings scripts/check-home-for-you.mjs
//
// Khối "Dành cho bạn" trên trang chủ (chủ sàn chốt 18/12/2026): ngành chấm điểm theo hành vi, cao = RFQ,
// chat, đã lưu; trung bình = xem sản phẩm/danh mục, tìm kiếm trong 30 ngày; thấp = ngành tự chọn (chỉ làm
// nền). Ngành con quy về ngành lớn, ngành chưa đăng bị bỏ; ngành điểm cao được nhiều thẻ hơn; xác thực
// không ảnh hưởng thứ tự. Lượt xem/tìm chỉ lưu trên trình duyệt; máy chủ không ghi. Trang chủ vẫn dựng sẵn.
import assert from "node:assert/strict";
import fs from "node:fs";

import {
  allocateByScore, categoryForQuery, FOR_YOU_MAX_CATEGORIES, FOR_YOU_WEIGHT, forYouSuppliers, scoreForYouCategories, topCategoryFor,
} from "../lib/public/for-you.ts";
import {
  addSignal, INTEREST_WINDOW_DAYS, MAX_REPEAT, MAX_SIGNALS, normalizeSignals, signalsForLocation,
} from "../lib/buyer/interest-signals.ts";

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const cat = (n, slug, extra = {}) => ({ id: id(n), slug, parent_id: null, status: "published", is_published: true, ...extra });
const cats = [
  cat(1, "cashew"), cat(2, "coffee"), cat(3, "robusta", { parent_id: id(2) }), cat(4, "draft", { status: "draft", is_published: false }),
  cat(5, "pepper"), cat(6, "rice"), cat(7, "tea"),
];
const { high, medium, low } = FOR_YOU_WEIGHT;
assert.ok(high > medium && medium > low, "weights: high > medium > low");

// ---- Chấm điểm ngành ----
assert.deepEqual(scoreForYouCategories([], cats), [], "no signal, no block");
assert.equal(topCategoryFor("robusta", cats).id, id(2), "slug of child maps to parent");
assert.equal(topCategoryFor(id(3).toUpperCase(), cats).id, id(2), "id compared case-insensitively");
assert.equal(topCategoryFor("draft", cats), null, "unpublished ignored");
assert.equal(topCategoryFor("nope", cats), null, "unknown ignored");

// Người mua chọn trà lúc đăng ký nhưng đã gửi RFQ cà phê và xem hạt điều: trà đứng cuối.
const ranked = scoreForYouCategories([
  { category: id(7), weight: low, at: 0 },
  { category: "cashew", weight: medium, at: 2000 },
  { category: id(3), weight: high, at: 1000 },
], cats);
assert.deepEqual(ranked.map((r) => r.id), [id(2), id(1), id(7)], "RFQ > view > chosen category");
assert.deepEqual(ranked.map((r) => r.score), [high, medium, low]);
// Nhiều lượt xem cộng dồn có thể vượt một tín hiệu cao: hành vi gần đây được tôn trọng.
const views = scoreForYouCategories([
  { category: "pepper", weight: high, at: 1 },
  ...Array.from({ length: 3 }, () => ({ category: "rice", weight: medium * 2, at: 5 })),
], cats);
assert.equal(views[0].id, id(6), "repeated views add up");
// Điểm bằng nhau: hoạt động gần nhất trước.
assert.deepEqual(scoreForYouCategories([{ category: "pepper", weight: medium, at: 1 }, { category: "rice", weight: medium, at: 9 }], cats).map((r) => r.id), [id(6), id(5)]);
assert.equal(scoreForYouCategories(cats.map((c) => ({ category: c.id, weight: 1, at: 0 })), cats).length, FOR_YOU_MAX_CATEGORIES, "capped");
assert.deepEqual(scoreForYouCategories([{ category: "cashew", weight: 0, at: 0 }, { category: "cashew", weight: -3, at: 0 }], cats), [], "non-positive weights ignored");

// ---- Từ khoá tìm kiếm thuộc ngành nào ----
const named = cats.map((c) => ({ ...c, names: c.slug === "cashew" ? ["Cashew kernels", "Hạt điều"] : c.slug === "robusta" ? ["Robusta"] : [c.slug] }));
const items = [{ categoryKey: "pepper", text: "Black pepper 550 g/l" }, { categoryKey: "pepper", text: "White pepper" }, { categoryKey: "rice", text: "Jasmine rice, pepper free" }];
assert.equal(categoryForQuery("hạt điều", named, items), id(1), "query matches a category name (vi)");
assert.equal(categoryForQuery("robusta beans", named, items), id(2), "child category name maps to parent");
assert.equal(categoryForQuery("black pepper", named, items), id(5), "falls back to products' category");
assert.equal(categoryForQuery("p", named, items), null, "too short");
assert.equal(categoryForQuery("durian", named, items), null, "no match");

// ---- Chia thẻ theo điểm ----
const prod = (cat, n, supplier = `${cat}-s${n}`) => ({ id: `${cat}-${n}`, supplierId: supplier });
const many = (cat) => Array.from({ length: 20 }, (_, i) => prod(cat, i));
const split = allocateByScore([{ score: 10, items: many("a") }, { score: 5, items: many("b") }], 15, 2);
const count = (list, prefix) => list.filter((p) => p.id.startsWith(prefix)).length;
assert.equal(split.length, 15);
assert.equal(count(split, "a-"), 10, "score 10 gets twice the cards of score 5");
assert.equal(count(split, "b-"), 5);
assert.ok(split.slice(0, 3).some((p) => p.id.startsWith("b-")), "lower category still appears early");
const capped = allocateByScore([{ score: 5, items: Array.from({ length: 6 }, (_, i) => prod("c", i, "same")) }, { score: 1, items: many("d") }], 15, 2);
assert.equal(capped.filter((p) => p.supplierId === "same").length, 2, "per-supplier cap across the block");
assert.equal(allocateByScore([{ score: 3, items: [] }], 15, 2).length, 0);
const dup = allocateByScore([{ score: 1, items: [prod("x", 1)] }, { score: 1, items: [prod("x", 1)] }], 15, 2);
assert.equal(dup.length, 1, "same product never twice");

// ---- Dải nhà cung cấp ----
const p = (supplierId, categorySlug, extra = {}) => ({ supplierId, supplierName: `S ${supplierId}`, supplierSlug: `s-${supplierId}`, supplierProfileImage: null, province: "Dak Lak", categorySlug, ...extra });
const suppliers = forYouSuppliers([p("b", "coffee"), p("a", "cashew"), p("b", "pepper"), p("c", "coffee", { supplierSlug: null })], 2);
assert.deepEqual(suppliers.map((s) => s.id), ["b", "a"], "grid order kept, capped");
assert.deepEqual(suppliers[0].categorySlugs, ["coffee", "pepper"]);
assert.equal(forYouSuppliers([p("c", "coffee", { supplierSlug: null })])[0].href, "/suppliers/c", "falls back to id");

// ---- Lượt xem/tìm trên trình duyệt ----
const DAY = 86_400_000;
const now = 100 * DAY;
assert.deepEqual(signalsForLocation("/products/coffee", ""), [{ t: "c", v: "coffee" }]);
assert.deepEqual(signalsForLocation("/products/coffee/prod-123", ""), [{ t: "p", v: "prod-123" }]);
assert.deepEqual(signalsForLocation("/search", "?q=Black%20Pepper&cat=x"), [{ t: "q", v: "Black Pepper" }]);
assert.deepEqual(signalsForLocation("/products/category-render/en/coffee", ""), [], "internal routes ignored");
assert.deepEqual(signalsForLocation("/buyer/account", "?q=x"), [], "other pages ignored");
let list = [];
list = addSignal(list, "q", "  Black   Pepper ", now);
list = addSignal(list, "q", "black pepper", now + 1);
assert.deepEqual(list, [{ t: "q", v: "black pepper", n: 2, at: now + 1 }], "same search merged, normalised");
for (let i = 0; i < 5; i++) list = addSignal(list, "c", "coffee", now + 2 + i);
assert.equal(list[0].n, MAX_REPEAT, "repeats capped");
assert.equal(addSignal([], "c", "../etc", now).length, 0, "bad slug rejected");
assert.equal(addSignal([], "p", "<script>", now).length, 0, "bad product id rejected");
const old = normalizeSignals([{ t: "c", v: "rice", n: 1, at: now - (INTEREST_WINDOW_DAYS + 1) * DAY }, { t: "c", v: "tea", n: 1, at: now - DAY }], now);
assert.deepEqual(old.map((s) => s.v), ["tea"], "older than 30 days dropped");
assert.equal(normalizeSignals(Array.from({ length: 200 }, (_, i) => ({ t: "c", v: `c${i}`, n: 9, at: now - i })), now).length, MAX_SIGNALS, "list capped");
assert.ok(normalizeSignals([{ t: "c", v: "tea", n: 99, at: now }], now)[0].n <= MAX_REPEAT, "request body cannot inflate weight");
assert.deepEqual(normalizeSignals("junk", now), []);

// ---- Cấu trúc ----
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
assert.doesNotMatch(strip(read("lib/public/for-you.ts")), /verification|evidenceValidSteps/, "verification never affects for-you order");
const route = read("app/api/public/for-you/route.ts");
assert.match(route, /"Cache-Control": "no-store"/, "personal data never cached");
assert.doesNotMatch(strip(route), /\.(insert|update|upsert|delete)\(|store\.(create|update|add|patch|record)/, "route never stores behaviour");
assert.doesNotMatch(strip(route), /verification/, "route never ranks by verification");
const recorder = read("components/buyer-interest-recorder.tsx");
assert.match(recorder, /localStorage/, "views and searches stay in the browser");
assert.doesNotMatch(strip(recorder), /fetch\(/, "recorder never sends data");
assert.match(recorder, /if \(!buyerEmail\) return;/, "recorded only for signed-in buyers");
const home = read("app/(public)/home.tsx");
assert.match(home, /<HomeForYou isVi=\{isVi\} \/>/, "homepage renders the block");
assert.doesNotMatch(home, /getBuyerSession|getBuyerUser|cookies\(/, "homepage stays static: no cookie read on the server");
assert.match(read("components/home-for-you.tsx"), /^"use client";/, "block loads in the browser");

console.log("Home for-you: behaviour-weighted categories (RFQ/chat/saved > views/searches > chosen), browser-only history, no verification priority, homepage stays static");
