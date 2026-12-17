import Link from "next/link";
import { Search, UserRound } from "lucide-react";

import { getStore } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth/session";
import { ownerScopeOf } from "@/lib/auth/scope";
import { hasPermission } from "@/lib/auth/permissions";
import { introCategories, listVerifiedBuyerUsers } from "@/lib/buyer/introductions-server";
import { buildRegisteredBuyerRows, filterRegisteredBuyers } from "@/lib/crm/registered-buyers";
import { PageHeader } from "@/components/page-header";
import { EmptyState, formatDate } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Người mua đã đăng ký" };

/**
 * CRM: người mua đã đăng ký thành công (email đã xác minh). Chỉ đọc. Tên và quốc gia lấy từ hồ sơ
 * CRM cùng email (có khi người mua đã gửi RFQ); lúc đăng ký người mua chỉ nhập email.
 */
export default async function RegisteredBuyersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await requirePagePermission("buyers.view", "/crm/dashboard");
  const { q } = await searchParams;
  const store = getStore();
  const canViewRfqs = hasPermission(session.role, "rfq.view");
  const ownerScope = ownerScopeOf(session);

  const [accounts, buyers, rfqs, categories] = await Promise.all([
    listVerifiedBuyerUsers(),
    store.listBuyers(),
    canViewRfqs ? store.listRfqs() : Promise.resolve(null),
    introCategories().catch(() => []),
  ]);
  const all = buildRegisteredBuyerRows({
    accounts,
    buyers,
    rfqs,
    categoryNames: new Map(categories.map((c) => [c.id, c.name])),
    ownerScope,
  });
  const rows = filterRegisteredBuyers(all, q);
  const withRfq = all.filter((r) => (r.rfqCount ?? 0) > 0).length;

  return (
    <>
      <PageHeader
        title="Người mua đã đăng ký"
        sub={
          ownerScope
            ? "Người mua đã xác minh email và có hồ sơ do bạn phụ trách."
            : "Chỉ tính người mua đã đăng ký thành công (đã xác minh email). Tên và quốc gia có khi người mua đã gửi RFQ."
        }
        actions={<Link href="/crm/buyers" className="btn btn-ghost">Danh sách Buyer</Link>}
      />
      <div className="card overflow-hidden">
        <form className="flex flex-wrap items-center gap-2 border-b border-ink-200 p-3" action="/crm/buyers/accounts">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input name="q" defaultValue={q ?? ""} className="input pl-9" placeholder="Tìm tên, công ty, email, quốc gia, ngành..." />
          </div>
          <button type="submit" className="btn btn-ghost">Tìm</button>
          {q && <Link href="/crm/buyers/accounts" className="btn btn-ghost">Xoá</Link>}
        </form>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-ink-200 bg-ink-50/70 px-4 py-2 text-xs text-ink-600">
          <span><strong className="text-ink-900">{all.length}</strong> người mua đã đăng ký</span>
          {canViewRfqs && <span>Đã gửi RFQ: <strong className="text-ink-900">{withRfq}</strong></span>}
          <span>Đã chọn ngành: <strong className="text-ink-900">{all.filter((r) => r.categories.length).length}</strong></span>
          {q && <span>Khớp tìm kiếm: <strong className="text-ink-900">{rows.length}</strong></span>}
        </div>

        {rows.length === 0 ? (
          <EmptyState
            icon={<UserRound className="h-5 w-5" />}
            title={all.length === 0 ? "Chưa có người mua nào đăng ký" : "Không tìm thấy người mua phù hợp"}
            sub={all.length === 0 ? "Người mua xác minh email khi đăng ký sẽ tự hiện ở đây." : "Thử từ khoá khác."}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className="table-th">Tên</th>
                  <th className="table-th">Công ty</th>
                  <th className="table-th">Email</th>
                  <th className="table-th">Quốc gia</th>
                  <th className="table-th">Ngày đăng ký</th>
                  <th className="table-th">Ngành đã chọn</th>
                  {canViewRfqs && <th className="table-th text-right">RFQ</th>}
                  <th className="table-th" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="transition hover:bg-brand-50/40">
                    <td className="table-td font-medium text-ink-900">{r.name ?? <span className="text-ink-400">—</span>}</td>
                    <td className="table-td">{r.company ?? <span className="text-ink-400">—</span>}</td>
                    <td className="table-td break-all">{r.email}</td>
                    <td className="table-td">{r.country ?? <span className="text-ink-400">—</span>}</td>
                    <td className="table-td whitespace-nowrap">{formatDate(r.registered_at)}</td>
                    <td className="table-td text-[13px]">{r.categories.length ? r.categories.join(", ") : <span className="text-ink-400">Chưa chọn</span>}</td>
                    {canViewRfqs && <td className="table-td text-right">{r.rfqCount ?? 0}</td>}
                    <td className="table-td text-right whitespace-nowrap">
                      {r.buyerId ? <Link href={`/crm/buyers/${r.buyerId}`} className="text-[13px] font-semibold text-brand-700 hover:underline">Xem hồ sơ</Link> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
