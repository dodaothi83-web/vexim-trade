"use server";

import { revalidatePath } from "next/cache";

import { createOpenAiClient } from "@/lib/ai/openai-client";
import { getSession, guard } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { reviewTransitionError, type BriefStatus } from "@/lib/seo-agent/brief";
import { estimateBriefCost, generateBrief, type GenerateResult } from "@/lib/seo-agent/brief-engine";
import { validateClusterInput } from "@/lib/seo-agent/clusters";
import { loadBriefContext, refreshSource, resolveKeywordCategory } from "@/lib/seo-agent/evidence";
import { normalizeQuery, previewKeywordCsv, rowsToInsert, SEO_PROJECT, validateKeywordInput, type CsvPreview } from "@/lib/seo-agent/keywords";
import {
  addBrief, deleteCluster, DuplicateError, finishJob, getBrief, getKeyword, insertKeywords, listBriefs, listKeywords, markStaleReservations,
  MissingMigrationError, reconcileReservation, saveCluster, startJob, updateBriefReview, updateKeyword,
} from "@/lib/seo-agent/phase3-store";
import { listAiUsage, readSeoSettings, seoGovernor, summarizeBudget } from "@/lib/seo-agent/store";
import { monthStartIso } from "@/lib/seo-agent/settings-schema";
import { activeKb, industryForCategory, industryForTopicId, KB_INDUSTRIES, selectKbContext } from "@/lib/seo-kb";
import type { KeywordRecord } from "@/lib/seo-agent/keywords";

/**
 * Server actions cho Keyword, Cluster, Nguồn nghiên cứu và Brief.
 * Mọi action: kiểm quyền seo.manage ở máy chủ, trả {ok, message} (không ném lỗi ra client), ghi audit_log.
 * Không action nào tạo, sửa hay xuất bản bài viết.
 */

export type IntelResult<T = undefined> = { ok: true; message: string; data?: T } | { ok: false; message: string; data?: T };

