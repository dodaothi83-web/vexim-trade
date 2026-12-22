"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import type { AuthMessages } from "@/lib/i18n/auth";
import type { Locale } from "@/lib/i18n/config";
import { fill } from "@/lib/i18n/format";
import { VERIFY_EMAIL_KEY } from "../verify-storage";

/** Thời gian chờ giữa hai lần gửi lại (giây), khớp với mức chặn phía máy chủ. */
const RESEND_WAIT = 60;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function VerifyEmailPanel({
  messages: m,
  lang,
}: {
  messages: AuthMessages["supplierRegister"]["form"]["verify"];
  lang: Locale;
}) {
  const router = useRouter();
  // undefined: chưa đọc sessionStorage (tránh nhấp nháy); null: không còn email, hỏi lại.
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setEmail(window.sessionStorage.getItem(VERIFY_EMAIL_KEY));
  }, []);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  async function resend(target: string) {
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/supplier-signup/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: target }),
      });
      const result = await response.json() as { ok: boolean; message?: string };
      if (result.ok) {
        // Chỉ hiện "đã gửi" khi máy chủ trả ok; email được ghi nhớ để lần sau mở lại vẫn đúng.
        window.sessionStorage.setItem(VERIFY_EMAIL_KEY, target);
        setEmail(target);
        setNotice({ ok: true, text: m.resent });
        setWait(RESEND_WAIT);
      } else {
        setNotice({ ok: false, text: result.message || m.failed });
        if (response.status === 429) setWait(RESEND_WAIT);
      }
    } catch {
      setNotice({ ok: false, text: m.failed });
    } finally {
      setBusy(false);
    }
  }

  function changeEmail() {
    window.sessionStorage.removeItem(VERIFY_EMAIL_KEY);
    router.push("/supplier/register?type=supplier");
  }

  if (email === undefined) return null;
  const [before = "", after = ""] = m.body.split("{email}");

  // Không còn email trong phiên này (mở lại trang hoặc đổi tab): hỏi email để gửi lại.
  if (email === null) {
    const valid = EMAIL.test(draft.trim());
    return (
      <div className="mt-5">
        <h1 className="text-xl font-black text-ink-900">{m.title}</h1>
        <p className="mt-3 text-sm leading-6 text-ink-700">{m.enterEmail}</p>
        <form
          className="mt-5 space-y-4"
          onSubmit={(event) => { event.preventDefault(); if (valid && !busy && wait <= 0) void resend(draft.trim().toLowerCase()); }}
        >
          <label className="block text-sm">
            <span className="mb-1 block font-semibold">{m.emailLabel}</span>
            <input value={draft} onChange={(event) => setDraft(event.target.value)} type="email" className="input" required maxLength={254} autoComplete="email" />
          </label>
          <button type="submit" disabled={!valid || busy || wait > 0} className="btn btn-primary w-full justify-center disabled:opacity-60">
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> {m.resend}</> : wait > 0 ? fill(m.resendWait, { seconds: wait }) : m.resend}
          </button>
          {notice && <p role="status" className={`text-sm ${notice.ok ? "text-emerald-800" : "text-rose-800"}`}>{notice.text}</p>}
        </form>
        <p className="mt-5 text-center text-xs text-ink-500">
          <Link href="/supplier/register?type=supplier" className="font-semibold text-brand-700 underline">{m.changeEmail}</Link>
        </p>
      </div>
    );
  }

  return (
    <div lang={lang} className="mt-5">
      <h1 className="text-xl font-black text-ink-900">{m.title}</h1>
      <p className="mt-3 text-sm leading-6 text-ink-700">
        {before}<span className="font-semibold text-ink-900">{email}</span>{after}
      </p>
      <button
        type="button"
        onClick={() => void resend(email)}
        disabled={busy || wait > 0}
        className="btn btn-primary mt-6 w-full justify-center disabled:opacity-60"
      >
        {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> {m.resend}</> : wait > 0 ? fill(m.resendWait, { seconds: wait }) : m.resend}
      </button>
      {notice && <p role="status" className={`mt-3 text-sm ${notice.ok ? "text-emerald-800" : "text-rose-800"}`}>{notice.text}</p>}
      <p className="mt-4 text-sm text-ink-600">{m.spam}</p>
      <p className="mt-5 text-center text-xs text-ink-500">
        <button type="button" onClick={changeEmail} className="font-semibold text-brand-700 underline">{m.changeEmail}</button>
      </p>
    </div>
  );
}
