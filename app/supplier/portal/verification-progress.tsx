import Link from "next/link";
import { AlertCircle, ArrowRight, CheckCircle2, Circle, Clock3, ShieldCheck } from "lucide-react";

import type { VerificationCertificateRow, VerificationProgress, VerificationProgressStep } from "@/lib/supplier-portal/verification-progress";
import { fill } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";
import { OverviewMessages } from "@/lib/i18n/portal/overview";

/**
 * Hai cách nhìn cùng một tiến độ xác thực:
 *  - `VerificationSummaryLine`: một dòng trên trang tổng quan, chỉ nêu mục đã xác thực;
 *  - `StorefrontVerificationActions`: bản gọn đặt ngay dưới phần “What we checked”
 *    ở “Hồ sơ doanh nghiệp”, chỉ nhà cung cấp thấy, để họ bấm thẳng tới nơi nộp bằng chứng.
 *
 * Cả hai chỉ đọc mô hình từ `lib/supplier-portal/verification-progress`; không tự suy ra
 * “đã duyệt” từ việc tải tệp.
 */

const CIRCLE: Record<VerificationProgressStep["tone"], string> = {
  emerald: "bg-emerald-600 text-white",
  amber: "bg-amber-100 text-amber-900 ring-1 ring-amber-300",
  rose: "bg-rose-100 text-rose-900 ring-1 ring-rose-300",
  ink: "bg-ink-100 text-ink-600",
};

type Row = VerificationProgressStep | VerificationCertificateRow;

/** Biểu tượng trạng thái, không đánh số: các mục xác thực độc lập, không phải các bước. */
function StepDot({ step, size = "h-9 w-9", icon = "h-4 w-4" }: {
  step: Row;
  size?: string;
  icon?: string;
}) {
  const Icon = step.state === "approved" ? CheckCircle2 : step.state === "reviewing" ? Clock3 : step.tone === "rose" ? AlertCircle : Circle;
  return <span className={`flex shrink-0 items-center justify-center rounded-full ${size} ${CIRCLE[step.tone]}`}>
    <Icon className={icon} aria-hidden="true" />
  </span>;
}

/**
 * Thẻ xác thực trên trang Tổng quan (17/12/2026): dấu xác thực giúp người mua tin và tìm thấy nhà
 * cung cấp, nên thẻ nổi bật, liệt kê từng dấu (đã có hay chưa) và một nút thêm dấu.
 */
export function VerificationSummaryLine({ progress, messages, lang }: {
  progress: VerificationProgress;
  messages: OverviewMessages["verificationLine"];
  lang: Locale;
}) {
  const rows = [...progress.steps, ...(progress.certificate ? [progress.certificate] : [])];
  const done = rows.filter((row) => row.state === "approved").length;
  const complete = rows.length > 0 && done === rows.length;
  return <section lang={lang} aria-labelledby="overview-verification" data-testid="overview-verification"
    className="rounded-xl border border-brand-200 bg-gradient-to-br from-brand-50 to-white p-5 shadow-sm">
    <div className="flex flex-wrap items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-white"><ShieldCheck className="h-5 w-5" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="overview-verification" className="text-[16px] font-bold text-ink-900">{messages.title}</h2>
          <span className="rounded-full bg-white px-2.5 py-0.5 text-[12px] font-semibold text-brand-800 ring-1 ring-brand-200">
            {fill(messages.count, { done, total: rows.length })}</span>
        </div>
        <p className="mt-1 text-[13px] leading-5 text-ink-700">{messages.body}</p>
      </div>
    </div>
    <ul className="mt-3 flex flex-wrap gap-2">
      {rows.map((row) => <li key={row.titleEn}>
        <Link href={row.href} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold ${row.state === "approved"
          ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200" : "bg-white text-ink-700 ring-1 ring-ink-200 hover:ring-brand-300"}`}>
          {row.state === "approved" ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            : row.state === "reviewing" ? <Clock3 className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
            : <Circle className="h-3.5 w-3.5 text-ink-400" aria-hidden="true" />}
          {lang === "en" ? row.titleEn : row.title}
          {row.state !== "approved" && <span className="font-normal text-ink-500">· {lang === "en" ? row.statusEn : row.status}</span>}
        </Link>
      </li>)}
    </ul>
    <Link href="/supplier/portal/verification" className={complete
      ? "mt-4 inline-flex items-center gap-1 text-[13px] font-semibold text-brand-700 hover:underline"
      : "mt-4 inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand-700 px-4 text-[13px] font-semibold text-white hover:bg-brand-800"}>
      {complete ? messages.link : messages.add}<ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  </section>;
}

/** Khối nút ngay dưới phần kiểm toán ở “Hồ sơ doanh nghiệp”. Chỉ NCC thấy, buyer không thấy. */
export function StorefrontVerificationActions({ progress }: { progress: VerificationProgress }) {
  return <section aria-labelledby="supplier-verification-actions"
    className="rounded-xl border border-dashed border-brand-300 bg-brand-50/40 p-5 sm:p-6">
    <div className="flex flex-wrap items-center gap-2">
      <ShieldCheck className="h-5 w-5 text-brand-700" aria-hidden="true" />
      <h2 id="supplier-verification-actions" className="text-lg font-bold text-ink-900">Your verifications</h2>
      <span className="rounded-full bg-white px-2.5 py-0.5 text-[10.5px] font-bold tracking-wider text-brand-800 uppercase ring-1 ring-brand-200">
        Supplier only
      </span>
    </div>
    <p className="mt-2 text-xs leading-5 text-ink-600">
      Only you see this. Each verification shows on your profile once we approve it.
    </p>
    <ol className="mt-3 space-y-2">
      {[...progress.steps, ...(progress.certificate ? [progress.certificate] : [])].map((step) => {
        const current = "level" in step && progress.currentLevel === step.level;
        return <li key={step.titleEn} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-lg border border-ink-200 bg-white px-3 py-2.5 sm:flex sm:flex-wrap">
          <StepDot step={step} size="h-7 w-7" icon="h-3.5 w-3.5" />
          <div className="min-w-0 flex-1">
            <span className="block text-[12.5px] font-bold text-ink-900">{step.titleEn}</span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-ink-600">
              <span className={`inline-flex items-center gap-1 font-semibold ${step.tone === "emerald" ? "text-emerald-700" : step.tone === "rose" ? "text-rose-700" : step.tone === "amber" ? "text-amber-800" : "text-ink-500"}`}>
                {step.state === "reviewing" && <Clock3 className="h-3 w-3" aria-hidden="true" />}
                {step.statusEn}
              </span>
              {step.metricEn && <><span aria-hidden="true">·</span><span>{step.metricEn}</span></>}
            </span>
          </div>
          <Link href={step.href} className={`${current ? "btn btn-primary" : "btn btn-ghost"} btn-sm col-start-2 justify-self-start sm:shrink-0`}>
            {step.actionEn}<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </li>;
      })}
    </ol>
  </section>;
}
