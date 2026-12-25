import type { AiFeature, AiUsageStatus, PostOrigin } from "@/lib/types";
import type { StudioAiErrorCode } from "./ai-core";

/** Nhãn hiển thị cho người dùng (tiếng Việt, không lộ tên kỹ thuật). */

export const FEATURE_LABELS: Record<AiFeature, string> = {
  research: "Nghiên cứu nguồn",
  writing: "Viết bản nháp",
  review: "Kiểm tra bài",
  test: "Kiểm thử kết nối",
  knowledge: "Đề xuất kiến thức ngành",
};

export const USAGE_STATUS_LABELS: Record<AiUsageStatus, string> = {
  reserved: "Đang xử lý",
  ok: "Hoàn tất",
  error: "Lỗi",
  blocked: "Bị chặn",
};

export const USAGE_REASON_LABELS: Partial<Record<StudioAiErrorCode, string>> = {
  emergency_stop: "Đang dừng khẩn cấp",
  budget_exhausted: "Hết ngân sách tháng",
  timeout: "Quá thời gian chờ",
  upstream: "Dịch vụ AI không phản hồi",
  rejected: "Yêu cầu bị từ chối",
  invalid_response: "Kết quả sai định dạng",
  database: "Lỗi ghi dữ liệu",
  not_configured: "Chưa cấu hình dịch vụ",
  price_unknown: "Chưa có bảng giá",
};

export const ORIGIN_LABELS: Record<PostOrigin, string> = {
  manual: "Viết tay",
  ai: "AI soạn nháp",
};

export const REVISION_REASON_LABELS: Record<"create" | "update" | "publish", string> = {
  create: "Tạo bài",
  update: "Lưu thay đổi",
  publish: "Đăng bài",
};

/** Số tiền USD, luôn hai chữ số thập phân: "20.00 USD". */
export function formatUsd(value: number): string {
  return `${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
}
