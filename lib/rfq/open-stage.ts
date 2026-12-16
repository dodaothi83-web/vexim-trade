import type { Rfq, RfqBoardPost, RfqMatch } from "@/lib/types";
import { holdsSlot } from "./slots.ts";

/**
 * Giai đoạn của một RFQ chung, tính từ dữ liệu thật (trạng thái RFQ, bài trên bảng, chỗ báo giá) để
 * CRM không báo sai tiến độ. Việc duy nhất của Vexim là duyệt đăng (và cách ly spam trước khi đăng);
 * sau đó người mua và nhà cung cấp làm việc trực tiếp.
 */
export type OpenRfqStage = "review" | "spam" | "not_posted" | "collecting" | "quoted" | "expired" | "selected" | "closed";

export const OPEN_RFQ_STAGE_LABEL: Record<OpenRfqStage, string> = {
  review: "Chờ duyệt đăng",
  spam: "Cách ly spam",
  not_posted: "Không đăng",
  collecting: "Đang nhận báo giá",
  quoted: "Đã có báo giá",
  expired: "Hết hạn trên bảng",
  selected: "Người mua đã chọn",
  closed: "Đã đóng",
};

/** Nhóm trong hộp việc: cần Vexim làm, đang trên bảng, đã kết thúc. */
export type OpenRfqGroup = "todo" | "live" | "done";

export function openRfqGroup(stage: OpenRfqStage): OpenRfqGroup {
  if (stage === "review") return "todo";
  if (stage === "collecting" || stage === "quoted") return "live";
  return "done";
}

type StageMatch = Pick<RfqMatch, "supplier_id" | "status" | "response_due_at" | "sent_to_buyer_at"> &
  Partial<Pick<RfqMatch, "slot_claimed_at" | "slot_released_at">>;

export function openRfqStage(
  rfq: Pick<Rfq, "status">,
  post: Pick<RfqBoardPost, "status" | "expires_at"> | null | undefined,
  matches: StageMatch[],
  now = new Date(),
): OpenRfqStage {
  if (rfq.status === "spam") return "spam";
  if (rfq.status === "won") return "selected";
  if (post?.status === "rejected") return "not_posted";
  if (rfq.status === "lost") return "closed";
  if (!post || post.status === "draft") return "review";
  if (post.status === "closed") return "closed";
  if (post.expires_at && Date.parse(post.expires_at) <= now.getTime()) return "expired";
  return matches.some((m) => !!m.sent_to_buyer_at && holdsSlot(m, now)) ? "quoted" : "collecting";
}
