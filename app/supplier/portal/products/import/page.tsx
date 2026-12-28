import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { GuideHint } from "@/components/guides/guide-hint";
import { PageHeader } from "@/components/page-header";
import { ProductImportClient } from "@/components/products/product-import-client";
import { expandCategoryScope } from "@/lib/categories/tree";
import { EXCEL_IMPORT_GUIDE } from "@/lib/guides/topics";
import { getPortalMessages } from "@/lib/i18n/server";
import { MAX_IMPORT_ROWS } from "@/lib/products/excel-import";
import { supplierPortalAccess } from "@/lib/supplier-portal/access";
import { allowedSupplierCategories, categoryProposalOptions } from "@/lib/supplier-portal/category-proposals";
import { portalApproved } from "@/lib/supplier-portal/onboarding";
import { canAddSupplierProduct } from "@/lib/supplier-plans";
import { readPlanCatalog } from "@/lib/supplier-plan-catalog";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const { m } = await getPortalMessages();
  return { title: m.productImport.page.title, robots: { index: false, follow: false } };
}

export default async function SupplierProductImportPage() {
  const access = await supplierPortalAccess();
  if (!access) redirect("/login");
  if (!portalApproved(access.supplier)) redirect("/supplier/portal");
  const { store, supplier } = access;
  const { locale, m } = await getPortalMessages();
  const copy = m.productImport;
  const [products, allCategories, planCatalog, linked] = await Promise.all([
    store.listProductsBySupplier(supplier.id), store.listCategories({ publishedOnly: true }), readPlanCatalog(),
    supplier.requested_category_slugs?.length ? [] : store.listSupplierCategories(supplier.id),
  ]);
  // Hết chỗ theo gói thì quay về danh sách, nơi có thông báo và lối hỏi nâng gói.
  if (!canAddSupplierProduct(supplier, products.length, new Date(), planCatalog)) redirect("/supplier/portal/products");
  // File theo danh mục nhỏ nhất; chưa chọn phạm vi thì cho chọn mọi danh mục đang mở.
  const options = categoryProposalOptions(allCategories);
  const inScope = new Set(expandCategoryScope(allowedSupplierCategories(supplier, options, linked).map((c) => c.slug), allCategories));
  const leaves = options.filter((c) => c.leaf);
  const scoped = leaves.filter((c) => inScope.has(c.slug));
  return <div lang={locale}>
    <PageHeader help={<GuideHint topic="san-pham" prefer={EXCEL_IMPORT_GUIDE} />}
      eyebrow={m.products.list.eyebrow}
      title={copy.page.title}
      sub={copy.page.sub}
      breadcrumbs={<nav aria-label={copy.page.breadcrumbAria} className="flex items-center gap-1.5 text-xs text-ink-500"><Link href="/supplier/portal/products" className="hover:text-brand-700">{m.products.list.title}</Link><ChevronRight className="size-3.5" aria-hidden="true" /><span className="font-semibold text-ink-800">{copy.page.title}</span></nav>}
    />
    <ProductImportClient
      endpoint="/api/supplier-portal/products/import"
      templateEndpoint="/api/supplier-portal/products/template"
      productHref="/supplier/portal/products/{id}"
      copy={copy}
      maxRows={MAX_IMPORT_ROWS}
      categories={(scoped.length ? scoped : leaves).map((c) => ({ slug: c.slug, name: (locale === "en" ? c.label_en : null) || c.label }))}
    />
  </div>;
}
