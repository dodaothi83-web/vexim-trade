import type { ReactNode } from "react";
import { redirect } from "next/navigation";

import { requireSession } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { readPortalSupplier, readPortalUser } from "@/lib/supplier-portal/access";
import { portalApproved } from "@/lib/supplier-portal/onboarding";
import { isSyntheticSupplier } from "@/lib/public/supplier-seo";
import { storefrontStatus } from "@/lib/supplier-portal/storefront-status";
import { SupplierSidebar } from "@/components/supplier-sidebar";
import { SupplierTopbar } from "@/components/supplier-topbar";
import { getPortalMessages } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

/**
 * Khung chung cho cổng nhà cung cấp, dùng đúng bố cục của khu CRM: menu trái cố định
 * 240px, nội dung lệch phải, cùng bề rộng tối đa và cùng khoảng đệm. Trước đây mỗi
 * trang tự dựng `<main>` riêng nên mỗi trang một kiểu.
 *
 * Chỉ đọc phiên, tên doanh nghiệp và trạng thái mở cổng. Không tải sản phẩm, RFQ hay
 * thông báo ở đây: một bảng thiếu migration không được làm hỏng cả khung trang.
 */
export default async function SupplierPortalLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();
  if (session.role !== "supplier") redirect("/crm/dashboard");

  // Khung (menu + thanh trên) đọc ngôn ngữ từ cookie; nội dung từng trang chuyển dần ở
  // các cụm sau, nên trong lúc chuyển có thể thấy menu tiếng Anh và nội dung tiếng Việt.
  const { locale, intl, m } = await getPortalMessages();

  const store = getStore();
  let user: Awaited<ReturnType<typeof store.getUser>> | null = null;
  let supplier: Awaited<ReturnType<typeof store.getSupplier>> | null = null;
  let identityFailed = false;
  try {
    // Cùng bản đọc với trang bên trong (supplierPortalAccess) trong một request: không gọi lại Supabase.
    user = await readPortalUser(store, session.uid);
    supplier = user?.supplier_id ? await readPortalSupplier(store, user.supplier_id) : null;
  } catch (error) {
    identityFailed = true;
    // Log cho người vận hành, không phải người dùng: giữ tiếng Anh như log máy chủ.
    console.error("[supplier-portal] could not read the company name for the header", error);
  }

  if (!identityFailed && (!user || !user.is_active || user.role !== "supplier")) redirect("/login");

  const approved = !!supplier && portalApproved(supplier);
  const publicUrl = supplier && approved && supplier.status === "published" && !isSyntheticSupplier(supplier)
    ? `/suppliers/${encodeURIComponent(supplier.slug || supplier.id)}`
    : null;

  return (
    <>
      <SupplierSidebar approved={approved} messages={m.shell} lang={locale} />
      <div className="lg:pl-60">
        <SupplierTopbar messages={m.shell} lang={locale} intl={intl}
          company={identityFailed ? undefined : {
            name: supplier?.display_name || supplier?.trade_name || supplier?.name || m.shell.layout.noCompany,
            status: storefrontStatus(supplier),
            publicUrl,
          }}
          account={{ name: user?.name ?? session.name ?? null, email: user?.email || session.email, showCompanyDetails: approved }} />
        <main className="mx-auto min-h-screen w-full max-w-[1500px] px-4 pt-6 pb-16 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </>
  );
}
