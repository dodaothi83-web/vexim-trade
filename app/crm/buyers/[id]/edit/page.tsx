import { notFound } from "next/navigation";

import { getBuyerWithSupplier, listSalesOwnerNames } from "@/lib/queries";
import { hasPermission } from "@/lib/auth/permissions";
import { ownerScopeOf } from "@/lib/auth/scope";
import { Breadcrumbs } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { BuyerForm } from "@/components/buyer-form";
import { requirePagePermission } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function EditBuyerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await requirePagePermission("buyers.manage", "/crm/buyers");
  const buyer = await getBuyerWithSupplier(id, ownerScopeOf(session));
  if (!buyer) notFound();
  const owners = await listSalesOwnerNames();

  return (
    <>
      <PageHeader
        title={`Sửa: ${buyer.company}`}
        sub="Lưu thay đổi không gửi email cho người mua."
        breadcrumbs={
          <Breadcrumbs
            items={[
              { label: "Buyer", href: "/crm/buyers" },
              { label: buyer.company, href: `/crm/buyers/${buyer.id}` },
              { label: "Sửa" },
            ]}
          />
        }
      />
      <div className="max-w-5xl">
        <BuyerForm
          buyer={buyer}
          owners={owners}
          canReassign={hasPermission(session.role, "users.manage")}
        />
      </div>
    </>
  );
}
