/**
 * Điều phối tạo brief (một lần bấm, một keyword). Phụ thuộc được bơm vào để kiểm thử không gọi API trả phí.
 *
 * Trình tự:
 *  1. Keyword phải được người duyệt (approved / hold / briefed). Không tự duyệt keyword.
 *  2. Mở tác vụ: database chặn chạy trùng (một tác vụ running mỗi keyword) và gửi lặp (idempotency key).
 *  3. Dựng gói bằng chứng công khai; có dữ liệu riêng → chặn TRƯỚC khi gọi model (không tốn tiền).
 *  4. Chọn đúng phần KB cho tác vụ brief + ngành; ghi kb_version, prompt_version, prompt_hash.
 *  5. Gọi model qua client chung (governor SEO: ngân sách, nút dừng). Model không có web search.
 *  6. Ráp brief, kiểm tra phía máy chủ. Lỗi nghiêm trọng → không lưu, tác vụ "blocked".
 *  7. Lưu brief (revision mới, bản nháp). Không tạo bài viết, không xuất bản.
 */

import { createHash } from "node:crypto";
import type { AiRequest, AiResult } from "@/lib/ai/openai-client";
import { maxCostUsd, roughTokenCount } from "@/lib/ai/pricing";
import {
  assembleBrief, BRIEF_INSTRUCTIONS, BRIEF_PROMPT_VERSION, buildBriefInput, findPrivateData, MODEL_OUTPUT_JSON_SCHEMA,
  parseModelOutput, type BriefContext, type Issue, type ModelOutput, type ReviewOutcome,
} from "@/lib/seo-agent/brief";
import type { KbContext } from "@/lib/seo-kb/select";
import type { KeywordRecord } from "@/lib/seo-agent/keywords";
import type { JobRecord, NewBrief } from "@/lib/seo-agent/phase3-store";

export const BRIEF_FEATURE = "seo.brief";
export const BRIEF_MAX_OUTPUT_TOKENS = 3000;
export const BRIEF_MAX_RETRIES = 1;
export const BRIEF_ALLOWED_KEYWORD_STATUSES = ["approved", "hold", "briefed"] as const;

export interface BriefEngineDeps {
  getKeyword(id: string): Promise<KeywordRecord | null>;
  startJob(keywordId: string, key: string, actor: string): Promise<{ ok: true; job: JobRecord } | { ok: false; code: "running" | "duplicate_submit" }>;
  finishJob(id: string, patch: { status: JobRecord["status"]; error_code?: string | null; error_detail?: Record<string, unknown> | null; request_id?: string | null }): Promise<void>;
  loadContext(keyword: KeywordRecord): Promise<{ context: BriefContext; evidenceHash: string }>;
  kbContext(keyword: KeywordRecord): KbContext;
  model: string;
  call<T>(request: AiRequest<T>): Promise<AiResult<T>>;
  addBrief(brief: NewBrief): Promise<{ id: string; revision: number }>;
}

export type GenerateResult =
  | { ok: true; briefId: string; revision: number; status: "HOLD" | "UPDATE" | "READY"; reviewOutcome: ReviewOutcome; issues: Issue[]; costUsd: number }
  | { ok: false; code: string; message: string; issues?: Issue[]; costUsd?: number };

export function promptHash(kb: KbContext): string {
  return createHash("sha256").update([BRIEF_PROMPT_VERSION, BRIEF_INSTRUCTIONS, kb.version, kb.contentHash, kb.text, JSON.stringify(MODEL_OUTPUT_JSON_SCHEMA)].join("\n")).digest("hex");
}

/** Chi phí tối đa sẽ giữ chỗ cho một lần tạo brief (gồm các lần thử lại). */
export function estimateBriefCost(model: string, context: BriefContext, kb: KbContext): { inputTokens: number; maxUsd: number | null } {
  const input = buildBriefInput(context, kb.text);
  const inputTokens = roughTokenCount(BRIEF_INSTRUCTIONS + input + JSON.stringify(MODEL_OUTPUT_JSON_SCHEMA));
  const once = maxCostUsd(model, { inputTokens, maxOutputTokens: BRIEF_MAX_OUTPUT_TOKENS, maxWebSearchCalls: 0 });
  return { inputTokens, maxUsd: once === null ? null : Math.round(once * (BRIEF_MAX_RETRIES + 1) * 1_000_000) / 1_000_000 };
}

