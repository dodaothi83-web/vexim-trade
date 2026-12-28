import { getStore } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { Breadcrumbs, Card } from "@/components/ui";
import { PageHeader } from "@/components/page-header";

import { ImportClient } from "./import-client";
import { categoryPath, isLeafCategory } from "@/lib/categories/tree";
import { filterOwnedSuppliers } from "@/lib/auth/supplier-scope";

export const dynamic = "force-dynamic";

export const metadata = { title: "Nhập sản phẩm từ Excel" };

export default async function ProductExcelImportPage({ searchParams }: { searchParams: Promise<{ supplier?: string }> }) {
  const { supplier: requestedSupplier } = await searchParams;
  const session = await requirePagePermission("products.view", "/crm/dashboard");
  const canManage = hasPermission(session.role, "products.manage");

  if (!canManage) {
    return (
      <>
        <PageHeader
          breadcrumbs={<Breadcrumbs items={[{ label: "Sản phẩm nhà cung cấp", href: "/crm/products" }, { label: "Nhập từ Excel" }]} />}
          title="Nhập sản phẩm từ Excel"
        />
        <Card className="p-6 text-sm text-ink-600">Tài khoản của bạn không có quyền quản lý sản phẩm.</Card>
      </>
    );
  }

  const store = getStore();
  const [suppliers, categories] = await Promise.all([
    store.listSuppliers().catch(() => []),
    store.listCategories({ publishedOnly: false }).catch(() => []),
  ]);

  const owned = filterOwnedSuppliers(session, suppliers);

  return (
    <>
      <PageHeader
        breadcrumbs={<Breadcrumbs items={[{ label: "Sản phẩm nhà cung cấp", href: "/crm/products" }, { label: "Nhập từ Excel" }]} />}
        title="Nhập sản phẩm từ Excel"
        sub="Dùng file mẫu của Vexim hoặc bảng riêng của nhà cung cấp. Sản phẩm nhập vào là bản nháp."
      />
      <ImportClient
        initialSupplierId={owned.find((s) => s.id === requestedSupplier)?.id}
        suppliers={owned.map((s) => ({ id: s.id, name: s.display_name || s.name, province: s.province ?? null }))}
        categories={categories.filter((c) => isLeafCategory(c, categories))
          .map((c) => ({ slug: c.slug, name: categoryPath(c, categories).map((n) => n.name_i18n?.vi || n.name_i18n?.en || n.slug).join(" › ") }))
          .sort((a, b) => a.name.localeCompare(b.name, "vi"))}
      />
    </>
  );
}
