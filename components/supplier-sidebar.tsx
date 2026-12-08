"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  BriefcaseBusiness,
  Building2,
  ChartNoAxesColumn,
  FolderTree,
  MessageCircle,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Package,
  ShieldCheck,
  Store,
  X,
  BookOpen,
  Megaphone,
} from "lucide-react";

import { logoutAction } from "@/app/auth-actions";
import { cx } from "@/components/ui";
import { Logo } from "@/components/brand-logo";
import type { AuthMessages } from "@/lib/i18n/auth";
import type { ShellMessages } from "@/lib/i18n/portal/shell";
import type { Locale } from "@/lib/i18n/config";

/**
 * Menu trái của cổng nhà cung cấp. Dùng đúng khung, màu và nhịp của menu CRM
 * (`components/sidebar.tsx`) để hai bên đọc như một hệ thống, khác nhau ở mục menu.
 *
 * Tài khoản chưa nộp hồ sơ hoặc chưa được mở quyền chỉ thấy mục Hồ sơ doanh nghiệp:
 * hiện các mục còn lại rồi bấm vào bị đá về trang chờ là trải nghiệm tệ.
 */
/**
 * Menu đọc nhãn từ từ điển (`shell.nav.*`) nên không còn chuỗi viết cứng ở đây: thêm một
 * mục mới là thêm một khoá, không phải sửa hai ngôn ngữ ở hai nơi.
 */
const NAV: {
  href: string;
  labelKey: keyof ShellMessages["nav"];
  icon: typeof LayoutDashboard;
  group: "shop" | "work" | "grow" | "account";
  /** Chỉ hiện khi cổng đã được Vexim mở quyền. */
  needsApproval?: boolean;
  /** Trang con nằm ở đường dẫn khác nhưng vẫn thuộc mục này. */
  alsoActive?: string[];
}[] = [
  // Công việc hằng ngày lên đầu: tổng quan, tin nhắn người mua, RFQ cần báo giá.
  { href: "/supplier/portal", labelKey: "overview", icon: LayoutDashboard, group: "work" },
  { href: "/supplier/portal/messages", labelKey: "messages", icon: MessageCircle, group: "work", needsApproval: true },
  { href: "/supplier/portal/rfqs", labelKey: "rfqs", icon: Mail, group: "work", needsApproval: true },
  { href: "/supplier/portal/storefront", labelKey: "storefront", icon: Store, group: "shop", needsApproval: true },
  // Trung tâm xác thực gom giấy tờ, chứng nhận, lịch sử xuất khẩu và nhà máy; từng mục mở bằng tab trong trang.
  { href: "/supplier/portal/verification", labelKey: "verificationCenter", icon: ShieldCheck, group: "shop", needsApproval: true,
    alsoActive: ["/supplier/portal/documents"] },
  { href: "/supplier/portal/products", labelKey: "products", icon: Package, group: "shop", needsApproval: true },
  { href: "/supplier/portal/categories", labelKey: "categories", icon: FolderTree, group: "shop", needsApproval: true },
  { href: "/supplier/portal/traffic", labelKey: "traffic", icon: ChartNoAxesColumn, group: "shop", needsApproval: true },
  // Dịch vụ tư vấn của Vexim nằm sau việc hằng ngày để không chen vào phần làm việc chính.
  { href: "/supplier/portal/services", labelKey: "services", icon: BriefcaseBusiness, group: "grow", needsApproval: true },
  // Lối vào trang Đẩy sản phẩm (8/12/2026). Trang vẫn đóng mua gói; menu chỉ giúp NCC xem điều kiện để chuẩn bị.
  { href: "/supplier/portal/boost", labelKey: "boost", icon: Megaphone, group: "grow", needsApproval: true },
  { href: "/supplier/portal/profile", labelKey: "profile", icon: Building2, group: "account", needsApproval: true },
  // Hướng dẫn mở cả khi hồ sơ đang chờ duyệt: bài "Bắt đầu" giúp điền hồ sơ đúng ngay lần đầu.
  { href: "/supplier/portal/huong-dan", labelKey: "guides", icon: BookOpen, group: "account" },
];

const NAV_GROUPS = ["work", "shop", "grow", "account"] as const;

