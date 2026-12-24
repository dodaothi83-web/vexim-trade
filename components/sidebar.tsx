"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Boxes,
  CheckCheck,
  Lightbulb,
  BriefcaseBusiness,
  Crown,
  FileCheck2,
  ListTodo,
  Globe2,
  BarChart3,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Newspaper,
  Package,
  PackageSearch,
  Settings2,
  ShieldCheck,
  UploadCloud,
  UserSearch,
  X,
  FolderTree,
  FileQuestion,
  ChartNoAxesColumn,
  Megaphone,
  MessageCircle,
  HandHelping,
  Headset,
  BookOpen,
  ChevronDown,
  FileText,
  LayoutGrid,
  SlidersHorizontal,
} from "lucide-react";

import { logoutAction } from "@/app/auth-actions";
import { hasPermission, roleMeta, type Permission, staffHomePath } from "@/lib/auth/permissions";
import type { UserRole } from "@/lib/types";
import { cx } from "@/components/ui";
import { Logo } from "@/components/brand-logo";

type NavGroup = "today" | "buyers" | "suppliers" | "revenue" | "reports" | "studio" | "content";
const NAV: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  perm?: Permission;
  group: NavGroup;
}[] = [
  // Việc hôm nay: người mua chờ trả lời và thư đến cần xử lý nhanh nhất, rồi danh sách việc.
  { href: "/crm/support", label: "Chat với người mua", icon: Headset, perm: "support.view", group: "today" },
  { href: "/crm/mail", label: "Hộp thư", icon: Mail, perm: "mail.view", group: "today" },
  { href: "/crm/tasks", label: "Việc cần làm", icon: ListTodo, perm: "verifications.view", group: "today" },
  { href: "/crm/dashboard", label: "Tổng quan sàn", icon: LayoutDashboard, group: "today" },
  // Phía người mua: nhu cầu, RFQ, trao đổi trên RFQ và danh sách khách.
  { href: "/crm/sourcing", label: "RFQ công khai", icon: FileQuestion, perm: "rfq.view", group: "buyers" },
  { href: "/crm/managed-rfqs", label: "RFQ qua Vexim", icon: PackageSearch, perm: "rfq.view", group: "buyers" },
  { href: "/crm/rfqs", label: "RFQ trực tiếp", icon: FileText, perm: "rfq.view", group: "buyers" },
  { href: "/crm/messages", label: "Giám sát tin nhắn", icon: MessageCircle, perm: "rfq.view", group: "buyers" },
  { href: "/crm/buyers", label: "Người mua", icon: Globe2, perm: "buyers.view", group: "buyers" },
  { href: "/crm/prospects", label: "Khách hàng mục tiêu", icon: UserSearch, perm: "prospects.manage", group: "buyers" },
  // Phía nhà cung cấp: hồ sơ, sản phẩm và các hàng đợi xác thực.
  { href: "/crm/suppliers", label: "Nhà cung cấp", icon: Package, perm: "suppliers.view", group: "suppliers" },
  { href: "/crm/products", label: "Sản phẩm", icon: Boxes, perm: "products.view", group: "suppliers" },
  { href: "/crm/verifications", label: "Xác thực", icon: ShieldCheck, perm: "verifications.view", group: "suppliers" },
  { href: "/crm/verifications/submissions", label: "Hồ sơ tự gửi", icon: UploadCloud, perm: "verifications.view", group: "suppliers" },
  { href: "/crm/certificates", label: "Giấy tờ & chứng nhận", icon: FileCheck2, perm: "verifications.view", group: "suppliers" },
  // Doanh thu: gói, dịch vụ và đẩy sản phẩm.
  { href: "/crm/plans", label: "Gói thành viên", icon: Crown, perm: "suppliers.view", group: "revenue" },
  { href: "/crm/service-requests", label: "Yêu cầu dịch vụ", icon: BriefcaseBusiness, perm: "suppliers.view", group: "revenue" },
  { href: "/crm/buyer-services", label: "Dịch vụ cho người mua", icon: HandHelping, perm: "rfq.view", group: "revenue" },
  { href: "/crm/sponsored", label: "Đẩy sản phẩm", icon: Megaphone, perm: "sponsored.view", group: "revenue" },
  { href: "/crm/traffic", label: "Lưu lượng truy cập", icon: ChartNoAxesColumn, perm: "traffic.view", group: "reports" },
  { href: "/crm/team", label: "KPI cá nhân", icon: BarChart3, perm: "kpi.view", group: "reports" },
  // Ít dùng hằng ngày: thu gọn mặc định.
  // Quản lý nội dung (Content Studio): chỉ hiện mục đã hoạt động. Thư viện ảnh (Phase 4) chưa có.
  { href: "/crm/content-studio", label: "Tổng quan", icon: LayoutGrid, perm: "blog.manage", group: "studio" },
  { href: "/crm/posts", label: "Bài viết", icon: Newspaper, perm: "blog.manage", group: "studio" },
  { href: "/crm/content-studio/opportunities", label: "Cơ hội nội dung", icon: Lightbulb, perm: "blog.manage", group: "studio" },
  { href: "/crm/content-studio/settings", label: "Cài đặt nội dung", icon: SlidersHorizontal, perm: "seo.manage", group: "studio" },
  // Người duyệt chuyên môn: vào thẳng hàng đợi duyệt kiến thức, không cần quyền quản lý hay Cài đặt.
  { href: "/crm/content-studio/knowledge-review", label: "Kiến thức chờ duyệt", icon: CheckCheck, perm: "blog.expert_review", group: "studio" },
  { href: "/crm/guides", label: "Hướng dẫn", icon: BookOpen, perm: "blog.manage", group: "content" },
  { href: "/crm/categories", label: "Danh mục sản phẩm", icon: FolderTree, perm: "categories.view", group: "content" },
  { href: "/crm/settings", label: "Cài đặt", icon: Settings2, perm: "settings.view", group: "content" },
];
const NAV_GROUPS: { key: NavGroup; label: string; collapsible?: boolean }[] = [
  { key: "today", label: "VIỆC HÔM NAY" },
  { key: "buyers", label: "NGƯỜI MUA & RFQ" },
  { key: "suppliers", label: "NHÀ CUNG CẤP" },
  { key: "revenue", label: "GÓI & DỊCH VỤ" },
  { key: "reports", label: "BÁO CÁO" },
  { key: "studio", label: "QUẢN LÝ NỘI DUNG" },
  { key: "content", label: "NỘI DUNG & CÀI ĐẶT", collapsible: true },
];
const OPEN_GROUPS_KEY = "vxt_crm_nav_open";

