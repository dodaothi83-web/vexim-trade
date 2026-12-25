import briefSchema from "@/docs/seo-knowledge-base/05-Brief.schema.json";
import { validateAgainstSchema } from "@/lib/seo-kb/json-schema";
import { sha256, stableJson } from "@/lib/seo-kb/kb-core";
import type { DuplicateAssessment } from "@/lib/content-opportunities/duplicates";
import { assessFreshness, type EvidenceKind, type FreshnessState } from "@/lib/content-opportunities/freshness";

/**
 * Luật kiểm tra đề cương ngoài schema, và quyết định HOLD / UPDATE / READY.
 * Mô hình chỉ đề xuất. Máy chủ ghi đè trạng thái nguồn, quyết định và blocker.
 */

export type ResearchDecisionStatus = "READY" | "UPDATE" | "HOLD";
export type SourceState = "checked" | "observed" | "pending" | "expired" | "conflict" | FreshnessState;
export type ContractSourceState = "checked" | "observed" | "pending" | "expired" | "conflict";

/** Hợp đồng đề cương (05-Brief.schema.json). */
export interface BriefContract {
  version: "1.0";
  topic_id: string;
  status: ResearchDecisionStatus;
  existing_url: string | null;
  category_url: string;
  query: string;
  related_queries: string[];
  buyer: string;
  decision: string;
  h1: string;
  outline: { heading: string; answer_goal: string }[];
  sources: { id: string; url: string; locator: string; accessed: string; state: ContractSourceState }[];
  claims: { statement: string; source_id: string; scope: string }[];
  cta: { label: string; url: string };
  blockers: string[];
}

/** Bằng chứng do máy chủ dựng từ dữ liệu công khai. Mô hình chỉ được dẫn chiếu, không tạo mới. */
export interface EvidenceItem {
  id: string;
  url: string;
  locator: string;
  /** Ngày Vexim truy xuất (ISO). */
  accessed: string;
  kind: EvidenceKind;
  /** Ngày nguồn tự ghi cập nhật (ISO), nếu có. */
  sourceUpdatedAt?: string | null;
  /** Ngày hết hiệu lực thực tế, nếu có (chứng nhận, quy định). */
  expiresAt?: string | null;
  /** "checked" = dữ liệu công khai đã đối chiếu; "pending" = chưa đủ. Mức kiểm tra lại do chính sách tính. */
  state: "checked" | "pending";
  /** Tóm tắt đã làm sạch để đưa vào prompt. Không chứa liên hệ hay dữ liệu riêng. */
  summary: string;
}

export interface BriefRuleContext {
  topicId: string;
  categoryUrl: string;
  evidence: EvidenceItem[];
  /** Mọi URL công khai được phép làm CTA (danh mục, sản phẩm, bài đã đăng). */
  allowedCtaUrls: Set<string>;
  /** URL bài đã đăng có thể làm existing_url. */
  publishedUrls: Set<string>;
  duplicate: DuplicateAssessment;
  now: Date;
}

export interface BriefRuleResult {
  ok: boolean;
  errors: string[];
  brief: BriefContract | null;
  status: ResearchDecisionStatus | null;
  blockers: string[];
  modelStatus: string | null;
  /** Ghi chú của mô hình về thông tin còn thiếu. Không chặn, chỉ để người duyệt đọc. */
  modelNotes?: string[];
}

export const BRIEF_SCHEMA = briefSchema as unknown as Record<string, unknown>;

function isVeximUrl(url: string): boolean {
  try {
    return new URL(url).hostname.replace(/^www\./, "") === "veximtrade.com";
  } catch {
    return false;
  }
}

