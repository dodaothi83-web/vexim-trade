import "server-only";

import { randomUUID } from "node:crypto";
import { getSupabaseClient } from "@/lib/db/supabase";
import type { ClusterInput, ClusterRecord } from "@/lib/seo-agent/clusters";
import type { KeywordInput, KeywordRecord } from "@/lib/seo-agent/keywords";
import { isMissingSchema } from "@/lib/seo-agent/store";

/**
 * Đọc/ghi bảng giai đoạn 3 (supabase/migrations/20270116_ai_seo_phase3.sql).
 *
 * - Migration chưa chạy: mọi hàm đọc trả `migrationMissing: true`; hàm ghi ném MissingMigrationError.
 *   Không có đường lùi âm thầm sang bộ nhớ khi đang dùng Supabase.
 * - Chế độ demo (không có Supabase): giữ trong bộ nhớ tiến trình, chỉ để xem giao diện.
 */

export const PHASE3_MIGRATION = "supabase/migrations/20270116_ai_seo_phase3.sql";

export class MissingMigrationError extends Error {
  constructor() {
    super(`Chưa chạy migration ${PHASE3_MIGRATION}.`);
  }
}

export interface Read<T> {
  rows: T[];
  migrationMissing: boolean;
  error: string | null;
}

export interface SourceRecord {
  id: string;
  url: string;
  url_hash: string;
  domain: string;
  kind: "vexim_public" | "external";
  title: string | null;
  state: "observed" | "pending" | "checked" | "conflict" | "expired";
  http_status: number | null;
  content_hash: string | null;
  fetched_at: string | null;
  source_updated_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobRecord {
  id: string;
  kind: "brief";
  keyword_id: string;
  status: "running" | "succeeded" | "failed" | "blocked" | "cancelled";
  idempotency_key: string;
  request_id: string | null;
  error_code: string | null;
  error_detail: Record<string, unknown> | null;
  created_by: string | null;
  started_at: string;
  finished_at: string | null;
}

export interface BriefRecord {
  id: string;
  keyword_id: string;
  topic_id: string | null;
  revision: number;
  status: "HOLD" | "UPDATE" | "READY";
  payload: Record<string, unknown>;
  context: Record<string, unknown>;
  validation: Record<string, unknown>;
  evidence_hash: string | null;
  kb_version: string;
  prompt_version: string;
  prompt_hash: string;
  model: string | null;
  request_id: string | null;
  job_id: string | null;
  review_state: "draft" | "submitted" | "approved" | "rejected";
  submitted_by: string | null;
  submitted_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  approved_evidence_hash: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

type Tables = {
  seo_keywords: KeywordRecord[];
  seo_clusters: ClusterRecord[];
  seo_sources: SourceRecord[];
  seo_jobs: JobRecord[];
  seo_briefs: BriefRecord[];
};

const g = globalThis as unknown as { __veximSeoPhase3?: Tables };
function mem(): Tables {
  g.__veximSeoPhase3 ??= { seo_keywords: [], seo_clusters: [], seo_sources: [], seo_jobs: [], seo_briefs: [] };
  return g.__veximSeoPhase3;
}

function fail(error: { code?: string; message?: string }, what: string): never {
  if (isMissingSchema(error)) throw new MissingMigrationError();
  if (error.code === "23505") throw new DuplicateError(what);
  throw new Error(`${what}: ${error.message ?? "lỗi database"}`);
}

export class DuplicateError extends Error {
  constructor(what: string) {
    super(`${what}: đã tồn tại (trùng khoá duy nhất).`);
  }
}

async function readAll<K extends keyof Tables>(table: K, order: string, ascending = false, limit = 2000): Promise<Read<Tables[K][number]>> {
  const db = getSupabaseClient();
  if (!db) return { rows: [...mem()[table]] as Tables[K][number][], migrationMissing: false, error: null };
  const { data, error } = await db.from(table).select("*").order(order, { ascending }).limit(limit);
  if (error) {
    const missing = isMissingSchema(error);
    if (!missing) console.error(`[seo-agent] read ${table} failed`, error.message);
    return { rows: [], migrationMissing: missing, error: missing ? null : `Không đọc được ${table}.` };
  }
  return { rows: (data ?? []) as Tables[K][number][], migrationMissing: false, error: null };
}

/* ------------------------------- Keywords ------------------------------- */

export const listKeywords = () => readAll("seo_keywords", "created_at", true);

export async function getKeyword(id: string): Promise<KeywordRecord | null> {
  const db = getSupabaseClient();
  if (!db) return mem().seo_keywords.find((k) => k.id === id) ?? null;
  const { data, error } = await db.from("seo_keywords").select("*").eq("id", id).maybeSingle();
  if (error) fail(error, "Đọc keyword");
  return (data as KeywordRecord | null) ?? null;
}

type KeywordInsert = Omit<KeywordRecord, "id" | "created_at" | "updated_at" | "cluster_id" | "cluster_role" | "assigned_url" | "assigned_post_id"> &
  Partial<Pick<KeywordRecord, "cluster_id" | "cluster_role" | "assigned_url" | "assigned_post_id">>;

/** Chèn từng dòng; dòng trùng khoá duy nhất bị bỏ qua và báo lại (không ghi đè). */
export async function insertKeywords(rows: KeywordInsert[]): Promise<{ inserted: KeywordRecord[]; skipped: Array<{ query: string; reason: string }> }> {
  const db = getSupabaseClient();
  const inserted: KeywordRecord[] = [];
  const skipped: Array<{ query: string; reason: string }> = [];
  for (const row of rows) {
    if (!db) {
      const t = mem().seo_keywords;
      const clash = t.find((k) => (row.topic_id && k.project === row.project && k.topic_id === row.topic_id) ||
        (k.project === row.project && k.query_normalized === row.query_normalized && k.language === row.language && (k.target_country ?? "") === (row.target_country ?? "")));
      if (clash) {
        skipped.push({ query: row.query, reason: "trùng" });
        continue;
      }
      const now = new Date().toISOString();
      const rec: KeywordRecord = { cluster_id: null, cluster_role: null, assigned_url: null, assigned_post_id: null, ...row, id: randomUUID(), created_at: now, updated_at: now };
      t.push(rec);
      inserted.push(rec);
      continue;
    }
    const { data, error } = await db.from("seo_keywords").insert(row).select("*").single();
    if (error) {
      if (error.code === "23505") {
        skipped.push({ query: row.query, reason: "trùng" });
        continue;
      }
      fail(error, "Thêm keyword");
    }
    inserted.push(data as KeywordRecord);
  }
  return { inserted, skipped };
}

export async function updateKeyword(id: string, patch: Partial<KeywordInput> & { query_normalized?: string; updated_by: string; assigned_post_id?: string | null }): Promise<KeywordRecord> {
  const db = getSupabaseClient();
  if (!db) {
    const rec = mem().seo_keywords.find((k) => k.id === id);
    if (!rec) throw new Error("Không tìm thấy keyword.");
    const clash = patch.query_normalized && mem().seo_keywords.find((k) => k.id !== id && k.query_normalized === patch.query_normalized && k.language === (patch.language ?? rec.language) && (k.target_country ?? "") === ((patch.target_country ?? rec.target_country) ?? ""));
    const topicClash = patch.topic_id && mem().seo_keywords.find((k) => k.id !== id && k.topic_id === patch.topic_id);
    if (clash || topicClash) throw new DuplicateError("Sửa keyword");
    Object.assign(rec, patch, { updated_at: new Date().toISOString() });
    return rec;
  }
  const { data, error } = await db.from("seo_keywords").update(patch).eq("id", id).select("*").single();
  if (error) fail(error, "Sửa keyword");
  return data as KeywordRecord;
}

/* ------------------------------- Clusters ------------------------------- */

export const listClusters = () => readAll("seo_clusters", "name", true);

export async function saveCluster(input: ClusterInput, actor: string, id?: string): Promise<ClusterRecord> {
  const db = getSupabaseClient();
  const now = new Date().toISOString();
  if (!db) {
    const t = mem().seo_clusters;
    if (t.some((c) => c.slug === input.slug && c.id !== id)) throw new DuplicateError("Lưu cluster");
    if (id) {
      const rec = t.find((c) => c.id === id);
      if (!rec) throw new Error("Không tìm thấy cluster.");
      Object.assign(rec, input, { updated_at: now });
      return rec;
    }
    const rec: ClusterRecord = { ...input, id: randomUUID(), pillar_post_id: null, created_at: now, updated_at: now };
    t.push(rec);
    return rec;
  }
  const query = id
    ? db.from("seo_clusters").update({ ...input, updated_by: actor }).eq("id", id)
    : db.from("seo_clusters").insert({ ...input, created_by: actor, updated_by: actor });
  const { data, error } = await query.select("*").single();
  if (error) fail(error, "Lưu cluster");
  return data as ClusterRecord;
}

/** Xoá cluster chỉ gỡ liên kết của keyword (FK on delete set null); không xoá keyword hay bài viết. */
export async function deleteCluster(id: string): Promise<void> {
  const db = getSupabaseClient();
  if (!db) {
    const t = mem();
    t.seo_clusters = t.seo_clusters.filter((c) => c.id !== id);
    t.seo_keywords.forEach((k) => { if (k.cluster_id === id) Object.assign(k, { cluster_id: null, cluster_role: null }); });
    return;
  }
  const { error } = await db.from("seo_clusters").delete().eq("id", id);
  if (error) fail(error, "Xoá cluster");
}

/* -------------------------------- Sources ------------------------------- */

export const listSources = () => readAll("seo_sources", "created_at", false, 500);

export async function upsertSource(row: Omit<SourceRecord, "id" | "created_at" | "updated_at">): Promise<SourceRecord> {
  const db = getSupabaseClient();
  const now = new Date().toISOString();
  if (!db) {
    const t = mem().seo_sources;
    const rec = t.find((s) => s.url_hash === row.url_hash);
    if (rec) {
      Object.assign(rec, row, { updated_at: now });
      return rec;
    }
    const created: SourceRecord = { ...row, id: randomUUID(), created_at: now, updated_at: now };
    t.push(created);
    return created;
  }
  const { data, error } = await db.from("seo_sources").upsert(row, { onConflict: "url_hash" }).select("*").single();
  if (error) fail(error, "Lưu nguồn");
  return data as SourceRecord;
}

/* --------------------------------- Jobs --------------------------------- */

/**
 * Mở tác vụ cho một keyword. Database chặn hai tác vụ "running" cùng lúc (partial unique index),
 * và chặn gửi lại cùng idempotency key.
 */
export async function startJob(keywordId: string, idempotencyKey: string, actor: string): Promise<{ ok: true; job: JobRecord } | { ok: false; code: "running" | "duplicate_submit" }> {
  const db = getSupabaseClient();
  if (!db) {
    const t = mem().seo_jobs;
    if (t.some((j) => j.idempotency_key === idempotencyKey)) return { ok: false, code: "duplicate_submit" };
    if (t.some((j) => j.kind === "brief" && j.keyword_id === keywordId && j.status === "running")) return { ok: false, code: "running" };
    const job: JobRecord = { id: randomUUID(), kind: "brief", keyword_id: keywordId, status: "running", idempotency_key: idempotencyKey, request_id: null, error_code: null, error_detail: null, created_by: actor, started_at: new Date().toISOString(), finished_at: null };
    t.push(job);
    return { ok: true, job };
  }
  await db.rpc("seo_expire_stale_jobs", {});
  const { data, error } = await db.from("seo_jobs").insert({ kind: "brief", keyword_id: keywordId, idempotency_key: idempotencyKey, created_by: actor }).select("*").single();
  if (error) {
    if (error.code === "23505") return { ok: false, code: /idempotency/.test(error.message ?? "") ? "duplicate_submit" : "running" };
    fail(error, "Mở tác vụ");
  }
  return { ok: true, job: data as JobRecord };
}

export async function finishJob(id: string, patch: Pick<JobRecord, "status"> & Partial<Pick<JobRecord, "error_code" | "error_detail" | "request_id">>): Promise<void> {
  const db = getSupabaseClient();
  const finished_at = new Date().toISOString();
  if (!db) {
    const job = mem().seo_jobs.find((j) => j.id === id);
    if (job) Object.assign(job, patch, { finished_at });
    return;
  }
  const { error } = await db.from("seo_jobs").update({ ...patch, finished_at }).eq("id", id);
  if (error) console.error("[seo-agent] finish job failed", error.message);
}

export const listJobs = () => readAll("seo_jobs", "started_at", false, 200);

/* -------------------------------- Briefs -------------------------------- */

export const listBriefs = () => readAll("seo_briefs", "created_at", false, 500);

export async function getBrief(id: string): Promise<BriefRecord | null> {
  const db = getSupabaseClient();
  if (!db) return mem().seo_briefs.find((b) => b.id === id) ?? null;
  const { data, error } = await db.from("seo_briefs").select("*").eq("id", id).maybeSingle();
  if (error) fail(error, "Đọc brief");
  return (data as BriefRecord | null) ?? null;
}

export interface NewBrief {
  keyword_id: string;
  topic_id: string | null;
  status: BriefRecord["status"];
  payload: Record<string, unknown>;
  context: Record<string, unknown>;
  validation: Record<string, unknown>;
  evidence_hash: string;
  kb_version: string;
  prompt_version: string;
  prompt_hash: string;
  model: string;
  request_id: string | null;
  job_id: string | null;
  created_by: string;
}

/** Lưu brief với số revision tiếp theo (khoá theo keyword ở database). */
export async function addBrief(brief: NewBrief): Promise<{ id: string; revision: number }> {
  const db = getSupabaseClient();
  if (!db) {
    const t = mem().seo_briefs;
    const revision = Math.max(0, ...t.filter((b) => b.keyword_id === brief.keyword_id).map((b) => b.revision)) + 1;
    const now = new Date().toISOString();
    const rec: BriefRecord = { ...brief, id: randomUUID(), revision, review_state: "draft", submitted_by: null, submitted_at: null, reviewed_by: null, reviewed_at: null, review_note: null, approved_evidence_hash: null, created_at: now, updated_at: now };
    t.push(rec);
    return { id: rec.id, revision };
  }
  const { data, error } = await db.rpc("seo_add_brief", {
    p_keyword_id: brief.keyword_id, p_topic_id: brief.topic_id, p_status: brief.status, p_payload: brief.payload,
    p_context: brief.context, p_validation: brief.validation, p_evidence_hash: brief.evidence_hash, p_kb_version: brief.kb_version,
    p_prompt_version: brief.prompt_version, p_prompt_hash: brief.prompt_hash, p_model: brief.model, p_request_id: brief.request_id,
    p_job_id: brief.job_id, p_created_by: brief.created_by,
  });
  if (error) fail(error, "Lưu brief");
  const row = (Array.isArray(data) ? data[0] : data) as { id: string; revision: number };
  return row;
}

/** Chỉ cập nhật trường duyệt. Nội dung brief bất biến (trigger seo_briefs_immutable). */
export async function updateBriefReview(id: string, expectedState: BriefRecord["review_state"], patch: Partial<Pick<BriefRecord, "review_state" | "submitted_by" | "submitted_at" | "reviewed_by" | "reviewed_at" | "review_note" | "approved_evidence_hash">>): Promise<boolean> {
  const db = getSupabaseClient();
  if (!db) {
    const rec = mem().seo_briefs.find((b) => b.id === id && b.review_state === expectedState);
    if (!rec) return false;
    Object.assign(rec, patch, { updated_at: new Date().toISOString() });
    return true;
  }
  // Điều kiện theo trạng thái cũ: hai người bấm cùng lúc thì chỉ một lần có hiệu lực.
  const { data, error } = await db.from("seo_briefs").update(patch).eq("id", id).eq("review_state", expectedState).select("id");
  if (error) fail(error, "Cập nhật duyệt brief");
  return (data ?? []).length === 1;
}

/* ------------------------- Giữ chỗ ngân sách treo ------------------------ */

export async function markStaleReservations(): Promise<number> {
  const db = getSupabaseClient();
  if (!db) return 0;
  const { data, error } = await db.rpc("ai_usage_mark_stale", {});
  if (error) fail(error, "Đánh dấu giữ chỗ treo");
  return Number(data ?? 0);
}

export async function reconcileReservation(requestId: string, costUsd: number, actor: string, note: string): Promise<boolean> {
  const db = getSupabaseClient();
  if (!db) return false;
  const { data, error } = await db.rpc("ai_usage_reconcile", { p_request_id: requestId, p_cost_usd: costUsd, p_actor: actor, p_note: note });
  if (error) fail(error, "Đối soát");
  return data === true;
}
