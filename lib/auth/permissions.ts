import type { UserRole } from "@/lib/types";

/**
 * Phân quyền theo vai trò (RBAC).
 *
 * File này KHÔNG import server-only vì giao diện cũng cần để ẩn/hiện nút.
 * Quyền thật luôn được kiểm tra lại ở server (server actions + route API).
 */

export type Permission =
  | "buyers.view"
  | "buyers.manage"
  | "prospects.manage"
  | "suppliers.view"
  | "suppliers.manage"
  | "suppliers.delete"
  | "suppliers.publish"
  /** Giao / chuyển người phụ trách nhà cung cấp, chia đều NCC chưa giao (chỉ admin). */
  | "suppliers.assign"
  | "products.view"
  | "products.manage"
  | "products.delete"
  | "media.view"
  | "media.manage"
  /** Xem giấy tờ xác minh / tài liệu nội bộ của NCC */
  | "media.internal"
  | "mail.view"
  | "mail.send"
  | "templates.manage"
  | "settings.view"
  | "users.manage"
  | "kpi.view"
  | "blog.manage"
  /** Đăng hoặc gỡ bài công khai (kể cả bài do AI soạn sau khi đã có duyệt biên tập). */
  | "blog.publish"
  /** Xác nhận chuyên môn: pháp lý, chứng nhận, an toàn thực phẩm, thuế. Không cấp cho biên tập viên. */
  | "blog.expert_review"
  /** Cấu hình Content Studio: lịch, ngân sách, dừng khẩn cấp, nhật ký AI (chỉ admin). */
  | "seo.manage"
  /** Xem báo cáo lượt xem toàn website (chỉ admin). */
  | "traffic.view"
  /** Quản lý categories công khai */
  | "categories.view"
  | "categories.manage"
  /** Công khai/huỷ công khai category (admin / trưởng kiểm duyệt) */
  | "categories.publish"
  /** Thực hiện kiểm tra xác minh (inspector) */
  | "verifications.inspect"
  /** Xem đợt kiểm để xét duyệt mà không được sửa bằng chứng */
  | "verifications.view"
  /** Duyệt kết quả xác minh (admin / trưởng kiểm duyệt) */
  | "verifications.approve"
  /** Xem RFQ (chỉ đọc, không thao tác) */
  | "rfq.view"
  /** Xử lý RFQ, ghép seller, gửi báo giá cho buyer */
  | "rfq.manage"
  /** Xem danh sách gói đẩy sản phẩm và số liệu */
  | "sponsored.view"
  /** Liên hệ và kết thúc yêu cầu; không cấp quyền duyệt hay sửa gói. */
  | "sponsored.requests.manage"
  /**
   * Quản lý gói tài trợ: chỉ admin; không cấp quyền tạo hoặc duyệt thủ công.
   */
  | "sponsored.manage"
  /** Đọc hộp chat người mua ↔ đội Vexim */
  | "support.view"
  /** Trả lời và nhận xử lý chat với người mua */
  | "support.manage";

export const ROLES: {
  value: UserRole;
  label: string;
  description: string;
  badge: string;
}[] = [
  {
    value: "admin",
    label: "Quản trị",
    description:
      "Toàn quyền: Người mua, nhà cung cấp, sản phẩm, email, tài liệu nội bộ và quản lý tài khoản.",
    badge: "bg-ink-900 text-white",
  },
  {
    value: "sale",
    label: "Kinh doanh",
    description:
      "Người mua, email, chat. Quản lý trọn vẹn nhà cung cấp mình phụ trách, từ duyệt tài khoản, giấy tờ đến gói dịch vụ.",
    badge: "bg-brand-600 text-white",
  },
  {
    value: "sourcing",
    label: "Thu mua",
    description:
      "Vai trò tạm khóa; không thể đăng nhập hoặc cấp mới. Lịch sử cũ được giữ nguyên.",
    badge: "bg-emerald-600 text-white",
  },
  {
    value: "reviewer",
    label: "Trưởng kiểm duyệt",
    description: "Kiểm và duyệt hồ sơ, giấy tờ và sản phẩm nhà cung cấp; quyết định công khai. Không quản lý tài khoản nhân sự.",
    badge: "bg-violet-700 text-white",
  },
  {
    value: "editor",
    label: "Biên tập nội dung",
    description: "Chỉ viết, sửa và đăng bài blog. Không xem người mua, email hay nhà cung cấp.",
    badge: "bg-amber-600 text-white",
  },
  {
    value: "supplier",
    label: "Doanh nghiệp",
    description: "Chỉ xem hồ sơ của mình và bổ sung giấy tờ bước đầu qua cổng nhà cung cấp; không vào CRM.",
    badge: "bg-sky-100 text-sky-800",
  },
  {
    value: "viewer",
    label: "Chỉ xem",
    description: "Chỉ đọc dữ liệu và xem tài liệu chia sẻ người mua, không thao tác.",
    badge: "bg-ink-200 text-ink-700",
  },
];