export function checkBrief(raw: unknown, ctx: BriefRuleContext): BriefRuleResult {
  const schemaErrors = validateAgainstSchema(raw, BRIEF_SCHEMA);
  if (schemaErrors.length > 0) {
    return {
      ok: false,
      errors: schemaErrors.slice(0, 5).map((e) => `${e.path}: ${e.message}`),
      brief: null,
      status: null,
      blockers: [],
      modelStatus: null,
    };
  }
  const input = raw as BriefContract;
  const errors: string[] = [];
  const evidenceById = new Map(ctx.evidence.map((e) => [e.id, e]));

  if (input.topic_id !== ctx.topicId) errors.push("Mã chủ đề không khớp.");
  if (input.category_url !== ctx.categoryUrl) errors.push("Trang danh mục không khớp với ngành hàng của chủ đề.");

  const seenIds = new Set<string>();
  for (const source of input.sources) {
    if (seenIds.has(source.id)) errors.push(`Mã nguồn bị lặp: ${source.id}.`);
    seenIds.add(source.id);
    const known = evidenceById.get(source.id);
    if (!known || known.url !== source.url) errors.push(`Nguồn ${source.id} không có trong bằng chứng đã cung cấp.`);
  }

  for (const claim of input.claims) {
    if (!seenIds.has(claim.source_id)) errors.push(`Nhận định dẫn tới nguồn không tồn tại: ${claim.source_id}.`);
  }

  if (!ctx.allowedCtaUrls.has(input.cta.url)) errors.push("Liên kết kêu gọi không thuộc trang công khai đã duyệt.");
  // Trang cần cập nhật do máy chủ xác định. Bỏ qua giá trị mô hình tự điền để đề cương tốt không bị loại oan.
  const existingUrl = ctx.duplicate.decision === "UPDATE" ? ctx.duplicate.existingUrl : null;
  if (existingUrl !== null && !ctx.publishedUrls.has(existingUrl)) {
    errors.push("Trang hiện có không còn công khai hoặc không hợp lệ.");
  }
  if (errors.length > 0) {
    return { ok: false, errors, brief: null, status: null, blockers: [], modelStatus: input.status };
  }

  // Máy chủ quyết định trạng thái nguồn theo chính sách kiểm tra lại từng loại dữ liệu.
  const coreBlock = new Map<string, boolean>();
  const sources = input.sources.map((source) => {
    const known = evidenceById.get(source.id)!;
    let state: SourceState = known.state === "checked" ? "checked" : "pending";
    coreBlock.set(source.id, false);
    if (known.state === "checked") {
      const fresh = assessFreshness({
        kind: known.kind,
        retrievedAt: known.accessed,
        sourceUpdatedAt: known.sourceUpdatedAt ?? null,
        expiresAt: known.expiresAt ?? null,
        now: ctx.now,
      });
      if (fresh.state !== "current") state = fresh.state;
      coreBlock.set(source.id, fresh.blocksCoreClaim);
    }
    return { id: source.id, url: source.url, locator: known.locator, accessed: known.accessed, state };
  });
  const stateById = new Map(sources.map((s) => [s.id, s.state]));
  const blocksCore = (sourceId: string) => coreBlock.get(sourceId) ?? false;

  // Ghi chú của mô hình chỉ để người duyệt đọc (meta.model_notes). Chỉ luật của máy chủ mới chặn.
  const blockers: string[] = [];
  if (input.outline.length === 0) blockers.push("Chưa có đề cương bài viết.");
  // Nguồn "checked" dùng được. Nguồn đến hạn kiểm tra lại: không đồng nghĩa sai, nhưng nếu là thông tin
  // thương mại hoặc phải đối chiếu trước khi xuất bản thì chặn khẳng định cốt lõi cho tới khi kiểm tra lại.
  const usable = (sourceId: string) => {
    const state = stateById.get(sourceId);
    return state === "checked" || (state === "review_due" && !blocksCore(sourceId));
  };
  const supportedClaims = input.claims.filter((c) => usable(c.source_id));
  // Nhận định chưa có nguồn dùng được thì bỏ khỏi đề cương, không đưa cho bước viết. Chỉ chặn khi không còn nhận định nào.
  const usedSources = new Set(input.claims.map((c) => c.source_id));
  for (const source of sources) {
    if (!usedSources.has(source.id)) continue;
    if (source.state === "expired") blockers.push(`Nguồn ${source.id} đã hết hiệu lực. Thay bằng bản mới.`);
    if (source.state === "review_before_publish") blockers.push(`Nguồn ${source.id} (quy định) cần đối chiếu lại và chuyên gia duyệt trước khi xuất bản.`);
    if (source.state === "review_due" && blocksCore(source.id)) blockers.push(`Nguồn ${source.id} (thông tin thương mại) đến hạn kiểm tra lại. Đối chiếu trước khi xuất bản.`);
  }
  if (supportedClaims.length === 0) blockers.push("Chưa có nhận định nào dựa trên nguồn đã đối chiếu.");
  // Nhận định so sánh (tốt hơn, cao hơn, so với...) cần ít nhất hai nguồn đã kiểm chứng khác nhau.
  const comparative = /\b(better|superior|(?<!not |no )(?:more|less) than(?! \d)|vs\.?|versus|higher than(?! \d)|lower than(?! \d)|cheaper|universally)\b/i;
  const comparisons = supportedClaims.filter((c) => comparative.test(c.statement));
  if (comparisons.length > 0 && new Set(comparisons.map((c) => c.source_id)).size < 2) {
    blockers.push("Nhận định so sánh cần ít nhất hai nguồn đã kiểm chứng. Thiếu bằng chứng so sánh.");
  }
  if (ctx.duplicate.decision === "HOLD") blockers.push(ctx.duplicate.reason);

  const hasInternalChecked = supportedClaims.some((claim) => {
    const source = sources.find((s) => s.id === claim.source_id);
    return Boolean(source && isVeximUrl(source.url));
  });
  if (!hasInternalChecked && supportedClaims.length > 0) {
    blockers.push("Chưa có nhận định nào dựa trên dữ liệu công khai của Vexim Trade.");
  }

  const uniqueBlockers = [...new Set(blockers)];
  let status: ResearchDecisionStatus;
  if (uniqueBlockers.length > 0) status = "HOLD";
  else if (ctx.duplicate.decision === "UPDATE") status = "UPDATE";
  else status = "READY";

  // payload giữ đúng enum của 05-Brief.schema.json; chi tiết chính sách nằm trong meta (ngoài hợp đồng).
  const brief: BriefContract = {
    ...input,
    claims: supportedClaims,
    status,
    existing_url: existingUrl,
    sources: sources.map((s) => ({ ...s, state: toContractState(s.state) })),
    blockers: uniqueBlockers,
  };
  if (status === "UPDATE" && !brief.existing_url) {
    return { ok: false, errors: ["Quyết định cập nhật cần trang hiện có hợp lệ."], brief: null, status: null, blockers: [], modelStatus: input.status };
  }
  return { ok: true, errors: [], brief, status, blockers: uniqueBlockers, modelStatus: input.status, modelNotes: input.blockers.slice(0, 10) };
}

