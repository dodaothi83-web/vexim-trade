#!/usr/bin/env node
// node --experimental-strip-types --no-warnings scripts/check-home-for-you.mjs
//
// Khối "Dành cho bạn" trên trang chủ: ngành người mua tự chọn đứng trước ngành của yêu cầu báo giá,
// ngành con quy về ngành lớn, ngành chưa đăng bị bỏ, không trùng, có trần; dải nhà cung cấp giữ thứ tự
// của lưới (không sắp theo xác thực). Trang chủ vẫn là bản dựng sẵn: phần riêng chỉ tải phía trình duyệt.
import assert from "node:assert/strict";
import fs from "node:fs";

import { FOR_YOU_MAX_CATEGORIES, forYouCategoryIds, forYouSuppliers } from "../lib/public/for-you.ts";

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const cats = [
  { id: id(1), parent_id: null, status: "published", is_published: true },
  { id: id(2), parent_id: null, status: "published", is_published: true },
  { id: id(3), parent_id: id(2), status: "published", is_published: true },
  { id: id(4), parent_id: null, status: "draft", is_published: false },
  { id: id(5), parent_id: null, status: "published", is_published: true },
  { id: id(6), parent_id: null, status: "published", is_published: true },
  { id: id(7), parent_id: null, status: "published", is_published: true },
];

assert.deepEqual(forYouCategoryIds([], [], cats), [], "no interest, no block");
assert.deepEqual(forYouCategoryIds([id(5)], [id(3), id(1)], cats), [id(5), id(2), id(1)], "chosen first, then RFQ (child to parent)");
assert.deepEqual(forYouCategoryIds([id(2)], [id(3)], cats), [id(2)], "no duplicate after child maps to parent");
assert.deepEqual(forYouCategoryIds([id(4), "nope"], [null, undefined], cats), [], "unpublished and unknown ignored");
assert.deepEqual(forYouCategoryIds([id(1).toUpperCase()], [], cats), [id(1)], "ids compared case-insensitively");
assert.equal(forYouCategoryIds([id(1), id(2), id(5), id(6), id(7)], [], cats).length, FOR_YOU_MAX_CATEGORIES, "capped");

const p = (supplierId, categorySlug, extra = {}) => ({ supplierId, supplierName: `S ${supplierId}`, supplierSlug: `s-${supplierId}`, supplierProfileImage: null, province: "Dak Lak", categorySlug, ...extra });
const suppliers = forYouSuppliers([p("b", "coffee"), p("a", "cashew"), p("b", "pepper"), p("c", "coffee", { supplierSlug: null })], 2);
assert.deepEqual(suppliers.map((s) => s.id), ["b", "a"], "grid order kept, capped");
assert.deepEqual(suppliers[0].categorySlugs, ["coffee", "pepper"]);
assert.equal(suppliers[0].href, "/suppliers/s-b");
assert.equal(forYouSuppliers([p("c", "coffee", { supplierSlug: null })])[0].href, "/suppliers/c", "falls back to id");

const lib = fs.readFileSync(new URL("../lib/public/for-you.ts", import.meta.url), "utf8");
assert.doesNotMatch(lib.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""), /verification|evidenceValidSteps/, "verification never affects for-you order");
const route = fs.readFileSync(new URL("../app/api/public/for-you/route.ts", import.meta.url), "utf8");
assert.match(route, /"Cache-Control": "no-store"/, "personal data never cached");
assert.doesNotMatch(route, /\.(insert|update|upsert|delete)\(/, "read-only route");
const home = fs.readFileSync(new URL("../app/(public)/home.tsx", import.meta.url), "utf8");
assert.match(home, /<HomeForYou isVi=\{isVi\} \/>/, "homepage renders the block");
assert.doesNotMatch(home, /getBuyerSession|getBuyerUser|cookies\(/, "homepage stays static: no cookie read on the server");
const client = fs.readFileSync(new URL("../components/home-for-you.tsx", import.meta.url), "utf8");
assert.match(client, /^"use client";/, "block loads in the browser");

console.log("Home for-you: chosen categories first, then RFQ categories; no verification priority; no-store; homepage stays static");
