import Link from "next/link";

import { FormSubmitButton } from "@/components/form-submit-button";
import { PageHeader } from "@/components/page-header";
import { requirePagePermission } from "@/lib/auth/session";
import { buyerServiceText } from "@/lib/buyer-services";
import { getStore } from "@/lib/db";
import { managedGuideHref } from "@/lib/guides/buyer-pages";
import type { BuyerService } from "@/lib/types";
import { deleteBuyerServiceAction } from "./actions";
import { BuyerServiceForm } from "./service-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dịch vụ cho người mua", robots: { index: false, follow: false } };

/** Dịch vụ làm thêm hiện ở trang "Thông tin chi tiết". Quản trị thêm, sửa, ẩn; nhân viên khác chỉ xem. */
export default async function BuyerServicesPage() {
  const session = await requirePagePermission("rfq.view", "/crm/dashboard");
  const canEdit = session.role === "admin";
  let services: BuyerService[] = [];
  let unavailable = false;
  try { services = await getStore().listBuyerServices(); }
  catch (error) { unavailable = true; console.error("[buyer-services] list", error); }
  const nextOrder = Math.min(999, Math.max(0, ...services.map((s) => s.sort_order)) + 1);

  return <div className="max-w-4xl">
    <PageHeader title="Dịch vụ cho người mua" sub="Dịch vụ làm thêm, hiện ở trang Thông tin chi tiết của yêu cầu nhờ Vexim tìm nhà cung cấp."
      actions={<Link href={managedGuideHref("vi")} className="btn btn-soft">Xem trang</Link>} />
    {unavailable ? <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
      Chưa đọc được bảng dịch vụ. Cần chạy migration 20270120_buyer_services.sql trên Supabase.
    </p> : <>
      {!canEdit && <p className="mb-4 text-sm text-ink-500">Chỉ quản trị viên được thêm và sửa dịch vụ.</p>}
      {services.length === 0 ? <p className="card p-6 text-center text-sm text-ink-500">Chưa có dịch vụ nào.</p>
        : <ul className="card divide-y divide-ink-100">{services.map((service) => {
          const text = buyerServiceText(service, "vi");
          const row = <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="min-w-0 flex-1 basis-48">
              <span className="block text-sm font-semibold text-ink-900">{text.name}</span>
              <span className="block text-xs text-ink-500">{service.name_en}</span>
            </span>
            <span className="text-xs text-ink-700">{text.price}</span>
            <span className={"rounded-full px-2 py-0.5 text-[11.5px] font-semibold " + (service.is_visible ? "bg-emerald-50 text-emerald-800" : "bg-ink-100 text-ink-600")}>{service.is_visible ? "Đang hiện" : "Đang ẩn"}</span>
            {canEdit && <span className="text-xs font-semibold text-brand-700">Sửa</span>}
          </span>;
          return <li key={service.id}>{canEdit ? <details>
            <summary className="cursor-pointer list-none px-4 py-3 hover:bg-ink-50 [&::-webkit-details-marker]:hidden">{row}</summary>
            <div className="border-t border-ink-100 bg-ink-50/50 p-4">
              <BuyerServiceForm service={service} />
              <details className="mt-4 text-[13px]">
                <summary className="cursor-pointer font-semibold text-ink-600">Xoá dịch vụ</summary>
                <form action={deleteBuyerServiceAction} className="mt-2 flex flex-wrap items-center gap-3">
                  <input type="hidden" name="id" value={service.id} />
                  <span className="text-ink-700">Xoá hẳn, không khôi phục được.</span>
                  <FormSubmitButton className="btn btn-danger btn-sm" pendingLabel="Đang xoá…">Xoá</FormSubmitButton>
                </form>
              </details>
            </div>
          </details> : <div className="px-4 py-3">{row}</div>}</li>;
        })}</ul>}
      {canEdit && <section aria-labelledby="add-service" className="card mt-5 p-4 sm:p-5">
        <h2 id="add-service" className="mb-3 text-sm font-bold text-ink-900">Thêm dịch vụ</h2>
        <BuyerServiceForm key={services.length} nextOrder={nextOrder} />
      </section>}
    </>}
  </div>;
}
