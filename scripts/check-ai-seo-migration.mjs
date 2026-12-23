#!/usr/bin/env node
// Kiểm tra migration AI SEO trên một Postgres THỬ NGHIỆM (không bao giờ trỏ vào production).
//
//   AI_SEO_TEST_DATABASE_URL=postgres://postgres@localhost/seotest node scripts/check-ai-seo-migration.mjs
//
// Script tạo bảng posts tối thiểu từ migration blog, chạy 20270115_ai_seo_foundation.sql hai lần
// (kiểm tra chạy lại an toàn), rồi kiểm tra giữ chỗ ngân sách song song, nút dừng, đối soát,
// số phiên bản bài viết và chốt chặn xuất bản bài AI. Không có biến môi trường thì bỏ qua.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const url = process.env.AI_SEO_TEST_DATABASE_URL;
if (!url) {
  console.log("check-ai-seo-migration: bỏ qua (chưa đặt AI_SEO_TEST_DATABASE_URL).");
  process.exit(0);
}
if (/supabase\.(co|com)|pooler/i.test(url)) {
  console.error("Từ chối: URL trông giống Supabase thật. Chỉ dùng database thử nghiệm.");
  process.exit(1);
}

const psql = async (sql) => (await run("psql", [url, "-v", "ON_ERROR_STOP=1", "-qAt", "-c", sql])).stdout.trim();
const psqlFile = (file) => run("psql", [url, "-v", "ON_ERROR_STOP=1", "-q", "-f", file]);
const fails = async (sql, pattern) => {
  await assert.rejects(() => psql(sql), (error) => pattern.test(String(error.stderr ?? error.message)));
};

await psql("drop schema public cascade; create schema public;");
await psql("do $$ begin create role anon; exception when others then null; end $$; do $$ begin create role authenticated; exception when others then null; end $$; do $$ begin create role service_role; exception when others then null; end $$;");
await psql("create table if not exists categories (id uuid primary key default gen_random_uuid(), slug text unique, parent_id uuid)");
await psqlFile("supabase/migrations/20261010_blog_posts.sql");
await psqlFile("supabase/migrations/20261011_blog_author.sql");
const legacy = await psql("insert into posts (title, slug, category, status, published_at) values ('Old', 'old', 'tin-tuc', 'published', now()) returning id");
await psqlFile("supabase/migrations/20270115_ai_seo_foundation.sql");
await psqlFile("supabase/migrations/20270115_ai_seo_foundation.sql");

// Bài cũ: origin = human, các cột người dùng để trống, vẫn sửa được như trước.
assert.equal(await psql(`select origin || '|' || coalesce(created_by, '-') from posts where id = '${legacy}'`), "human|-");
await psql(`update posts set title = 'Old 2' where id = '${legacy}'`);

// Mặc định: mọi cờ tự động tắt, agent tắt.
assert.equal(await psql("select enabled, auto_research, auto_generation, auto_publish, emergency_stop from seo_agent_settings"), "f|f|f|f|f");
await fails("update seo_agent_settings set auto_publish = true", /check constraint/);
await fails("update seo_agent_settings set daily_article_limit = 2", /check constraint/);

const reserve = (cost, id = crypto.randomUUID(), feature = "seo.research") =>
  psql(`select ok || '|' || coalesce(code, '') from ai_seo_reserve('${feature}', null, '${id}', 'gpt-4.1-mini', ${cost}, 'test')`);

// Agent tắt → từ chối và ghi lại lần bị từ chối.
assert.equal(await reserve(1), "false|agent_disabled");
await psql("update seo_agent_settings set enabled = true");

// 12 yêu cầu song song, mỗi yêu cầu 3 USD, ngân sách 20 USD → đúng 6 được giữ chỗ.
const results = await Promise.all(Array.from({ length: 12 }, () => reserve(3)));
assert.equal(results.filter((r) => r === "true|").length, 6, results.join(","));
assert.equal(results.filter((r) => r === "false|budget_exceeded").length, 6);
assert.equal(await psql("select sum(reserved_cost_usd) from ai_usage_log where status = 'reserved'"), "18.000000");

// Đối soát: thay phần giữ chỗ bằng chi phí thật → giải phóng ngân sách.
const first = await psql("select request_id from ai_usage_log where status = 'reserved' limit 1");
assert.equal(await psql(`select ai_usage_settle('${first}', 'succeeded', null, 1000, 200, 300, 1, 0.5, 1200, 'req_1', 1)`), "t");
assert.equal(await psql(`select ai_usage_settle('${first}', 'succeeded', null, 1, 1, 1, 0, 0, 1, null, 1)`), "f", "settle chỉ một lần");
assert.equal(await reserve(4.4), "true|"); // 15 giữ chỗ + 0,5 thật + 4,4 = 19,9
assert.equal(await reserve(0.2), "false|budget_exceeded");

