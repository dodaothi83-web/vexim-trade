import { getBuyerSession } from "@/lib/auth/buyer-session";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { VeximLeadTimeIcon, VeximMessagesIcon, VeximPaymentIcon } from "@/components/brand/vexim-icons";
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
import { isPrebuiltRfqRender } from "@/lib/public/rfq-render-mode";

export const metadata = {
  title: pageTitle("Post a buying request (RFQ)"),
  description: "Get quotes directly from Vietnamese suppliers in your product category. Your details always stay private.",
  robots: { index: false, follow: true },
};

// Không còn "force-dynamic": lượt vào không có tham số nội dung được middleware viết lại sang bản
// dựng sẵn app/(public)/rfq/render (lib/public/rfq-route.ts). Trang này vẫn render động khi có
// tham số sản phẩm/nhà cung cấp vì đọc searchParams và phiên người mua.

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
  // Form hiện ngay cho cả khách chưa đăng nhập; email được xác minh lúc bấm gửi (hộp đăng nhập
  // sẵn có), và submitRfq vẫn từ chối mọi yêu cầu không có phiên người mua.
  // Bản dựng sẵn không đọc phiên: form lấy email đã đăng nhập từ phiên phía trình duyệt.
  const session = isPrebuiltRfqRender() ? null : await getBuyerSession();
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

  const directRfq = supplierIds.length > 0 || Boolean(contextProduct);

  return (
    <div className="mx-auto max-w-[1120px] px-5 py-10 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: directRfq ? "Request a quote" : "Post a buying request" },
        ]}
      />
      <h1 className="mt-4 text-[34px] font-bold leading-tight tracking-tight text-ink-900 sm:text-[44px]">
        {directRfq ? "Request a quote" : "Post a buying request"}
      </h1>
      <p className="mt-3 max-w-2xl text-[15.5px] leading-relaxed text-ink-700">
        {directRfq ? "Tell the supplier what you need: grade, volume, destination and timeline."
          : "Get quotes directly from suppliers in your product category. Your details always stay private."}
      </p>
      {/* Ba cam kết có thật: miễn phí, mốc xem xét của Vexim (chỉ RFQ chung), liên hệ không lộ. */}
      <ul aria-label="What to expect" className="mt-4 flex flex-wrap gap-2 text-[12.5px] font-medium text-ink-700">
        <li className="inline-flex items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3 py-1.5">
          <VeximPaymentIcon aria-hidden="true" className="h-4 w-4 text-brand-700" /> Free for buyers
        </li>
        <li className="inline-flex items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3 py-1.5">
          {directRfq
            ? <><VeximMessagesIcon aria-hidden="true" className="h-4 w-4 text-brand-700" /> Goes straight to the supplier</>
            : <><VeximLeadTimeIcon aria-hidden="true" className="h-4 w-4 text-brand-700" /> Vexim reviews within 1 business day</>}
        </li>
        <li className="inline-flex items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3 py-1.5">
          <ShieldCheck aria-hidden="true" className="h-4 w-4 text-brand-700" /> {directRfq ? "Contact shared only with your supplier" : "Contact stays private"}
        </li>
      </ul>

      {unavailableDirect ? <div role="alert" className="mt-8 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950">
        A selected supplier does not currently have an active RFQ portal. No request has been sent.
        <Link href="/rfq" className="ml-2 font-semibold underline">Post a buying request instead</Link>.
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
      <RfqForm buyerEmail={session?.email ?? ""}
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
        Quotes and messages stay in your Vexim account, not in email.
      </p>
    </div>
  );
}
