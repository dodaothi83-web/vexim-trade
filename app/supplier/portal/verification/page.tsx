import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { VeximInspectionIcon as Factory, VeximDocumentIcon as FileCheck2, VeximDeliveryIcon as Ship } from "@/components/brand/vexim-icons";

import { PageHeader } from "@/components/page-header";
import { GuideHint } from "@/components/guides/guide-hint";
import { supplierPortalAccess } from "@/lib/supplier-portal/access";
import { portalApproved } from "@/lib/supplier-portal/onboarding";
import { buildVerificationProgress } from "@/lib/supplier-portal/verification-progress";
import { getPortalMessages } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const { m } = await getPortalMessages();
  return { title: m.verification.index.metaTitle, robots: { index: false, follow: false } };
}

/**
 * Điểm vào cũ của cổng tự xác thực. Mỗi mục xác thực có trang riêng (giấy tờ, `/export`,
 * `/factory`); trang này chỉ liệt kê các mục và trạng thái, không chứa biểu mẫu, để đường
 * dẫn cũ hoặc link trong email không bị 404.
 */
export default async function SupplierVerificationIndexPage() {
  const access = await supplierPortalAccess();
  if (!access) redirect("/login");
  if (!portalApproved(access.supplier)) redirect("/supplier/portal");
  const { locale, m } = await getPortalMessages();
  const copy = m.verification.index;
  const { reviews, supplier } = access;
  const progress = buildVerificationProgress({ supplierId: supplier.id, supplierType: supplier.supplier_type, reviews, locale });

  return <>
    <PageHeader help={<GuideHint topic="ho-so-xac-minh" />} eyebrow={copy.eyebrow} title={copy.title} sub={copy.sub} />
    <div className="grid gap-3 sm:grid-cols-3">
      {progress.steps.map((step) => {
        const Icon = step.level === 1 ? FileCheck2 : step.level === 2 ? Factory : Ship;
        return <Link key={step.level} href={step.href}
          className="group flex items-start gap-3 rounded-xl border border-ink-200 bg-white p-4 shadow-sm transition hover:border-brand-300 hover:shadow-md">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><Icon className="h-5 w-5" aria-hidden="true" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-bold text-ink-900">{step.title}</span>
            <span className={`mt-0.5 block text-[11.5px] font-semibold ${step.tone === "emerald" ? "text-emerald-700" : step.tone === "rose" ? "text-rose-700" : step.tone === "amber" ? "text-amber-800" : "text-ink-500"}`}>{step.metric ? `${step.status} · ${step.metric}` : step.status}</span>
          </span>
          <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-ink-300 group-hover:text-brand-600" aria-hidden="true" />
        </Link>;
      })}
    </div>
    <p className="mt-4 text-[11.5px] leading-5 text-ink-500">{copy.footnote}</p>
  </>;
}
