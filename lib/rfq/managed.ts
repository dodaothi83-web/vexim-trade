import type { Rfq } from "@/lib/types";

/**
 * RFQ qua Vexim (luồng 3, chủ sàn duyệt 23/12/2026): người mua chọn "Nhờ Vexim tìm" trên form /rfq.
 * Yêu cầu đi thẳng tới Vexim, không bao giờ lên bảng công khai và không nhà cung cấp nào thấy.
 * Tư vấn, báo phí, nhận tiền và tìm nguồn làm ngoài hệ thống; ở đây chỉ ghi giai đoạn cho nhân viên
 * và người mua cùng theo dõi. Quy tắc thuần, không đọc dữ liệu, để kiểm thử bằng script node.
 *
 * Dữ liệu nằm trong rfqs.specs, không cần migration:
 *   rfq_route: "vexim"                  dấu phân luồng, chỉ server ghi (lib/rfq/channel.ts đọc)
 *   managed: { stage, at }              giai đoạn hiện tại; thiếu nghĩa là "new"
 * Lịch sử đổi giai đoạn nằm ở audit_log (action "managed_stage").
 */
export const MANAGED_STAGES = ["new", "consulted", "paid", "searching", "delivered", "closed"] as const;
export type ManagedStage = (typeof MANAGED_STAGES)[number];

/** Các bước hiện trên thanh tiến trình; "closed" là kết thúc, không phải một bước. */
export const MANAGED_STEPS: readonly ManagedStage[] = MANAGED_STAGES.filter((stage) => stage !== "closed");
export const MANAGED_NOTE_MAX = 1000;

export const MANAGED_STAGE_LABEL: Record<ManagedStage, string> = {
  new: "Mới", consulted: "Đã tư vấn", paid: "Đã nhận tiền", searching: "Đang tìm",
  delivered: "Đã giao danh sách", closed: "Đã đóng",
};

/** Mở cho người mua từ 24/12/2026 (chủ sàn duyệt). Đặt VEXIM_MANAGED_SOURCING=false rồi triển khai lại để tạm đóng. */
export function managedSourcingEnabled(): boolean {
  return process.env.VEXIM_MANAGED_SOURCING?.trim().toLowerCase() !== "false";
}

export function managedStage(rfq: Pick<Rfq, "specs">): ManagedStage {
  const managed = (rfq.specs as Record<string, unknown> | null)?.managed as { stage?: unknown } | null | undefined;
  return MANAGED_STAGES.find((stage) => stage === managed?.stage) ?? "new";
}

/**
 * Giai đoạn được chuyển tới: tiến một bước, lùi một bước để sửa nhầm, hoặc đóng. Không nhảy cóc,
 * nên không thể sang "Đang tìm" khi chưa ghi nhận đã nhận tiền. Yêu cầu đã đóng thì không đổi nữa.
 */
export function nextManagedStages(stage: ManagedStage): { forward: ManagedStage | null; back: ManagedStage | null; close: boolean } {
  if (stage === "closed") return { forward: null, back: null, close: false };
  const at = MANAGED_STEPS.indexOf(stage);
  return { forward: MANAGED_STEPS[at + 1] ?? null, back: MANAGED_STEPS[at - 1] ?? null, close: true };
}

export type ManagedMoveError = "invalid" | "stale" | "note";

/** `from` là giai đoạn nhân viên đang thấy: người khác vừa đổi thì từ chối thay vì ghi đè. */
export function checkManagedMove(current: ManagedStage, from: string, to: string, note: string): ManagedMoveError | null {
  if (from !== current) return "stale";
  const allowed = nextManagedStages(current);
  if (!to || !(to === allowed.forward || to === allowed.back || (to === "closed" && allowed.close))) return "invalid";
  // Ghi nhận tiền và đóng yêu cầu phải có căn cứ để đối soát sau này.
  if ((to === allowed.forward && to === "paid" || to === "closed") && !note.trim()) return "note";
  return null;
}

/** Trạng thái chung của RFQ theo giai đoạn, để các danh sách sẵn có biết yêu cầu còn mở hay đã xong. */
export function managedRfqStatus(stage: ManagedStage): Rfq["status"] {
  return stage === "new" ? "new" : stage === "closed" ? "lost" : "in_progress";
}
