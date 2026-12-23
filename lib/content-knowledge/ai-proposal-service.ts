import "server-only";

import { createHash } from "node:crypto";

import { runStudioAi, configuredModel, type StudioAiDeps } from "@/lib/ai/studio-openai";
import { DEFAULT_MONTHLY_BUDGET_USD } from "@/lib/content-studio/constants";
import { estimateUsd } from "@/lib/content-studio/pricing";
import { decideBudget, monthStartIso } from "@/lib/content-studio/budget";
import { isMissingSchemaError } from "@/lib/content-studio/settings-core";
import { studioModelSpec } from "@/lib/content-studio/models";
import { isCategoryPublicForAi, catalogFieldsForAi, toPublicProductRefs } from "@/lib/content-knowledge/adapter";
import { ancestorsOf } from "@/lib/content-knowledge/admin-view";
import { checkEditedText, REJECT_MESSAGE, type RejectReason, AI_PROPOSAL_SECTIONS, PROPOSAL_INSTRUCTIONS, PROPOSAL_MAX_OUTPUT_TOKENS, PROPOSAL_SCHEMA, PROPOSAL_SCHEMA_NAME, ProposalFormatError, applyProposalItems, buildProposalInput, sectionsForScope, validateProposalOutput, type AiProposalSection, type ProposalItem, type PublicSourceView } from "@/lib/content-knowledge/ai-proposal";
import { missingSectionsFor, projectPayloadForAi } from "@/lib/content-knowledge/ai-sections";
import { canManageKnowledge, createKnowledgeDraft, type KnowledgeActor } from "@/lib/content-knowledge/workflow";
import { EMPTY_PAYLOAD, validatePayload, type CategoryKnowledgePayload } from "@/lib/content-knowledge/schema";
import type { DataStore, CategoryKnowledgeAiJobRow, CategoryKnowledgeVersionRow } from "@/lib/db/types";
import type { Category, KnowledgeAiScope } from "@/lib/types";

/**
 * Đề xuất tri thức bằng AI (thủ công). Thứ tự kiểm tra:
 *   quyền → phạm vi → danh mục → cấu hình/migration → dừng khẩn cấp → giá → ngân sách → idempotency → gọi AI.
 * Mọi lỗi trước khi gọi AI đều trả về mà KHÔNG tạo job và KHÔNG gọi AI.
 */

export type ProposalCode =
  | "forbidden" | "invalid" | "no_category" | "archived" | "no_target" | "schema" | "emergency_stop"
  | "budget_exhausted" | "price_unknown" | "not_configured" | "active_exists" | "ai_failed" | "invalid_response"
  | "not_found" | "stale" | "open_draft" | "nothing_to_apply" | "not_succeeded" | "draft_failed";

export interface ProposalFailure { ok: false; code: ProposalCode; message: string }

export const PROPOSAL_MESSAGE: Record<ProposalCode, string> = {
  forbidden: "Bạn không có quyền đề xuất kiến thức.",
  invalid: "Phạm vi đề xuất chưa hợp lệ. Chọn lại và thử lại.",
  no_category: "Không tìm thấy ngành hàng. Tải lại trang.",
  archived: "Ngành hàng đã lưu trữ nên không đề xuất được.",
  no_target: "Không còn nhóm nào cần đề xuất trong phạm vi này.",
  schema: "Chưa cập nhật cơ sở dữ liệu nên chưa đề xuất được. Báo người phụ trách kỹ thuật.",
  emergency_stop: "Content Studio đang dừng khẩn cấp nên chưa gọi AI. Vào Cài đặt nội dung để mở lại.",
  budget_exhausted: "Ngân sách AI tháng này không đủ cho lần đề xuất này. Tăng ngân sách trong Cài đặt nội dung.",
  price_unknown: "Chưa có bảng giá cho mô hình AI nên chưa kiểm soát được chi phí. Báo người phụ trách kỹ thuật.",
  not_configured: "Chưa kết nối dịch vụ AI. Báo người phụ trách kỹ thuật kiểm tra cấu hình.",
  active_exists: "Ngành này đang có một lần đề xuất chạy. Chờ hoàn tất rồi xem kết quả.",
  ai_failed: "AI chưa trả kết quả. Vui lòng thử lại sau vài phút.",
  invalid_response: "Kết quả AI chưa đúng định dạng nên không được lưu. Vui lòng thử lại.",
  not_found: "Không tìm thấy lần đề xuất này.",
  stale: "Dữ liệu ngành đã thay đổi sau khi AI chạy. Hãy đề xuất lại để có kết quả mới.",
  open_draft: "Ngành này đang có bản nháp hoặc bản chờ duyệt. Mở bản đó để hoàn tất trước khi áp dụng đề xuất.",
  nothing_to_apply: "Không có mục nào để áp dụng. Mục trùng, đã áp dụng hoặc không hợp lệ không được đưa vào bản nháp.",
  not_succeeded: "Lần đề xuất này chưa hoàn tất nên chưa áp dụng được.",
  draft_failed: "Chưa tạo được bản nháp. Vui lòng thử lại.",
};