async function actor() {
  const gate = await guard("seo.manage");
  if (gate) return { gate } as const;
  const session = await getSession();
  if (!session) return { gate: { ok: false as const, message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." } } as const;
  return { session } as const;
}

async function audit(session: { uid: string; email: string }, entity: string, entityId: string, action: string, before: unknown, after: unknown) {
  try {
    await getStore().addAuditLog({ actor_id: session.uid, actor_email: session.email, entity, entity_id: entityId, action, before: before as never, after: after as never });
  } catch (error) {
    console.error("[seo-agent] audit log failed", (error as Error)?.message);
  }
}

function failure(error: unknown): { ok: false; message: string } {
  if (error instanceof MissingMigrationError || error instanceof DuplicateError) return { ok: false, message: error.message };
  console.error("[seo-agent] action failed", (error as Error)?.message);
  return { ok: false, message: "Không thực hiện được. Thử lại sau." };
}

const refresh = (...paths: string[]) => paths.forEach((p) => revalidatePath(p));

function formRecord(fd: FormData): Record<string, unknown> {
  const raw: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") raw[k] = v;
  return raw;
}

/* --------------------------------- Keyword -------------------------------- */

export async function addKeywordAction(fd: FormData): Promise<IntelResult> {
  const a = await actor();
  if ("gate" in a) return a.gate!;
  const checked = validateKeywordInput({ ...formRecord(fd), editorial_status: "candidate" });
  if (!checked.ok) return { ok: false, message: checked.errors.join(" ") };
  try {
    const v = checked.value;
    const { inserted, skipped } = await insertKeywords([{
      project: SEO_PROJECT, topic_id: v.topic_id, query: v.query, query_normalized: normalizeQuery(v.query), format: v.format, intent: v.intent,
      language: v.language, target_country: v.target_country, buyer_question: v.buyer_question, required_evidence: v.required_evidence,
      cta_label: v.cta_label, reference_url: null, category_id: v.category_id, cluster_id: v.cluster_id, cluster_role: v.cluster_role,
      priority: v.priority, editorial_status: "candidate", assigned_url: v.assigned_url, source: "manual", import_batch: null, kb_version: null,
      notes: v.notes, created_by: a.session.uid, updated_by: a.session.uid,
    }]);
    if (!inserted.length) return { ok: false, message: skipped.length ? "Keyword đã có (trùng mã chủ đề hoặc truy vấn)." : "Không thêm được." };
    await audit(a.session, "seo_keyword", inserted[0].id, "seo.keyword_created", null, { query: v.query, topic_id: v.topic_id });
    refresh("/crm/seo/keywords");
    return { ok: true, message: "Đã thêm keyword (trạng thái Ứng viên)." };
  } catch (error) {
    return failure(error);
  }
}

export async function updateKeywordAction(id: string, fd: FormData): Promise<IntelResult> {
  const a = await actor();
  if ("gate" in a) return a.gate!;
  const current = await getKeyword(id).catch(() => null);
  if (!current) return { ok: false, message: "Không tìm thấy keyword." };
  const checked = validateKeywordInput(formRecord(fd));
  if (!checked.ok) return { ok: false, message: checked.errors.join(" ") };
  try {
    const patch = { ...checked.value, query_normalized: normalizeQuery(checked.value.query), updated_by: a.session.uid };
    const updated = await updateKeyword(id, patch);
    const changed = Object.fromEntries(Object.entries(checked.value).filter(([k, v]) => (current as unknown as Record<string, unknown>)[k] !== v));
    await audit(a.session, "seo_keyword", id, current.editorial_status !== updated.editorial_status ? `seo.keyword_${updated.editorial_status}` : "seo.keyword_updated",
      Object.fromEntries(Object.keys(changed).map((k) => [k, (current as unknown as Record<string, unknown>)[k]])), changed);
    refresh("/crm/seo/keywords", "/crm/seo/clusters");
    return { ok: true, message: "Đã lưu keyword." };
  } catch (error) {
    return failure(error);
  }
}

async function csvContext() {
  const [categories, existing] = await Promise.all([getStore().listCategories({ publishedOnly: true }), listKeywords()]);
  if (existing.migrationMissing) throw new MissingMigrationError();
  return {
    categories: categories.map((c) => ({ id: c.id, slug: c.slug })),
    existing: existing.rows.map((k) => ({ id: k.id, topic_id: k.project === SEO_PROJECT ? k.topic_id : null, query_normalized: k.query_normalized, language: k.language, target_country: k.target_country })),
  };
}

function csvSource(input: string): { csv: string; source: "csv" | "kb"; kbVersion: string | null } {
  if (input === "kb:03-Topics.csv") {
    const kb = activeKb();
    const header = "id,query,format,buyer_question,required_evidence,cta,reference,status";
    const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const lines = kb.topics.map((t) => [t.id, t.query, t.format, t.buyer_question, t.required_evidence, t.cta, t.reference, t.status].map(esc).join(","));
    return { csv: [header, ...lines].join("\n"), source: "kb", kbVersion: kb.version };
  }
  return { csv: input, source: "csv", kbVersion: null };
}

/** Xem trước CSV. Không ghi gì vào database. */
export async function previewCsvAction(input: string): Promise<IntelResult<CsvPreview>> {
  const a = await actor();
  if ("gate" in a) return a.gate!;
  if (typeof input !== "string" || input.length > 500_000) return { ok: false, message: "File quá lớn (tối đa 500 KB)." };
  try {
    const { csv } = csvSource(input);
    const preview = previewKeywordCsv(csv, await csvContext());
    if (preview.headerErrors.length) return { ok: false, message: preview.headerErrors.join(" "), data: preview };
    return { ok: true, message: `${preview.counts.total} dòng, ${preview.counts.selectable} dòng có thể nhập.`, data: preview };
  } catch (error) {
    return failure(error);
  }
}

/** Nhập các dòng đã chọn. Máy chủ xem trước lại từ đầu, nên dòng lỗi/trùng không lọt vào dù client gửi gì. */
export async function importCsvAction(input: string, selectedKeys: string[]): Promise<IntelResult<{ inserted: number; skipped: number }>> {
  const a = await actor();
  if ("gate" in a) return a.gate!;
  if (!Array.isArray(selectedKeys) || selectedKeys.length === 0) return { ok: false, message: "Chưa chọn dòng nào." };
  if (typeof input !== "string" || input.length > 500_000) return { ok: false, message: "File quá lớn." };
  try {
    const { csv, source, kbVersion } = csvSource(input);
    const preview = previewKeywordCsv(csv, await csvContext());
    const batch = `${source}-${new Date().toISOString().slice(0, 19)}`;
    const rows = rowsToInsert(preview, selectedKeys.map(String), { source, batch, kbVersion, actor: a.session.uid });
    if (!rows.length) return { ok: false, message: "Không có dòng hợp lệ trong lựa chọn (dòng lỗi hoặc trùng bị bỏ qua)." };
    const { inserted, skipped } = await insertKeywords(rows);
    await audit(a.session, "seo_keyword", batch, "seo.keywords_imported", null, { source, kb_version: kbVersion, inserted: inserted.length, skipped: skipped.length, topic_ids: inserted.map((k) => k.topic_id).filter(Boolean) });
    refresh("/crm/seo/keywords", "/crm/seo");
    return { ok: true, message: `Đã nhập ${inserted.length} keyword (Ứng viên). Bỏ qua ${skipped.length} dòng trùng.`, data: { inserted: inserted.length, skipped: skipped.length } };
  } catch (error) {
    return failure(error);
  }
}

/* --------------------------------- Cluster -------------------------------- */

export async function saveClusterAction(fd: FormData): Promise<IntelResult> {
  const a = await actor();
  if ("gate" in a) return a.gate!;
  const rawId = String(fd.get("_id") ?? "");
  const id = /^[0-9a-f-]{36}$/i.test(rawId) ? rawId : undefined;
  const checked = validateClusterInput(formRecord(fd));
  if (!checked.ok) return { ok: false, message: checked.errors.join(" ") };
  try {
    const saved = await saveCluster(checked.value, a.session.uid, id || undefined);
    // Tạo từ gợi ý KB: gán luôn các keyword cùng ngành (mã chủ đề bắt đầu bằng chữ đó) chưa thuộc cluster nào.
    const prefix = String(fd.get("assign_topic_prefix") ?? "");
    let assigned = 0;
    if (!id && /^[A-Z]$/.test(prefix)) {
      const all = await listKeywords();
      for (const k of all.rows.filter((k) => !k.cluster_id && k.topic_id?.startsWith(prefix))) {
        await updateKeyword(k.id, { cluster_id: saved.id, cluster_role: "supporting", updated_by: a.session.uid });
        assigned += 1;
      }
    }
    await audit(a.session, "seo_cluster", saved.id, id ? "seo.cluster_updated" : "seo.cluster_created", null, { ...checked.value, assigned_keywords: assigned });
    refresh("/crm/seo/clusters", "/crm/seo/keywords");
    return { ok: true, message: assigned ? `Đã tạo cluster và gán ${assigned} keyword.` : "Đã lưu cluster." };
  } catch (error) {
    return failure(error);
  }
}

export async function deleteClusterAction(id: string): Promise<IntelResult> {
  const a = await actor();
  if ("gate" in a) return a.gate!;
  try {
    await deleteCluster(id);
    await audit(a.session, "seo_cluster", id, "seo.cluster_deleted", { id }, null);
    refresh("/crm/seo/clusters", "/crm/seo/keywords");
    return { ok: true, message: "Đã xoá cluster. Keyword vẫn giữ nguyên, chỉ bỏ gán cluster." };
  } catch (error) {
    return failure(error);
  }
}

/* --------------------------------- Nguồn ---------------------------------- */

export async function addSourceAction(fd: FormData): Promise<IntelResult> {
  const a = await actor();
  if ("gate" in a) return a.gate!;
  const url = String(fd.get("url") ?? "").trim();
  const title = String(fd.get("title") ?? "").trim() || null;
  try {
    const result = await refreshSource(url, title);
    if (!result.source) return { ok: false, message: result.error ?? "URL không hợp lệ." };
    await audit(a.session, "seo_source", result.source.id, "seo.source_checked", null, { domain: result.source.domain, state: result.source.state });
    refresh("/crm/seo/sources");
    return result.page ? { ok: true, message: "Đã tải và kiểm tra nguồn." } : { ok: false, message: result.error ?? "Không tải được nguồn." };
  } catch (error) {
    return failure(error);
  }
}

/* ---------------------------------- Brief --------------------------------- */

function kbFor(keyword: KeywordRecord, categorySlug: string | null) {
  const kb = activeKb();
  const industry = industryForCategory(categorySlug, KB_INDUSTRIES) ?? industryForTopicId(keyword.topic_id, KB_INDUSTRIES);
  return selectKbContext(kb, { task: "brief", industry });
}

/** Ước tính chi phí tối đa trước khi bấm tạo brief (không gọi AI). */
export async function estimateBriefAction(keywordId: string): Promise<IntelResult<{ maxUsd: number | null; remainingUsd: number; model: string; sources: number; isolated: number; duplicate: unknown }>> {
  const a = await actor();
  if ("gate" in a) return a.gate!;
  try {
    const keyword = await getKeyword(keywordId);
    if (!keyword) return { ok: false, message: "Không tìm thấy keyword." };
    const state = await readSeoSettings();
    if (state.migrationMissing) return { ok: false, message: "Chưa chạy migration AI SEO." };
    const category = await resolveKeywordCategory(keyword);
    const { context } = await loadBriefContext(keyword, { fetchExternal: false });
    const model = state.settings.research_model;
    const est = estimateBriefCost(model, context, kbFor(keyword, category?.slug ?? null));
    const usage = await listAiUsage(monthStartIso(state.settings.timezone), 1000);
    const budget = summarizeBudget(state.settings, usage.rows);
    return { ok: true, message: "Đã ước tính.", data: { maxUsd: est.maxUsd, remainingUsd: budget.remainingUsd, model, sources: context.sources.length, isolated: context.isolatedSources.length, duplicate: context.duplicate } };
  } catch (error) {
    return failure(error);
  }
}

/** Tạo brief: một lần bấm thủ công, có ước tính chi phí và kiểm ngân sách. Không tạo bài viết. */
export async function generateBriefAction(keywordId: string, idempotencyKey: string): Promise<IntelResult<GenerateResult>> {
  const a = await actor();
  if ("gate" in a) return a.gate!;
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(String(idempotencyKey ?? ""))) return { ok: false, message: "Thiếu mã chống gửi lặp." };
  const state = await readSeoSettings();
  if (state.migrationMissing) return { ok: false, message: "Chưa chạy migration AI SEO." };
  const client = createOpenAiClient(seoGovernor());
  try {
    let categorySlug: string | null = null;
    const result = await generateBrief({ keywordId, idempotencyKey, actor: a.session.uid }, {
      getKeyword,
      startJob,
      finishJob,
      loadContext: async (keyword) => {
        categorySlug = (await resolveKeywordCategory(keyword))?.slug ?? null;
        return loadBriefContext(keyword, { fetchExternal: true });
      },
      kbContext: (keyword) => kbFor(keyword, categorySlug),
      model: state.settings.research_model,
      call: client.call,
      addBrief,
    });
    await audit(a.session, "seo_keyword", keywordId, result.ok ? "seo.brief_generated" : "seo.brief_failed", null,
      result.ok ? { brief_id: result.briefId, revision: result.revision, status: result.status, review_outcome: result.reviewOutcome, cost_usd: result.costUsd } : { code: result.code });
    refresh("/crm/seo/briefs", "/crm/seo/keywords", "/crm/seo/usage", "/crm/seo");
    return result.ok
      ? { ok: true, message: `Đã tạo brief revision ${result.revision} (${result.status}). Kết quả kiểm duyệt: ${result.reviewOutcome}.`, data: result }
      : { ok: false, message: result.message, data: result };
  } catch (error) {
    return failure(error);
  }
}

export async function submitBriefAction(id: string): Promise<IntelResult> {
  return reviewBrief(id, "submitted", null);
}

export async function reviewBriefAction(id: string, decision: "approved" | "rejected", note: string): Promise<IntelResult> {
  if (decision !== "approved" && decision !== "rejected") return { ok: false, message: "Quyết định không hợp lệ." };
  return reviewBrief(id, decision, note);
}

async function reviewBrief(id: string, to: "submitted" | "approved" | "rejected", note: string | null): Promise<IntelResult> {
  const a = await actor();
  if ("gate" in a) return a.gate!;
  try {
    const brief = await getBrief(id);
    if (!brief) return { ok: false, message: "Không tìm thấy brief." };
    const all = await listBriefs();
    const latest = Math.max(...all.rows.filter((b) => b.keyword_id === brief.keyword_id).map((b) => b.revision));
    let currentHash: string | null = brief.evidence_hash;
    if (to === "approved") {
      const keyword = await getKeyword(brief.keyword_id);
      currentHash = keyword ? (await loadBriefContext(keyword, { fetchExternal: true })).evidenceHash : null;
    }
    const error = reviewTransitionError({ from: brief.review_state, to, status: brief.status as BriefStatus, storedEvidenceHash: brief.evidence_hash, currentEvidenceHash: currentHash, isLatestRevision: brief.revision === latest });
    if (error) return { ok: false, message: error };
    const now = new Date().toISOString();
    const trimmed = (note ?? "").trim().slice(0, 2000) || null;
    if (to === "rejected" && !trimmed) return { ok: false, message: "Ghi lý do từ chối." };
    const patch = to === "submitted"
      ? { review_state: to, submitted_by: a.session.uid, submitted_at: now }
      : { review_state: to, reviewed_by: a.session.uid, reviewed_at: now, review_note: trimmed, approved_evidence_hash: to === "approved" ? currentHash : null };
    const changed = await updateBriefReview(id, brief.review_state, patch);
    if (!changed) return { ok: false, message: "Brief vừa được người khác cập nhật. Tải lại trang." };
    if (to === "approved") await updateKeyword(brief.keyword_id, { editorial_status: "briefed", updated_by: a.session.uid }).catch(() => undefined);
    await audit(a.session, "seo_brief", id, `seo.brief_${to}`, { review_state: brief.review_state }, { review_state: to, revision: brief.revision, note: trimmed });
    refresh("/crm/seo/briefs", `/crm/seo/briefs/${id}`, "/crm/seo/keywords");
    return { ok: true, message: to === "submitted" ? "Đã gửi duyệt." : to === "approved" ? "Đã duyệt brief. Chưa có bài viết nào được tạo." : "Đã từ chối brief." };
  } catch (error) {
    return failure(error);
  }
}

/* --------------------------- Giữ chỗ ngân sách treo ------------------------ */

export async function markStaleAction(): Promise<IntelResult> {
  const a = await actor();
  if ("gate" in a) return a.gate!;
  try {
    const n = await markStaleReservations();
    await audit(a.session, "ai_usage_log", "stale", "seo.usage_marked_stale", null, { rows: n });
    refresh("/crm/seo/usage", "/crm/seo");
    return { ok: true, message: n ? `Đã đánh dấu ${n} giữ chỗ treo (vẫn tính đủ mức trần vào ngân sách).` : "Không có giữ chỗ treo quá 30 phút." };
  } catch (error) {
    return failure(error);
  }
}

export async function reconcileAction(requestId: string, fd: FormData): Promise<IntelResult> {
  const a = await actor();
  if ("gate" in a) return a.gate!;
  const cost = Number(String(fd.get("cost_usd") ?? "").replace(",", "."));
  const note = String(fd.get("note") ?? "").trim();
  if (!Number.isFinite(cost) || cost < 0 || cost > 100) return { ok: false, message: "Chi phí thật phải từ 0 đến 100 USD." };
  if (note.length < 5) return { ok: false, message: "Ghi rõ đã đối chiếu ở đâu (ví dụ trang Usage của OpenAI, ngày, mã request)." };
  try {
    const ok = await reconcileReservation(requestId, cost, a.session.uid, note);
    if (!ok) return { ok: false, message: "Chỉ đối soát được dòng giữ chỗ treo chưa có số thật." };
    await audit(a.session, "ai_usage_log", requestId, "seo.usage_reconciled", null, { cost_usd: cost, note });
    refresh("/crm/seo/usage", "/crm/seo");
    return { ok: true, message: "Đã đối soát." };
  } catch (error) {
    return failure(error);
  }
}
