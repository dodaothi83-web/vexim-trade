"use client";

import { useState, useTransition } from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import { updateBuyerCompanyAction } from "@/app/(public)/buyer/account/actions";

export function BuyerAccountProfile({ email, company, isVi }: { email: string; company: string; isVi: boolean }) {
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<"success" | "error" | null>(null);
  return <form onSubmit={(event) => {
    event.preventDefault();
    const companyName = String(new FormData(event.currentTarget).get("company") ?? "");
    setStatus(null);
    startTransition(async () => {
      const result = await updateBuyerCompanyAction(companyName).catch(() => ({ ok: false }));
      setStatus(result.ok ? "success" : "error");
    });
  }} className="mt-5 max-w-lg space-y-5">
    <div><label htmlFor="buyer-email" className="block text-sm font-semibold">Email</label><input id="buyer-email" type="email" readOnly value={email} className="mt-2 w-full rounded-lg border border-ink-200 bg-ink-50 px-3 py-2 text-ink-600" /><p className="mt-2 text-xs text-ink-500">{isVi ? "Email đã xác minh dùng để đăng nhập và nhận phản hồi." : "Your verified email is used to sign in and receive replies."}</p></div>
    <div><label htmlFor="buyer-company" className="block text-sm font-semibold">{isVi ? "Tên công ty" : "Company name"}</label><input id="buyer-company" name="company" autoComplete="organization" defaultValue={company} maxLength={160} onChange={() => setStatus(null)} className="mt-2 w-full rounded-lg border border-ink-300 px-3 py-2" /></div>
    <button className="btn btn-primary inline-flex items-center gap-2" disabled={pending} aria-busy={pending}>{pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}{pending ? (isVi ? "Đang lưu…" : "Saving…") : (isVi ? "Lưu thay đổi" : "Save changes")}</button>
    <div aria-live="polite">{status && <p role={status === "success" ? "status" : "alert"} className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm font-semibold ${status === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-700"}`}>
      {status === "success" ? <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
      {status === "success" ? (isVi ? "Đã lưu thông tin công ty." : "Account details saved.") : (isVi ? "Chưa lưu được. Vui lòng thử lại." : "Could not save. Please try again.")}</p>}</div>
  </form>;
}
