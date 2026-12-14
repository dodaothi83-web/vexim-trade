import { getBuyerSession } from "@/lib/auth/buyer-session";
import { BuyerEnquiryEntry } from "@/components/buyer-enquiry-auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { RfqForm } from "./rfq-form";
import { Breadcrumbs } from "@/components/ui";
import { getStore } from "@/lib/db";
import { standardGradesForCategory } from "@/lib/products/grade-pricing";
import { categoryFilterValues } from "@/lib/category-filters";
import { supplierShortName } from "@/lib/public/supplier-name";
import { loadRfqProductContext } from "@/lib/public/rfq-product-context";
import { canInviteSupplier } from "@/lib/supplier-portal/onboarding";
import type { Category } from "@/lib/types";
import { listCachedPublicSuppliers, listSupplierRfqProductChoices } from "@/lib/public/product-catalog";
import { publicMediaUrlAt } from "@/lib/media/public-url";
import { pageTitle } from "@/lib/site";

export const metadata = {
  title: pageTitle("Request a quote"),
  description: "Send a sourcing request and get matched with suitable Vietnamese suppliers.",
  robots: { index: false, follow: true },
};

export const dynamic = "force-dynamic";

export default async function RfqPage({
  searchParams,
}: {
  searchParams?: Promise<{
    category?: string;
    product?: string;
    product_id?: string;
    grade?: string;
    suppliers?: string;
    sample?: string;
    intent?: string;
  }>;
}) {
  const sp = await searchParams;
  const session = await getBuyerSession();
  if (!session) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(sp ?? {})) if (typeof value === "string") query.set(key, value);
    return <BuyerEnquiryEntry next={`/rfq${query.size ? `?${query}` : ""}`} />;
  }
  const store = getStore();
  const categories = await store.listCategories({ publishedOnly: true }).catch(() => []);
  const supplierIds = (sp?.suppliers ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const publicSuppliers = supplierIds.length ? await listCachedPublicSuppliers().catch(() => []) : [];
  const initialSuppliers = supplierIds
    .map((supId) => publicSuppliers.find((s) => s.id === supId))
    .filter((s): s is NonNullable<typeof s> => Boolean(s))
    // Dùng tên ngắn (tên hiển thị → tên thương mại → pháp nhân đã hạ kiểu chữ),
    // không bày tên pháp lý viết hoa toàn bộ lên đầu form.
    .map((s) => ({ id: s.id, name: supplierShortName({ name: s.name, trade_name: s.trade_name, display_name: s.display_name }) }));

  // Thẻ "You are asking about" chỉ có khi sản phẩm đã qua cổng công bố và đúng nhà cung
  // cấp; mọi trường hợp khác trả null để form quay về trạng thái vào từ menu.
  const contextProduct = await loadRfqProductContext({
    categorySlug: sp?.category ?? null,
    supplierId: supplierIds.length === 1 ? supplierIds[0] : null,
    productId: sp?.product_id ?? null,
  }).catch(() => null);

  const unavailableDirect = supplierIds.length > 0 && (initialSuppliers.length !== new Set(supplierIds).size ||
    (await Promise.all(supplierIds.map(async (id) => {
      const supplier = await store.getSupplier(id);
      return !!supplier && canInviteSupplier(supplier, store);
    }))).some((ok) => !ok));

  // RFQ gửi từ trang nhà cung cấp (chưa gắn sản phẩm): cho người mua chọn một sản phẩm của
  // nhà cung cấp đó, để RFQ có ảnh và tên sản phẩm. Không bắt buộc; bỏ qua vẫn gửi như cũ.
  const productChoices = !unavailableDirect && !contextProduct && initialSuppliers.length === 1 && supplierIds.length === 1
    ? await listSupplierRfqProductChoices(initialSuppliers[0].id) : [];
  const choiceHref = (choice: (typeof productChoices)[number]) => {
    const query = new URLSearchParams({ category: choice.categorySlug, suppliers: initialSuppliers[0].id, product: choice.name.slice(0, 150), product_id: choice.id });
    if (sp?.sample === "1") query.set("sample", "1");
    return `/rfq?${query}`;
  };

  // Old question links now open the product modal, never a separate question page.
  if (sp?.intent === "question") {
    if (contextProduct && sp.category && sp.product_id) {
      redirect(`/products/${encodeURIComponent(sp.category)}/${encodeURIComponent(sp.product_id)}?ask=1`);
    }
    redirect("/rfq");
  }

  return (
    <div className="mx-auto max-w-[1120px] px-5 py-10 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Request a quote" },
        ]}
      />
      <h1 className="mt-4 text-[34px] font-bold leading-tight tracking-tight text-ink-900 sm:text-[44px]">
        Request a quote
      </h1>
      <p className="mt-3 max-w-2xl text-[15.5px] leading-relaxed text-ink-700">
        Tell us what you need: grade, volume, destination and timeline.
      </p>

      {unavailableDirect ? <div role="alert" className="mt-8 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950">
        A selected supplier does not currently have an active RFQ portal. No request has been sent.
        <Link href="/rfq" className="ml-2 font-semibold underline">Start a new general sourcing RFQ with Vexim</Link>.
      </div> : <>
      {productChoices.length > 0 && <section aria-labelledby="rfq-product-choice" className="mt-8 rounded-xl border border-ink-200 bg-white p-5">
        <h2 id="rfq-product-choice" className="text-[16px] font-bold text-ink-900">Which product are you asking about?</h2>
        <p className="mt-1 text-[13.5px] leading-relaxed text-ink-600">
          Optional. Choose a product from {initialSuppliers[0].name} so they know exactly what to quote, or describe what you need below.
        </p>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {productChoices.map((choice) => <li key={choice.id}>
            <Link href={choiceHref(choice)} prefetch={false}
              className="flex h-full items-center gap-3 rounded-lg border border-ink-200 p-2.5 transition hover:border-brand-400 hover:bg-brand-50/40">
              {choice.imagePath
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={publicMediaUrlAt(choice.imagePath, 400)} alt={choice.name} loading="lazy" className="size-14 shrink-0 rounded-md border border-ink-100 object-cover" />
                : <span aria-hidden="true" className="size-14 shrink-0 rounded-md bg-ink-100" />}
              <span className="line-clamp-2 min-w-0 text-[13px] font-semibold leading-snug text-ink-900">{choice.name}</span>
            </Link>
          </li>)}
        </ul>
      </section>}
      <RfqForm buyerEmail={session.email}
        categories={categories.map((c: Category) => ({ slug: c.slug, name: c.name_i18n?.en ?? c.slug }))}
        categorySpecs={Object.fromEntries(categories.map((c: Category) => {
          const standardGrades = standardGradesForCategory(c);
          const legacyGrades = categoryFilterValues(c.filters, "grade");
          return [c.slug, {
            // `filters` is jsonb: old rows may hold a string, a map or one object,
            // so the page reads it through the normaliser instead of `.find`.
            grades: standardGrades.length > 0 ? standardGrades : legacyGrades,
            certs: categoryFilterValues(c.filters, "certifications"),
          }];
        }))}
        initialCategory={sp?.category ?? null}
        initialProduct={(sp?.product ?? "").slice(0, 150)}
        initialProductId={sp?.product_id ?? null}
        initialGrade={(sp?.grade ?? "").trim().slice(0, 80)}
        initialSupplierIds={supplierIds}
        initialSuppliers={initialSuppliers}
        wantsSamples={sp?.sample === "1"}
        mode="quote"
        contextProduct={contextProduct}
      /></>}

      <p className="mt-6 text-[12.5px] leading-relaxed text-ink-500">

          By submitting, you acknowledge our <Link href="/privacy-policy" className="font-semibold text-brand-700 underline">Privacy Policy</Link> and agree to our <Link href="/terms-of-service" className="font-semibold text-brand-700 underline">Terms of Service</Link>. For a direct RFQ, only selected suppliers receive the contact details you approve. For a general sourcing RFQ, Vexim coordinates the quotes and does not share your contact details with invited suppliers. Messages and quotes are submitted in the account, not by email.

      </p>
    </div>
  );
}
