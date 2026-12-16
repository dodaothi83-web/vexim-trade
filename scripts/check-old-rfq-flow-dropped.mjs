// Chạy migration dọn luồng RFQ cũ trên PostgreSQL cô lập (PGlite), không ghi Supabase.
// Đối tượng của luồng cũ phải mất hết; bảng RFQ đang dùng và tin nhắn RFQ vẫn còn, ghi được.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const sql = readFileSync(new URL('../supabase/migrations/20270109_drop_old_rfq_flow.sql', import.meta.url), 'utf8');
assert.doesNotMatch(sql, /storage\.|sourcing-files['"]?\s*\)/, 'Không đụng bucket tệp đính kèm RFQ');
assert.doesNotMatch(sql, /drop table[^;]*\b(rfqs|rfq_matches|rfq_board_posts|rfq_thread_messages|rfq_attachments)\b/i, 'Không xoá bảng đang dùng');

const db = new PGlite();
await db.exec(`
  create table public.rfqs (id uuid primary key);
  create table public.rfq_matches (id uuid primary key, rfq_id uuid references public.rfqs(id));
  create table public.rfq_board_posts (id uuid primary key, rfq_id uuid references public.rfqs(id));
  create table public.rfq_thread_messages (id bigserial primary key, match_id uuid references public.rfq_matches(id), body text);
  create table public.rfq_mediated_threads (id uuid primary key, rfq_id uuid references public.rfqs(id), match_id uuid references public.rfq_matches(id));
  create table public.rfq_mediated_messages (id bigserial primary key, thread_id uuid references public.rfq_mediated_threads(id));
  create table public.rfq_mediated_alerts (id bigserial primary key, thread_id uuid references public.rfq_mediated_threads(id));
  create table public.rfq_board_responses (id uuid primary key, post_id uuid references public.rfq_board_posts(id));
  create table public.sourcing_requests (id uuid primary key);
  create function public.post_rfq_mediated_message(uuid, uuid, text, text, text) returns void language sql as 'select';
  create function public.mark_rfq_mediated_read(uuid, text, timestamptz) returns void language sql as 'select';
  create function public.block_sourcing_direct_rfq_thread() returns trigger language plpgsql as
    $$ begin raise exception 'Sourcing conversations go through Vexim'; end; $$;
  create trigger rfq_thread_mediation_guard before insert on public.rfq_thread_messages
    for each row execute function public.block_sourcing_direct_rfq_thread();
`);
const run = (s) => db.exec(s.replace(/notify pgrst[^;]*;/, ''));
await run(sql);
await run(sql); // chạy lại không lỗi

const tables = (await db.query(`select table_name from information_schema.tables where table_schema = 'public' order by 1`)).rows.map((r) => r.table_name);
assert.deepEqual(tables, ['rfq_board_posts', 'rfq_matches', 'rfq_thread_messages', 'rfqs']);
const funcs = (await db.query(`select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'`)).rows;
assert.equal(funcs.length, 0, 'Hàm luồng cũ đã xoá');
await db.exec(`insert into public.rfqs values ('11111111-1111-1111-1111-111111111111');
  insert into public.rfq_matches values ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111');
  insert into public.rfq_thread_messages (match_id, body) values ('22222222-2222-2222-2222-222222222222', 'ok');`);
console.log('Migration dọn luồng RFQ cũ: bảng, hàm, trigger cũ đã xoá; bảng RFQ đang dùng còn nguyên.');
