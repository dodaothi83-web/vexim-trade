import type { Supplier } from "@/lib/types";

/**
 * Trạng thái gian hàng hiện ở thanh trên cổng nhà cung cấp (8/12/2026).
 *
 * Đọc từ hai trường thật: `onboarding_status` (Vexim đã mở cổng chưa) và `status`
 * (hồ sơ có đang công khai không). Chấm màu dùng màu ngữ nghĩa sẵn có: xanh lá là đang
 * hoạt động, hổ phách là cần chờ hoặc cần làm, xám là chưa bắt đầu hoặc đang tắt.
 */
export type StorefrontStatusKey = "noProfile" | "notStarted" | "pending" | "changesRequested" | "live" | "notPublic" | "suspended";
export type StorefrontTone = "success" | "warning" | "muted";

export interface StorefrontStatus {
  key: StorefrontStatusKey;
  tone: StorefrontTone;
}

const TONE: Record<StorefrontStatusKey, StorefrontTone> = {
  noProfile: "muted",
  notStarted: "muted",
  pending: "warning",
  changesRequested: "warning",
  live: "success",
  notPublic: "warning",
  suspended: "muted",
};

export function storefrontStatus(supplier: Pick<Supplier, "onboarding_status" | "status"> | null | undefined): StorefrontStatus {
  const key = statusKey(supplier);
  return { key, tone: TONE[key] };
}

function statusKey(supplier: Pick<Supplier, "onboarding_status" | "status"> | null | undefined): StorefrontStatusKey {
  if (!supplier) return "noProfile";
  switch (supplier.onboarding_status) {
    case "pending": return "pending";
    case "changes_requested": return "changesRequested";
    case "approved": break;
    default: return "notStarted";
  }
  if (supplier.status === "published") return "live";
  if (supplier.status === "suspended" || supplier.status === "paused" || supplier.status === "archived") return "suspended";
  return "notPublic";
}
