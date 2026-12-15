import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { getStore } from "@/lib/db";
import { requireSession } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { supabaseAuthReachable } from "@/lib/auth/authenticate";
import { Breadcrumbs } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { UserManager } from "@/components/user-manager";
import { supplierAccountState, type SupplierAccountState } from "@/lib/supplier-portal/account-state";

export const dynamic = "force-dynamic";

export const metadata = { title: "Người dùng & phân quyền" };

export default async function UsersPage() {
  const session = await requireSession();
  if (!hasPermission(session.role, "users.manage")) redirect("/crm/settings");

  const store = getStore();
  const users = await store.listUsers();
  const reachable = await supabaseAuthReachable();
  // Trạng thái hồ sơ của từng tài khoản nhà cung cấp: đã mở cổng, đang chờ, chưa nộp hay đã xoá.
  const supplierLogins = users.filter((user) => user.role === "supplier");
  const [suppliers, deletions] = supplierLogins.length
    ? await Promise.all([
      store.listSuppliers().catch((error) => { console.error("[users] đọc nhà cung cấp lỗi", error); return null; }),
      store.listSupplierProfileDeletions().catch((error) => { console.error("[users] đọc nhật ký xoá hồ sơ lỗi", error); return []; }),
    ])
    : [[], []];
  const supplierById = new Map((suppliers ?? []).map((supplier) => [supplier.id, supplier]));
  const deletedByUser = new Map<string, { at: string; name: string | null }>();
  for (const entry of deletions) if (!deletedByUser.has(entry.entity_id)) {
    const name = entry.before?.supplier_name;
    deletedByUser.set(entry.entity_id, { at: entry.created_at, name: typeof name === "string" ? name : null });
  }
  // Không đọc được danh sách nhà cung cấp thì không đoán trạng thái (tránh báo nhầm "đã xoá").
  const supplierStates: Record<string, SupplierAccountState> = {};
  if (suppliers) for (const user of supplierLogins) {
    supplierStates[user.id] = supplierAccountState(user, user.supplier_id ? supplierById.get(user.supplier_id) : null,
      user.supplier_id ? null : deletedByUser.get(user.id) ?? null);
  }

  return (
    <>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs
            items={[
              { label: "Cài đặt", href: "/crm/settings" },
              { label: "Người dùng & phân quyền" },
            ]}
          />
        }
        title="Người dùng & phân quyền"
        sub="Quản lý tài khoản nhân sự Vexim và tài khoản nhà cung cấp theo từng nhóm."
        actions={
          <Link href="/crm/settings" className="btn btn-ghost">
            <ArrowLeft className="h-4 w-4" />
            Về Cài đặt
          </Link>
        }
      />
      <UserManager users={users} supabaseReachable={reachable} meId={session.uid} supplierStates={supplierStates} />
    </>
  );
}
