import { Breadcrumbs } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { BuyerForm } from "@/components/buyer-form";
import { requirePagePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { listSalesOwnerNames } from "@/lib/queries";

export const dynamic = "force-dynamic";

export const metadata = { title: "Thêm người mua" };

export default async function NewBuyerPage() {
  const session = await requirePagePermission("buyers.manage", "/crm/buyers");
  const owners = await listSalesOwnerNames();
  return (
    <>
      <PageHeader
        title="Thêm người mua mới"
        sub="Nhập thông tin khách hàng nước ngoài liên hệ ngoài website. Người mua tự gửi RFQ sẽ tự có hồ sơ."
        breadcrumbs={<Breadcrumbs items={[{ label: "Buyer", href: "/crm/buyers" }, { label: "Thêm mới" }]} />}
      />
      <div className="max-w-5xl">
        <BuyerForm
          owners={owners}
          canReassign={hasPermission(session.role, "users.manage")}
        />
      </div>
    </>
  );
}
