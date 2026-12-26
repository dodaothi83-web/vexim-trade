import type { Post } from "@/lib/types";
import type { DataStore } from "@/lib/db/types";
import type { EditorialPanelData, PanelClaim, PanelIssue, PanelScores } from "@/components/content-studio/editorial-review-panel";
import { rewriteState } from "@/lib/content-opportunities/article-flow";
import { buildReviewInput } from "@/lib/content-studio/editorial-service";
import { BLOCK_EDIT_LABELS, editableBlocksFromContent } from "@/lib/content-studio/block-edit";
import type { BlockEditProposal } from "@/lib/content-studio/block-edit-service";
import { linkSuggestionsForPost } from "@/lib/content-studio/internal-link-service";
import { heldByScoreOnly, SCORE_CRITERIA, type ReviewIssue } from "@/lib/content-studio/editorial-rules";

const STATUS_LABEL: Record<string, string> = {
  UNVERIFIED: "Chưa đối chiếu",
  SUPPORTED: "Có nguồn đã kiểm chứng (cần người duyệt xác nhận)",
  CONFLICT: "Nguồn mâu thuẫn",
  STALE: "Dữ liệu cũ",
  EXPIRED: "Nguồn đã hết hạn",
  REQUIRES_EXPERT: "Cần chuyên gia xác nhận",
  HUMAN_VERIFIED: "Người đã xác nhận",
};

/** Tóm tắt chiều sâu đã lưu, dạng hiển thị. Không đưa tên khóa nội bộ ra giao diện. */
/**
 * Thông báo mẫu tiếng Việt cho người viết. Chỉ mô tả trạng thái thật do engine tính.
 * Không hứa xếp hạng và không nói bài đã đạt chất lượng.
 */
export function guidanceForPanel(input: {
  decision: "BLOCK" | "REVISE" | "HUMAN_REVIEW" | undefined;
  depth: EditorialPanelData["depth"];
  unverifiedCount: number;
  humanCount: number;
  hasDecision: boolean;
}): string | null {
  if (!input.hasDecision) return null;
  const parts: string[] = [];
  if (input.decision === "BLOCK") parts.push("Bài còn lỗi chặn xuất bản. Hãy sửa các lỗi được nêu trước khi kiểm tra lại.");
  if (input.depth?.shallow) {
    const gaps = input.depth.cappedLabels.length > 0 ? ` Phần cần phân tích sâu hơn: ${input.depth.cappedLabels.join(", ")}.` : "";
    parts.push(`Bài còn nông so với mục đích của người đọc.${gaps}`);
  }
  if (input.unverifiedCount > 0) parts.push(`Có ${input.unverifiedCount} khẳng định chưa có bằng chứng đã kiểm chứng. Hãy bổ sung nguồn hoặc thu hẹp phạm vi nói.`);
  if (input.decision === "HUMAN_REVIEW") {
    parts.push(input.humanCount > 0
      ? `Sẵn sàng cho người duyệt biên tập. ${input.humanCount} khẳng định cần người đối chiếu trước khi duyệt.`
      : "Sẵn sàng cho người duyệt biên tập.");
  }
  return parts.length > 0 ? parts.join(" ") : null;
}

function depthForPanel(raw: unknown): EditorialPanelData["depth"] {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as { label?: unknown; shallow?: unknown; present?: unknown; minimum?: unknown; capped?: unknown };
  if (typeof d.label !== "string" || typeof d.shallow !== "boolean") return null;
  const capped = Array.isArray(d.capped)
    ? d.capped.map((k) => SCORE_CRITERIA.find((c) => c.key === k)?.label ?? "").filter((x) => x.length > 0)
    : [];
  return {
    label: d.label, shallow: d.shallow,
    present: typeof d.present === "number" ? d.present : 0,
    minimum: typeof d.minimum === "number" ? d.minimum : 0,
    cappedLabels: capped,
  };
}

