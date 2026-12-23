import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * Chạy hàm Postgres duyệt nguyên tử thật trên PGlite (Postgres trong tiến trình).
 * Không chạy migration production: chỉ nạp file migration vào cơ sở dữ liệu tạm.
 */
test("approve_category_knowledge_version: thay bản cũ và duyệt bản mới trong một transaction, đúng ở mọi nhánh lỗi", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const root = process.cwd();
  const db = new PGlite();
  await db.exec(`create table categories(id uuid primary key default gen_random_uuid(), name text, slug text);
  create or replace function public.touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;`);
  await db.exec(fs.readFileSync(path.join(root, "supabase/migrations/20270123_category_knowledge.sql"), "utf8"));
  await db.exec(fs.readFileSync(path.join(root, "supabase/migrations/20270124_category_knowledge_atomic_approval.sql"), "utf8"));
  const cat = (await db.query<{ id: string }>("insert into categories(name,slug) values('X','x') returning id")).rows[0].id;
  const mk = async (v: number, hash: string) => (await db.query(
    "insert into category_knowledge_versions(category_id,version,state,payload,content_hash,submitted_by) values($1,$2,'PENDING_REVIEW','{}',$3,'editor') returning id, revision",
    [cat, v, hash])).rows[0] as { id: string; revision: number };
  const call = async (id: string, rev: number, active: string | null, hash: string): Promise<{ ok: boolean; reason?: string }> =>
    (await db.query<{ r: { ok: boolean; reason?: string } }>("select public.approve_category_knowledge_version($1,$2,$3,$4,'general','rev') as r", [id, rev, active, hash])).rows[0].r;
  const states = async () => (await db.query("select state from category_knowledge_versions where category_id=$1 order by version", [cat])).rows.map((r) => (r as { state: string }).state);

  const a = await mk(1, "h1");
  assert.equal((await call(a.id, a.revision, null, "h1")).ok, true);
  const b = await mk(2, "h2");
  assert.equal((await call(b.id, b.revision, a.id, "h2")).ok, true);
  assert.deepEqual(await states(), ["SUPERSEDED", "APPROVED"]);

  // Lỗi giữa chừng: bản hiện hành đã đổi (expected sai) → không thay đổi gì.
  const c = await mk(3, "h3");
  assert.deepEqual(await call(c.id, c.revision, a.id, "h3"), { ok: false, reason: "active_changed" });
  assert.deepEqual(await states(), ["SUPERSEDED", "APPROVED", "PENDING_REVIEW"]);
  await db.query("update category_knowledge_versions set state='REJECTED' where id=$1", [c.id]);

  // Hai lần duyệt đua nhau: một thắng, lần sau bị từ chối.
  const d = await mk(4, "h4");
  assert.equal((await call(d.id, d.revision, b.id, "h4")).ok, true);
  assert.deepEqual(await call(d.id, d.revision, b.id, "h4"), { ok: false, reason: "stale" });

  // Băm sai và revision cũ: không đổi gì.
  const f = await mk(5, "h5");
  assert.deepEqual(await call(f.id, f.revision, null, "WRONG"), { ok: false, reason: "hash_mismatch" });
  assert.deepEqual(await call(f.id, 99, null, "h5"), { ok: false, reason: "stale" });
  const approved = (await db.query("select count(*)::int c from category_knowledge_versions where state='APPROVED'")).rows[0] as { c: number };
  assert.equal(approved.c, 1, "không bao giờ có hai bản APPROVED");
});
