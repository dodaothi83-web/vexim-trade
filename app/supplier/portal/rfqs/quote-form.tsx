"use client";

import { useActionState, useCallback, useState, type ReactNode } from "react";
import { ChevronDown, MessageCircle, Send } from "lucide-react";

import { submitSupplierQuoteAction, type SupplierQuoteState } from "./quote-actions";
import type { RfqsMessages } from "@/lib/i18n/portal/rfqs";
import type { QuoteDefaults } from "@/lib/supplier-portal/dashboard";
import { QuoteFiles } from "./quote-files";

const INITIAL: SupplierQuoteState = { error: null };

/** Yêu cầu của người mua đặt dưới từng ô để nhà cung cấp đối chiếu ngay khi điền. Giá mục tiêu chỉ
 * là tham khảo: nhà cung cấp chào cao hơn hay thấp hơn đều được. */
export type QuoteBuyerRefs = {
  targetPrice: string | null; quantity: string | null; incoterm: string | null; destination: string | null;
  delivery: string | null; specs: Array<[string, string]>;
};

/** One clear action: open the form, then send the quote. Validation and ownership stay on the server. */
export function SupplierQuoteForm({ matchId, code, defaults, currencies, incoterms, editing, direct = false, openSlot = false, locale = "vi", buyerRefs, askHref = null, copy }: {
  matchId: string;
  code: string;
  defaults: QuoteDefaults;
  currencies: readonly string[];
  incoterms: readonly string[];
  editing: boolean;
  /** A consented direct RFQ is published in the buyer account after the quote is saved. */
  direct?: boolean;
  /** RFQ chung theo chính sách mở: nhà cung cấp tự giữ chỗ, báo giá đến thẳng người mua. */
  openSlot?: boolean;
  locale?: string;
  buyerRefs: QuoteBuyerRefs;
  /** Neo tới khối hỏi người mua trên cùng trang; null khi RFQ này không cho nhắn. */
  askHref?: string | null;
  copy: RfqsMessages["quote"];
}) {
  const [state, action, pending] = useActionState(submitSupplierQuoteAction, INITIAL);
  const [filesBusy, setFilesBusy] = useState(false);
  const onBusyChange = useCallback((busy: boolean) => setFilesBusy(busy), []);
  const v = state.values;
  const d: QuoteDefaults = v ? {
    price: v.price, currency: v.currency, unit: v.unit, incoterm: v.incoterm, leadTimeDays: v.lead_time_days,
    validUntil: v.valid_until, buyerNote: v.buyer_note, deliveryPlace: v.delivery_place, quantityMode: v.quantity_mode,
    quantityValue: v.quantity_value, specMatch: v.spec_match, specNote: v.spec_note,
  } : defaults;
  const [quantityMode, setQuantityMode] = useState(d.quantityMode ?? "");
  const [specMatch, setSpecMatch] = useState(d.specMatch ?? "");
  const field = "input mt-1.5";
  const label = "flex min-w-0 flex-col text-sm font-semibold text-ink-700";
  const invalid = (name: string) => state.field === name;
  const fieldProps = (name: string) => invalid(name)
    ? { "aria-invalid": true as const, "aria-describedby": `${name}-error` } : {};
  const fieldError = (name: string) => invalid(name)
    ? <p id={`${name}-error`} className="mt-1 text-[12.5px] font-semibold text-rose-700">{state.error}</p> : null;
  const ref = (value: string | null) => <span className="mt-1 text-[12px] font-normal text-ink-500">
    {copy.buyerRef.replace("{value}", value || copy.notStated)}</span>;
  const heading = (n: number, text: string) => <h3 className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-wide text-ink-700">
    <span className="flex size-5 items-center justify-center rounded-full bg-brand-900 text-[11px] font-bold text-white">{n}</span>{text}</h3>;
  const radio = (name: string, value: string, text: ReactNode, current: string, set: (v: string) => void) =>
    <label className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold ${current === value ? "border-brand-700 bg-brand-50 text-brand-900" : "border-ink-200 bg-white text-ink-800"}`}>
      <input type="radio" name={name} value={value} required checked={current === value} onChange={() => set(value)} className="accent-brand-800" />{text}
    </label>;
  // Vừa nhận suất (48 giờ) thì mở sẵn form; sửa báo giá cũ thì để gập.
  return (
    <details className="group w-full" open={!!state.error || (openSlot && !editing)}>
      <summary className={`btn min-h-11 list-none ${editing ? "btn-ghost" : "btn-primary"}`}>
        <Send className="h-4 w-4" aria-hidden="true" /> {editing ? copy.revise : copy.open}
        <ChevronDown className="h-4 w-4 transition group-open:rotate-180" aria-hidden="true" />
      </summary>
      <form key={JSON.stringify(state)} action={action} className="mt-3 space-y-6 rounded-xl border border-ink-200 bg-ink-50/70 p-4 sm:p-5">
        <input type="hidden" name="match_id" value={matchId} />
        <p className="text-sm leading-6 text-ink-700">{copy.intro}</p>

        <section className="space-y-4">
          {heading(1, copy.sectionOffer)}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className={label}>{copy.price}
              <input name="price" required inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,4})?" placeholder={copy.pricePlaceholder}
                defaultValue={d.price} className={field} {...fieldProps("price")} />
              {fieldError("price") ?? ref(buyerRefs.targetPrice)}
            </label>
            <label className={label}>{copy.currency}
              <select name="currency" defaultValue={d.currency} className={field} {...fieldProps("currency")}>
                {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              {fieldError("currency")}
            </label>
            <label className={label}>{copy.unit}
              <input name="unit" required maxLength={20} defaultValue={d.unit} className={field} {...fieldProps("unit")} />
              {fieldError("unit")}
            </label>
            <label className={label}>{copy.incoterm}
              <select name="incoterm" defaultValue={incoterms.includes(d.incoterm) ? d.incoterm : "FOB"} className={field} {...fieldProps("incoterm")}>
                {incoterms.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              {fieldError("incoterm") ?? ref(buyerRefs.incoterm)}
            </label>
            <label className={`${label} sm:col-span-1 lg:col-span-2`}>{copy.deliveryPlace}
              <input name="delivery_place" required maxLength={120} defaultValue={d.deliveryPlace ?? ""} placeholder={copy.deliveryPlacePlaceholder}
                className={field} {...fieldProps("delivery_place")} />
              {fieldError("delivery_place") ?? <span className="mt-1 text-[12px] font-normal text-ink-500">
                {copy.buyerRef.replace("{value}", buyerRefs.destination || copy.notStated)} · {copy.deliveryPlaceHint}</span>}
            </label>
          </div>
          <fieldset className="min-w-0" {...(invalid("quantity_value") ? { "aria-describedby": "quantity_value-error" } : {})}>
            <legend className="text-sm font-semibold text-ink-700">{copy.quantity}</legend>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-[auto_auto_minmax(0,1fr)] sm:items-center">
              {radio("quantity_mode", "full", buyerRefs.quantity ? copy.quantityFull.replace("{qty}", buyerRefs.quantity) : copy.quantityFullAny, quantityMode, setQuantityMode)}
              {radio("quantity_mode", "partial", copy.quantityPartial, quantityMode, setQuantityMode)}
              {quantityMode === "partial" && <input name="quantity_value" required maxLength={60} defaultValue={d.quantityValue ?? ""}
                aria-label={copy.quantity} placeholder={copy.quantityPlaceholder} className="input" {...fieldProps("quantity_value")} />}
            </div>
            {fieldError("quantity_value")}
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className={label}>{copy.leadTime}
              <input name="lead_time_days" required type="number" min={1} max={365} defaultValue={d.leadTimeDays} className={field} {...fieldProps("lead_time_days")} />
              {fieldError("lead_time_days") ?? ref(buyerRefs.delivery)}
            </label>
            <label className={label}>{copy.validUntil}
              <input name="valid_until" required type="date" defaultValue={d.validUntil} className={field} {...fieldProps("valid_until")} />
              {fieldError("valid_until")}
            </label>
          </div>
        </section>

        <section className="space-y-3 border-t border-ink-200 pt-5">
          {heading(2, copy.sectionSpec)}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
            <div className="rounded-lg border border-brand-100 bg-white p-3 text-[13px]">
              <p className="font-semibold text-brand-900">{copy.specBuyer}</p>
              {buyerRefs.specs.length ? <dl className="mt-2 space-y-1.5">
                {buyerRefs.specs.map(([k, value]) => <div key={k}><dt className="text-ink-500">{k}</dt><dd className="break-words font-semibold text-ink-900">{value}</dd></div>)}
              </dl> : <p className="mt-1 text-ink-600">{copy.specBuyerNone}</p>}
            </div>
            <div className="min-w-0 space-y-3">
              <fieldset className="min-w-0" {...(invalid("spec_match") ? { "aria-describedby": "spec_match-error" } : {})}>
                <legend className="text-sm font-semibold text-ink-700">{copy.specMatch}</legend>
                <div className="mt-1.5 grid gap-2">
                  {radio("spec_match", "full", copy.specFull, specMatch, setSpecMatch)}
                  {radio("spec_match", "partial", copy.specPartial, specMatch, setSpecMatch)}
                  {radio("spec_match", "alternative", copy.specAlternative, specMatch, setSpecMatch)}
                </div>
                {fieldError("spec_match")}
              </fieldset>
              {specMatch && specMatch !== "full" && <label className={label}>{copy.specNote}
                <textarea name="spec_note" required rows={3} maxLength={500} defaultValue={d.specNote ?? ""} placeholder={copy.specNotePlaceholder}
                  className={`${field} font-normal`} {...fieldProps("spec_note")} />
                {fieldError("spec_note")}
              </label>}
            </div>
          </div>
        </section>

        <section className="space-y-4 border-t border-ink-200 pt-5">
          {heading(3, copy.sectionMessage)}
          <label className={label}>{copy.buyerNote}
            <textarea name="buyer_note" rows={3} maxLength={1000} defaultValue={d.buyerNote ?? ""}
              placeholder={copy.buyerNotePlaceholder} className={`${field} font-normal`} {...fieldProps("buyer_note")} />
            {fieldError("buyer_note") ?? <span className="mt-1.5 text-[12.5px] font-normal leading-5 text-ink-600">{copy.buyerNoteHint}</span>}
          </label>
          {openSlot && <QuoteFiles matchId={matchId} locale={locale} copy={copy.files} onBusyChange={onBusyChange} />}
          {/* RFQ chung: không ai đọc ghi chú riêng (Vexim không trình báo giá), nên chỉ giữ lời nhắn gửi người mua. */}
          {!openSlot && <label className={label}>{copy.note}
            <textarea name="note" rows={2} maxLength={1000} defaultValue={v?.note ?? ""} placeholder={direct ? copy.noteDirectPlaceholder : copy.notePlaceholder} className={`${field} font-normal`} />
          </label>}
        </section>

        {state.error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800">
          {state.field ? copy.formError : state.error}</p>}
        {filesBusy && <p role="status" className="text-[13px] font-semibold text-ink-600">{copy.files.wait}</p>}
        <div className="space-y-3 border-t border-ink-200 pt-4">
          <p className="text-[13px] leading-5 text-ink-600">{openSlot ? copy.privacyOpen : direct ? copy.privacyDirect : copy.privacy}</p>
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            {!editing && (
              <button type="submit" name="intent" value="decline" formNoValidate disabled={pending} className="btn btn-ghost min-h-11"
                onClick={(event) => { if (!window.confirm(copy.declineConfirm.replace("{code}", code))) event.preventDefault(); }}>
                {copy.decline}
              </button>
            )}
            {askHref && <a href={askHref} className="btn btn-ghost min-h-11"><MessageCircle className="h-4 w-4" aria-hidden="true" />{copy.askBuyer}</a>}
            <button type="submit" name="intent" value="quote" disabled={pending || filesBusy} className="btn btn-primary min-h-11 px-6">
              <Send className="h-4 w-4" aria-hidden="true" />{pending ? copy.pending : copy.submit}
            </button>
          </div>
        </div>
      </form>
    </details>
  );
}