export interface ProposalDeps {
  store: DataStore;
  now?: () => Date;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  apiKey?: string | null;
  /** Ghi nhật ký tác vụ (không chứa nội dung). */
  audit?: (entry: { action: string; entityId: string; actor: string; after: Record<string, unknown> }) => Promise<void>;
}

const RE_REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

function sha(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

function fail(code: ProposalCode, message?: string): ProposalFailure {
  return { ok: false, code, message: message ?? PROPOSAL_MESSAGE[code] };
}

export function categoryName(c: Pick<Category, "name_i18n" | "slug">): string {
  const n = (c as { name_i18n?: Record<string, string> }).name_i18n;
  return n?.vi || n?.en || c.slug;
}

/** Chuỗi tổ tiên (gần nhất trước), có chặn vòng lặp. */
function ancestorChain(categoryId: string, categories: readonly Category[]): Category[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const out: Category[] = [];
  const seen = new Set<string>([categoryId]);
  let cur = byId.get(categoryId)?.parent_id ?? null;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const c = byId.get(cur);
    if (!c) break;
    out.push(c);
    cur = c.parent_id;
  }
  return out;
}

/** Trường có nội dung công khai (đã chiếu). Dùng để quyết định con có ghi đè cha hay không. */
function hasContent(v: unknown): boolean {
  if (typeof v === "string") return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  return false;
}

/**
 * Ngữ cảnh AI: lớp công khai của chính danh mục, đè lên lớp tổ tiên ở các trường có nội dung.
 * Chỉ dùng để đọc (không ghi). Đầu vào AI chỉ gồm phần đã qua allowlist.
 */
export function layeredContext(versions: readonly CategoryKnowledgeVersionRow[], categoryId: string, categories: readonly Category[]): {
  projected: CategoryKnowledgePayload; layers: number;
} {
  const chain = [categoryId, ...ancestorChain(categoryId, categories).map((c) => c.id)];
  const layers = chain
    .map((id) => versions.find((v) => v.category_id === id && v.state === "APPROVED"))
    .filter((v): v is CategoryKnowledgeVersionRow => Boolean(v))
    .map((v) => projectPayloadForAi(v.payload as CategoryKnowledgePayload));
  const merged = structuredClone(EMPTY_PAYLOAD);
  // Từ tổ tiên xa đến gần: lớp gần hơn đè lên ở trường có nội dung.
  for (const layer of [...layers].reverse()) {
    for (const key of Object.keys(merged) as (keyof CategoryKnowledgePayload)[]) {
      if (key === "section_usage" || key === "exclude_inherited") continue;
      const value = layer[key];
      if (hasContent(value)) (merged as unknown as Record<string, unknown>)[key] = structuredClone(value);
    }
  }
  return { projected: merged, layers: layers.length };
}

/** Vết trạng thái dữ liệu đầu vào: nếu bất kỳ lớp nào đổi giữa lúc AI chạy, kết quả phải được đề xuất lại. */
export function baseFingerprint(versions: readonly CategoryKnowledgeVersionRow[], categoryId: string, categories: readonly Category[] = []): {
  fingerprint: string; activeId: string | null; activeHash: string | null; approved: CategoryKnowledgePayload;
  context: CategoryKnowledgePayload; contextLayers: number;
} {
  const mine = versions.filter((v) => v.category_id === categoryId);
  const active = mine.find((v) => v.state === "APPROVED") ?? null;
  const open = mine.filter((v) => v.state === "DRAFT" || v.state === "PENDING_REVIEW");
  const openPart = open.map((v) => `${v.id}:${v.revision}`).sort().join(",");
  const chain = [categoryId, ...ancestorChain(categoryId, categories).map((c) => c.id)];
  const layerPart = chain.map((id) => {
    const v = versions.find((x) => x.category_id === id && x.state === "APPROVED");
    return v ? `${v.id}:${v.revision}:${v.content_hash}` : "-";
  }).join(",");
  const layered = layeredContext(versions, categoryId, categories);
  return {
    fingerprint: sha(`${layerPart}|${openPart}`),
    activeId: active?.id ?? null,
    activeHash: active?.content_hash ?? null,
    approved: (active?.payload as CategoryKnowledgePayload | undefined) ?? structuredClone(EMPTY_PAYLOAD),
    context: layered.projected,
    contextLayers: layered.layers,
  };
}