export function Sidebar({
  dataMode,
  dataDegraded = false,
  emailMode,
  session,
  permissions,
  unreadMail = 0,
  newBuyers = 0,
  pendingSuppliers = 0,
  waitingSupplierSignups = 0,
  pendingProducts = 0,
  pendingReviews = 0,
  pendingSubmissions = 0,
  pendingCertificates = 0,
  pendingSponsoredRequests = 0,
  pendingSourcing = 0,
  newManagedRfqs = 0,
  pendingSupport = 0,
  pendingPlanUpgrades = 0,
  pendingServiceRequests = 0,
}: {
  dataMode: "supabase" | "local";
  dataDegraded?: boolean;
  emailMode: "resend" | "local";
  /** Số thư đến chưa đọc — badge ở menu Hộp thư */
  unreadMail?: number;
  /** Buyer mới (giai đoạn lead) chưa xử lý — badge ở menu Buyer */
  newBuyers?: number;
  /** Tài khoản nhà cung cấp chờ Vexim xác nhận quyền cổng — badge ở menu Nhà cung cấp */
  pendingSuppliers?: number;
  /** Tài khoản nhà cung cấp đã đăng ký, chưa nộp hồ sơ: đang chờ phía họ, hiện badge xám bên cạnh. */
  waitingSupplierSignups?: number;
  /** Sản phẩm nhà cung cấp đã gửi, chờ kiểm nội dung — badge ở menu Sản phẩm */
  pendingProducts?: number;
  /** Đợt kiểm đã nộp, chờ người duyệt — badge ở menu Xác minh */
  pendingReviews?: number;
  /** Hồ sơ nhà cung cấp tự gửi đang chờ đối chiếu — badge ở menu Hồ sơ nhà cung cấp tự gửi */
  pendingSubmissions?: number;
  /** Giấy chứng nhận NCC đã tải, chờ duyệt — badge ở menu Giấy tờ & chứng nhận */
  pendingCertificates?: number;
  /** Yêu cầu đẩy sản phẩm mới chờ liên hệ; null nếu chưa đếm được. */
  pendingSponsoredRequests?: number | null;
  pendingSourcing?: number | null;
  newManagedRfqs?: number;
  /** Cuộc chat người mua nhắn Vexim mà nhân viên chưa đọc — badge ở menu Chat với người mua */
  pendingSupport?: number;
  /** Yêu cầu nâng gói mới chưa nhận xử lý — badge ở menu Gói thành viên */
  pendingPlanUpgrades?: number;
  /** Yêu cầu dịch vụ khác (không phải nâng gói) mới chưa nhận xử lý — badge ở menu Yêu cầu dịch vụ */
  pendingServiceRequests?: number;
  session: { name: string; email: string; role: UserRole };
  permissions: Permission[];
}) {
  const pathname = usePathname();
  // Những trang phụ vẫn đánh dấu mục cha, dù không chiếm riêng một dòng menu.
  const navPath = pathname === "/crm/templates" ? "/crm/settings" : pathname;
  const pathActiveHref = NAV.map((i) => i.href)
    .filter((href) => navPath === href || navPath.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];
  // Trang chi tiết RFQ dùng chung đường dẫn /crm/rfqs/[id]; trang tự báo mục menu qua data-crm-nav.
  const [pageNav, setPageNav] = useState<{ path: string; href: string } | null>(null);
  useEffect(() => {
    const href = document.querySelector<HTMLElement>("[data-crm-nav]")?.dataset.crmNav;
    setPageNav(href && NAV.some((i) => i.href === href) ? { path: pathname, href } : null);
  }, [pathname]);
  const activeHref = pageNav?.path === pathname ? pageNav.href : pathActiveHref;
  const [open, setOpen] = useState(false);
  // Nhóm thu gọn: người dùng mở thì nhớ trong trình duyệt này; đang ở trang trong nhóm thì luôn mở.
  const [openGroups, setOpenGroups] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(OPEN_GROUPS_KEY) ?? "[]");
      if (Array.isArray(saved)) setOpenGroups(saved.filter((key): key is string => typeof key === "string"));
    } catch { /* không có bộ nhớ trình duyệt thì giữ mặc định */ }
  }, []);
  const toggleGroup = (key: string) => setOpenGroups((current) => {
    const next = current.includes(key) ? current.filter((k) => k !== key) : [...current, key];
    try { window.localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(next)); } catch { /* bỏ qua */ }
    return next;
  });

  const visibleGroups = NAV_GROUPS.map((group) => ({
    group,
    items: NAV.filter((item) => item.group === group.key && (!item.perm || permissions.includes(item.perm) || hasPermission(session.role, item.perm)) &&
      // Tổng quan sàn chỉ hiện cho vai trò lấy nó làm trang mở đầu.
      (item.href !== "/crm/dashboard" || staffHomePath(session.role) === "/crm/dashboard")),
  })).filter(({ items }) => items.length > 0);

  const body = (
    <>
      <div className="flex items-center gap-2.5 px-5 py-4">
        <Logo tone="white" className="h-[68px] w-[68px]" />
        <div className="min-w-0">
          <p className="truncate text-[15px] leading-tight font-black tracking-tight text-white">
            VEXIM TRADE
          </p>
          <p className="text-[11px] text-brand-200/80">Điều hành sàn TMĐT B2B</p>
        </div>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-1">
        {visibleGroups.map(({ group, items }) => {
          // Vai trò chỉ có nhóm này (biên tập nội dung) hoặc đang ở trang trong nhóm thì không thu gọn.
          const expanded = !group.collapsible || visibleGroups.length === 1 || openGroups.includes(group.key) || items.some((item) => item.href === activeHref);
          const listId = `crm-nav-${group.key}`;
          return (
            <div key={group.key}>
              {group.collapsible ? (
                <button type="button" onClick={() => toggleGroup(group.key)} aria-expanded={expanded} aria-controls={listId}
                  className="mb-1.5 flex w-full items-center justify-between rounded-md px-3 text-[10px] font-bold tracking-[0.15em] text-brand-200/50 transition hover:text-brand-100">
                  {group.label}
                  <ChevronDown className={cx("h-3.5 w-3.5 transition", expanded ? "rotate-180" : "")} aria-hidden="true" />
                </button>
              ) : <p className="mb-1.5 px-3 text-[10px] font-bold tracking-[0.15em] text-brand-200/50">{group.label}</p>}
              {expanded && <div id={listId} className="space-y-0.5">
                {items.map((item) => {
                  const active = item.href === activeHref;
                  const Icon = item.icon;
                  // Badge = số việc đang chờ đúng khu vực đó, chỉ hiện số (như số thư chưa đọc); ý nghĩa nằm ở title.
                  const badge = item.href === "/crm/mail" ? (unreadMail > 0 ? { text: String(unreadMail), title: "Thư đến chưa đọc" } : null)
                    : item.href === "/crm/sourcing" ? (pendingSourcing === null ? { text: "!", title: "Chưa tải được RFQ chung chờ duyệt" } : pendingSourcing > 0 ? { text: String(pendingSourcing), title: "RFQ chung chờ duyệt đăng" } : null)
                    : item.href === "/crm/managed-rfqs" ? (newManagedRfqs > 0 ? { text: String(newManagedRfqs), title: "RFQ qua Vexim chưa tư vấn" } : null)
                    : item.href === "/crm/support" ? (pendingSupport > 0 ? { text: String(pendingSupport), title: "Người mua đang chờ trả lời" } : null)
                    : item.href === "/crm/buyers" ? (newBuyers > 0 ? { text: String(newBuyers), title: "Người mua mới chưa xử lý" } : null)
                    : item.href === "/crm/suppliers" ? (pendingSuppliers > 0 ? { text: String(pendingSuppliers), title: "Hồ sơ nhà cung cấp chờ xác nhận quyền cổng" } : null)
                    : item.href === "/crm/plans" ? (pendingPlanUpgrades > 0 ? { text: String(pendingPlanUpgrades), title: "Nhà cung cấp xin nâng gói, chưa nhận xử lý" } : null)
                    : item.href === "/crm/service-requests" ? (pendingServiceRequests > 0 ? { text: String(pendingServiceRequests), title: "Yêu cầu dịch vụ mới chưa nhận xử lý" } : null)
                    : item.href === "/crm/products" ? (pendingProducts > 0 ? { text: String(pendingProducts), title: "Sản phẩm chờ duyệt" } : null)
                    : item.href === "/crm/verifications" ? (pendingReviews > 0 ? { text: String(pendingReviews), title: "Đợt kiểm chờ duyệt" } : null)
                    : item.href === "/crm/verifications/submissions" ? (pendingSubmissions > 0 ? { text: String(pendingSubmissions), title: "Hồ sơ nhà cung cấp tự gửi chờ đối chiếu" } : null)
                    : item.href === "/crm/certificates" ? (pendingCertificates > 0 ? { text: String(pendingCertificates), title: "Giấy chứng nhận chờ duyệt" } : null)
                    : item.href === "/crm/sponsored" ? (pendingSponsoredRequests === null ? { text: "!", title: "Chưa tải được yêu cầu đẩy sản phẩm" } : pendingSponsoredRequests > 0 ? { text: String(pendingSponsoredRequests), title: "Yêu cầu đẩy sản phẩm mới" } : null)
                    : null;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cx(
                        "flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] font-medium transition focus-visible:-outline-offset-2",
                        active
                          ? "bg-white/12 text-white shadow-sm"
                          : "text-brand-100/70 hover:bg-white/7 hover:text-white",
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.href === "/crm/suppliers" && waitingSupplierSignups > 0 && (
                        <span className="rounded-full border border-brand-200/40 px-1.5 py-0.5 text-[10px] font-semibold text-brand-100/80"
                          title="Tài khoản đã đăng ký, đang chờ nhà cung cấp nộp hồ sơ (hệ thống tự gửi email nhắc)"
                          aria-label={`Tài khoản đã đăng ký, chờ nhà cung cấp nộp hồ sơ: ${waitingSupplierSignups}`}>
                          {waitingSupplierSignups}
                        </span>
                      )}
                      {badge && (
                        <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-ink-900" title={badge.title} aria-label={badge.text === "!" ? badge.title : `${badge.title}: ${badge.text}`}>
                          {badge.text}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3">
        {/* Trạng thái hệ thống: nói thẳng khi email hoặc CSDL chưa sẵn sàng, để không ai
            tưởng thông báo đã gửi trong khi máy chủ chỉ ghi log. */}
        {(emailMode === "local" || dataMode === "local" || dataDegraded) && (
          <div className="mb-2 rounded-lg border border-amber-300/40 bg-amber-400/10 px-2.5 py-2 text-[11px] leading-4 text-amber-100">
            {dataDegraded && <p>CSDL đang gián đoạn, dữ liệu có thể chưa cập nhật.</p>}
            {!dataDegraded && dataMode === "local" && <p>Đang chạy dữ liệu cục bộ, không phải dữ liệu thật.</p>}
            {emailMode === "local" && <p>Chưa có RESEND_API_KEY: email thông báo chỉ ghi log, không gửi thật.</p>}
          </div>
        )}
        {/* Người dùng đang đăng nhập */}
        <div className="mb-2 flex items-center gap-2 rounded-lg bg-white/5 px-2 py-2">
          {/* Bấm vào thẻ tên mình => mở Hồ sơ của tôi */}
          <Link
            href="/crm/settings/profile"
            onClick={() => setOpen(false)}
            title="Hồ sơ của tôi"
            className="-my-1 flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 pr-1 pl-0 transition hover:bg-white/10"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[12px] font-bold text-white">
              {initials(session.name || session.email)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-semibold text-white">
                {session.name || session.email}
              </span>
              <span className="mt-0.5 flex items-center gap-1 text-[10.5px] text-brand-200/80">
                <ShieldCheck className="h-3 w-3" />
                {roleMeta(session.role).label}
              </span>
            </span>
          </Link>
          <form action={logoutAction}>
            <button
              type="submit"
              title="Đăng xuất"
              className="rounded-md p-1.5 text-brand-200/70 transition hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>

      </div>
    </>
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed top-3 left-3 z-40 rounded-lg bg-ink-900 p-2 text-white shadow-lg lg:hidden"
        aria-label="Mở menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col bg-gradient-to-b from-ink-900 via-ink-900 to-brand-900 lg:flex">
        {body}
      </aside>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="animate-fade absolute inset-0 bg-ink-900/50"
            onClick={() => setOpen(false)}
          />
          <aside className="animate-pop absolute inset-y-0 left-0 flex w-64 flex-col bg-gradient-to-b from-ink-900 via-ink-900 to-brand-900">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute top-4 right-3 rounded-md p-1 text-brand-200"
              aria-label="Đóng menu"
            >
              <X className="h-5 w-5" />
            </button>
            {body}
          </aside>
        </div>
      )}
    </>
  );
}

function initials(text: string): string {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase();
}