const VIEW_ONLY: Permission[] = [
  "buyers.view",
  "suppliers.view",
  "products.view",
  "media.view",
  "mail.view",
  "settings.view",
  "rfq.view",
  "support.view",
];

const MATRIX: Record<UserRole, Permission[]> = {
  admin: [
    "buyers.view",
    "buyers.manage",
    "prospects.manage",
    "suppliers.view",
    "suppliers.manage",
    "suppliers.delete",
    "suppliers.publish",
    "suppliers.assign",
    "products.view",
    "products.manage",
    "products.delete",
    "media.view",
    "media.manage",
    "media.internal",
    "mail.view",
    "mail.send",
    "templates.manage",
    "settings.view",
    "users.manage",
    "kpi.view",
    "blog.manage",
    "blog.publish",
    "blog.expert_review",
    "seo.manage",
    "traffic.view",
    "categories.manage",
    "categories.publish",
    "verifications.view",
    "verifications.inspect",
    "verifications.approve",
    "rfq.manage",
    "sponsored.view",
    "sponsored.requests.manage",
    "sponsored.manage",
    "support.manage",
  ],
  // Quyền nhà cung cấp của kinh doanh chỉ áp dụng cho NCC mình phụ trách:
  // máy chủ kiểm tra thêm phạm vi ở lib/auth/supplier-access.ts.
  sale: [
    "buyers.view",
    "buyers.manage",
    "prospects.manage",
    "suppliers.view",
    "suppliers.manage",
    "suppliers.publish",
    "products.view",
    "products.manage",
    "media.view",
    "media.manage",
    "media.internal",
    "verifications.view",
    "verifications.inspect",
    "verifications.approve",
    "mail.view",
    "mail.send",
    "kpi.view",
    "blog.manage",
    "blog.publish",
    "rfq.manage",
    "sponsored.view",
    "sponsored.requests.manage",
    "settings.view",
    "support.manage",
  ],
  sourcing: [],
  reviewer: [
    "blog.expert_review",
    "suppliers.view",
    "suppliers.manage",
    "suppliers.publish",
    "products.view",
    "products.manage",
    "media.view",
    "media.manage",
    "media.internal",
    "settings.view",
    "categories.view",
    "categories.publish",
    "verifications.view",
    "verifications.inspect",
    "verifications.approve",
    "sponsored.view",
    "sponsored.requests.manage",
  ],
  // Biên tập nội dung chỉ làm blog; không nhận nhà cung cấp tự giao (chỉ vai trò sale nhận).
  // Biên tập viên soạn và đăng bài; không có blog.expert_review nên không tự xác nhận pháp lý/an toàn.
  editor: ["blog.manage", "blog.publish"],
  viewer: VIEW_ONLY,
  supplier: [],
};

/** Trang mở đầu sau khi đăng nhập theo vai trò. */
export function staffHomePath(role: UserRole | string | null | undefined): string {
  if (role === "supplier") return "/supplier/portal";
  if (role === "editor") return "/crm/posts";
  return "/crm/dashboard";
}

export function permissionsFor(role: UserRole): Permission[] {
  return MATRIX[role] ?? []; // Unknown/invalid roles fail closed.
}

export function hasPermission(role: UserRole | null | undefined, perm: Permission): boolean {
  if (!role) return false;
  const perms = permissionsFor(role);
  if (perms.includes(perm)) return true;
  // Quyền `.manage` tự động cấp `.view` trên cùng domain (trừ trường hợp danh sách trắng riêng).
  if (perm.endsWith(".view")) {
    const domain = perm.slice(0, -".view".length);
    return perms.includes(`${domain}.manage` as Permission);
  }
  return false;
}

export function roleLabel(role: UserRole | string): string {
  return ROLES.find((r) => r.value === role)?.label ?? String(role);
}

export function roleMeta(role: UserRole | string) {
  return (
    ROLES.find((r) => r.value === role) ?? {
      value: "viewer" as UserRole,
      label: String(role),
      description: "",
      badge: "bg-ink-200 text-ink-700",
    }
  );
}