/** Ánh xạ trạng thái chi tiết sang enum của hợp đồng đề cương. */
export function toContractState(state: SourceState): ContractSourceState {
  switch (state) {
    case "checked":
      return "checked";
    case "review_due":
      return "observed";
    case "expired":
      return "expired";
    case "conflict":
      return "conflict";
    default:
      return "pending";
  }
}

/** Dấu vân tay nội dung: đổi tiêu đề, đề cương, nhận định, nguồn hoặc KB thì phải duyệt lại. */
export function briefFingerprint(brief: Pick<BriefContract, "h1" | "outline" | "decision" | "claims" | "sources" | "existing_url" | "cta" | "buyer">, kbVersion: string | null): string {
  return sha256(stableJson({
    h1: brief.h1,
    outline: brief.outline,
    decision: brief.decision,
    buyer: brief.buyer,
    claims: brief.claims,
    sources: brief.sources.map((s) => ({ id: s.id, url: s.url, state: s.state, accessed: s.accessed })),
    existing_url: brief.existing_url,
    cta: brief.cta,
    kbVersion,
  }));
}

export interface ApprovalCheck {
  status: string;
  decision: ResearchDecisionStatus | null;
  blockers: string[];
  existingUrl: string | null;
  currentFingerprint: string;
  storedFingerprint: string | null;
  kbVersion: string | null;
  currentKbVersion: string | null;
  existingUrlPublished: boolean;
}

/** Điều kiện duyệt đề cương. Trả lý do đầu tiên không đạt, để hiển thị cho người duyệt. */
export function approvalBlock(check: ApprovalCheck): string | null {
  if (check.status !== "PENDING_REVIEW") return "Đề cương không ở trạng thái chờ duyệt.";
  if (check.decision === "HOLD" || check.decision === null) return "Đề cương đang HOLD. Cần bổ sung thông tin trước khi duyệt.";
  if (check.blockers.length > 0) return "Còn thông tin cần bổ sung. Cần nghiên cứu lại trước khi duyệt.";
  if (check.decision === "UPDATE" && (!check.existingUrl || !check.existingUrlPublished)) {
    return "Trang cần cập nhật không còn công khai. Kiểm tra lại trước khi duyệt.";
  }
  if (check.kbVersion !== check.currentKbVersion) return "Bộ kiến thức đã đổi phiên bản. Nghiên cứu lại trước khi duyệt.";
  if (check.storedFingerprint !== check.currentFingerprint) return "Nội dung đã thay đổi sau lần duyệt trước. Duyệt lại.";
  return null;
}
