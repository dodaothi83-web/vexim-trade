import type { Post } from "@/lib/types";
import type { DataStore } from "@/lib/db/types";
import type { EditorialPanelData, PanelClaim, PanelIssue, PanelScores } from "@/components/content-studio/editorial-review-panel";
import { buildReviewInput } from "@/lib/content-studio/editorial-service";

const STATUS_LABEL: Record<string, string> = {
  UNVERIFIED: "Chưa đối chiếu",
  SUPPORTED: "Có nguồn đã kiểm chứng (cần người duyệt xác nhận)",
  CONFLICT: "Nguồn mâu thuẫn",
  STALE: "Dữ liệu cũ",
  EXPIRED: "Nguồn đã hết hạn",
  REQUIRES_EXPERT: "Cần chuyên gia xác nhận",
  HUMAN_VERIFIED: "Người đã xác nhận",
};

/** Chuyển dữ liệu kiểm duyệt đã lưu thành dạng hiển thị. Không đưa JSON, vân tay hay tên trường nội bộ ra giao diện. */
export async function buildEditorialPanelData(post: Post, store: DataStore): Promise<EditorialPanelData> {
  const review = (post.ai_review ?? {}) as Record<string, unknown>;
  const editorial = (review.editorial ?? null) as Record<string, unknown> | null;
  const isAi = post.origin === "ai";
  const base = { postId: post.id, reviewed: !!editorial && isAi, decisionLabel: null, decisionTone: null, scores: null, issues: [], claims: [], reviewedAt: null, stale: false, needsExpert: false, expertDone: false, approvedCurrent: false } satisfies EditorialPanelData;
  if (!isAi) return base;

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
  return {
    ...base,
    decisionLabel: decision === "BLOCK" ? "Chặn xuất bản: cần sửa lỗi trước" : decision === "REVISE" ? "Cần sửa trước khi chuyển người duyệt" : decision === "HUMAN_REVIEW" ? "Sẵn sàng cho người duyệt biên tập" : null,
    decisionTone: decision === "BLOCK" ? "block" : decision === "REVISE" ? "revise" : decision === "HUMAN_REVIEW" ? "human" : null,
    scores: (editorial.scores ?? null) as PanelScores | null,
    issues,
    claims,
    reviewedAt: typeof editorial.reviewed_at === "string" ? editorial.reviewed_at : null,
    stale: editorial.fingerprint !== fingerprint,
    needsExpert,
    expertDone: expert === fingerprint,
    approvedCurrent: approval?.fingerprint === fingerprint,
  };
}

