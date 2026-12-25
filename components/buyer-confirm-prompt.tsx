import type { Locale } from "@/lib/i18n/config";
import { FormSubmitButton } from "@/components/form-submit-button";

const COPY = {
  en: {
    title: "Is this your buying request?",
    found: "Vexim found it on", recorded: "Vexim recorded this request for you.",
    share: "If you confirm, up to 8 Vietnamese suppliers can open it to see your company, name, email and phone, and contact you.",
    hidden: "Until then, suppliers cannot see who you are.",
    yes: "Confirm and get quotes", no: "Remove this request",
    done: "Confirmed. Suppliers can now open your request and contact you.",
    removed: "Removed. Suppliers will not see this request.",
  },
  vi: {
    title: "Đây có phải yêu cầu mua hàng của bạn?",
    found: "Vexim tìm thấy tin này trên", recorded: "Vexim đã ghi lại yêu cầu này cho bạn.",
    share: "Khi bạn xác nhận, tối đa 8 nhà cung cấp Việt Nam mở được yêu cầu để xem công ty, tên, email, điện thoại của bạn và liên hệ với bạn.",
    hidden: "Trước đó, nhà cung cấp không biết bạn là ai.",
    yes: "Xác nhận và nhận báo giá", no: "Gỡ yêu cầu này",
    done: "Đã xác nhận. Nhà cung cấp mở được yêu cầu và liên hệ với bạn.",
    removed: "Đã gỡ. Nhà cung cấp sẽ không thấy yêu cầu này.",
  },
} as const;

/** Người mua tự xác nhận hoặc gỡ RFQ do Vexim nhập. Form thường, không cần JavaScript. */
export function BuyerConfirmPrompt({ rfqId, source, state, locale, action }: {
  rfqId: string; source: { url: string; host: string } | null; state: "ask" | "done" | "removed"; locale: Locale; action: (fd: FormData) => Promise<void>;
}) {
  const t = COPY[locale === "vi" ? "vi" : "en"];
  if (state !== "ask") return <p role="status" className={`rounded-xl border p-4 text-[13.5px] font-semibold ${state === "done"
    ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-ink-200 bg-ink-50 text-ink-800"}`}>{t[state]}</p>;
  return (
    <section id="confirm" aria-labelledby="confirm-title" className="scroll-mt-20 rounded-xl border border-amber-300 bg-amber-50 p-5">
      <h2 id="confirm-title" className="text-[15px] font-bold text-ink-900">{t.title}</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-800">
        {source ? <>{t.found} <a href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold underline">{source.host}</a>.</> : t.recorded}
        {" "}{t.share} {t.hidden}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <form action={action}>
          <input type="hidden" name="rfq_id" value={rfqId} /><input type="hidden" name="answer" value="confirm" />
          <FormSubmitButton className="btn btn-primary">{t.yes}</FormSubmitButton>
        </form>
        <form action={action}>
          <input type="hidden" name="rfq_id" value={rfqId} /><input type="hidden" name="answer" value="remove" />
          <FormSubmitButton className="btn btn-ghost">{t.no}</FormSubmitButton>
        </form>
      </div>
    </section>
  );
}