async function spentThisMonth(store: DataStore, now: Date): Promise<number> {
  const rows = await store.listAiUsage({ since: monthStartIso(now), limit: 5000 });
  return rows.reduce((sum, r) => {
    if (r.status === "reserved") return sum + (r.reserved_usd ?? 0);
    if (r.status === "ok" || r.status === "error") return sum + (r.cost_usd ?? 0);
    return sum;
  }, 0);
}

interface Prepared {
  category: Category;
  scope: KnowledgeAiScope;
  group: AiProposalSection | null;
  sections: AiProposalSection[];
  input: string;
  sources: PublicSourceView[];
  base: ReturnType<typeof baseFingerprint>;
  estimateUsd: number;
  remainingUsd: number;
  limitUsd: number;
  model: string;
}

/** Chuẩn bị phạm vi, ngữ cảnh và chi phí tối đa. Không gọi AI. Dùng cho hộp xác nhận và cho đường tạo đề xuất. */
export async function prepareProposal(
  deps: ProposalDeps,
  actor: KnowledgeActor | null,
  input: { categoryId: string; scope: string; group?: string | null },
): Promise<{ ok: true; value: Prepared } | ProposalFailure> {
  if (!actor || !canManageKnowledge(actor)) return fail("forbidden");
  const scope = input.scope as KnowledgeAiScope;
  if (scope !== "overall" && scope !== "missing" && scope !== "group") return fail("invalid");
  const group = (input.group ?? null) as AiProposalSection | null;
  if (scope === "group" && !(AI_PROPOSAL_SECTIONS as readonly string[]).includes(group ?? "")) return fail("invalid");

  const store = deps.store;
  const now = deps.now?.() ?? new Date();
  let categories: Category[];
  let versions: CategoryKnowledgeVersionRow[];
  try {
    categories = await store.listCategories();
    versions = await store.listCategoryKnowledgeVersions();
  } catch (error) {
    if (isMissingSchemaError(error)) return fail("schema");
    throw error;
  }
  const category = categories.find((c) => c.id === input.categoryId);
  if (!category) return fail("no_category");
  if (category.status === "archived") return fail("archived");

  const base = baseFingerprint(versions, category.id, categories);
  const projected = base.context;
  const missing = missingSectionsFor(projected);
  const sections = sectionsForScope(scope, group, missing);
  if (sections.length === 0) return fail("no_target");

  const ancestors = ancestorChain(category.id, categories).map((c) => categoryName(c));
  const products = toPublicProductRefs(await store.listProducts(), categories).filter((p) => p.categoryId === category.id).map((p) => p.name);
  const { input: aiInput, sources } = buildProposalInput({
    categoryName: categoryName(category),
    ancestorNames: ancestors,
    sections,
    projected,
    catalogFields: catalogFieldsForAi(categories, category.id),
    catalogProductNames: products,
  });

  // Chi phí tối đa theo đúng cấu hình thật (model, giá, ngân sách). Không gọi AI.
  let settings;
  try {
    settings = await store.getStudioSettings();
  } catch (error) {
    if (isMissingSchemaError(error)) return fail("schema");
    throw error;
  }
  if (settings?.emergency_stopped) return fail("emergency_stop");
  const chosen = configuredModel(settings?.ai_model);
  const apiKey = deps.apiKey === undefined ? process.env.OPENAI_API_KEY?.trim() || null : deps.apiKey;
  if (!apiKey) return fail("not_configured");
  if (!chosen.valid || !studioModelSpec(chosen.id)) return fail("price_unknown");
  const est = estimateUsd(chosen.id, aiInput.length + 2000, PROPOSAL_MAX_OUTPUT_TOKENS);
  if (est === null) return fail("price_unknown");
  const limit = settings?.monthly_budget_usd ?? DEFAULT_MONTHLY_BUDGET_USD;
  const spent = await spentThisMonth(store, now);
  if (!decideBudget(spent, est, limit).allowed) return fail("budget_exhausted");

  return {
    ok: true,
    value: {
      category, scope, group, sections, input: aiInput, sources, base,
      estimateUsd: est, remainingUsd: Math.max(0, limit - spent), limitUsd: limit,
      model: chosen.id,
    },
  };
}

