"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";

import {
  answerIntroPromptAction, confirmIntroductionsWithTokenAction, finishOnboardingAction, saveIntroductionsAction, stopInvitesWithTokenAction, unsubscribeWithTokenAction,
} from "@/app/(public)/buyer/introductions/actions";
import type { Locale } from "@/lib/i18n/config";
import { fill } from "@/lib/i18n/format";
import { buyerIntroMessages } from "@/lib/i18n/buyer-introductions";

/**
 * Người mua chọn ngành hàng và đồng ý nhận giới thiệu nhà cung cấp (đợt 1). Danh sách ngành do máy
 * chủ đọc từ bảng categories (ngành đang đăng), nên thêm ngành không phải sửa ở đây.
 */
export type IntroCategoryOption = { id: string; slug: string; name: string; nameVi?: string };

export function CategoryPicker({ categories, selected, onChange, disabled, locale = "en" }: {
  categories: IntroCategoryOption[]; selected: string[]; onChange: (ids: string[]) => void; disabled?: boolean; locale?: Locale;
}) {
  const m = buyerIntroMessages[locale];
  const [query, setQuery] = useState("");
  const many = categories.length > 12;
  const shown = many && query.trim() ? categories.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase())) : categories;
  return <div>
    {many && <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={m.searchProducts} aria-label={m.searchProducts}
      className="mb-3 w-full rounded-lg border border-ink-200 px-3 py-2 text-sm" />}
    <div role="group" aria-label={m.productsYouSource} className="flex flex-wrap gap-2">
      {shown.map((c) => {
        const on = selected.includes(c.id);
        return <button key={c.id} type="button" aria-pressed={on} disabled={disabled}
          onClick={() => onChange(on ? selected.filter((id) => id !== c.id) : [...selected, c.id])}
          className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-semibold transition disabled:opacity-60 ${on ? "border-brand-700 bg-brand-50 text-brand-900 ring-2 ring-brand-100" : "border-ink-200 bg-white text-ink-700 hover:border-ink-300"}`}>
          <span aria-hidden="true" className={`flex size-4 items-center justify-center rounded-full border ${on ? "border-brand-700 bg-brand-700 text-white" : "border-ink-300"}`}>{on && <Check className="size-3" />}</span>{c.name}
        </button>;
      })}
    </div>
  </div>;
}

export type IntroFrequency = "weekly" | "twice";

/** Mức nhận thư: hai thư (sản phẩm thứ Ba, thị trường thứ Sáu) hoặc một thư (chỉ sản phẩm). */
export function FrequencyPicker({ value, onChange, disabled, locale = "en" }: { value: IntroFrequency; onChange: (v: IntroFrequency) => void; disabled?: boolean; locale?: Locale }) {
  const m = buyerIntroMessages[locale];
  const options: Array<{ value: IntroFrequency; label: string; hint: string }> = [
    { value: "twice", label: m.twice, hint: m.twiceHint },
    { value: "weekly", label: m.weekly, hint: m.weeklyHint },
  ];
  // HTML truyền theo luồng có thể chứa tạm vài bản sao của nhóm radio cùng `name`; trình duyệt bỏ
  // chọn bản trước khi gặp bản sau, nên sau hydrate ô đang chọn mất chấm dù React vẫn coi là chọn.
  // Đặt lại `checked` theo state sau khi gắn vào trang (và mỗi khi đổi) để chấm luôn khớp viền.
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    group.current?.querySelectorAll<HTMLInputElement>("input[type=radio]").forEach((input) => { input.checked = input.value === value; });
  }, [value]);
  return <fieldset className="mt-5">
    <legend className="mb-2 text-[13px] font-bold text-ink-800">{m.howOften}</legend>
    <div ref={group} className="grid gap-2 sm:grid-cols-2">{options.map((o) => <label key={o.value}
      className={`flex cursor-pointer gap-2.5 rounded-xl border p-3 text-sm ${value === o.value ? "border-brand-700 bg-brand-50 ring-2 ring-brand-100" : "border-ink-200 bg-white"}`}>
      <input type="radio" name="intro-frequency" value={o.value} className="mt-1 accent-brand-700" checked={value === o.value} disabled={disabled} onChange={() => onChange(o.value)} />
      <span><b className="text-ink-900">{o.label}</b><span className="block text-[13px] text-ink-500">{o.hint}</span></span>
    </label>)}</div>
  </fieldset>;
}

/** Trang mở từ thư mời (không cần đăng nhập): chọn ngành rồi Confirm. */
export function IntroTokenForm({ token, categories, initial, frequency: initialFrequency = "twice", locale = "en" }: { token: string; categories: IntroCategoryOption[]; initial: string[]; frequency?: IntroFrequency; locale?: Locale }) {
  const m = buyerIntroMessages[locale];
  const [selected, setSelected] = useState(initial);
  const [frequency, setFrequency] = useState<IntroFrequency>(initialFrequency);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (done) return <div>
    <div role="status" className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">
      <Check className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <p><b>{m.doneTitle}</b> {fill(m.doneBody, { categories: categories.filter((c) => selected.includes(c.id)).map((c) => c.name).join(", "), frequency: frequency === "twice" ? m.twiceLower : m.weeklyLower })}</p>
    </div>
    <h2 className="mb-2 mt-6 text-base font-bold text-ink-900">{m.browseNow}</h2>
    <div className="flex flex-wrap gap-2">{categories.filter((c) => selected.includes(c.id)).map((c) =>
      <Link key={c.id} href={`/products/${encodeURIComponent(c.slug)}`} className="rounded-lg border border-ink-200 px-3 py-2 text-sm font-semibold text-ink-800 hover:border-brand-300">{fill(m.categorySuppliers, { category: c.name })}</Link>)}</div>
  </div>;
  return <div>
    <CategoryPicker categories={categories} selected={selected} onChange={setSelected} disabled={pending} locale={locale} />
    <FrequencyPicker value={frequency} onChange={setFrequency} disabled={pending} locale={locale} />
    <p className="mt-4 text-[13px] text-ink-500">{m.unsubscribeHint}</p>
    {error && <p role="alert" className="mt-2 text-sm font-semibold text-rose-700">{error}</p>}
    <div className="mt-5 flex flex-wrap gap-3">
      <button type="button" disabled={pending || !selected.length} onClick={() => start(async () => {
        setError(null);
        const result = await confirmIntroductionsWithTokenAction(token, selected, frequency, locale).catch(() => ({ ok: false, message: m.results.failed }));
        if (result.ok) setDone(true); else setError(result.message ?? null);
      })} className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-800 disabled:opacity-60">
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}{m.sendMe}</button>
      <Link href={locale === "vi" ? "/?lang=vi" : "/"} className="rounded-lg border border-ink-200 px-5 py-2.5 text-sm font-bold text-ink-800 hover:bg-ink-50">{m.notNow}</Link>
    </div>
  </div>;
}

/** "Don't ask me again": xác nhận bằng nút (máy quét thư mở link cũng không tự huỷ). */
export function IntroStopForm({ token, locale = "en" }: { token: string; locale?: Locale }) {
  const m = buyerIntroMessages[locale];
  const [state, setState] = useState<"idle" | "done" | "error">("idle");
  const [pending, start] = useTransition();
  if (state === "done") return <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{m.stopDone}</p>;
  return <div>
    <button type="button" disabled={pending} onClick={() => start(async () => {
      const result = await stopInvitesWithTokenAction(token).catch(() => ({ ok: false }));
      setState(result.ok ? "done" : "error");
    })} className="rounded-lg bg-brand-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-800 disabled:opacity-60">{m.stopAction}</button>
    {state === "error" && <p role="alert" className="mt-2 text-sm text-rose-700">{m.results.failed}</p>}
  </div>;
}

/** Huỷ nhận thư (link "Unsubscribe" trong thư): bấm nút mới huỷ. */
export function IntroUnsubscribeForm({ token, locale = "en" }: { token: string; locale?: Locale }) {
  const m = buyerIntroMessages[locale];
  const [state, setState] = useState<"idle" | "done" | "error">("idle");
  const [pending, start] = useTransition();
  if (state === "done") return <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{m.unsubscribed}</p>;
  return <div>
    <button type="button" disabled={pending} onClick={() => start(async () => {
      const result = await unsubscribeWithTokenAction(token).catch(() => ({ ok: false }));
      setState(result.ok ? "done" : "error");
    })} className="rounded-lg bg-brand-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-800 disabled:opacity-60">{m.unsubscribe}</button>
    {state === "error" && <p role="alert" className="mt-2 text-sm text-rose-700">{m.results.failed}</p>}
  </div>;
}

/** Thông báo sau khi bấm Lưu: khung màu, có biểu tượng, đủ lớn để thấy ngay dưới nút. */
function SaveNote({ ok, text }: { ok: boolean; text: string }) {
  return <p role={ok ? "status" : "alert"} className={`mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm font-semibold ${ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-700"}`}>
    {ok ? <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}{text}
  </p>;
}

/** Ô "Supplier introductions" trong tài khoản người mua. */
export function IntroAccountCard({ categories, optIn, initial, frequency: initialFrequency = "twice", locale = "en" }: { categories: IntroCategoryOption[]; optIn: boolean; initial: string[]; frequency?: IntroFrequency; locale?: Locale }) {
  const m = buyerIntroMessages[locale];
  const [frequency, setFrequency] = useState<IntroFrequency>(initialFrequency);
  const router = useRouter();
  const [on, setOn] = useState(optIn);
  const [selected, setSelected] = useState(initial);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  // Đổi lựa chọn sau khi đã lưu: bỏ thông báo cũ để người mua biết cần bấm Lưu lại.
  const edit = <T,>(set: (v: T) => void) => (v: T) => { set(v); setNote(null); };
  const needsPick = on && !selected.length;
  return <section aria-labelledby="intro-title" className="rounded-2xl border border-ink-200 bg-white p-5 shadow-sm sm:p-6">
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <h2 id="intro-title" className="text-base font-bold text-ink-900">{m.title}</h2>
        <p className="mt-0.5 text-sm leading-6 text-ink-500">{m.intro}</p>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={m.title} disabled={pending} onClick={() => edit(setOn)(!on)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-brand-700" : "bg-ink-200"}`}>
        <span className={`absolute top-1 size-4 rounded-full bg-white shadow transition-all ${on ? "left-6" : "left-1"}`} />
      </button>
    </div>
    {on && <div className="mt-4"><p className="mb-2 text-[13px] font-bold text-ink-800">{m.productsYouSource}</p>
      <CategoryPicker categories={categories} selected={selected} onChange={edit(setSelected)} disabled={pending} locale={locale} />
      <FrequencyPicker value={frequency} onChange={edit(setFrequency)} disabled={pending} locale={locale} /></div>}
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button type="button" disabled={pending || needsPick} aria-busy={pending} onClick={() => start(async () => {
        setNote(null);
        const result = await saveIntroductionsAction(on, selected, frequency, locale).catch(() => ({ ok: false, message: m.results.failed }));
        setNote({ ok: result.ok, text: result.message || (result.ok ? m.results.saved : m.results.failed) });
        if (result.ok) router.refresh();
      })} className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-bold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-60">
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}{pending ? m.saving : m.save}</button>
      <span className="text-xs text-ink-500">{needsPick ? m.pickOneHint : m.private}</span>
    </div>
    <div aria-live="polite">{note && <SaveNote ok={note.ok} text={note.text} />}</div>
  </section>;
}

/** Bước chọn ngành ngay sau khi đăng ký (một lần; Skip là thôi). */
export function IntroOnboardingCard({ categories, initial, locale = "en" }: { categories: IntroCategoryOption[]; initial: string[]; locale?: Locale }) {
  const m = buyerIntroMessages[locale];
  const router = useRouter();
  const [selected, setSelected] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const finish = (ids: string[] | null) => start(async () => {
    setError(null);
    const result = await finishOnboardingAction(ids, locale).catch(() => ({ ok: false, message: m.results.failed }));
    if (result.ok) router.refresh(); else setError(result.message ?? null);
  });
  return <section aria-labelledby="intro-onboarding-title" className="rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 to-white p-5 shadow-sm sm:p-6">
    <h2 id="intro-onboarding-title" className="text-lg font-bold text-ink-900">{m.onboardingTitle}</h2>
    <p className="mb-4 mt-1 text-sm leading-6 text-ink-600">{m.onboardingBody}</p>
    <CategoryPicker categories={categories} selected={selected} onChange={setSelected} disabled={pending} locale={locale} />
    <p className="mt-3 text-[13px] text-ink-500">{m.note}</p>
    {error && <p role="alert" className="mt-2 text-sm font-semibold text-rose-700">{error}</p>}
    <div className="mt-4 flex flex-wrap gap-3">
      <button type="button" disabled={pending || !selected.length} aria-busy={pending} onClick={() => finish(selected)} className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-bold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-60">
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}{pending ? m.saving : m.sendMe}</button>
      <button type="button" disabled={pending} onClick={() => finish(null)} className="rounded-lg border border-ink-200 bg-white px-4 py-2 text-sm font-bold text-ink-700 hover:bg-ink-50 disabled:opacity-60">{m.skip}</button>
    </div>
  </section>;
}

/** Lời mời đúng lúc (sau báo giá / sau khi lưu sản phẩm): một bấm là thêm đúng ngành đó. */
export function IntroPrompt({ category, source, compact = false, locale = "en" }: { category: IntroCategoryOption; source: "rfq" | "saved"; compact?: boolean; locale?: Locale }) {
  const m = buyerIntroMessages[locale];
  const [state, setState] = useState<"ask" | "yes" | "no">("ask");
  const [pending, start] = useTransition();
  const answer = (yes: boolean) => start(async () => {
    const result = await answerIntroPromptAction(category.id, yes, source, locale).catch(() => ({ ok: false }));
    if (result.ok) setState(yes ? "yes" : "no");
  });
  if (state === "no") return null;
  if (state === "yes") return <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{fill(m.promptDone, { category: category.name })}</p>;
  return <div className={`flex flex-wrap items-center gap-3 rounded-xl border border-ink-200 bg-white ${compact ? "p-3 text-[13px]" : "px-4 py-3 text-sm"} shadow-sm`}>
    <p className="min-w-0 flex-1 leading-6"><b>{fill(source === "rfq" ? m.promptRfq : m.promptSaved, { category: category.name })}</b>
      <span className="block text-ink-500">{m.promptBody}</span></p>
    <button type="button" disabled={pending} onClick={() => answer(true)} className="rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-bold text-white hover:bg-brand-800 disabled:opacity-60">{m.yes}</button>
    <button type="button" disabled={pending} onClick={() => answer(false)} className="rounded-lg border border-ink-200 px-3.5 py-2 text-sm font-bold text-ink-700 hover:bg-ink-50 disabled:opacity-60">{m.no}</button>
  </div>;
}