// Không phải tính năng SEO → từ chối dùng hàm này (dịch/chứng nhận không bị ràng buộc).
await fails(`select * from ai_seo_reserve('translate.supplier', null, '${crypto.randomUUID()}', 'gpt-4.1-mini', 0.1, 'test')`, /seo\.\*/);

// Nút dừng khẩn cấp.
await psql("update seo_agent_settings set emergency_stop = true, monthly_budget_usd = 100");
assert.equal(await reserve(0.01), "false|emergency_stop");
await psql("update seo_agent_settings set emergency_stop = false");
assert.equal(await reserve(0.01), "true|");

// Không có quyền cho anon/authenticated.
assert.equal(await psql("select has_table_privilege('anon', 'ai_usage_log', 'select')"), "f");
assert.equal(await psql("select has_function_privilege('authenticated', 'ai_seo_reserve(text,text,uuid,text,numeric,text)', 'execute')"), "f");
assert.equal(await psql("select relrowsecurity from pg_class where relname = 'post_revisions'"), "t");

// Số phiên bản tăng dần, không trùng khi lưu song song.
await Promise.all(Array.from({ length: 8 }, (_, i) =>
  psql(`select add_post_revision('${legacy}', '{"n":${i}}'::jsonb, 'u1', 'human', 'test')`)));
assert.equal(await psql(`select string_agg(revision_number::text, ',' order by revision_number) from post_revisions where post_id = '${legacy}'`), "1,2,3,4,5,6,7,8");

// Bài AI: không xuất bản nếu thiếu người xuất bản là con người; không đổi ngược nguồn gốc.
const ai = await psql("insert into posts (title, slug, category, origin, created_by) values ('AI', 'ai', 'tin-tuc', 'ai', 'ai:seo-writer') returning id");
await fails(`update posts set status = 'published' where id = '${ai}'`, /published by a human/);
await fails(`update posts set status = 'published', published_by = 'ai:seo-writer' where id = '${ai}'`, /published by a human/);
await fails(`update posts set origin = 'human' where id = '${ai}'`, /cannot change/);
await psql(`update posts set status = 'published', published_by = 'user-123' where id = '${ai}'`);
await fails("insert into posts (title, slug, category, origin, status) values ('AI2', 'ai2', 'tin-tuc', 'ai', 'published')", /published by a human/);

// ---------------------------------------------------------------------------
// Giai đoạn 3: chạy hai lần, rồi kiểm tra ràng buộc, chống chạy trùng, brief bất biến, đối soát treo.
// ---------------------------------------------------------------------------
await psqlFile("supabase/migrations/20270116_ai_seo_phase3.sql");
await psqlFile("supabase/migrations/20270116_ai_seo_phase3.sql");

const kw = await psql("insert into seo_keywords (topic_id, query, query_normalized, source) values ('C01', 'WW320 vs WW240', 'ww320 vs ww240', 'kb') returning id");
await fails("insert into seo_keywords (topic_id, query, query_normalized) values ('C01', 'khác', 'khac')", /duplicate key/);
await fails("insert into seo_keywords (query, query_normalized) values ('WW320 vs WW240', 'ww320 vs ww240')", /duplicate key/);
await psql("insert into seo_keywords (query, query_normalized, target_country) values ('WW320 vs WW240', 'ww320 vs ww240', 'DE')");
await fails("insert into seo_keywords (query, query_normalized, assigned_url) values ('x', 'x', 'https://evil.example/')", /check constraint/);
await fails("insert into seo_keywords (query, query_normalized, priority) values ('y', 'y', 5)", /check constraint/);
await fails("insert into seo_keywords (query, query_normalized, editorial_status) values ('z', 'z', 'published')", /check constraint/);

// Một tác vụ đang chạy cho mỗi keyword: hai lần bấm song song → đúng một lần thành công.
const jobs = await Promise.allSettled([1, 2].map((i) =>
  psql(`insert into seo_jobs (kind, keyword_id, idempotency_key) values ('brief', '${kw}', 'k${i}') returning id`)));
assert.equal(jobs.filter((r) => r.status === "fulfilled").length, 1);
await fails(`insert into seo_jobs (kind, keyword_id, idempotency_key) values ('brief', '${kw}', 'k1')`, /duplicate key/);
await psql("update seo_jobs set started_at = now() - interval '1 hour'");
assert.equal(await psql("select seo_expire_stale_jobs()"), "1");
await psql(`insert into seo_jobs (kind, keyword_id, idempotency_key) values ('brief', '${kw}', 'k3')`);

