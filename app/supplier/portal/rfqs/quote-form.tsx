"use client";

import { useActionState, useCallback, useRef, useState } from "react";
import { ChevronDown, FileText, MessageCircle, Plus, Send, X } from "lucide-react";

import { submitSupplierQuoteAction, type SupplierQuoteState } from "./quote-actions";
import type { RfqsMessages } from "@/lib/i18n/portal/rfqs";
import type { QuoteDefaults } from "@/lib/supplier-portal/dashboard";
import { QuoteFiles } from "./quote-files";
import { offerLetterTemplate } from "@/lib/rfq/offer-letter";

const INITIAL: SupplierQuoteState = { error: null };
const VALIDITY_DAYS = [7, 15, 30] as const;
const PRICE_OPTIONS_MAX = 5;
/** Ngày YYYY-MM-DD cộng thêm n ngày; tính theo UTC để máy chủ và trình duyệt ra cùng kết quả. */
const plusDays = (iso: string, n: number) => {
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(t) ? new Date(t + n * 86400_000).toISOString().slice(0, 10) : "";
};

/** Yêu cầu của người mua đặt dưới từng ô để nhà cung cấp đối chiếu ngay khi điền. Giá mục tiêu chỉ
 * là tham khảo: nhà cung cấp chào cao hơn hay thấp hơn đều được. */
export type QuoteBuyerRefs = {
  targetPrice: string | null; quantity: string | null; incoterm: string | null; destination: string | null;
  delivery: string | null; specs: Array<[string, string]>;
};