/** Xem trước cho hộp xác nhận: ngành, phạm vi, chi phí tối đa thật, cảnh báo. Không gọi AI. */
export async function previewProposal(deps: ProposalDeps, actor: KnowledgeActor | null, input: { categoryId: string; scope: string; group?: string | null }) {
  const p = await prepareProposal(deps, actor, input);
  if (!p.ok) return p;
  const v = p.value;
  return {
    ok: true as const,
    categoryName: categoryName(v.category),
    scope: v.scope,
    group: v.group,
    sections: v.sections,
    estimateUsd: v.estimateUsd,
    remainingUsd: v.remainingUsd,
    limitUsd: v.limitUsd,
    sourceCount: v.sources.length,
  };
}

export interface ProposalResult {
  scope: KnowledgeAiScope;
  group: AiProposalSection | null;
  sections: AiProposalSection[];
  items: ProposalItem[];
  rejected: { reason: string; count: number }[];
  downgraded: number;
  /** Nhóm không có mục nào được chấp nhận. */
  emptyReason: "none_valid" | null;
}

export interface JobView {
  id: string;
  status: CategoryKnowledgeAiJobRow["status"];
  scope: KnowledgeAiScope;
  group: string | null;
  createdAt: string;
  finishedAt: string | null;
  createdBy: string | null;
  errorMessage: string | null;
  result: ProposalResult | null;
  appliedIds: string[];
  stale: boolean;
}

function jobMessage(code: string | null): string | null {
  if (!code) return null;
  const map: Record<string, ProposalCode> = {
    emergency_stop: "emergency_stop", budget_exhausted: "budget_exhausted", timeout: "ai_failed", upstream: "ai_failed",
    rejected: "ai_failed", invalid_response: "invalid_response", database: "ai_failed", not_configured: "not_configured", price_unknown: "price_unknown",
  };
  return PROPOSAL_MESSAGE[map[code] ?? "ai_failed"];
}

/**
 * Tạo đề xuất. `requestId` do giao diện tạo khi mở hộp xác nhận: cùng requestId = cùng yêu cầu (retry,
 * bấm đúp, refresh), requestId mới = yêu cầu mới. DB từ chối hai job đang chạy cho cùng ngành.
 */