const hash = "a".repeat(64);
const addBrief = (status, payload) => psql(`select revision from seo_add_brief('${kw}', 'C01', '${status}', '${payload}'::jsonb, '{}', '{}', '${hash}', '1.0', 'brief-v1', '${hash}', 'gpt-4.1-mini', null, null, 'u1')`);
await fails(`select seo_add_brief('${kw}', 'C01', 'HOLD', '{"blockers":[]}'::jsonb, '{}', '{}', null, '1.0', 'v', '${hash}', null, null, null, 'u1')`, /seo_briefs_hold_blockers_ck/);
await fails(`select seo_add_brief('${kw}', 'C01', 'UPDATE', '{"existing_url":""}'::jsonb, '{}', '{}', null, '1.0', 'v', '${hash}', null, null, null, 'u1')`, /seo_briefs_update_url_ck/);
const revs = await Promise.all(Array.from({ length: 5 }, () => addBrief("HOLD", '{"blockers":["thiếu COA"]}')));
assert.equal(revs.map(Number).sort().join(","), "1,2,3,4,5");
const brief = await psql(`select id from seo_briefs where keyword_id = '${kw}' and revision = 1`);
await fails(`update seo_briefs set payload = '{"blockers":["x"]}' where id = '${brief}'`, /immutable/);
await fails(`update seo_briefs set status = 'READY' where id = '${brief}'`, /immutable/);
await fails(`update seo_briefs set review_state = 'approved', reviewed_by = 'u2' where id = '${brief}'`, /seo_briefs_review_ck/);
await psql(`update seo_briefs set review_state = 'submitted', submitted_by = 'u1', submitted_at = now() where id = '${brief}'`);
await fails(`delete from seo_keywords where id = '${kw}'`, /foreign key/);

// Giữ chỗ treo: đánh dấu failed nhưng vẫn tính đủ mức trần; settle muộn ghi số thật; đối soát tay cần người + ghi chú.
await psql("update seo_agent_settings set monthly_budget_usd = 100");
const stale = crypto.randomUUID();
assert.equal(await reserve(2, stale, "seo.brief"), "true|");
const spentBefore = await psql("select sum(case when status = 'reserved' then reserved_cost_usd else coalesce(estimated_cost_usd, 0) end) from ai_usage_log");
await psql(`update ai_usage_log set created_at = now() - interval '2 hours' where request_id = '${stale}'`);
assert.equal(await psql("select ai_usage_mark_stale()"), "1");
assert.equal(await psql(`select status || '|' || error_code || '|' || estimated_cost_usd from ai_usage_log where request_id = '${stale}'`), "failed|stale_reservation|2.000000");
assert.equal(await psql("select sum(case when status = 'reserved' then reserved_cost_usd else coalesce(estimated_cost_usd, 0) end) from ai_usage_log"), spentBefore, "không tự nhả chi phí chưa chắc chắn");
await fails(`select ai_usage_reconcile('${stale}', 0.3, '', 'x')`, /actor and note/);
assert.equal(await psql(`select ai_usage_settle('${stale}', 'succeeded', null, 10, 0, 10, 0, 0.01, 5, 'req_late', 1)`), "t");
assert.equal(await psql(`select ai_usage_reconcile('${stale}', 0.3, 'u1', 'đã đối chiếu')`), "f", "dòng đã có số thật không đối soát tay");
const stale2 = crypto.randomUUID();
assert.equal(await reserve(1, stale2, "seo.brief"), "true|");
await psql(`update ai_usage_log set created_at = now() - interval '2 hours' where request_id = '${stale2}'`);
await psql("select ai_usage_mark_stale()");
assert.equal(await psql(`select ai_usage_reconcile('${stale2}', 0.25, 'u1', 'đối chiếu OpenAI Usage')`), "t");
assert.equal(await psql(`select ai_usage_reconcile('${stale2}', 0.1, 'u1', 'lần hai')`), "f");
assert.equal(await psql(`select ai_usage_settle('${stale2}', 'succeeded', null, 1, 0, 1, 0, 0.01, 1, null, 1)`), "f", "đã đối soát tay thì không ghi đè");

for (const t of ["seo_keywords", "seo_clusters", "seo_sources", "seo_jobs", "seo_briefs"]) {
  assert.equal(await psql(`select relrowsecurity from pg_class where relname = '${t}'`), "t", t);
  assert.equal(await psql(`select has_table_privilege('authenticated', '${t}', 'select')`), "f", t);
}
assert.equal(await psql("select has_table_privilege('service_role', 'seo_briefs', 'delete')"), "f");
assert.equal(await psql("select has_function_privilege('anon', 'ai_usage_reconcile(uuid,numeric,text,text)', 'execute')"), "f");
assert.equal(await psql("select count(*) from information_schema.columns where table_name = 'seo_keywords' and column_name ~ 'volume|difficulty|cpc'"), "0");

console.log("check-ai-seo-migration: OK");