export async function generateBrief(input: { keywordId: string; idempotencyKey: string; actor: string }, deps: BriefEngineDeps): Promise<GenerateResult> {
  const keyword = await deps.getKeyword(input.keywordId);
  if (!keyword) return { ok: false, code: "not_found", message: "Không tìm thấy keyword." };
  if (!(BRIEF_ALLOWED_KEYWORD_STATUSES as readonly string[]).includes(keyword.editorial_status)) {
    return { ok: false, code: "keyword_not_approved", message: "Chỉ tạo brief cho keyword đã được người duyệt (Đã duyệt / Tạm giữ / Đã có brief)." };
  }
  const started = await deps.startJob(keyword.id, input.idempotencyKey, input.actor);
  if (!started.ok) {
    return started.code === "running"
      ? { ok: false, code: "job_running", message: "Brief cho keyword này đang được tạo. Đợi lần chạy trước xong." }
      : { ok: false, code: "duplicate_submit", message: "Yêu cầu này đã được gửi. Tải lại trang để xem kết quả." };
  }
  const job = started.job;
  try {
    const { context, evidenceHash } = await deps.loadContext(keyword);
    const kb = deps.kbContext(keyword);
    const userInput = buildBriefInput(context, kb.text);

    // Ca 08 #8: dữ liệu riêng lọt vào gói → chặn trước khi gọi model.
    const leaks = findPrivateData({ sources: context.sources, links: context.internalLinks, topic: { q: context.query, b: context.buyerQuestion, e: context.requiredEvidence } });
    if (leaks.length) {
      const issues: Issue[] = [{ code: "private_data_in_payload", severity: "block", message: `Gói gửi AI có dữ liệu riêng tư (${leaks.length} vị trí). Đã chặn trước khi gọi.`, case: 8 }];
      await deps.finishJob(job.id, { status: "blocked", error_code: "private_data", error_detail: { issues: issues.map(({ code, message }) => ({ code, message })), paths: leaks.map((l) => l.split(":")[0]).slice(0, 10) } });
      return { ok: false, code: "private_data", message: issues[0].message, issues, costUsd: 0 };
    }

    const result = await deps.call<ModelOutput>({
      feature: BRIEF_FEATURE,
      jobId: job.id,
      model: deps.model,
      instructions: BRIEF_INSTRUCTIONS,
      input: userInput,
      maxOutputTokens: BRIEF_MAX_OUTPUT_TOKENS,
      maxRetries: BRIEF_MAX_RETRIES,
      timeoutMs: 90_000,
      jsonSchema: { name: "vexim_seo_brief", schema: MODEL_OUTPUT_JSON_SCHEMA, strict: true },
      // Không ném lỗi khi sai schema: để assembleBrief phân loại (trường lạ / thao tác ngoài hợp đồng).
      validate: (value) => value as ModelOutput,
    });
    if (!result.ok) {
      await deps.finishJob(job.id, { status: "failed", error_code: result.code, request_id: result.requestId });
      return { ok: false, code: result.code, message: result.message };
    }

    const assembled = assembleBrief(result.data, context);
    const validation = {
      review_outcome: assembled.reviewOutcome,
      issues: assembled.issues,
      claim_evidence: assembled.claimEvidence,
      model_status: assembled.modelStatus,
      parsed_ok: parseModelOutput(result.data) !== null,
    };
    if (!assembled.brief) {
      await deps.finishJob(job.id, { status: "blocked", error_code: "validation_block", request_id: result.requestId, error_detail: { issues: assembled.issues.map(({ code, message, case: c }) => ({ code, message, case: c ?? null })) } });
      return { ok: false, code: "validation_block", message: "Brief bị chặn vì lỗi nghiêm trọng; không lưu.", issues: assembled.issues, costUsd: result.estimatedCostUsd };
    }
    const saved = await deps.addBrief({
      keyword_id: keyword.id,
      topic_id: keyword.topic_id,
      status: assembled.brief.status,
      payload: assembled.brief as unknown as Record<string, unknown>,
      context: {
        duplicate: context.duplicate,
        internal_links: context.internalLinks,
        approved_cta_urls: context.approvedCtaUrls,
        isolated_sources: context.isolatedSources,
        sources: context.sources.map(({ id, kind, url, locator, accessed, state, facts }) => ({ id, kind, url, locator, accessed, state, facts: facts ?? null })),
        kb_sections: kb.sections,
        buyer_question: context.buyerQuestion,
        required_evidence: context.requiredEvidence,
      },
      validation,
      evidence_hash: evidenceHash,
      kb_version: kb.version,
      prompt_version: BRIEF_PROMPT_VERSION,
      prompt_hash: promptHash(kb),
      model: deps.model,
      request_id: result.requestId,
      job_id: job.id,
      created_by: input.actor,
    });
    await deps.finishJob(job.id, { status: "succeeded", request_id: result.requestId });
    return { ok: true, briefId: saved.id, revision: saved.revision, status: assembled.brief.status, reviewOutcome: assembled.reviewOutcome, issues: assembled.issues, costUsd: result.estimatedCostUsd };
  } catch (error) {
    await deps.finishJob(job.id, { status: "failed", error_code: "internal_error" });
    throw error;
  }
}