export async function requestProposal(
  deps: ProposalDeps,
  actor: KnowledgeActor | null,
  input: { categoryId: string; scope: string; group?: string | null; requestId: string },
): Promise<{ ok: true; job: JobView; reused: boolean } | ProposalFailure> {
  if (!RE_REQUEST_ID.test(input.requestId ?? "")) return fail("invalid");
  const prepared = await prepareProposal(deps, actor, input);
  if (!prepared.ok) return prepared;
  const p = prepared.value;
  const store = deps.store;
  const scopeKey = `${p.scope}:${p.group ?? ""}`;
  const idempotencyKey = sha(`${p.category.id}|${scopeKey}|${input.requestId}`);

  let jobs: CategoryKnowledgeAiJobRow[];
  try {
    jobs = await store.listCategoryKnowledgeAiJobs(p.category.id);
  } catch (error) {
    if (isMissingSchemaError(error)) return fail("schema");
    throw error;
  }
  const same = jobs.find((j) => j.idempotency_key === idempotencyKey);
  if (same) return { ok: true, job: toJobView(same), reused: true };

  const created = await store.createCategoryKnowledgeAiJob({
    category_id: p.category.id,
    scope: p.scope,
    group_key: p.group,
    status: "queued",
    idempotency_key: idempotencyKey,
    input_fingerprint: sha(p.input),
    base_version_id: p.base.activeId,
    base_hash: p.base.fingerprint,
    created_by: actor?.email ?? null,
  }).catch((error) => {
    if (isMissingSchemaError(error)) return { ok: false as const, reason: "schema" as const };
    throw error;
  });
  if (!created.ok) {
    if (created.reason === "schema") return fail("schema");
    if (created.reason === "duplicate_key") {
      const again = (await store.listCategoryKnowledgeAiJobs(p.category.id)).find((j) => j.idempotency_key === idempotencyKey);
      if (again) return { ok: true, job: toJobView(again), reused: true };
    }
    return fail("active_exists");
  }

  const jobId = created.row.id;
  const run = await store.updateCategoryKnowledgeAiJob(jobId, { status: "running", started_at: (deps.now?.() ?? new Date()).toISOString(), attempts: 1 }, "queued");
  if (!run) return fail("ai_failed");

  const aiDeps: StudioAiDeps = { store, fetchImpl: deps.fetchImpl, now: deps.now, sleep: deps.sleep, apiKey: deps.apiKey };
  const ai = await runStudioAi({
    feature: "knowledge",
    instructions: PROPOSAL_INSTRUCTIONS,
    input: p.input,
    schemaName: PROPOSAL_SCHEMA_NAME,
    schema: PROPOSAL_SCHEMA,
    maxOutputTokens: PROPOSAL_MAX_OUTPUT_TOKENS,
    actorName: null,
    postId: null,
  }, aiDeps);

  const finished = deps.now?.() ?? new Date();
  if (!ai.ok) {
    const status = ai.code === "emergency_stop" || ai.code === "budget_exhausted" ? "blocked" : "failed";
    await store.updateCategoryKnowledgeAiJob(jobId, { status, error_code: ai.code, finished_at: finished.toISOString() }, "running");
    return { ok: true, job: toJobView((await store.getCategoryKnowledgeAiJob(jobId)) as CategoryKnowledgeAiJobRow), reused: false };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(ai.text);
  } catch {
    parsed = null;
  }
  let out;
  try {
    const categories = await store.listCategories();
    const versions = await store.listCategoryKnowledgeVersions();
    const foreignNames = foreignNamesFor(p.category.id, categories);
    out = validateProposalOutput(parsed, {
      requested: p.sections,
      validSources: new Map(p.sources.map((s) => [s.id, s])),
      catalogKeys: new Set(catalogFieldsForAi(categories, p.category.id).map((f) => f.key)),
      foreignNames,
      existing: baseFingerprint(versions, p.category.id, categories).approved,
    });
  } catch (error) {
    if (!(error instanceof ProposalFormatError)) console.error("[knowledge-ai] kiểm đầu ra lỗi");
    await store.updateCategoryKnowledgeAiJob(jobId, { status: "failed", error_code: "invalid_response", usage_id: ai.usageId, finished_at: finished.toISOString() }, "running");
    return { ok: true, job: toJobView((await store.getCategoryKnowledgeAiJob(jobId)) as CategoryKnowledgeAiJobRow), reused: false };
  }

  const result: ProposalResult = {
    scope: p.scope, group: p.group, sections: p.sections, items: out.items, rejected: out.rejected, downgraded: out.downgraded,
    emptyReason: out.items.length === 0 ? "none_valid" : null,
  };
  await store.updateCategoryKnowledgeAiJob(jobId, {
    status: "succeeded", result: result as unknown as Record<string, unknown>, usage_id: ai.usageId, model: p.model,
    finished_at: finished.toISOString(),
  }, "running");
  await deps.audit?.({ action: "knowledge_ai_proposal", entityId: p.category.id, actor: actor?.email ?? "", after: { job_id: jobId, scope: p.scope, accepted: out.items.length } });
  return { ok: true, job: toJobView((await store.getCategoryKnowledgeAiJob(jobId)) as CategoryKnowledgeAiJobRow), reused: false };
}

/** Tên ngành khác (không phải tổ tiên hay con cháu): dùng để chặn lẫn ngành. */
function foreignNamesFor(categoryId: string, categories: readonly Category[]): string[] {
  const ancestorIds = new Set(ancestorsOf(categoryId, categories as never).map((c) => c.id));
  const descendantIds = descendantIdsOf(categoryId, categories);
  return categories
    .filter((c) => c.id !== categoryId && !ancestorIds.has(c.id) && !descendantIds.has(c.id))
    .map((c) => categoryName(c));
}

function descendantIdsOf(id: string, categories: readonly Category[]): Set<string> {
  const out = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const c of categories) if (c.parent_id === cur && !out.has(c.id)) { out.add(c.id); queue.push(c.id); }
  }
  return out;
}

