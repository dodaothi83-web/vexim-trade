import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const core = await import("../lib/rfq/board-translate-core.ts");

// 1. Chiều dịch: bài tiếng Việt sang tiếng Anh, bài khác sang tiếng Việt, không đoán được thì không dịch.
assert.equal(core.boardTranslationTarget({ title: "Hạt điều nhân loại xuất khẩu", description: "Cần 20 tấn mỗi tháng", clarification: null }), "en");
assert.equal(core.boardTranslationTarget({ title: "Cashew kernels", description: "We need 20 tons per month", clarification: null }), "vi");
assert.equal(core.boardTranslationTarget({ title: "123", description: "", clarification: null }), null, "Chỉ có số thì không dịch");
assert.equal(core.boardTranslationTarget({ title: "Cassia powder", description: "We need 500 kg\r\nQuy cách: 60 mesh.\r\nĐóng gói: 20 kg sacks.", clarification: null }), "vi", "Nhãn tiếng Việt của bản nháp không làm sai chiều dịch");

// 2. Bản dịch chỉ hiện đúng ngôn ngữ người xem và khi khớp bản gốc.
const post = { title: "Cashew kernels", description: "We need 20 tons", clarification: null };
const tr = { lang: "vi", source: core.boardSourceKey(post), title: "Nhân điều", description: "Cần 20 tấn", clarification: null };
assert.equal(core.pickBoardTranslation({ ...post, translated: tr }, "vi")?.title, "Nhân điều");
assert.equal(core.pickBoardTranslation({ ...post, translated: tr }, "en"), null, "Người xem tiếng Anh không nhận bản tiếng Việt");
assert.equal(core.pickBoardTranslation({ ...post, description: "We need 30 tons", translated: tr }, "vi"), null, "Bài đổi thì bản dịch cũ không hiện");
assert.equal(core.pickBoardTranslation({ ...post, translated: null }, "vi"), null);

// 3. Dịch tự động có cờ, bản gốc luôn là nguồn; nút đổi qua lại trong thành phần client.
const transSrc = read("lib/rfq/board-translate.ts");
assert.match(transSrc, /import "server-only"/);
assert.match(transSrc, /sameNumbers\(text, out\)/, "Bản dịch làm lệch con số thì bỏ");
assert.match(transSrc, /boardTextLeaks\(\[translated\.title/, "Bản dịch không được lộ liên hệ");
assert.match(transSrc, /if \(title === null \|\| description === null \|\| clarification === null\) return null;/, "Một trường lỗi thì bỏ cả bản dịch");
assert.match(transSrc, /AbortSignal\.timeout\(8_000\)/);
const action = read("app/crm/rfqs/[id]/board-actions.ts");
assert.match(action, /const saved = await store\.saveRfqBoardPost/);
assert.match(action, /afterResponse\("board translation"/, "Dịch chạy sau khi trả kết quả");
assert.match(action, /translateBoardPost\(saved, rfqBuyerIdentity\(rfq\)\)/);
const postText = read("app/supplier/portal/board/post-text.tsx");
assert.match(postText, /"use client"/);
assert.match(postText, /setShowOriginal\(\(v\) => !v\)/);
const page = read("app/supplier/portal/board/page.tsx");
assert.match(page, /<BoardPostText /);
assert.match(page, /pickBoardTranslation\(post, locale\)/);
assert.doesNotMatch(page, /\{post\.clarification && </, "Ghi chú đi qua thành phần dịch");
const board = read("lib/i18n/portal/board.ts");
assert.equal((board.match(/translation: \{/g) ?? []).length, 2, "Đủ chuỗi dịch hai ngôn ngữ");
const migration = read("supabase/migrations/20270118_rfq_board_translations.sql");
assert.match(migration, /add column if not exists translated jsonb/);

// 4. Dịch lại: chỉ bài có chiều dịch và chưa có bản dịch khớp bản gốc.
assert.equal(core.boardNeedsTranslation({ ...post, translated: null }), true, "Bài cũ chưa có bản dịch");
assert.equal(core.boardNeedsTranslation({ ...post, translated: tr }), false, "Đã có bản khớp thì không dịch lại");
assert.equal(core.boardNeedsTranslation({ ...post, description: "We need 30 tons", translated: tr }), true, "Bài đổi thì dịch lại");
assert.equal(core.boardNeedsTranslation({ title: "123", description: "", clarification: null, translated: null }), false, "Không có chữ thì không dịch");
const backfill = read("lib/rfq/board-translate-backfill.ts");
assert.match(backfill, /\.slice\(0, limit\)/, "Giới hạn số bài mỗi lượt");
assert.match(backfill, /i \+= 3/, "Ba bài song song");
assert.match(backfill, /listOpenBoardPosts\(store, now\)\)\.filter\(boardNeedsTranslation\)/, "Chỉ bài đang mở");
const trAct = read("app/crm/settings/rfq-alerts/actions.ts");
assert.match(trAct, /export async function translateOpenBoardPostsAction/);
assert.match(trAct, /translateOpenBoardPostsAction[\s\S]*?const access = await admin\(\);/, "Chỉ quản trị viên");
assert.match(trAct, /backfillBoardTranslations\(getStore\(\), 9\)/, "Tối đa 9 bài mỗi lượt");
assert.match(read("app/crm/settings/rfq-alerts/page.tsx"), /<BoardTranslationForm \/>/);

console.log("✅ RFQ board translation: chiều dịch đúng, bản dịch khớp bản gốc và đúng ngôn ngữ, không lộ liên hệ, lỗi thì hiện bản gốc.");