export function SupplierSidebar({
  supplierName,
  email,
  userName,
  approved,
  publicUrl,
  messages,
  lang,
}: {
  supplierName: string;
  email: string;
  userName?: string | null;
  approved: boolean;
  publicUrl?: string | null;
  partner?: boolean;
  /** Nhãn menu và khung, do layout đọc từ từ điển theo cookie ngôn ngữ. */
  messages: ShellMessages;
  lang: Locale;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [pendingRfqs, setPendingRfqs] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    const update = (event: Event) => setPendingRfqs((event as CustomEvent<{ count: number | null }>).detail.count);
    window.addEventListener("vexim:supplier-rfqs", update);
    return () => window.removeEventListener("vexim:supplier-rfqs", update);
  }, []);
  // Số cuộc trò chuyện có tin chưa đọc; hỏi lại mỗi phút khi tab đang mở.
  const [unreadChats, setUnreadChats] = useState(0);
  useEffect(() => {
    if (!approved) return;
    let alive = true;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      const res = await fetch("/api/chat?side=supplier&peek=1", { cache: "no-store" }).catch(() => null);
      if (alive && res?.ok) setUnreadChats(((await res.json()) as { unread?: number }).unread ?? 0);
    };
    // Trang Tin nhắn đang mở báo số mới ngay khi đọc xong một cuộc, khỏi chờ tới phút sau.
    const onUnread = (event: Event) => {
      const detail = (event as CustomEvent<{ side?: string; unread?: number }>).detail;
      if (alive && detail?.side === "supplier" && typeof detail.unread === "number") setUnreadChats(detail.unread);
    };
    void load();
    const timer = window.setInterval(load, 60_000);
    window.addEventListener("vexim:chat-unread", onUnread);
    return () => { alive = false; window.clearInterval(timer); window.removeEventListener("vexim:chat-unread", onUnread); };
  }, [approved, pathname]);
  // Mỗi mục là một trang thật; mục dài nhất khớp tiền tố đường dẫn sẽ được chọn.
  const under = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const activeHref = NAV.flatMap((item) => [item.href, ...(item.alsoActive ?? [])].filter((href) => href !== "/supplier/portal" && under(href))
      .map((href) => ({ item: item.href, length: href.length })))
    .sort((a, b) => b.length - a.length)[0]?.item ?? (pathname === "/supplier/portal" ? "/supplier/portal" : undefined);

  const body = (
    <>
      <div className="flex items-center gap-2.5 px-5 py-5">
        <Logo tone="white" className="h-[68px] w-[68px]" />
        <div className="min-w-0">
          <p className="truncate text-[15px] leading-tight font-black tracking-tight text-white">VEXIM TRADE</p>
          <p className="text-[11px] text-brand-200/80">{messages.portalName}</p>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-1">
        {NAV_GROUPS.map((group) => {
          const items = NAV.filter((item) => item.group === group && (!item.needsApproval || approved));
          if (!items.length) return null;
          return (
            <div key={group}>
              <p className="mb-1.5 px-3 text-[10px] font-bold tracking-[0.15em] text-brand-200/50">{messages.groups[group]}</p>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = activeHref === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cx(
                        "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13.5px] font-medium",
                        active ? "bg-white/12 text-white shadow-sm" : "text-brand-100/70 hover:bg-white/7 hover:text-white",
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="flex-1 truncate">
                        {messages.nav[item.labelKey]}
                      </span>
                      {approved && item.href === "/supplier/portal/messages" && unreadChats > 0 &&
                        <span className="rounded-full bg-rose-500 px-1.5 text-[11px] font-bold text-white">{unreadChats > 99 ? "99+" : unreadChats}</span>}
                      {approved && item.href === "/supplier/portal/rfqs" && pendingRfqs === null && <span title={messages.topbar.rfqsUnknown} className="font-bold text-amber-300">!</span>}
                      {approved && item.href === "/supplier/portal/rfqs" && typeof pendingRfqs === "number" && pendingRfqs > 0 &&
                        <span className="rounded-full bg-amber-300 px-1.5 text-[11px] font-bold text-ink-900">{pendingRfqs > 99 ? "99+" : pendingRfqs}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3">
        {publicUrl && (
          <Link prefetch={false}
            href={publicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mb-2 flex items-center gap-2 rounded-lg bg-white/5 px-2.5 py-2 text-[11.5px] font-semibold text-brand-100 transition hover:bg-white/10 hover:text-white"
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            {messages.sidebar.viewPublicPage}
          </Link>
        )}
        <div className="mb-2 rounded-lg bg-white/5 px-2.5 py-2">
          <p className="flex items-center gap-1.5 text-[10.5px] font-semibold tracking-wide text-brand-200/80">
            <ShieldCheck className="h-3 w-3" />
            {approved ? messages.sidebar.portalOpen : messages.sidebar.awaitingReview}
          </p>
          <p className="mt-0.5 truncate text-[12.5px] font-semibold text-white" title={supplierName}>
            {supplierName}
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[12px] font-bold text-white">
            {initials(userName || email)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] font-semibold text-white">{userName || email}</span>
            <span className="mt-0.5 block truncate text-[10.5px] text-brand-200/80">{email}</span>
          </span>
          <form action={logoutAction}>
            <button
              type="submit"
              title={messages.sidebar.signOut}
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
    <div lang={lang} className="contents">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed top-3 left-3 z-40 rounded-lg bg-ink-900 p-2 text-white shadow-lg lg:hidden"
        aria-label={messages.sidebar.openMenu}
      >
        <Menu className="h-5 w-5" />
      </button>

      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col bg-gradient-to-b from-ink-900 via-ink-900 to-brand-900 lg:flex">
        {body}
      </aside>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="animate-fade absolute inset-0 bg-ink-900/50" onClick={() => setOpen(false)} />
          <aside className="animate-pop absolute inset-y-0 left-0 flex w-64 flex-col bg-gradient-to-b from-ink-900 via-ink-900 to-brand-900">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute top-4 right-3 rounded-md p-1 text-brand-200"
              aria-label={messages.sidebar.closeMenu}
            >
              <X className="h-5 w-5" />
            </button>
            {body}
          </aside>
        </div>
      )}
    </div>
  );
}

function initials(text: string): string {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase();
}