export function toJobView(row: CategoryKnowledgeAiJobRow, currentFingerprint?: string): JobView {
  const applied = (row.applied as { ids?: string[] } | null)?.ids ?? [];
  return {
    id: row.id,
    status: row.status,
    scope: row.scope,
    group: row.group_key,
    createdAt: row.created_at,
    finishedAt: row.finished_at,
    createdBy: row.created_by,
    errorMessage: row.status === "failed" || row.status === "blocked" ? jobMessage(row.error_code) : null,
    result: (row.result as unknown as ProposalResult | null) ?? null,
    appliedIds: applied,
    stale: currentFingerprint !== undefined && row.base_hash !== null && row.base_hash !== currentFingerprint,
  };
}

/**
 * Áp dụng các mục đã chọn vào BẢN NHÁP mới (qua workflow). Không bao giờ sửa bản đã duyệt,
 * không duyệt, không xuất bản. Từ chối nếu dữ liệu đã đổi, đang có bản mở hoặc không có mục hợp lệ.
 */
export async function applyProposal(
  deps: ProposalDeps,
  actor: KnowledgeActor | null,
  input: { categoryId: string; jobId: string; itemIds: string[]; edits?: Record<string, { title?: string; text?: string }> },
): Promise<{ ok: true; draftId: string; applied: number; skipped: { id: string; reason: string }[] } | ProposalFailure> {
  if (!actor || !canManageKnowledge(actor)) return fail("forbidden");
  const store = deps.store;
  let job: CategoryKnowledgeAiJobRow | null;
  try {
    job = await store.getCategoryKnowledgeAiJob(input.jobId);
  } catch (error) {
    if (isMissingSchemaError(error)) return fail("schema");
    throw error;
  }
  if (!job || job.category_id !== input.categoryId) return fail("not_found");
  if (job.status !== "succeeded" || !job.result) return fail("not_succeeded");

  const versions = await store.listCategoryKnowledgeVersions();
  const current = baseFingerprint(versions, input.categoryId, await store.listCategories());
  if (current.fingerprint !== job.base_hash) return fail("stale");
  if (versions.some((v) => v.category_id === input.categoryId && (v.state === "DRAFT" || v.state === "PENDING_REVIEW"))) return fail("open_draft");

  const result = job.result as unknown as ProposalResult;
  const alreadyApplied = new Set((job.applied as { ids?: string[] } | null)?.ids ?? []);
  const wanted = new Set(input.itemIds ?? []);
  const selectedRaw: ProposalItem[] = result.items.filter((i) => wanted.has(i.id) && !alreadyApplied.has(i.id));
  if (selectedRaw.length === 0) return fail("nothing_to_apply");

  // Nội dung người dùng sửa được kiểm lại bằng cùng luật với đầu ra AI.
  const foreign = foreignNamesFor(input.categoryId, await store.listCategories());
  const selected: ProposalItem[] = [];
  for (const item of selectedRaw) {
    const edit = input.edits?.[item.id];
    const title = edit?.title ?? item.title;
    const text = edit?.text ?? item.text;
    const bad = checkEditedText(title, text, foreign);
    if (bad) return fail("invalid", `${REJECT_MESSAGE[bad as RejectReason] ?? "Nội dung sửa chưa hợp lệ"}. Sửa lại mục trước khi đưa vào bản nháp.`);
    selected.push({ ...item, title: title.trim(), text: text.trim() });
  }

  const plan = applyProposalItems(current.approved, selected);
  if (plan.applied.length === 0) return { ok: false, code: "nothing_to_apply", message: PROPOSAL_MESSAGE.nothing_to_apply };
  const checked = validatePayload(plan.payload);
  if (!checked.ok) return fail("invalid", checked.errors.join("; "));

  const draft = await createKnowledgeDraft(store, actor, {
    categoryId: input.categoryId,
    payload: checked.value,
    changeReason: `Áp dụng ${plan.applied.length} mục từ đề xuất AI`,
    origin: "ai_proposal",
  });
  if (!draft.ok) return draft.code === "open_exists" ? fail("open_draft") : fail("draft_failed", draft.message);

  const ids = [...alreadyApplied, ...plan.applied];
  await store.updateCategoryKnowledgeAiJob(job.id, {
    applied: { ids, draft_id: draft.value.id, last_skipped: plan.skipped } as unknown as Record<string, unknown>,
  }, "succeeded");
  await deps.audit?.({ action: "knowledge_ai_apply", entityId: input.categoryId, actor: actor.email, after: { job_id: job.id, draft_id: draft.value.id, applied: plan.applied.length } });
  return { ok: true, draftId: draft.value.id, applied: plan.applied.length, skipped: plan.skipped };
}
