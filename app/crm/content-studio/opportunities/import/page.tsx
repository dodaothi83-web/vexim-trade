import Link from "next/link";

import { requirePagePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { PageHeader } from "@/components/page-header";
import { Crumbs } from "../crumbs";
import { Card } from "@/components/ui";
import { CsvImportForm } from "../forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Nhập cơ hội từ tệp" };

export default async function OpportunityImportPage() {
  const session = await requirePagePermission("blog.manage");
  const canManage = hasPermission(session.role, "seo.manage");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Nhập cơ hội từ tệp CSV"
        sub="Xem trước từng dòng trước khi nhập. Dòng đã có hoặc trùng sẽ không được nhập lại."
        breadcrumbs={<Crumbs items={[
          { label: "Quản lý nội dung", href: "/crm/content-studio" },
          { label: "Cơ hội nội dung", href: "/crm/content-studio/opportunities" },
          { label: "Nhập từ tệp" },
        ]} />}
      />
      <Card className="p-5">
        {canManage ? (
          <CsvImportForm />
        ) : (
          <p className="text-sm text-slate-700">Bạn chưa có quyền nhập cơ hội. Nhờ người có quyền quản lý SEO.</p>
        )}
      </Card>
      <p className="text-sm text-slate-600">
        <Link className="font-medium text-[#1F3E74] underline" href="/crm/content-studio/opportunities">Quay lại Cơ hội nội dung</Link>
      </p>
    </div>
  );
}
