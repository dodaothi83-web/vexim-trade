import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * Migration 20270126 trên PGlite: ràng buộc chống gọi trùng ở DB và mở rộng feature AI.
 * Chỉ nạp file migration vào cơ sở dữ liệu tạm; không chạm production.
 */
test("category_knowledge_ai_jobs: khóa idempotency, một job chạy mỗi ngành, ràng buộc phạm vi, feature knowledge", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const root = process.cwd();
  const db = new PGlite();
  await db.exec(`create table categories(id uuid primary key default gen_random_uuid(), name text, slug text);
  create table ai_usage_log(id uuid primary key default gen_random_uuid(), feature text not null check (feature in ('research','writing','review','test')), model text, status text);
  create or replace function public.touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;`);
  await db.exec(fs.readFileSync(path.join(root, "supabase/migrations/20270123_category_knowledge.sql"), "utf8"));
  const migration = fs.readFileSync(path.join(root, "supabase/migrations/20270126_category_knowledge_ai_jobs.sql"), "utf8");
  await db.exec(migration);
  await db.exec(migration); // chạy lại không lỗi (additive, idempotent)

  const cat = (await db.query<{ id: string }>("insert into categories(name,slug) values('X','x') returning id")).rows[0].id;
  const cat2 = (await db.query<{ id: string }>("insert into categories(name,slug) values('Y','y') returning id")).rows[0].id;
  const base: { category_id: string; scope: string; group_key: string | null; status: string; idempotency_key: string; input_fingerprint: string; base_version_id: string | null; base_hash: string; created_by: string } = { category_id: cat, scope: "overall", group_key: null, status: "queued", idempotency_key: "k1", input_fingerprint: "f", base_version_id: null, base_hash: "h", created_by: "a@b" };
  const insert = (over: Partial<typeof base>) => {
    const r = { ...base, ...over };
    return db.query(
      `insert into category_knowledge_ai_jobs(category_id,scope,group_key,status,idempotency_key,input_fingerprint,base_version_id,base_hash,created_by)
       values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [r.category_id, r.scope, r.group_key, r.status, r.idempotency_key, r.input_fingerprint, r.base_version_id, r.base_hash, r.created_by],
    );
  };
  const rejects = async (p: Promise<unknown>, code: string) => {
    await assert.rejects(p, (e: { code?: string; message: string }) => (e.code ? e.code === code : true));
  };

  const first = (await insert({})).rows[0] as { id: string };
  assert.ok(first.id);
  // Cùng khóa idempotency: từ chối (retry không tạo job thứ hai).
  await rejects(insert({ idempotency_key: "k1", status: "succeeded" }), "23505");
  // Ngành đang có job queued/running: từ chối job thứ hai ngay cả khác khóa.
  await rejects(insert({ idempotency_key: "k2" }), "23505");
  // Ngành khác không bị ảnh hưởng.
  await insert({ category_id: cat2, idempotency_key: "k3" });
  // Đóng job đầu: ngành có thể tạo job mới.
  await db.query("update category_knowledge_ai_jobs set status='succeeded' where id=$1", [first.id]);
  await insert({ idempotency_key: "k4" });

  // Ràng buộc phạm vi: nhóm phải có group_key khi scope=group, và không có khi không phải nhóm.
  await rejects(insert({ category_id: cat2, idempotency_key: "k5", scope: "group", group_key: null, status: "succeeded" }), "23514");
  await rejects(insert({ category_id: cat2, idempotency_key: "k6", scope: "overall", group_key: "risks", status: "succeeded" }), "23514");
  await rejects(insert({ category_id: cat2, idempotency_key: "k7", scope: "bogus", status: "succeeded" }), "23514");
  await rejects(insert({ category_id: cat2, idempotency_key: "k8", status: "maybe" }), "23514");

  // Feature mới được chấp nhận; giá trị lạ vẫn bị từ chối.
  await db.query("insert into ai_usage_log(feature,model,status) values('knowledge','m','ok')");
  await rejects(db.query("insert into ai_usage_log(feature,model,status) values('bogus','m','ok')"), "23514");
  // Các feature cũ vẫn hợp lệ.
  await db.query("insert into ai_usage_log(feature,model,status) values('research','m','ok')");
  // Bảng job có RLS bật.
  const rls = (await db.query<{ relrowsecurity: boolean }>("select relrowsecurity from pg_class where relname='category_knowledge_ai_jobs'")).rows[0];
  assert.equal(rls.relrowsecurity, true);
});
