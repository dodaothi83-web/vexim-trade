import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import { VeximInspectionIcon as Factory, VeximDocumentIcon as FileCheck2, VeximDeliveryIcon as Ship } from "@/components/brand/vexim-icons";

import type { VerificationMessages } from "@/lib/i18n/portal/verification";

/**
 * Ba mục xác thực dùng chung một dải tab (doanh nghiệp, lịch sử xuất khẩu, nhà máy).
 * Không đánh số bước: các mục độc lập, làm mục nào trước cũng được.
 *
 * Mỗi mục vẫn là một trang riêng: bấm tab là mở đúng trang của mục đó.
 */
export const VERIFICATION_STEPS = [
  { level: 1, titleKey: "l1", href: "/supplier/portal/documents", icon: FileCheck2 },
  // Thứ tự hiển thị: doanh nghiệp, xuất khẩu, nhà máy (mã level giữ nguyên).
  { level: 3, titleKey: "l3", href: "/supplier/portal/verification/export", icon: Ship },
  { level: 2, titleKey: "l2", href: "/supplier/portal/verification/factory", icon: Factory },
  { level: "certificate", titleKey: "certificate", href: "/supplier/portal/documents?view=certificates", icon: BadgeCheck },
] as const;

/** Dải tab dùng chung cho ba mục; nhãn đọc từ `portal.verification.tabs`. */
export function LevelTabs({ current, partner = false, copy }: {
  current: 1 | 2 | 3 | "certificate"; partner?: boolean; copy: VerificationMessages["tabs"];
}) {
  return <nav aria-label={copy.aria} className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
    {VERIFICATION_STEPS.map((step) => {
      const Icon = step.icon;
      const title = step.level === 2 && partner ? copy.partnerFactory : copy.titles[step.titleKey];
      const active = current === step.level;
      return <Link key={step.level} href={step.href} aria-current={active ? "page" : undefined}
        className={`group flex items-center gap-3 rounded-xl border px-4 py-3 transition ${active ? "border-brand-400 bg-brand-50 shadow-sm" : "border-ink-200 bg-white hover:border-brand-300 hover:bg-brand-50/40"}`}>
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${active ? "bg-brand-700 text-white" : "bg-ink-100 text-ink-600 group-hover:bg-brand-100 group-hover:text-brand-800"}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block text-[13.5px] font-bold ${active ? "text-brand-900" : "text-ink-900"}`}>{title}</span>
        </span>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${active ? "bg-brand-700 text-white" : "bg-ink-100 text-ink-600 group-hover:bg-brand-100 group-hover:text-brand-800"}`}>
          {active ? copy.current : copy.open}
        </span>
      </Link>;
    })}
  </nav>;
}
