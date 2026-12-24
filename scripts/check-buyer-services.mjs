// node --experimental-strip-types scripts/check-buyer-services.mjs
// Dịch vụ làm thêm: chỉ quản trị sửa, mặc định ẩn, trang người mua chỉ thấy dịch vụ đang bật.
import assert from "node:assert/strict";
import fs from "node:fs";
import { buyerServiceText, parseBuyerService } from "../lib/buyer-services.ts";

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const form = (values) => { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, v); return f; };
const base = { name_en: "Factory visit", name_vi: "Tham quan  nhà máy ", sort_order: "2" };

const ok = parseBuyerService(form(base));
assert.ok(ok.ok);
assert.equal(ok.input.name_vi, "Tham quan nhà máy");
assert.equal(ok.input.is_visible, false, "không tích thì ẩn");
assert.equal(parseBuyerService(form({ ...base, is_visible: "yes" })).input.is_visible, true);
for (const bad of [{ name_en: "" }, { name_vi: " " }, { description_en: "Only one" }, { price_vi: "100 USD" }, { sort_order: "-1" }, { sort_order: "abc" }, { name_en: "x".repeat(81) }])
  assert.equal(parseBuyerService(form({ ...base, ...bad })).ok, false, JSON.stringify(bad));
assert.equal(buyerServiceText(ok.input, "vi").price, "Báo giá riêng");
assert.equal(buyerServiceText({ ...ok.input, price_en: "From 100 USD" }, "en").price, "From 100 USD");

const actions = read("app/crm/buyer-services/actions.ts");
assert.equal((actions.match(/await requireAdmin\(\)/g) ?? []).length, 2, "lưu và xoá đều kiểm tra quản trị");
assert.match(actions, /session\?\.role === "admin"/);
assert.match(read("lib/guides/buyer-page-server.ts"), /listBuyerServices\(\{ visibleOnly: true \}\)/);
const migration = read("supabase/migrations/20270120_buyer_services.sql");
assert.match(migration, /is_visible boolean not null default false/);
assert.match(migration, /enable row level security/);
assert.doesNotMatch(migration, /insert into/i, "không nạp sẵn dịch vụ");
console.log("✅ Dịch vụ cho người mua: quản trị tự bật, mặc định ẩn.");
