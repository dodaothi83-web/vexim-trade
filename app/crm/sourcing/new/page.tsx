import { Breadcrumbs } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { getStore } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth/session";
import { StaffRfqForm } from "./staff-rfq-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tạo RFQ", robots: { index: false, follow: false } };

/** Nhân viên nhập RFQ từ sàn B2B khác hoặc từ người mua liên hệ trực tiếp. RFQ chung: duyệt rồi đăng lên bảng yêu cầu mua hàng. */
export default async function NewStaffRfqPage() {
  await requirePagePermission("rfq.manage", "/crm/sourcing");
  const categories = (await getStore().listCategories({ publishedOnly: true }).catch(() => []))
    .map((c) => ({ slug: c.slug, name: c.name_i18n?.vi || c.name_i18n?.en || c.slug }))
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));
  return <div className="min-w-0 max-w-4xl">
    <Breadcrumbs items={[{ label: "Tổng quan", href: "/crm/dashboard" }, { label: "RFQ chung", href: "/crm/sourcing" }, { label: "Tạo RFQ" }]} />
    <PageHeader title="Tạo RFQ"
      sub="Dán nguyên văn yêu cầu của người mua. Vexim duyệt bài trước khi đăng lên bảng." />
    <div className="mt-5"><StaffRfqForm categories={categories} /></div>
  </div>;
}
