"use client";

import { useState } from "react";
import { Loader2, Send, X } from "lucide-react";
import { CHAT_QUOTE_LABELS, type ChatQuoteErrorKey } from "@/lib/chat/quote-labels";

/** Nút "Báo giá" và form trong ô chat có giá trị điền sẵn này (từ GET /api/chat/[id]). */
export interface ChatQuoteTargetView {
  matchId: string;
  code: string;
  revise: boolean;
  defaults: { price: string; currency: string; unit: string; incoterm: string; leadTimeDays: string; validUntil: string; moq: string; note: string; follow: boolean };
}

const CURRENCIES = ["USD", "EUR", "VND"];
const INCOTERMS = ["EXW", "FCA", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DDP"];
const ERROR_FIELD: Partial<Record<ChatQuoteErrorKey, string>> = {
  price: "price", currency: "currency", unit: "unit", incoterm: "incoterm", leadTime: "lead_time_days", validUntil: "valid_until", moq: "moq", buyerNote: "buyer_note",
};

export function chatQuoteLabels(locale: string) {
  return CHAT_QUOTE_LABELS[locale.startsWith("vi") ? "vi" : "en"];
}

/**
 * Form báo giá nằm ngay trên ô nhập tin. Gửi xong máy chủ lưu và công bố báo giá (người mua nhận một
 * email, thấy trong danh sách), rồi thêm một tin báo giá vào cuộc chat. Tài liệu gửi bằng nút kẹp giấy.
 */
export function ChatQuotePanel({ conversationId, target, locale, onClose, onSent }: {
  conversationId: string; target: ChatQuoteTargetView; locale: string; onClose: () => void;
  onSent: (message: unknown) => void;
}) {
  const t = chatQuoteLabels(locale);
  const d = target.defaults;
  const [values, setValues] = useState({ price: d.price, currency: CURRENCIES.includes(d.currency) ? d.currency : "USD", unit: d.unit,
    incoterm: INCOTERMS.includes(d.incoterm) ? d.incoterm : "FOB", lead_time_days: d.leadTimeDays, valid_until: d.validUntil, moq: d.moq, buyer_note: d.note });
  const [follow, setFollow] = useState(d.follow);
  const [error, setError] = useState<ChatQuoteErrorKey | null>(null);
  const [sending, setSending] = useState(false);
  const set = (key: keyof typeof values) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value }));
  const invalid = (name: string) => !!error && ERROR_FIELD[error] === name;
  const field = (name: string) => `input mt-1 h-10 text-[13.5px]${invalid(name) ? " border-rose-400" : ""}`;
  const label = "flex min-w-0 flex-col text-[12.5px] font-semibold text-ink-700";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setError(null);
    const res = await fetch(`/api/chat/${encodeURIComponent(conversationId)}/quote`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, follow_buyer: follow }),
    }).catch(() => null);
    setSending(false);
    const data = res ? await res.json().catch(() => null) as { message?: unknown; error?: string } | null : null;
    if (!res?.ok) {
      const code = data?.error as ChatQuoteErrorKey | undefined;
      setError(code && code in t.errors ? code : "unknown");
      return;
    }
    onSent(data?.message ?? null);
  }

  return <form onSubmit={submit} data-testid="chat-quote-form" className="mb-2 rounded-xl border border-brand-200 bg-brand-50/40 p-3">
    <div className="flex items-center justify-between gap-2">
      <p className="text-[13.5px] font-bold text-ink-900">{t.title.replace("{code}", target.code)}</p>
      <button type="button" onClick={onClose} aria-label={t.close} className="rounded-md p-1.5 text-ink-500 hover:bg-ink-100"><X className="h-4 w-4" /></button>
    </div>
    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
      <label className={label}>{t.price}<input name="price" required inputMode="decimal" value={values.price} onChange={set("price")} className={field("price")} aria-invalid={invalid("price") || undefined} /></label>
      <label className={label}>{t.currency}<select name="currency" value={values.currency} onChange={set("currency")} className={field("currency")}>
        {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
      <label className={label}>{t.unit}<input name="unit" required maxLength={20} value={values.unit} onChange={set("unit")} className={field("unit")} aria-invalid={invalid("unit") || undefined} /></label>
      <label className={label}>{t.incoterm}<select name="incoterm" value={values.incoterm} onChange={set("incoterm")} className={field("incoterm")}>
        {INCOTERMS.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
      <label className={label}>{t.moq}<input name="moq" maxLength={60} value={values.moq} onChange={set("moq")} placeholder={t.moqPlaceholder} className={field("moq")} aria-invalid={invalid("moq") || undefined} /></label>
      <label className={label}>{t.leadTime}<input name="lead_time_days" required type="number" min={1} max={365} value={values.lead_time_days} onChange={set("lead_time_days")} className={field("lead_time_days")} aria-invalid={invalid("lead_time_days") || undefined} /></label>
      <label className={`${label} col-span-2`}>{t.validUntil}<input name="valid_until" required type="date" value={values.valid_until} onChange={set("valid_until")} className={field("valid_until")} aria-invalid={invalid("valid_until") || undefined} /></label>
    </div>
    <label className={`${label} mt-2`}>{t.note}
      <textarea name="buyer_note" rows={2} maxLength={1000} value={values.buyer_note} onChange={set("buyer_note")} placeholder={t.notePlaceholder}
        className={`input mt-1 resize-none text-[13.5px] font-normal${invalid("buyer_note") ? " border-rose-400" : ""}`} aria-invalid={invalid("buyer_note") || undefined} /></label>
    <label className="mt-2 flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-ink-200 bg-white px-3 py-2">
      <span className="min-w-0"><span className="block text-[13px] font-semibold text-ink-900">{t.follow}</span>
        <span className="block text-[12px] leading-5 text-ink-600">{t.followHint}</span></span>
      <input type="checkbox" role="switch" checked={follow} aria-checked={follow} onChange={(e) => setFollow(e.target.checked)} data-testid="chat-quote-follow" className="peer sr-only" />
      <span aria-hidden="true" className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 rounded-full transition peer-focus-visible:outline-2 peer-focus-visible:outline-brand-600 ${follow ? "bg-brand-700" : "bg-ink-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${follow ? "left-[22px]" : "left-0.5"}`} /></span>
    </label>
    {error && <p role="alert" className="mt-2 rounded-md bg-rose-50 px-3 py-1.5 text-[12.5px] font-semibold text-rose-800">{t.errors[error]}</p>}
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
      <p className="text-[11.5px] text-ink-500">{t.files}</p>
      <button type="submit" disabled={sending} data-testid="chat-quote-submit" className="btn btn-primary h-10 px-4 text-[13.5px] disabled:opacity-60">
        {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{sending ? t.sending : t.submit}</button>
    </div>
  </form>;
}
