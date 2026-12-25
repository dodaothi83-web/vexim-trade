/** Nhãn hiển thị tiếng Việt cho màn hình nghiệp vụ. Không hiện mã kỹ thuật (READY, HOLD, KEEP...) ra giao diện chính. */
import type { SeoBrief, SeoTopic } from "@/lib/types";
import type { ResearchDecisionStatus } from "@/lib/content-opportunities/brief-rules";
import type { ContentAction } from "@/lib/content-opportunities/inventory";

export const TOPIC_STATUS_LABELS: Record<SeoTopic["status"], string> = {
  candidate: "Mới",
  approved: "Đã duyệt cơ hội",
  archived: "Đã lưu trữ",
};

export const PRIORITY_LABELS: Record<SeoTopic["priority"], string> = {
  high: "Cao",
  medium: "Trung bình",
  low: "Thấp",
};

export const RESEARCH_LABELS: Record<ResearchDecisionStatus, string> = {
  READY: "Đủ bằng chứng để xem xét",
  HOLD: "Tạm giữ, cần bổ sung",
  UPDATE: "Nên cập nhật bài có sẵn",
};

export const BRIEF_STATUS_LABELS: Record<SeoBrief["status"], string> = {
  DRAFT: "Đang soạn",
  PENDING_REVIEW: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Từ chối",
  ARCHIVED: "Lưu trữ",
};

export const ACTION_LABELS: Record<ContentAction, string> = {
  KEEP: "Giữ nguyên",
  OPTIMIZE: "Tối ưu",
  EXPAND: "Bổ sung",
  MERGE: "Đề xuất hợp nhất",
  REVIEW: "Cần kiểm tra",
};

export const SOURCE_STATE_LABELS: Record<string, string> = {
  checked: "Đã kiểm tra",
  observed: "Đã quan sát",
  pending: "Chưa kiểm tra",
  expired: "Hết hạn",
  conflict: "Mâu thuẫn",
};

/** Trạng thái viết theo cột "Trạng thái" của đặc tả. "Đã đăng" chỉ khi có bài đã đăng (không suy từ dữ liệu khác). */
export function writingStatus(hasBrief: boolean, briefStatus: SeoBrief["status"] | null): string {
  if (!hasBrief || !briefStatus) return "Chưa viết";
  if (briefStatus === "DRAFT") return "Đang viết";
  if (briefStatus === "PENDING_REVIEW") return "Chờ duyệt";
  if (briefStatus === "APPROVED") return "Đã duyệt đề cương";
  return "Chưa viết";
}

/** Nhãn kết quả kiểm tra; giá trị không rõ thì hiện "—" để không lộ mã kỹ thuật. */
export function researchLabel(value: string | null | undefined): string {
  if (value === "READY" || value === "HOLD" || value === "UPDATE") return RESEARCH_LABELS[value];
  return "—";
}
