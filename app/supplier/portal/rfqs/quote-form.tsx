"use client";

import { useActionState, useCallback, useState } from "react";
import { ChevronDown, Send } from "lucide-react";

import { submitSupplierQuoteAction, type SupplierQuoteState } from "./quote-actions";
import type { RfqsMessages } from "@/lib/i18n/portal/rfqs";
import { QuoteFiles } from "./quote-files";

const INITIAL: SupplierQuoteState = { error: null };

/** One clear action: open the form, then send the quote. Validation and ownership stay on the server. */
export function SupplierQuoteForm({ matchId, code, defaults, currencies, incoterms, editing, direct = false, openSlot = false, locale = "vi", buyerTarget = null, buyerDelivery = null, copy }: {
  matchId: string;
  code: string;
  defaults: { price: string; currency: string; unit: string; incoterm: string; leadTimeDays: string; validUntil: string; buyerNote?: string };
  currencies: readonly string[];
  incoterms: readonly string[];
  editing: boolean;
  /** A consented direct RFQ is published in the buyer account after the quote is saved. */
  direct?: boolean;
  /** RFQ chung theo chính sách mở: nhà cung cấp tự giữ chỗ, báo giá đến thẳng người mua. */
  openSlot?: boolean;
  locale?: string;
  /** Giá mục tiêu và mốc giao người mua đã chia sẻ, đặt ngay cạnh ô giá để khỏi cuộn lên đối chiếu. */
  buyerTarget?: string | null;
  buyerDelivery?: string | null;
  copy: RfqsMessages["quote"];
}) {
  const [state, action, pending] = useActionState(submitSupplierQuoteAction, INITIAL);
  const [filesBusy, setFilesBusy] = useState(false);
  const onBusyChange = useCallback((busy: boolean) => setFilesBusy(busy), []);
  const v = state.values;
  const d = v ? { price: v.price, currency: v.currency, unit: v.unit, incoterm: v.incoterm, leadTimeDays: v.lead_time_days, validUntil: v.valid_until } : defaults;
  const field = "input mt-1.5";
  const label = "flex min-w-0 flex-col text-sm font-semibold text-ink-700";
  // Vừa nhận suất (48 giờ) thì mở sẵn form; sửa báo giá cũ thì để gập.
  return (
    <details className="group w-full" open={!!state.error || (openSlot && !editing)}>
      <summary className={`btn min-h-11 list-none ${editing ? "btn-ghost" : "btn-primary"}`}>
        <Send className="h-4 w-4" aria-hidden="true" /> {editing ? copy.revise : copy.open}
        <ChevronDown className="h-4 w-4 transition group-open:rotate-180" aria-hidden="true" />
      </summary>
      <form key={JSON.stringify(state)} action={action} className="mt-3 rounded-xl border border-ink-200 bg-ink-50/70 p-4 sm:p-5">
        <input type="hidden" name="match_id" value={matchId} />
        <p className="mb-3 text-sm leading-6 text-ink-700">{copy.intro}</p>
        {(buyerTarget || buyerDelivery) && <p className="mb-4 flex flex-wrap gap-x-5 gap-y-1 rounded-lg bg-white px-3 py-2 text-[13px] text-ink-700 ring-1 ring-ink-200">
          {buyerTarget && <span>{copy.buyerTarget.replace("{price}", "")}<strong className="text-ink-900">{buyerTarget}</strong></span>}
          {buyerDelivery && <span>{copy.buyerDelivery.replace("{date}", "")}<strong className="text-ink-900">{buyerDelivery}</strong></span>}
        </p>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className={label}>{copy.price}
            <input name="price" required inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,4})?" placeholder={copy.pricePlaceholder} defaultValue={d.price} className={field} />
          </label>
          <label className={label}>{copy.currency}
            <select name="currency" defaultValue={d.currency} className={field}>
              {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className={label}>{copy.unit}
            <input name="unit" required maxLength={20} defaultValue={d.unit} className={field} />
          </label>
          <label className={label}>{copy.incoterm}
            <select name="incoterm" defaultValue={incoterms.includes(d.incoterm) ? d.incoterm : "FOB"} className={field}>
              {incoterms.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className={label}>{copy.leadTime}
            <input name="lead_time_days" required type="number" min={1} max={365} defaultValue={d.leadTimeDays} className={field} />
          </label>
          <label className={label}>{copy.validUntil}
            <input name="valid_until" type="date" defaultValue={d.validUntil} className={field} />
          </label>
        </div>
        <div className="mt-5 rounded-lg border border-brand-100 bg-white p-4">
          <label className={label}>{copy.buyerNote}
            <textarea name="buyer_note" rows={3} maxLength={1000} defaultValue={v?.buyer_note ?? defaults.buyerNote ?? ""}
              placeholder={copy.buyerNotePlaceholder} className={`${field} font-normal`} />
          </label>
          <p className="mt-2 text-[12.5px] leading-5 text-ink-600">{copy.buyerNoteHint}</p>
        </div>
        {openSlot && <QuoteFiles matchId={matchId} locale={locale} copy={copy.files} onBusyChange={onBusyChange} />}
        {/* RFQ chung: không ai đọc ghi chú riêng (Vexim không trình báo giá), nên chỉ giữ lời nhắn gửi người mua. */}
        {!openSlot && <label className={`${label} mt-4`}>{copy.note}
          <textarea name="note" rows={2} maxLength={1000} defaultValue={v?.note ?? ""} placeholder={direct ? copy.noteDirectPlaceholder : copy.notePlaceholder} className={`${field} font-normal`} />
        </label>}
        {state.error && <p role="alert" className="mt-3 text-sm font-semibold text-rose-700">{state.error}</p>}
        {filesBusy && <p role="status" className="mt-3 text-[13px] font-semibold text-ink-600">{copy.files.wait}</p>}
        <div className="mt-5 flex flex-col gap-3 border-t border-ink-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13px] leading-5 text-ink-600">{openSlot ? copy.privacyOpen : direct ? copy.privacyDirect : copy.privacy}</p>
          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            {!editing && (
              <button type="submit" name="intent" value="decline" formNoValidate disabled={pending} className="btn btn-ghost min-h-11"
                onClick={(event) => { if (!window.confirm(copy.declineConfirm.replace("{code}", code))) event.preventDefault(); }}>
                {copy.decline}
              </button>
            )}
            <button type="submit" name="intent" value="quote" disabled={pending || filesBusy} className="btn btn-primary min-h-11">
              {pending ? copy.pending : copy.submit}
            </button>
          </div>
        </div>
      </form>
    </details>
  );
}
