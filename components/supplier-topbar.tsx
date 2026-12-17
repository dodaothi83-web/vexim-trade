"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Bell, BellRing, Building2, CheckCheck, ChevronDown, Globe, LogOut } from "lucide-react";

import { fill } from "@/lib/i18n/format";
import { markAllSupplierNoticesReadAction, markSupplierNoticeReadAction } from "@/app/supplier/portal/notice-actions";
import { logoutAction } from "@/app/auth-actions";
import { LocaleSwitch } from "@/components/locale-switch";
import type { StorefrontStatus } from "@/lib/supplier-portal/storefront-status";
import type { ShellMessages } from "@/lib/i18n/portal/shell";
import type { Locale } from "@/lib/i18n/config";

type NoticeItem = {
  key: string;
  title: string;
  detail?: string;
  at: string;
  read: boolean;
  kind?: string;
  /** Trang đúng để xử lý thông báo; thiếu thì quay về tổng quan cổng. */
  href?: string;
};

/** Nhịp làm mới chuông. Đủ nhanh để thấy việc mới mà không đập CSDL liên tục. */
const POLL_MS = 20_000;

function when(iso: string, intl: string) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  return at.toLocaleString(intl, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
}

function NoticeIcon({ kind, unread }: { kind?: string; unread: boolean }) {
  const tone = kind === "rfq" ? "bg-brand-50 text-brand-700"
    : kind === "verification" ? "bg-emerald-50 text-emerald-700"
    : kind === "contact" ? "bg-sky-50 text-sky-700"
    : kind === "product" ? "bg-amber-50 text-amber-800" : "bg-ink-100 text-ink-700";
  return <span className={`relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone}`}>
    <Bell className="h-4 w-4" aria-hidden="true" />
    {unread && <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-brand-600 ring-2 ring-white" aria-hidden="true" />}
  </span>;
}

/** Doanh nghiệp đang quản lý, hiện ở bên trái thanh trên. */
export interface TopbarCompany {
  name: string;
  status: StorefrontStatus;
  /** Chỉ có khi gian hàng đang công khai. */
  publicUrl: string | null;
}

/** Tài khoản đang đăng nhập, chỉ hiện trong menu thả xuống. */
export interface TopbarAccount {
  name: string | null;
  email: string;
  /** Mục Thông tin doanh nghiệp cần cổng đã được mở, như menu trái. */
  showCompanyDetails: boolean;
}

const DOT: Record<StorefrontStatus["tone"], string> = {
  success: "bg-emerald-500",
  warning: "bg-amber-500",
  muted: "bg-ink-400",
};

function initials(text: string): string {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase();
}

/**
 * Thanh trên của cổng nhà cung cấp. Thông báo nằm gọn trong chuông: huy hiệu số chưa đọc
 * và danh sách mở ra tại chỗ. Không có trang thông báo riêng, không có dải trạng thái
 * thông báo nào khác trên trang.
 *
 * Chuông tự làm mới (20 giây một lần khi tab đang hiện, và ngay khi quay lại tab), nên
 * quyết định mới hiện ra mà nhà cung cấp không phải tải lại trang. Tiêu đề thông báo
 * mở đúng trang cần xử lý; bấm ra ngoài hoặc nhấn Esc thì danh sách tự đóng.
 *
 * Từ 8/12/2026 thanh trên tách hai vùng: bên trái là doanh nghiệp đang quản lý (tên, chấm
 * trạng thái gian hàng, nút mở trang công khai), bên phải là ngôn ngữ, chuông và menu tài
 * khoản. Tên và email người dùng chỉ hiện khi mở menu tài khoản.
 */
export function SupplierTopbar({
  messages,
  lang,
  intl,
  company,
  account,
}: {
  /** Nhãn chuông và công tắc ngôn ngữ; layout đọc từ từ điển theo cookie. */
  messages: ShellMessages;
  lang: Locale;
  /** Mã ngôn ngữ cho `Intl` (ngày tháng của thông báo). */
  intl: string;
  company?: TopbarCompany;
  account?: TopbarAccount;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const previousRfqs = useRef<number | null>(null);
  const [items, setItems] = useState<NoticeItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [readsKnown, setReadsKnown] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [fresh, setFresh] = useState(false);
  const previousUnread = useRef<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/supplier-portal/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const nextUnread = Number(data.unread) || 0;
      const pendingRfqs = data.rfqsKnown === false ? null : Math.max(0, Number(data.pendingRfqs) || 0);
      window.dispatchEvent(new CustomEvent("vexim:supplier-rfqs", { detail: { count: pendingRfqs } }));
      if (pendingRfqs !== null && previousRfqs.current !== null && pendingRfqs !== previousRfqs.current) router.refresh();
      previousRfqs.current = pendingRfqs;
      // Nhảy số mới thì nháy chuông một nhịp để người dùng biết vừa có thay đổi.
      if (previousUnread.current !== null && nextUnread > previousUnread.current) {
        setFresh(true);
        window.setTimeout(() => setFresh(false), 4000);
      }
      previousUnread.current = nextUnread;
      setItems(Array.isArray(data.items) ? data.items : []);
      setUnread(nextUnread);
      setReadsKnown(data.readsKnown !== false);
      setLoaded(true);
    } catch {
      /* chuông im lặng khi không đọc được */
    }
  }, [router]);

  // Tự làm mới: theo nhịp khi tab đang hiện, và ngay lập tức khi quay lại tab.
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    const onFocus = () => void load();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  // Đổi trang thì đóng danh sách, tránh panel treo lại trên trang mới.
  useEffect(() => { setOpen(false); }, [pathname]);

  // Esc để đóng, và bấm ra ngoài panel cũng đóng (ngoài lớp phủ toàn màn hình).
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    const onPointer = (event: PointerEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  async function markRead(key: string) {
    const target = items.find((n) => n.key === key);
    if (!target || target.read) return;
    setSaving(key);
    setItems((prev) => prev.map((n) => (n.key === key ? { ...n, read: true } : n)));
    setUnread((n) => Math.max(0, n - 1));
    try {
      const form = new FormData();
      form.set("notice_key", key);
      await markSupplierNoticeReadAction(form);
    } catch {
      // Lưu không được thì tải lại để chuông không hiện trạng thái sai.
      void load();
    } finally {
      setSaving(null);
    }
  }

  async function markAllRead() {
    if (!unread || savingAll) return;
    setSavingAll(true);
    setItems((prev) => prev.map((notice) => ({ ...notice, read: true })));
    setUnread(0);
    try {
      await markAllSupplierNoticesReadAction();
      await load();
    } catch {
      void load();
    } finally {
      setSavingAll(false);
    }
  }

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next) await load();
  }

  return <header lang={lang} className="sticky top-0 z-30 border-b border-ink-200 bg-white/95 backdrop-blur">
    <div className="mx-auto flex h-[60px] w-full max-w-[1500px] items-center gap-3 pr-3 pl-16 sm:pr-6 lg:h-16 lg:pr-8 lg:pl-8">
      <div className="min-w-0 flex-1">
        {company && <>
          <div className="flex min-w-0 items-center gap-1">
            <p className="truncate text-[15px] leading-5 font-semibold text-ink-900" title={company.name}>{company.name}</p>
            {company.publicUrl && <Link prefetch={false} href={company.publicUrl} target="_blank" rel="noopener noreferrer"
              aria-label={messages.header.viewPublicPage} title={messages.header.viewPublicPage}
              className="shrink-0 rounded-md p-1 text-ink-400 transition hover:bg-ink-100 hover:text-brand-700">
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>}
          </div>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] leading-4 text-ink-500">
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[company.status.tone]}`} aria-hidden="true" />
            <span className="truncate">{messages.header.status[company.status.key]}</span>
          </p>
        </>}
      </div>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
      {/* Về website công khai: trên đó header có nút "Trang quản trị" để quay lại cổng. */}
      <Link prefetch={false} href={lang === "vi" ? "/?lang=vi" : "/"}
        title={messages.topbar.website} aria-label={messages.topbar.website}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-ink-600 transition hover:bg-ink-100 hover:text-brand-700">
        <Globe className="h-4 w-4" aria-hidden="true" /><span className="hidden md:inline">{messages.topbar.website}</span>
      </Link>
      <div className="hidden sm:block"><LocaleSwitch locale={lang} label={messages.topbar.language} /></div>
      <div className="relative">
        <button type="button" onClick={() => void toggle()} aria-expanded={open}
          aria-label={
            loaded && unread
              ? fill(messages.topbar.notificationsUnread, { count: unread })
              : messages.topbar.notifications
          }
          className={`relative flex h-9 w-9 items-center justify-center rounded-lg transition hover:bg-ink-100 hover:text-ink-900 ${open ? "bg-ink-100 text-ink-900" : "text-ink-600"}`}>
          {loaded && unread > 0 ? <BellRing className="h-5 w-5" aria-hidden="true" /> : <Bell className="h-5 w-5" aria-hidden="true" />}
          {loaded && unread > 0 && <span className={`absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-ink-900 ${fresh ? "animate-pulse ring-2 ring-amber-200" : ""}`}>
            {unread > 9 ? "9+" : unread}
          </span>}
        </button>

        {open && <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} aria-hidden="true" />
          <div ref={panelRef} className="fixed inset-x-3 top-[60px] z-20 overflow-hidden rounded-xl border border-ink-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-[380px]">
            <div className="flex items-center justify-between gap-2 border-b border-ink-200 px-4 py-3">
              <span className="text-[13px] font-bold text-ink-900">{messages.topbar.notifications}</span>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-ink-500">
                  {!loaded
                    ? messages.topbar.loading
                    : !readsKnown
                      ? messages.topbar.readsUnknown
                      : unread
                        ? fill(messages.topbar.unreadCount, { count: unread })
                        : messages.topbar.allRead}
                </span>
                {loaded && readsKnown && unread > 0 && (
                  <button type="button" onClick={() => void markAllRead()} disabled={savingAll}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline disabled:opacity-50">
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {savingAll ? messages.topbar.saving : messages.topbar.markAllRead}
                  </button>
                )}
              </div>
            </div>

            {items.length ? <ul className="max-h-[min(60vh,420px)] divide-y divide-ink-100 overflow-y-auto">
              {items.map((n) => {
                const isUnread = !n.read && readsKnown;
                return <li key={n.key} className={isUnread ? "bg-brand-50/40" : ""}>
                  <div className="flex items-start gap-3 px-4 py-3 transition hover:bg-brand-50/60">
                    <NoticeIcon kind={n.kind} unread={isUnread} />
                    <div className="min-w-0 flex-1">
                      <Link href={n.href || "/supplier/portal"}
                        onClick={() => { setOpen(false); if (!n.read) void markRead(n.key); }}
                        className="block text-[12.5px] leading-5 font-semibold text-ink-900 hover:text-brand-700 hover:underline">
                        {n.title}
                      </Link>
                      {n.detail && <p className="mt-0.5 text-[11.5px] leading-5 text-ink-600">{n.detail}</p>}
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <span className="text-[10.5px] text-ink-400">{when(n.at, intl)}</span>
                        {isUnread && <button type="button" onClick={() => void markRead(n.key)} disabled={savingAll || saving === n.key}
                          className="text-[10.5px] font-semibold text-ink-500 hover:underline disabled:opacity-50">
                          {saving === n.key ? messages.topbar.saving : messages.topbar.markRead}
                        </button>}
                      </div>
                    </div>
                  </div>
                </li>;
              })}
            </ul> : <p className="px-4 py-10 text-center text-[12px] text-ink-500">
              {loaded ? messages.topbar.empty : messages.topbar.loadingNotifications}
            </p>}

            <p className="border-t border-ink-200 bg-ink-50 px-4 py-2.5 text-[10.5px] leading-4 text-ink-500">
              {messages.topbar.footerHint}
            </p>
          </div>
        </>}
      </div>
      {account && <AccountMenu account={account} messages={messages} lang={lang} />}
      </div>
    </div>
  </header>;
}

/**
 * Menu tài khoản: avatar chữ cái đầu và mũi tên. Mở ra mới thấy tên, email, Thông tin
 * doanh nghiệp, ngôn ngữ (trên điện thoại, nơi thanh trên không đủ chỗ) và đăng xuất.
 * Chỉ dùng các chức năng đã có; không thêm trang cài đặt mới.
 */
function AccountMenu({ account, messages, lang }: { account: TopbarAccount; messages: ShellMessages; lang: Locale }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const display = account.name || account.email;

  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    const onPointer = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return <div ref={ref} className="relative">
    <button type="button" onClick={() => setOpen((value) => !value)} aria-haspopup="menu" aria-expanded={open}
      aria-label={messages.account.open}
      className={`flex h-9 items-center gap-1 rounded-lg pr-1 pl-0.5 transition hover:bg-ink-100 ${open ? "bg-ink-100" : ""}`}>
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-700 text-[12px] font-semibold text-white" aria-hidden="true">
        {initials(display)}
      </span>
      <ChevronDown className={`h-4 w-4 text-ink-500 transition ${open ? "rotate-180" : ""}`} aria-hidden="true" />
    </button>

    {open && <div role="menu" aria-label={messages.account.open}
      className="absolute right-0 z-20 mt-2 w-[min(18rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-ink-200 bg-white py-1 shadow-xl">
      <div className="border-b border-ink-100 px-4 py-3">
        <p className="truncate text-[13px] font-semibold text-ink-900" title={display}>{display}</p>
        {account.name && <p className="mt-0.5 truncate text-[12px] text-ink-500" title={account.email}>{account.email}</p>}
      </div>
      {account.showCompanyDetails && <Link role="menuitem" href="/supplier/portal/profile" onClick={() => setOpen(false)}
        className="flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-medium text-ink-700 hover:bg-ink-50 hover:text-ink-900">
        <Building2 className="h-4 w-4 text-ink-400" aria-hidden="true" />{messages.nav.profile}
      </Link>}
      <div className="flex items-center justify-between gap-3 px-4 py-2 sm:hidden">
        <span className="text-[13px] font-medium text-ink-700">{messages.topbar.language}</span>
        <LocaleSwitch locale={lang} label={messages.topbar.language} />
      </div>
      <form action={logoutAction} className="mt-1 border-t border-ink-100 pt-1">
        <button type="submit" role="menuitem"
          className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] font-medium text-ink-700 hover:bg-ink-50 hover:text-ink-900">
          <LogOut className="h-4 w-4 text-ink-400" aria-hidden="true" />{messages.account.signOut}
        </button>
      </form>
    </div>}
  </div>;
}
