import { safeNextPath } from "@/lib/buyer/next-path";

/**
 * Đích quay lại sau khi nhà cung cấp đăng nhập, vd. bấm "Đăng nhập để mở RFQ" trên trang Yêu cầu
 * mua hàng công khai thì đăng nhập xong về đúng bài đó trong cổng (/supplier/portal/board#post-…)
 * thay vì trang tổng quan.
 *
 * Chỉ nhận đường dẫn nội bộ nằm trong cổng nhà cung cấp, và chỉ dùng khi tài khoản vừa đăng nhập
 * đã được máy chủ đưa về cổng NCC (vai trò supplier). Nhân viên và người mua không bao giờ bị đổi
 * đích; quyền xem từng trang vẫn do chính trang trong cổng kiểm lại.
 */
const PORTAL = "/supplier/portal";

export function supplierNextPath(raw: unknown): string | null {
  const next = safeNextPath(raw);
  if (!next || next.length > 500) return null;
  const path = next.split(/[?#]/, 1)[0];
  return path === PORTAL || path.startsWith(`${PORTAL}/`) ? next : null;
}

/** `home` là đích máy chủ chọn theo vai trò; chỉ đổi khi đó là cổng NCC. */
export function supplierLoginTarget(home: string, rawNext: unknown): string {
  if (home !== PORTAL) return home;
  return supplierNextPath(rawNext) ?? home;
}