/** One clear action: open the form, then send the quote. Validation and ownership stay on the server. */
export function SupplierQuoteForm({ matchId, code, defaults, currencies, incoterms, editing, direct = false, openSlot = false, locale = "vi", buyerRefs, productName = null, askHref = null, copy }: {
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
  /** Tên hàng cho thư mẫu. */
  productName?: string | null;
  /** Neo tới khối hỏi người mua trên cùng trang; null khi RFQ này không cho nhắn. */
  askHref?: string | null;
  copy: RfqsMessages["quote"];
}) {
  const [state, action, pending] = useActionState(submitSupplierQuoteAction, INITIAL);
  const [filesBusy, setFilesBusy] = useState(false);
  const onBusyChange = useCallback((busy: boolean) => setFilesBusy(busy), []);
  const formRef = useRef<HTMLFormElement>(null);
  const letterRef = useRef<HTMLTextAreaElement>(null);
  const v = state.values;
  const d: QuoteDefaults = v ? {
    price: v.price, currency: v.currency, unit: v.unit, incoterm: v.incoterm, leadTimeDays: v.lead_time_days,
    validUntil: v.valid_until, buyerNote: v.buyer_note, deliveryPlace: v.delivery_place, quantityMode: v.quantity_mode,
    quantityValue: v.quantity_value, specMatch: v.spec_match, specNote: v.spec_note, today: defaults.today,
    priceOptions: Array.from({ length: PRICE_OPTIONS_MAX }, (_, i) => ({ label: v[`price_option_label_${i}`] ?? "", price: v[`price_option_price_${i}`] ?? "" }))
      .filter((o) => o.label || o.price),
  } : defaults;
  const [quantityMode, setQuantityMode] = useState(d.quantityMode ?? "");
  const [specMatch, setSpecMatch] = useState(d.specMatch ?? "");
  const [validUntil, setValidUntil] = useState(d.validUntil ?? "");
  // Mỗi dòng có khoá riêng để xoá dòng giữa không làm lệch giá trị đã gõ ở các dòng sau.
  const [options, setOptions] = useState(() => (d.priceOptions ?? []).map((o, i) => ({ ...o, key: i })));
  const nextKey = useRef(options.length);
  // Ô có điều khiển: giá trị giữ nguyên khi form dựng lại sau lỗi.
  const setOption = (key: number, patch: Partial<{ label: string; price: string }>) =>
    setOptions((rows) => rows.map((row) => row.key === key ? { ...row, ...patch } : row));
  const today = d.today ?? "";
  const field = "input mt-1.5";
  const label = "flex min-w-0 flex-col text-sm font-semibold text-ink-700";
  const invalid = (name: string) => state.field === name;
  const fieldProps = (name: string) => invalid(name)
    ? { "aria-invalid": true as const, "aria-describedby": `${name}-error` } : {};
  const fieldError = (name: string) => invalid(name)
    ? <p id={`${name}-error`} className="mt-1 text-[12.5px] font-semibold text-rose-700">{state.error}</p> : null;
  const hint = (text: string) => <span className="mt-1 text-[12px] font-normal text-ink-500">{text}</span>;
  const ref = (value: string | null) => hint(copy.buyerRef.replace("{value}", value || copy.notStated));
  const moreOpen = !!(d.deliveryPlace || d.quantityMode || d.specMatch || d.priceOptions?.length) ||
    ["price_options", "delivery_place", "quantity_value", "spec_match", "spec_note"].includes(state.field ?? "");
  const insertTemplate = () => {
    const form = formRef.current;
    const letter = letterRef.current;
    if (!form || !letter) return;
    if (letter.value.trim() && !window.confirm(copy.templateReplace)) return;
    const fd = new FormData(form);
    const get = (k: string) => String(fd.get(k) ?? "");
    const mode = get("quantity_mode");
    letter.value = offerLetterTemplate({
      product: productName, price: get("price"), currency: get("currency"), unit: get("unit"), incoterm: get("incoterm"),
      deliveryPlace: get("delivery_place"), leadTimeDays: get("lead_time_days"), validUntil: get("valid_until"),
      quantity: mode === "full" ? buyerRefs.quantity : mode === "partial" ? get("quantity_value") : null,
      priceOptions: options,
    });
    letter.focus();
  };
  const specRef = buyerRefs.specs.map(([k, value]) => `${k}: ${value}`).join(" · ") || null;
  // Vừa nhận suất (48 giờ) thì mở sẵn form; sửa báo giá cũ thì để gập.
  return (
    <details className="group w-full" open={!!state.error || (openSlot && !editing)}>
      <summary className={`btn min-h-11 list-none ${editing ? "btn-ghost" : "btn-primary"}`}>
        <Send className="h-4 w-4" aria-hidden="true" /> {editing ? copy.revise : copy.open}
        <ChevronDown className="h-4 w-4 transition group-open:rotate-180" aria-hidden="true" />
      </summary>
      <form ref={formRef} key={JSON.stringify(state)} action={action} className="mt-3 space-y-5 rounded-xl border border-ink-200 bg-ink-50/70 p-4 sm:p-5">
        <input type="hidden" name="match_id" value={matchId} />
        <p className="text-sm leading-6 text-ink-700">{copy.intro}</p>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className={label}>{copy.price}
            <input name="price" required inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,4})?" placeholder={copy.pricePlaceholder}
              defaultValue={d.price} className={field} {...fieldProps("price")} />
            {fieldError("price") ?? ref(buyerRefs.targetPrice)}
          </label>
          <div className="grid min-w-0 grid-cols-2 gap-3">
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
          </div>
          <label className={label}>{copy.incoterm}
            <select name="incoterm" defaultValue={incoterms.includes(d.incoterm) ? d.incoterm : "FOB"} className={field} {...fieldProps("incoterm")}>
              {incoterms.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {fieldError("incoterm") ?? ref(buyerRefs.incoterm)}
          </label>
          <label className={label}>{copy.leadTime}
            <input name="lead_time_days" required type="number" min={1} max={365} defaultValue={d.leadTimeDays} className={field} {...fieldProps("lead_time_days")} />
            {fieldError("lead_time_days") ?? ref(buyerRefs.delivery)}
          </label>
          <div className="min-w-0 sm:col-span-2">
            <label htmlFor={`valid-${matchId}`} className="text-sm font-semibold text-ink-700">{copy.validUntil}</label>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {today && VALIDITY_DAYS.map((n) => {
                const date = plusDays(today, n);
                const active = validUntil === date;
                return <button key={n} type="button" onClick={() => setValidUntil(date)} aria-pressed={active}
                  className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${active ? "border-brand-700 bg-brand-50 text-brand-900" : "border-ink-200 bg-white text-ink-800 hover:border-brand-300"}`}>
                  {copy.validityDays.replace("{n}", String(n))}</button>;
              })}
              <input id={`valid-${matchId}`} name="valid_until" required type="date" value={validUntil} min={today || undefined}
                onChange={(event) => setValidUntil(event.target.value)} className="input w-auto min-w-[10.5rem]" {...fieldProps("valid_until")} />
            </div>
            {fieldError("valid_until") ?? hint(copy.validityHint)}
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <label htmlFor={`letter-${matchId}`} className="text-sm font-semibold text-ink-700">{copy.buyerNote}</label>
            <button type="button" onClick={insertTemplate} className="btn btn-ghost min-h-9 px-3 text-[13px]">
              <FileText className="h-4 w-4" aria-hidden="true" />{copy.insertTemplate}</button>
          </div>
          <textarea ref={letterRef} id={`letter-${matchId}`} name="buyer_note" rows={5} maxLength={1000} defaultValue={d.buyerNote ?? ""}
            placeholder={copy.buyerNotePlaceholder} className={`${field} w-full font-normal`} {...fieldProps("buyer_note")} />
          {fieldError("buyer_note") ?? <p className="mt-1.5 text-[12.5px] leading-5 text-ink-600">{copy.buyerNoteHint} {copy.templateHint}</p>}
        </div>

        <details className="group/more rounded-lg border border-ink-200 bg-white" open={moreOpen}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5">
            <span><span className="text-sm font-semibold text-ink-900">{copy.moreTerms}</span>
              <span className="block text-[12.5px] text-ink-500">{copy.moreTermsHint}</span></span>
            <ChevronDown className="h-4 w-4 shrink-0 text-ink-500 transition group-open/more:rotate-180" aria-hidden="true" />
          </summary>
          <div className="space-y-5 border-t border-ink-100 px-4 pb-4 pt-4">
            <fieldset className="min-w-0" {...(invalid("price_options") ? { "aria-describedby": "price_options-error" } : {})}>
              <legend className="text-sm font-semibold text-ink-700">{copy.priceOptions}</legend>
              {hint(copy.priceOptionsHint)}
              {options.length > 0 && <div className="mt-2 space-y-2">
                {options.map((o, i) => <div key={o.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_7.5rem_auto]">
                  <input name={`price_option_label_${i}`} maxLength={60} value={o.label} aria-label={copy.priceOptionLabel}
                    onChange={(event) => setOption(o.key, { label: event.target.value })} placeholder={copy.priceOptionLabelPlaceholder} className="input col-span-2 sm:col-span-1" />
                  <input name={`price_option_price_${i}`} inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,4})?" value={o.price}
                    onChange={(event) => setOption(o.key, { price: event.target.value })} aria-label={copy.priceOptionPrice} placeholder={copy.pricePlaceholder} className="input" />
                  <button type="button" onClick={() => setOptions((rows) => rows.filter((row) => row.key !== o.key))}
                    className="flex size-11 items-center justify-center rounded-lg text-ink-500 hover:bg-ink-100" aria-label={copy.removePriceOption}>
                    <X className="h-4 w-4" aria-hidden="true" /></button>
                </div>)}
              </div>}
              {options.length < PRICE_OPTIONS_MAX && <button type="button" className="btn btn-ghost mt-2 min-h-11"
                onClick={() => setOptions((rows) => [...rows, { label: "", price: "", key: nextKey.current++ }])}>
                <Plus className="h-4 w-4" aria-hidden="true" />{copy.addPriceOption}</button>}
              {fieldError("price_options")}
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>{copy.deliveryPlace}
                <input name="delivery_place" maxLength={120} defaultValue={d.deliveryPlace ?? ""} placeholder={copy.deliveryPlacePlaceholder}
                  className={field} {...fieldProps("delivery_place")} />
                {fieldError("delivery_place") ?? hint(`${copy.buyerRef.replace("{value}", buyerRefs.destination || copy.notStated)} · ${copy.deliveryPlaceHint}`)}
              </label>
              <div className="min-w-0">
                <label className={label}>{copy.quantity}
                  <select name="quantity_mode" value={quantityMode} onChange={(event) => setQuantityMode(event.target.value)} className={field}>
                    <option value="">{copy.notSpecified}</option>
                    <option value="full">{buyerRefs.quantity ? copy.quantityFull.replace("{qty}", buyerRefs.quantity) : copy.quantityFullAny}</option>
                    <option value="partial">{copy.quantityPartial}</option>
                  </select>
                </label>
                {quantityMode === "partial" && <input name="quantity_value" required maxLength={60} defaultValue={d.quantityValue ?? ""}
                  aria-label={copy.quantity} placeholder={copy.quantityPlaceholder} className="input mt-2" {...fieldProps("quantity_value")} />}
                {fieldError("quantity_value") ?? ref(buyerRefs.quantity)}
              </div>
              <div className="min-w-0 sm:col-span-2">
                <label className={label}>{copy.specMatch}
                  <select name="spec_match" value={specMatch} onChange={(event) => setSpecMatch(event.target.value)} className={field} {...fieldProps("spec_match")}>
                    <option value="">{copy.notSpecified}</option>
                    <option value="full">{copy.specFull}</option>
                    <option value="partial">{copy.specPartial}</option>
                    <option value="alternative">{copy.specAlternative}</option>
                  </select>
                </label>
                {fieldError("spec_match") ?? ref(specRef)}
                {specMatch && specMatch !== "full" && <label className={`${label} mt-3`}>{copy.specNote}
                  <textarea name="spec_note" required rows={3} maxLength={500} defaultValue={d.specNote ?? ""} placeholder={copy.specNotePlaceholder}
                    className={`${field} font-normal`} {...fieldProps("spec_note")} />
                  {fieldError("spec_note")}
                </label>}
              </div>
            </div>
          </div>
        </details>

        {openSlot && <QuoteFiles matchId={matchId} locale={locale} copy={copy.files} onBusyChange={onBusyChange} />}
        {/* RFQ chung: không ai đọc ghi chú riêng (Vexim không trình báo giá), nên chỉ giữ lời nhắn gửi người mua. */}
        {!openSlot && <label className={label}>{copy.note}
          <textarea name="note" rows={2} maxLength={1000} defaultValue={v?.note ?? ""} placeholder={direct ? copy.noteDirectPlaceholder : copy.notePlaceholder} className={`${field} font-normal`} />
        </label>}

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
