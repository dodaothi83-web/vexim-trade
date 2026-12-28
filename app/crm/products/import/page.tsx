import { getStore } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { Breadcrumbs, Card } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { StaffGuideHint } from "@/components/guides/staff-guide-hint";
import { STAFF_EXCEL_IMPORT_GUIDE } from "@/lib/guides/topics";

import { ProductImportClient } from "@/components/products/product-import-client";
import { productImportMessages } from "@/lib/i18n/portal/product-import";
import { MAX_IMPORT_ROWS } from "@/lib/products/excel-import";
import { categoryPath, isLeafCategory } from "@/lib/categories/tree";
import { filterOwnedSuppliers } from "@/lib/auth/supplier-scope";

export const dynamic = "force-dynamic";

export const metadata = { title: "Nhập sản phẩm từ Excel" };

const vi = productImportMessages.vi;
const copy = {
  ...vi,
  setup: { ...vi.setup, title: "1. Chọn nhà cung cấp và danh mục", note: "Nhà cung cấp có bảng Excel riêng thì tải thẳng bảng đó ở bước 2. Tối đa {max} sản phẩm mỗi file." },
  result: { ...vi.result, commitNote: "Dòng lỗi sẽ bị bỏ qua. Người mua chưa thấy sản phẩm cho tới khi bạn bổ sung và đăng từng sản phẩm." },
};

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
        help={<StaffGuideHint slug={STAFF_EXCEL_IMPORT_GUIDE} />}
      />
      <ProductImportClient
        endpoint="/api/crm/products/import"
        templateEndpoint="/api/crm/products/import/template"
        productHref="/crm/products/{id}/edit"
        copy={copy}
        maxRows={MAX_IMPORT_ROWS}
        initialSupplierId={owned.find((s) => s.id === requestedSupplier)?.id}
        suppliers={owned.map((s) => ({ id: s.id, name: s.display_name || s.name, province: s.province ?? null }))}
        categories={categories.filter((c) => isLeafCategory(c, categories))
          .map((c) => ({ slug: c.slug, name: categoryPath(c, categories).map((n) => n.name_i18n?.vi || n.name_i18n?.en || n.slug).join(" › ") }))
          .sort((a, b) => a.name.localeCompare(b.name, "vi"))}
      />
    </>
  );
}