/** Chuyển dữ liệu kiểm duyệt đã lưu thành dạng hiển thị. Không đưa JSON, vân tay hay tên trường nội bộ ra giao diện. */
export async function buildEditorialPanelData(post: Post, store: DataStore): Promise<EditorialPanelData> {
  const review = (post.ai_review ?? {}) as Record<string, unknown>;
  const editorial = (review.editorial ?? null) as Record<string, unknown> | null;
  const isAi = post.origin === "ai";
  const blocks = editableBlocksFromContent(post.content).map((b, i) => ({
    id: b.id, label: `${b.type === "heading" ? "Tiêu đề" : "Đoạn"} ${i + 1}`,
    preview: b.text.replace(/\s+/g, " ").slice(0, 90),
  }));
  const proposals = (Array.isArray(review.block_edits) ? (review.block_edits as BlockEditProposal[]) : [])
    .filter((p) => p.status === "pending")
    .map((p) => ({
      id: p.id, label: blocks.find((b) => b.id === p.block_id)?.label ?? "Đoạn", opLabel: BLOCK_EDIT_LABELS[p.op] ?? "Chỉnh sửa",
      original: p.original, proposed: p.proposed, newFacts: p.new_facts,
    }));
  const linkSuggestions = isAi ? (await linkSuggestionsForPost(post, store)).map((g) => ({
    blockId: g.blockId, blockLabel: blocks.find((b) => b.id === g.blockId)?.label ?? "Đoạn",
    anchor: g.anchor, url: g.url, targetTitle: g.title, reasonVi: g.reasonVi,
  })) : [];
  const base = { postId: post.id, reviewed: !!editorial && isAi, decisionLabel: null, decisionTone: null, scores: null, issues: [], claims: [], reviewedAt: null, stale: false, needsExpert: false, expertDone: false, approvedCurrent: false, canApprove: false, blocks, proposals, linkSuggestions, depth: null, visualPending: false, canAddImages: isAi && post.status === "draft" && review.state === "ready", rewrite: isAi && post.status === "draft" && review.state === "ready" ? rewriteState(post) : null, guidanceVi: null } satisfies EditorialPanelData;
  if (!isAi) return { ...base, blocks: [], proposals: [], linkSuggestions: [] };

  const { input, fingerprint } = await buildReviewInput(post, store);
  const approval = (review.human_approval ?? null) as { fingerprint?: string } | null;
  const claimsRaw = Array.isArray(review.claims) ? (review.claims as { statement: string; status: string; human_verified_by?: string | null }[]) : [];
  const claims: PanelClaim[] = claimsRaw.map((c, index) => ({
    index, statement: c.statement, statusLabel: STATUS_LABEL[c.status] ?? "Chưa đối chiếu",
    needsHuman: c.status !== "HUMAN_VERIFIED",
  }));
  if (!editorial) return { ...base, claims };

  const decision = editorial.decision as "BLOCK" | "REVISE" | "HUMAN_REVIEW" | undefined;
  const rawIssues = (editorial.issues ?? []) as { code?: string; severity: PanelIssue["severity"]; location: string; explanation: string; correction: string }[];
  const issues: PanelIssue[] = rawIssues
    .filter((i) => i.severity !== "INFO")
    .map((i) => ({ severity: i.severity, location: i.location, explanation: i.explanation, correction: i.correction }));
  const needsExpert = rawIssues.some((i) => i.code === "EXPERT_TOPIC" || i.code === "EXPERT_REQUIRED");
  const expert = editorial.expert_fingerprint as string | null | undefined;
  const depthPanel = depthForPanel(editorial.depth);
  const unverifiedCount = claimsRaw.filter((c) => c.status === "UNVERIFIED" || c.status === "EXPIRED" || c.status === "CONFLICT").length;
  const scoreOnly = decision === "REVISE" && heldByScoreOnly(rawIssues as ReviewIssue[]);
  const guidanceVi = guidanceForPanel({ decision, depth: depthPanel, unverifiedCount, humanCount: claims.filter((c) => c.needsHuman).length, hasDecision: !!decision });
  return {
    ...base,
    guidanceVi,
    decisionLabel: decision === "BLOCK" ? "Chặn xuất bản: cần sửa lỗi trước" : scoreOnly ? "AI góp ý sửa thêm. Bạn là người quyết định." : decision === "REVISE" ? "Cần sửa trước khi chuyển người duyệt" : decision === "HUMAN_REVIEW" ? "Sẵn sàng cho người duyệt biên tập" : null,
    decisionTone: decision === "BLOCK" ? "block" : decision === "REVISE" ? "revise" : decision === "HUMAN_REVIEW" ? "human" : null,
    scores: (editorial.scores ?? null) as PanelScores | null,
    issues,
    claims,
    reviewedAt: typeof editorial.reviewed_at === "string" ? editorial.reviewed_at : null,
    stale: editorial.fingerprint !== fingerprint,
    needsExpert,
    expertDone: expert === fingerprint,
    canApprove: editorial.fingerprint === fingerprint && (decision === "HUMAN_REVIEW" || scoreOnly),
    approvedCurrent: approval?.fingerprint === fingerprint,
    depth: depthPanel,
    // Ảnh chưa được kiểm tra (giai đoạn 4C). Đây là trạng thái, không phải lỗi ảnh.
    visualPending: rawIssues.some((i) => i.code === "VISUAL_PENDING"),
  };
}

