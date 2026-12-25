"use client";

import { useState } from "react";
import { Bell, BellOff, Loader2, Send, X } from "lucide-react";
import { CHAT_QUOTE_LABELS, type ChatQuoteErrorKey } from "@/lib/chat/quote-labels";
import { PAYMENT_TERMS, PAYMENT_TERM_LABELS, isPaymentTerm, paymentTermLabel, paymentTermNote } from "@/lib/rfq/payment-terms";

/** Mỗi RFQ báo giá được trong cuộc chat có giá trị điền sẵn này (từ GET /api/chat/[id]). */
export interface ChatQuoteTargetView {
  matchId: string;
  code: string;
  title: string;
  revise: boolean;
  defaults: { price: string; currency: string; unit: string; incoterm: string; leadTimeDays: string; validUntil: string; moq: string; payment: string; note: string };
  buyerPayment: string | null;
}

/** Trạng thái "Báo ngay qua email" của cuộc chat RFQ (từ GET /api/chat/[id]). */
export interface ChatFollowView { on: boolean }

const CURRENCIES = ["USD", "EUR", "VND"];
const INCOTERMS = ["EXW", "FCA", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DDP"];
const ERROR_FIELD: Partial<Record<ChatQuoteErrorKey, string>> = {
  price: "price", currency: "currency", unit: "unit", incoterm: "incoterm", leadTime: "lead_time_days", validUntil: "valid_until", moq: "moq", payment: "payment", paymentNote: "buyer_note", buyerNote: "buyer_note",
};

export function chatQuoteLabels(locale: string) {
  return CHAT_QUOTE_LABELS[locale.startsWith("vi") ? "vi" : "en"];
}

/**
 * Form báo giá nằm ngay trên ô nhập tin. Gửi xong máy chủ lưu và công bố báo giá (người mua nhận một
 * email, thấy trong danh sách), rồi thêm một tin báo giá vào cuộc chat. Tài liệu gửi bằng nút +.
 * Đây là một <form>: phải đặt NGOÀI form nhập tin. Form lồng form thì trình duyệt bỏ onSubmit và tải lại trang.
 * Đổi RFQ (`targets` có nhiều dòng) thì nơi gọi đổi `key` để form nhận giá trị điền sẵn mới.
 */
export function ChatQuotePanel({ conversationId, target, targets, onTarget, locale, onClose, onSent }: {
  conversationId: string; target: ChatQuoteTargetView; targets: ChatQuoteTargetView[]; onTarget: (matchId: string) => void;
  locale: string; onClose: () => void;
  onSent: (message: unknown) => void;
}) {
  const t = chatQuoteLabels(locale);
  const lang = locale.startsWith("vi") ? "vi" : "en";
  const d = target.defaults;
  const [values, setValues] = useState({ price: d.price, currency: CURRENCIES.includes(d.currency) ? d.currency : "USD", unit: d.unit,
    incoterm: INCOTERMS.includes(d.incoterm) ? d.incoterm : "FOB", lead_time_days: d.leadTimeDays, valid_until: d.validUntil, moq: d.moq, payment: isPaymentTerm(d.payment) ? d.payment : "", buyer_note: d.note });
  const [error, setError] = useState<ChatQuoteErrorKey | null>(null);
  const [sending, setSending] = useState(false);
  const set = (key: keyof typeof values) => (e: { target: { value: string } }) => { setError(null); setValues((v) => ({ ...v, [key]: e.target.value })); };
  const invalid = (name: string) => !!error && ERROR_FIELD[error] === name;
  const field = (name: string) => `input mt-1 h-10 text-[13.5px]${invalid(name) ? " border-rose-400" : ""}`;
  const label = "flex min-w-0 flex-col text-[12.5px] font-semibold text-ink-700";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setError(null);
    const res = await fetch(`/api/chat/${encodeURIComponent(conversationId)}/quote`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, match_id: target.matchId }),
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

  return <form onSubmit={submit} data-testid="chat-quote-form" className="mx-3 my-3 min-h-0 overflow-y-auto rounded-xl border border-brand-200 bg-brand-50/40 p-3">
    <div className="flex items-center justify-between gap-2">
      <p className="text-[13.5px] font-bold text-ink-900">{t.title.replace("{code}", target.code)}</p>
      <button type="button" onClick={onClose} aria-label={t.close} className="rounded-md p-1.5 text-ink-500 hover:bg-ink-100"><X className="h-4 w-4" /></button>
    </div>
    {targets.length > 1 && <label className={`${label} mt-2`}>{t.rfq}<select value={target.matchId} disabled={sending} onChange={(e) => onTarget(e.target.value)}
      data-testid="chat-quote-rfq" className="input mt-1 h-10 text-[13.5px]">
      {targets.map((o) => <option key={o.matchId} value={o.matchId}>{[o.code, o.title].filter(Boolean).join(" · ")}</option>)}</select></label>}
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
      <label className={`${label} col-span-2 sm:col-span-4`}>{t.payment}<select name="payment" value={values.payment} onChange={set("payment")} className={field("payment")} aria-invalid={invalid("payment") || undefined}>
        <option value="">{t.paymentNotSure}</option>
        {PAYMENT_TERMS.map((p) => <option key={p} value={p}>{PAYMENT_TERM_LABELS[lang][p]}</option>)}</select>
        {paymentTermNote(values.payment, lang) && <span className="mt-1 font-normal text-ink-600">{paymentTermNote(values.payment, lang)}</span>}
        {target.buyerPayment && <span data-testid="chat-quote-buyer-payment" className="mt-1 font-normal text-ink-600">{t.paymentWanted.replace("{terms}", paymentTermLabel(target.buyerPayment, lang) ?? "")}</span>}</label>
    </div>
    <label className={`${label} mt-2`}>{t.note}
      <textarea name="buyer_note" rows={2} maxLength={1000} value={values.buyer_note} onChange={set("buyer_note")} placeholder={t.notePlaceholder}
        className={`input mt-1 resize-none text-[13.5px] font-normal${invalid("buyer_note") ? " border-rose-400" : ""}`} aria-invalid={invalid("buyer_note") || undefined} /></label>
    {error && <p role="alert" className="mt-2 rounded-md bg-rose-50 px-3 py-1.5 text-[12.5px] font-semibold text-rose-800">{t.errors[error]}</p>}
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
      <p className="text-[11.5px] text-ink-500">{t.files}</p>
      <button type="submit" disabled={sending} data-testid="chat-quote-submit" className="btn btn-primary h-10 px-4 text-[13.5px] disabled:opacity-60">
        {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{sending ? t.sending : t.submit}</button>
    </div>
  </form>;
}

/**
 * Nút "Báo ngay qua email" ở đầu khung chat RFQ: bật thì mỗi tin người mua gửi, nhà cung cấp nhận email và
 * thông báo trong cổng ngay. Báo giá đầu tự bật; bấm lại để tắt, lúc nào cũng được.
 */
export function ChatFollowToggle({ conversationId, follow, locale, onChange }: {
  conversationId: string; follow: ChatFollowView; locale: string; onChange: (follow: ChatFollowView) => void;
}) {
  const t = chatQuoteLabels(locale);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  async function toggle() {
    if (saving) return;
    const next = !follow.on;
    setSaving(true);
    setFailed(false);
    onChange({ on: next });
    const res = await fetch(`/api/chat/${encodeURIComponent(conversationId)}/follow`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on: next }),
    }).catch(() => null);
    const data = res?.ok ? await res.json().catch(() => null) as { follow?: ChatFollowView } | null : null;
    setSaving(false);
    if (data?.follow) { onChange(data.follow); return; }
    onChange({ on: !next });
    setFailed(true);
  }
  const Icon = follow.on ? Bell : BellOff;
  return <button type="button" onClick={toggle} disabled={saving} aria-pressed={follow.on} title={failed ? t.followFailed : t.followHint}
    data-testid="chat-follow" className={`inline-flex h-9 min-w-0 shrink items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-semibold transition disabled:opacity-70 ${follow.on
      ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100" : failed ? "border-rose-200 bg-rose-50 text-rose-800" : "border-ink-200 bg-white text-ink-600 hover:bg-ink-50"}`}>
    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="truncate">{t.follow}</span></button>;
}
