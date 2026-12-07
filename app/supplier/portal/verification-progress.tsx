import Link from "next/link";
import { AlertCircle, ArrowRight, CheckCircle2, Circle, Clock3, ShieldCheck } from "lucide-react";

import type { VerificationCertificateRow, VerificationProgress, VerificationProgressStep } from "@/lib/supplier-portal/verification-progress";
import { fill } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";
import { OverviewMessages } from "@/lib/i18n/portal/overview";
import { Panel } from "./portal-ui";

/**
 * Hai cách nhìn cùng một tiến độ xác thực:
 *  - `VerificationProgressPanel`: khối đầy đủ trên trang tổng quan, mỗi mục một dòng
 *    "Đã xác thực / Chưa xác thực" kèm việc cần làm;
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

const CHIP: Record<VerificationProgressStep["tone"], string> = {
  emerald: "bg-emerald-50 text-emerald-800",
  amber: "bg-amber-50 text-amber-900",
  rose: "bg-rose-50 text-rose-800",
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

function ProgressRow({ step, current }: { step: Row; current: boolean }) {
  return <li aria-current={current ? "step" : undefined}
    className={`grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 px-5 sm:flex sm:items-center ${current ? "bg-brand-50/40 py-4" : "py-3"}`}>
    <StepDot step={step} size={current ? "h-9 w-9" : "h-7 w-7"} icon={current ? "h-4 w-4" : "h-3.5 w-3.5"} />
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="text-[13.5px] font-bold text-ink-900">{step.title}</h3>
        <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${CHIP[step.tone]}`}>{step.status}</span>
        {step.metric && <span className="text-[11px] text-ink-500">{step.metric}</span>}
      </div>
      {current && <>
        <p className="mt-1 text-[12px] leading-5 text-ink-600">{step.description}</p>
        {step.note && <p className={`mt-0.5 text-[12px] leading-5 ${step.tone === "rose" ? "font-semibold text-rose-700" : "text-ink-700"}`}>{step.note}</p>}
      </>}
      {!current && step.tone === "rose" && step.note && <p className="mt-0.5 text-[12px] font-semibold leading-5 text-rose-700">{step.note}</p>}
    </div>
    <Link href={step.href} className={`${current ? "btn btn-primary" : "btn btn-ghost"} btn-sm col-start-2 justify-self-start sm:shrink-0`}>
      {step.action}<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
    </Link>
  </li>;
}

/**
 * Khối xác thực trên trang tổng quan: mục nào đã có, mục nào còn thiếu, và nút làm tiếp.
 *
 * Câu của từng mục do mô hình `buildVerificationProgress` sinh theo `locale`; khung của
 * khối (tiêu đề, ghi chú) đọc từ từ điển cổng.
 */
export function VerificationProgressPanel({ progress, messages, lang }: {
  progress: VerificationProgress;
  messages: OverviewMessages["verificationPanel"];
  lang: Locale;
}) {
  return <div lang={lang}><Panel
    id="xac-minh"
    icon={<ShieldCheck className="h-4 w-4 text-brand-700" />}
    title={messages.title}
    sub={messages.sub}
    action={<span className="rounded-full bg-brand-50 px-3 py-1 text-[11px] font-bold text-brand-800">
      {fill(messages.counter, { have: progress.haveCount, total: progress.total })}
    </span>}
    flush
  >
    {/* Gọn: mục đã có một dòng; chỉ mục cần làm tiếp mở mô tả, ghi chú và nút chính. */}
    <ol className="divide-y divide-ink-100">
      {progress.steps.map((step) => <ProgressRow key={step.level} step={step} current={progress.currentLevel === step.level} />)}
      {progress.certificate && <ProgressRow step={progress.certificate} current={false} />}
    </ol>

    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-ink-100 bg-ink-50/60 px-5 py-3 text-[11px] leading-5 text-ink-500">
      <p>{messages.footnote}</p>
      <Link href="/supplier/portal/services" className="font-semibold text-brand-700 hover:underline">{messages.servicesLink}</Link>
    </div>
  </Panel></div>;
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
