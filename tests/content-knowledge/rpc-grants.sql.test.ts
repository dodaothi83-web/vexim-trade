import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * Quyền EXECUTE của hàm duyệt nguyên tử trên PGlite (Postgres cục bộ, không phải production).
 * Mô phỏng default privileges của Supabase: anon/authenticated có sẵn EXECUTE trước khi migration chạy.
 */
test("approve_category_knowledge_version: chỉ service_role được EXECUTE; search_path cố định; SECURITY DEFINER", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const root = process.cwd();
  const db = new PGlite();
  for (const r of ["anon", "authenticated", "service_role"]) {
    await db.exec(`do $$ begin if not exists (select 1 from pg_roles where rolname='${r}') then create role ${r} nologin; end if; end $$;`);
  }
  await db.exec(`create table categories(id uuid primary key default gen_random_uuid(), name text, slug text);
  create or replace function public.touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;`);
  for (const f of ["20270123_category_knowledge.sql", "20270124_category_knowledge_atomic_approval.sql"]) {
    await db.exec(fs.readFileSync(path.join(root, "supabase/migrations", f), "utf8"));
  }
  // Mô phỏng default privileges của Supabase: anon/authenticated có EXECUTE trực tiếp.
  await db.exec("grant execute on function public.approve_category_knowledge_version(uuid, integer, uuid, text, text, text) to anon, authenticated");

  const priv = async (role: string) => (await db.query<{ p: boolean }>(
    `select has_function_privilege($1, 'public.approve_category_knowledge_version(uuid, integer, uuid, text, text, text)', 'EXECUTE') as p`, [role])).rows[0].p;
  assert.equal(await priv("anon"), true, "điều kiện mô phỏng: anon đang có EXECUTE trước migration bổ sung");

  await db.exec(fs.readFileSync(path.join(root, "supabase/migrations/20270125_category_knowledge_rpc_grants.sql"), "utf8"));
  assert.equal(await priv("anon"), false, "anon không được EXECUTE sau migration 20270125");
  assert.equal(await priv("authenticated"), false, "authenticated không được EXECUTE");
  assert.equal(await priv("service_role"), true, "service_role vẫn EXECUTE để máy chủ gọi");

  const sec = (await db.query<{ prosecdef: boolean; proconfig: string[] | null }>(
    "select prosecdef, proconfig from pg_proc where proname='approve_category_knowledge_version'")).rows[0];
  assert.equal(sec.prosecdef, true);
  assert.ok(sec.proconfig?.some((c) => c === "search_path=public"), "search_path cố định");

  // Chạy lại migration bổ sung không lỗi (idempotent).
  await db.exec(fs.readFileSync(path.join(root, "supabase/migrations/20270125_category_knowledge_rpc_grants.sql"), "utf8"));
});
