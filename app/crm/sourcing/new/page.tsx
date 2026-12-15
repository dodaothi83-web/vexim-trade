import { Breadcrumbs } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { getStore } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth/session";
import { StaffRfqForm } from "./staff-rfq-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tạo RFQ", robots: { index: false, follow: false } };

/** Nhân viên nhập RFQ cho người mua liên hệ ngoài website. RFQ đi luồng tìm nguồn qua Vexim. */
export default async function NewStaffRfqPage() {
  await requirePagePermission("rfq.manage", "/crm/sourcing");
  const categories = (await getStore().listCategories({ publishedOnly: true }).catch(() => []))
    .map((c) => ({ slug: c.slug, name: c.name_i18n?.vi || c.name_i18n?.en || c.slug }))
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));
  return <div className="min-w-0 max-w-4xl">
    <Breadcrumbs items={[{ label: "Tổng quan", href: "/crm/dashboard" }, { label: "Tìm nguồn", href: "/crm/sourcing" }, { label: "Tạo RFQ" }]} />
    <PageHeader title="Tạo RFQ"
      sub="Nhập yêu cầu của người mua liên hệ qua email, điện thoại hay hội chợ. RFQ vào hộp tìm nguồn như RFQ người mua tự gửi; liên hệ người mua không chia sẻ cho nhà cung cấp." />
    <div className="mt-5"><StaffRfqForm categories={categories} /></div>
  </div>;
}
