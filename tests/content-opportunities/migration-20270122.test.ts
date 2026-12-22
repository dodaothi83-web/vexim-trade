/**
 * Kiểm thử migration 20270120–20270122 trên PostgreSQL thật (PGlite = Postgres biên dịch WASM).
 * PGlite đã là dependency của dự án (package.json). Chạy cùng: npm run test:content-opportunities.
 * Nếu thiếu package, các ca được đánh dấu skip (không tính là đạt).
 * Giới hạn: PGlite là một kết nối. Chưa kiểm được tranh chấp đồng thời thật giữa hai kết nối.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const MIG = path.join(process.cwd(), "supabase", "migrations");

async function open(seed?: (db: any) => Promise<void>) {
  let PGlite: any;
  try { ({ PGlite } = await import("@electric-sql/pglite" as string)); } catch { return null; }
  const db = await PGlite.create();
  // Stub các đối tượng chỉ có ở Supabase; không thay đổi định nghĩa của migration.
  await db.exec(`
    DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE TABLE IF NOT EXISTS public.posts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text, slug text, status text DEFAULT 'draft', content text, excerpt text, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
    CREATE TABLE IF NOT EXISTS public.categories (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text, name_i18n jsonb, status text, is_published boolean DEFAULT true, parent_id uuid);
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
    CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT NULL::text $$;
  `);
  if (seed) await seed(db);
  for (const f of ["20270120_content_studio_foundation.sql", "20270121_content_opportunities.sql", "20270122_content_studio_editorial_review.sql"]) {
    await db.exec(readFileSync(path.join(MIG, f), "utf8"));
  }
  return db;
}

const budget = (db: any, estimate: number, limit: number, key = "budget") =>
  db.query(
    `SELECT public.ai_budget_reserve('writing','gpt-6-luna',$1,$2,'2000-01-01T00:00:00Z',NULL,'qa','p1','v1') AS r`,
    [estimate, limit],
  ).then((x: any) => x.rows[0].r);

test("Migration 20270122 chạy được và lặp lại an toàn (IF NOT EXISTS)", async (t) => {
  const db = await open(); if (!db) return t.skip("chưa cài @electric-sql/pglite");
  await db.exec(readFileSync(path.join(MIG, "20270122_content_studio_editorial_review.sql"), "utf8"));
  const idx = await db.query(`SELECT indexname FROM pg_indexes WHERE tablename='posts' AND indexname='uq_posts_ai_operation_key'`);
  assert.equal(idx.rows.length, 1);
});

test("Unique: hai bài cùng ai_operation_key bị từ chối; bài thủ công (NULL) không bị ảnh hưởng", async (t) => {
  const db = await open(); if (!db) return t.skip("chưa cài @electric-sql/pglite");
  await db.query(`INSERT INTO posts (title, slug, ai_operation_key) VALUES ('a','a1','op-1')`);
  await assert.rejects(() => db.query(`INSERT INTO posts (title, slug, ai_operation_key) VALUES ('b','b1','op-1')`), /uq_posts_ai_operation_key|unique/i);
  await db.query(`INSERT INTO posts (title, slug) VALUES ('m1','m1'), ('m2','m2')`);
  const n = await db.query(`SELECT count(*)::int AS n FROM posts WHERE ai_operation_key IS NULL`);
  assert.equal(n.rows[0].n, 2);
});

test("Budget: giữ chỗ trong trần được chấp nhận; vượt trần bị chặn và có nhật ký blocked", async (t) => {
  const db = await open(); if (!db) return t.skip("chưa cài @electric-sql/pglite");
  const a = await budget(db, 15, 20);
  assert.equal(a.ok, true);
  const b = await budget(db, 15, 20);
  assert.equal(b.ok, false);
  const blocked = await db.query(`SELECT count(*)::int AS n FROM ai_usage_log WHERE status='blocked' AND error_code='budget_exhausted'`);
  assert.equal(blocked.rows[0].n, 1);
  const spent = await db.query(`SELECT COALESCE(SUM(reserved_usd),0)::float AS s FROM ai_usage_log WHERE status='reserved'`);
  assert.equal(spent.rows[0].s, 15, "chỉ giữ chỗ 15 USD, không cộng bản bị chặn");
});

test("Budget: giữ chỗ tuần tự không vượt trần (không cộng dồn sai)", async (t) => {
  const db = await open(); if (!db) return t.skip("chưa cài @electric-sql/pglite");
  let ok = 0;
  for (let i = 0; i < 10; i++) if ((await budget(db, 3, 10)).ok) ok++;
  assert.equal(ok, 3); // 3×3 = 9 ≤ 10, lần thứ tư vượt trần
});

test("Quyền thực thi RPC: authenticated và anon không được gọi ai_budget_reserve", async (t) => {
  const db = await open(); if (!db) return t.skip("chưa cài @electric-sql/pglite");
  const r = await db.query(`SELECT has_function_privilege('authenticated','public.ai_budget_reserve(text,text,numeric,numeric,timestamptz,uuid,text,text,text)','EXECUTE') AS a,
                                   has_function_privilege('anon','public.ai_budget_reserve(text,text,numeric,numeric,timestamptz,uuid,text,text,text)','EXECUTE') AS b,
                                   has_function_privilege('service_role','public.ai_budget_reserve(text,text,numeric,numeric,timestamptz,uuid,text,text,text)','EXECUTE') AS c`);
  assert.deepEqual(r.rows[0], { a: false, b: false, c: true });
});

test("Publication guard: migration không tạo ràng buộc DB nào cho việc đăng bài — việc chặn nằm ở máy chủ (publishGateForSave)", async (t) => {
  const db = await open(); if (!db) return t.skip("chưa cài @electric-sql/pglite");
  // Ghi nhận giới hạn hiện tại: bài AI có thể được UPDATE thành published bằng SQL trực tiếp.
  // Đây không phải lỗ hổng trong luồng ứng dụng (mọi đường đăng đi qua blog-actions), nhưng là điểm cần trigger ở phase sau.
  await db.query(`INSERT INTO posts (title, slug, status, ai_operation_key) VALUES ('ai','ai1','draft','op-pub')`);
  await db.query(`UPDATE posts SET status='published' WHERE ai_operation_key='op-pub'`);
  const r = await db.query(`SELECT status FROM posts WHERE ai_operation_key='op-pub'`);
  assert.equal(r.rows[0].status, "published");
});

test("Bài thủ công có sẵn trước migration: giữ nguyên nguồn, không có khóa AI, không bị chỉ mục duy nhất chặn", async (t) => {
  const db = await open(async (d) => {
    await d.exec(`INSERT INTO public.posts (title, slug, status, content) VALUES ('Bài cũ viết tay', 'bai-cu-viet-tay', 'published', '[]')`);
  });
  if (!db) return t.skip("chưa cài @electric-sql/pglite");
  const old = await db.query(`SELECT origin, ai_review, ai_operation_key, status FROM public.posts WHERE slug = 'bai-cu-viet-tay'`);
  assert.equal(old.rows[0].origin, "manual");
  assert.equal(old.rows[0].ai_review, null);
  assert.equal(old.rows[0].ai_operation_key, null);
  assert.equal(old.rows[0].status, "published", "bài đã đăng không bị đổi trạng thái");
  // Nhiều bài thủ công cùng NULL khóa vẫn được phép (chỉ mục chỉ áp dụng khi khóa khác NULL).
  await db.exec(`INSERT INTO public.posts (title, slug, status, content) VALUES ('Bài mới viết tay 1', 'moi-1', 'draft', '[]'), ('Bài mới viết tay 2', 'moi-2', 'draft', '[]')`);
  const n = await db.query(`SELECT count(*)::int AS n FROM public.posts WHERE origin = 'manual' AND ai_operation_key IS NULL`);
  assert.equal(n.rows[0].n, 3);
});
