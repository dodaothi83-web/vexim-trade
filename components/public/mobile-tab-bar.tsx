"use client";

import { withBuyerLang } from "@/lib/buyer/account-lang";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Home } from "lucide-react";
import { VeximAccountIcon, VeximDocumentIcon, VeximMessagesIcon, VeximPlatformSupportIcon, VeximSourcingRequestIcon } from "@/components/brand/vexim-icons";
import { SOURCING_FORM_HREF } from "@/components/sourcing-link";
import { cx } from "@/components/ui";

/**
 * Thanh menu dưới đáy trên điện thoại (chủ dự án duyệt 04/12/2026), như app: Home, RFQ (bảng yêu cầu
 * mua hàng, thay nút Products từ 17/12/2026), Sourcing (giữa, nổi bật, mở form RFQ), Messages, Account. Thay cho nút chat tròn và thanh "Request a quote"
 * kéo ngang ở trang danh mục. Máy tính và tablet giữ thanh lối tắt bên phải như cũ.
 *
 * Trang chi tiết sản phẩm và trang nhà cung cấp không hiện thanh này: ở đó có thanh hai nút
 * [Chat] [Request a quote] (components/public/mobile-action-bar.tsx).
 */
export const MOBILE_TAB_BAR_HEIGHT = "3.75rem";

const COPY = {
  en: { nav: "Main menu", home: "Home", rfqs: "RFQ", sourcing: "Get quotes", messages: "Messages", account: "Account",
    supplierMessages: "Supplier messages", support: "Chat with Vexim", unread: "unread" },
  vi: { nav: "Menu chính", home: "Trang chủ", rfqs: "RFQ", sourcing: "Báo giá", messages: "Tin nhắn", account: "Tài khoản",
    supplierMessages: "Tin nhắn nhà cung cấp", support: "Chat với Vexim", unread: "chưa đọc" },
};

/** Trang có thanh hành động riêng (chat + báo giá) thay cho thanh menu. */
export function hasContextualActionBar(pathname: string): boolean {
  return /^\/products\/[^/]+\/[^/]+\/?$/.test(pathname) || /^\/suppliers\/[^/]+\/?$/.test(pathname);
}

const itemClass = "relative flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600";
const tone = (active: boolean) => active ? "text-brand-800" : "text-ink-500";

function Badge({ value }: { value: number }) {
  if (value <= 0) return null;
  return <span aria-hidden="true" className="absolute -right-2.5 -top-1.5 min-w-[17px] rounded-full bg-rose-600 px-1 text-center text-[10px] font-bold leading-[17px] text-white ring-2 ring-white">{value > 99 ? "99+" : value}</span>;
}

function Icon({ children, badge = 0 }: { children: ReactNode; badge?: number }) {
  return <span className="relative flex h-6 w-6 items-center justify-center [&>svg]:h-full [&>svg]:w-full">{children}<Badge value={badge} /></span>;
}

