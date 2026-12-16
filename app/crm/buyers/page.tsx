import Link from "next/link";
import { KanbanSquare, UserPlus } from "lucide-react";

import { listBuyersWithSupplier, listSalesOwnerNames } from "@/lib/queries";
import { getStore } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth/session";
import { ownerScopeOf } from "@/lib/auth/scope";
import { hasPermission } from "@/lib/auth/permissions";
import { PageHeader } from "@/components/page-header";
import { BuyerTable } from "@/components/buyer-table";

export const dynamic = "force-dynamic";

export const metadata = { title: "Buyer" };

export default async function BuyersPage({
  searchParams,
}: {
  searchParams: Promise<{ owner?: string }>;
}) {
  const session = await requirePagePermission("buyers.view", "/crm/dashboard");
  const { owner: ownerFilter } = await searchParams;
  const canManage = hasPermission(session.role, "buyers.manage");

  const [buyers, suppliers, salesNames] = await Promise.all([
    listBuyersWithSupplier(ownerScopeOf(session)),
    getStore().listSuppliers(),
    listSalesOwnerNames(),
  ]);
  // Chỉ quản trị viên thấy buyer chưa có người phụ trách (nhân viên sale đã bị giới hạn theo phạm vi)
  const unassignedCount = buyers.filter((b) => !(b.owner ?? "").trim()).length;
  const shownBuyers = ownerFilter === "unassigned" ? buyers.filter((b) => !(b.owner ?? "").trim()) : buyers;
  // RFQ data follows the same owner scope as the visible buyers; never join by email/company.
  const outreach = hasPermission(session.role, "rfq.view")
    ? await getStore().listBuyerRfqOutreach(shownBuyers.map((b) => b.id))
    : [];

  return (
    <>
      <PageHeader
        title="Buyer"
        sub={`${buyers.length} khách hàng · đổi trạng thái ngay trên dòng để gửi email cập nhật cho người mua và nhà cung cấp`}
        actions={
          <>
            <Link href="/crm/buyers/introductions" className="btn btn-ghost">Người mua nhận giới thiệu</Link>
            <Link href="/crm/buyers/digest" className="btn btn-ghost">Thư giới thiệu</Link>
            <Link href="/crm/pipeline" className="btn btn-ghost">
              <KanbanSquare className="h-4 w-4" />
              Xem pipeline
            </Link>
            {canManage && (
              <Link href="/crm/buyers/new" className="btn btn-primary">
                <UserPlus className="h-4 w-4" />
                Thêm buyer
              </Link>
            )}
          </>
        }
      />
      <div className="mb-3 flex flex-wrap gap-2 text-[13px]">
        <Link href="/crm/buyers" className={ownerFilter === "unassigned" ? "btn btn-ghost" : "btn btn-primary"}>
          Tất cả
        </Link>
        {unassignedCount > 0 && (
          <Link
            href="/crm/buyers?owner=unassigned"
            className={ownerFilter === "unassigned" ? "btn btn-primary" : "btn btn-ghost"}
          >
            Chưa có sale phụ trách ({unassignedCount})
          </Link>
        )}
      </div>
      <BuyerTable
        buyers={shownBuyers}
        outreach={outreach}
        ownerOptions={salesNames}
        suppliers={suppliers.map((s) => ({ id: s.id, name: s.name }))}
        canManage={canManage}
      />
    </>
  );
}
