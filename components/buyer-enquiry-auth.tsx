"use client";

import { createContext, Suspense, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { BuyerSignInForm } from "@/components/buyer-sign-in-form";
import { buyerAuthMessages } from "@/lib/i18n/buyer-auth";
import { lockDialogScroll } from "@/lib/browser/dialog-scroll-lock";
import { safeNextPath } from "@/lib/buyer/next-path";
import { usePublicSession, usePublicSessionActions } from "@/lib/buyer/public-session-context";

type Auth = { email: string | null; requireBuyer: (next: string, resume?: () => void, forceSignIn?: boolean) => void };
const Context = createContext<Auth>({ email: null, requireBuyer: () => {} });
export const useBuyerEnquiryAuth = () => useContext(Context);

/**
 * Không còn nhận `buyerEmail`/`locale`/`messages` từ layout (trước đây lấy từ cookie, buộc
 * layout phải render động). Email người mua giờ do usePublicSession() tự gọi
 * /api/public/session SAU khi trang đã hiển thị; ngôn ngữ đọc lại từ `?lang=vi` — cùng nguồn
 * duy nhất mà phần còn lại của trang công khai đang dùng (xem public-header-controls.tsx).
 */
export function BuyerEnquiryAuthProvider({ children }: { children: ReactNode }) {
  // useSearchParams() bên trong phải nằm trong <Suspense> (yêu cầu của Next.js, kể cả ở route
  // render động) — fallback dùng luôn Context mặc định ({ email: null, requireBuyer: no-op }).
  return (
    <Suspense fallback={children}>
      <BuyerEnquiryAuthProviderInner>{children}</BuyerEnquiryAuthProviderInner>
    </Suspense>
  );
}

function BuyerEnquiryAuthProviderInner({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { buyerEmail } = usePublicSession();
  const { setSignedIn } = usePublicSessionActions();
  const isVi = useSearchParams()?.get("lang") === "vi";
  const locale = isVi ? "vi" : "en";
  const messages = buyerAuthMessages[locale];
  const [email, setEmail] = useState(buyerEmail);
  const [next, setNext] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const resume = useRef<(() => void) | undefined>(undefined);
  const trigger = useRef<HTMLElement | null>(null);
  useEffect(() => setEmail(buyerEmail), [buyerEmail]);
  const requireBuyer = useCallback((destination: string, continuation?: () => void, forceSignIn = false) => {
    const safe = safeNextPath(destination) ?? (destination.startsWith("/rfq?") ? "/rfq" : null);
    if (!safe) return;
    if (email && !forceSignIn) { if (continuation) continuation(); else router.push(safe); return; }
    if (forceSignIn) setEmail(null);
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    resume.current = continuation;
    setNext(safe);
  }, [email, router]);

  // Link /rfq không còn bị chặn: form RFQ hiện ngay cho khách và chỉ mở hộp đăng nhập lúc gửi
  // (xem app/(public)/rfq/rfq-form.tsx). Server vẫn đòi phiên người mua cho mọi lần gửi.

  useEffect(() => {
    if (!next) return;
    const element = dialog.current;
    const unlock = lockDialogScroll();
    element?.showModal();
    return () => { element?.close(); unlock(); trigger.current?.focus(); };
  }, [next]);

  function close() { setNext(null); resume.current = undefined; }
  function signedIn(verifiedEmail: string) {
    const destination = next;
    const continuation = resume.current;
    setEmail(verifiedEmail);
    // Đồng bộ ngay cho header/saved-products/one-tap gate — những nơi này không mount lại
    // khi đăng nhập qua hộp thoại nhanh (không có điều hướng trang), nên không tự biết email
    // mới trừ khi được báo trực tiếp qua state dùng chung này.
    setSignedIn(verifiedEmail);
    close();
    if (continuation) continuation();
    else if (destination) router.push(destination);
    router.refresh();
  }
  return <Context.Provider value={{ email, requireBuyer }}>
    {children}
    <dialog ref={dialog} aria-labelledby="buyer-quick-auth-title" onCancel={close}
      onClick={(event) => { if (event.target === event.currentTarget) { const box = event.currentTarget.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close(); } }}
      className="m-auto max-h-[92dvh] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-2xl border border-ink-200 bg-white p-6 text-ink-900 shadow-xl backdrop:bg-black/40">
      <div className="flex items-center justify-between gap-3"><h2 id="buyer-quick-auth-title" className="text-lg font-bold">{locale === "vi" ? "Đăng nhập / Tạo tài khoản" : "Sign in / Create account"}</h2>
        <button type="button" onClick={close} aria-label={locale === "vi" ? "Đóng" : "Close"} className="rounded-lg p-2 hover:bg-ink-50"><X className="h-5 w-5" /></button>
      </div>
      {next && <BuyerSignInForm key={next} messages={messages} lang={locale} next={next} compact onSignedIn={signedIn} />}
    </dialog>
  </Context.Provider>;
}