export function MobileTabBar({ pathname, isVi, signedIn, unread, supportUnread, onMessages, onSupport }: {
  pathname: string;
  isVi: boolean;
  signedIn: boolean;
  unread: number;
  supportUnread: number;
  onMessages: () => void;
  onSupport: () => void;
}) {
  const t = COPY[isVi ? "vi" : "en"];
  const [sheet, setSheet] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const lang = isVi ? "?lang=vi" : "";

  useEffect(() => {
    if (!sheet) return;
    const onPointer = (event: PointerEvent) => { if (!sheetRef.current?.contains(event.target as Node)) setSheet(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setSheet(false); };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [sheet]);

  const total = unread + supportUnread;
  const homeActive = pathname === "/";
  // Nút RFQ (17/12/2026, thay nút Sản phẩm): mở bảng yêu cầu mua hàng. Nút giữa "Báo giá" vẫn mở form RFQ.
  const rfqsActive = pathname.startsWith("/buying-requests");
  const accountActive = pathname.startsWith("/buyer") || pathname.startsWith("/sign-in");

  return <div ref={sheetRef} className="md:hidden" data-testid="mobile-tab-bar">
    {/* Tin nhắn gồm hai nơi: nhà cung cấp và đội Vexim; bấm Messages mở lựa chọn ngay trên thanh. */}
    {sheet && <div id="mobile-messages-sheet" className="fixed inset-x-3 z-40 overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-xl shadow-brand-900/15"
      style={{ bottom: `calc(${MOBILE_TAB_BAR_HEIGHT} + env(safe-area-inset-bottom, 0px) + 0.5rem)` }}>
      <button type="button" onClick={() => { setSheet(false); onMessages(); }} aria-haspopup="dialog"
        className="flex h-14 w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-ink-900 active:bg-brand-50">
        <Icon badge={unread}><VeximMessagesIcon size={24} strokeWidth={2.2} className="text-brand-700" /></Icon>{t.supplierMessages}
      </button>
      <button type="button" onClick={() => { setSheet(false); onSupport(); }} aria-haspopup="dialog"
        className="flex h-14 w-full items-center gap-3 border-t border-ink-100 px-4 text-left text-[15px] font-medium text-ink-900 active:bg-brand-50">
        <Icon badge={supportUnread}><VeximPlatformSupportIcon size={24} strokeWidth={2.2} className="text-brand-700" /></Icon>{t.support}
      </button>
    </div>}

    <nav aria-label={t.nav} lang={isVi ? "vi" : "en"}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-200 bg-white pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-4px_16px_rgba(20,40,77,0.06)]">
      <ul className="flex items-stretch" style={{ height: MOBILE_TAB_BAR_HEIGHT }}>
        <li className="flex flex-1"><Link href={`/${lang}`} aria-current={homeActive ? "page" : undefined} className={cx(itemClass, tone(homeActive))}>
          <Icon><Home strokeWidth={2} /></Icon>{t.home}</Link></li>
        <li className="flex flex-1"><Link href={`/buying-requests${lang}`} aria-current={rfqsActive ? "page" : undefined} data-testid="mobile-tab-rfqs" className={cx(itemClass, tone(rfqsActive))}>
          <Icon><VeximDocumentIcon size={24} strokeWidth={2.2} /></Icon>{t.rfqs}</Link></li>
        <li className="flex flex-1">
          <Link href={`${SOURCING_FORM_HREF}${lang}`} className={cx(itemClass, "text-brand-800")}>
              {/* Nút giữa nổi bật: nền navy, nhô nhẹ lên trên thanh. */}
              <span className="-mt-5 mb-0.5 flex h-12 w-12 items-center justify-center rounded-full bg-brand-700 text-white shadow-lg shadow-brand-900/25 ring-4 ring-white">
                <VeximSourcingRequestIcon size={24} strokeWidth={2.2} />
              </span>
              <span className="font-semibold">{t.sourcing}</span>
            </Link>
        </li>
        <li className="flex flex-1"><button type="button" onClick={() => setSheet((v) => !v)} aria-expanded={sheet} aria-controls="mobile-messages-sheet"
          aria-label={total > 0 ? `${t.messages}, ${total} ${t.unread}` : t.messages} className={cx(itemClass, tone(sheet))}>
          <Icon badge={total}><VeximMessagesIcon size={24} strokeWidth={2.2} /></Icon>{t.messages}</button></li>
        <li className="flex flex-1"><Link href={withBuyerLang(signedIn ? "/buyer/account" : "/sign-in", isVi ? "vi" : "en")} prefetch={false} aria-current={accountActive ? "page" : undefined}
          className={cx(itemClass, tone(accountActive))}>
          <Icon><VeximAccountIcon size={24} strokeWidth={2.2} /></Icon>{t.account}</Link></li>
      </ul>
    </nav>
  </div>;
}
