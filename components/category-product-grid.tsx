"use client";

import { matchesVerificationFilter } from "@/lib/verification-status";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ChevronDown, Filter } from "lucide-react";

import { PublicProductCard } from "@/components/public-product-card";
import type { ProductLang } from "@/lib/i18n/product-page";
import { SponsoredPilotSlot } from "@/components/sponsored-pilot-slot";
import { SponsoredProductBand } from "@/components/sponsored-product-band";

import type { PublicCategoryProduct } from "@/lib/public/product-catalog";
import { UNSPECIFIED_SOURCING_REGION } from "@/lib/public/product-detail-display";
import type { ProductAttributeField } from "@/lib/types";
import { fieldsFor } from "@/lib/product-attributes";
import type { PilotPlacement } from "@/lib/sponsored/pilot";
import { withoutSponsoredBand, type SponsoredBandItem } from "@/lib/public/sponsored-band";
import { arrangeSupplierProducts, categoryPageSlice } from "@/lib/public/supplier-product-order";
import { classifyMoqFilterGroup } from "@/lib/products/grade-pricing";
import { hasProductComparisonPeer } from "@/lib/public/product-comparison";

function productGradesOf(product: PublicCategoryProduct): string[] {
  if (product.quantityOffer?.customGrade) return [];
  if (Array.isArray(product.grades) && product.grades.length > 0) return product.grades;
  return product.grade ? [product.grade] : [];
}

function productMatchesFieldOption(
  product: PublicCategoryProduct,
  fieldKey: string,
  option: string,
): boolean {
  if (fieldKey === "grade" || fieldKey === "product_type") {
    return productGradesOf(product).includes(option) || product.attributes?.[fieldKey] === option;
  }
  return product.attributes?.[fieldKey] === option;
}

function productMatchesMoqGroup(product: PublicCategoryProduct, targetGroup: string): boolean {
  if (Array.isArray(product.gradeRows) && product.gradeRows.length > 0) {
    return product.gradeRows.some(
      (row) =>
        classifyMoqFilterGroup({
          moqUnit: row.moqUnit,
          moqMtEquivalent: row.moqMtEquivalent,
          moqText: row.moq,
        }) === targetGroup,
    );
  }
  return (
    classifyMoqFilterGroup({
      moqUnit: product.moqUnit,
      moqMtEquivalent: product.moqMtEquivalent,
      moqText: product.moq,
    }) === targetGroup
  );
}

export function CategoryProductGrid({ products, categorySlug, grades, sponsored, sponsoredBand = [], productFields = [],
  comparisonEnabled = true, page: initialPage = 1, keepQuery = "", productCategorySlugs, lang = "en" }: {
  /** Ngôn ngữ chữ trên thẻ sản phẩm (trang danh mục ?lang=vi). */
  lang?: ProductLang;
  products: PublicCategoryProduct[]; categorySlug: string; grades: string[]; productFields?: ProductAttributeField[];
  /** Danh mục lớn: slug nhóm nhỏ của từng sản phẩm, để thẻ trỏ thẳng tới trang sản phẩm. */
  productCategorySlugs?: Record<string, string>;
  sponsored?: PilotPlacement | null; sponsoredBand?: SponsoredBandItem[]; comparisonEnabled?: boolean;
  /** Trang đọc từ `?page=`, để máy tìm kiếm và người tắt JS vẫn nhận đúng trang. */
  page?: number;
  /** Tham số khác cần giữ khi chuyển trang, ví dụ `cert=haccp`. */
  keepQuery?: string;
}) {
  // Vùng đẩy đang hiện thì bỏ đúng những sản phẩm đó khỏi lưới tự nhiên. Đang lọc
  // thì vùng đẩy ẩn, và sản phẩm trả phí quay lại lưới như mọi sản phẩm khác.
  const [selectedGrades, setSelectedGrades] = useState<string[]>([]);
  const [selectedAttributes, setSelectedAttributes] = useState<Record<string, string>>({});
  const attributeFilters = fieldsFor({ product_fields: productFields }).filter((f) => f.type === "select" && f.filterable && products.some((p) =>
    f.key === "grade" || f.key === "product_type"
      ? productGradesOf(p).length > 0 || !!p.attributes?.[f.key]
      : !!p.attributes?.[f.key],
  ));
  const hasStructuredGrade = attributeFilters.some((f) => f.key === "grade" || f.key === "product_type");
  const [moq, setMoq] = useState("");
  const [province, setProvince] = useState("");
  const [verified, setVerified] = useState(0);
  const [oemOdmOnly, setOemOdmOnly] = useState(false);
  const [samplesOnly, setSamplesOnly] = useState(false);
  const [selectedCertificates, setSelectedCertificates] = useState<string[]>([]);
  const [leadTimeMax, setLeadTimeMax] = useState("");
  const [incoterm, setIncoterm] = useState("");
  // Grade chỉ lọc ở một chỗ: danh sách trong cột lọc của danh mục, dữ liệu lấy
  // từ cấu hình CRM (filters + product_fields), không có grade demo cứng.
  const allGrades = hasStructuredGrade ? [] : grades;
  const activeGrades = useMemo(
    () =>
      [selectedAttributes.grade, selectedAttributes.product_type, ...selectedGrades].filter(
        (g): g is string => Boolean(g),
      ),
    [selectedAttributes.grade, selectedAttributes.product_type, selectedGrades],
  );
  const active =
    selectedGrades.length > 0 ||
    Object.values(selectedAttributes).some(Boolean) ||
    !!moq ||
    !!province ||
    verified > 0 ||
    oemOdmOnly ||
    samplesOnly ||
    selectedCertificates.length > 0 ||
    !!leadTimeMax ||
    !!incoterm;
  // `province` now holds the product's sourcing region (raw_material_region), not the
  // supplier's registered address — see lib/public/product-catalog.ts. Products whose
  // supplier hasn't filled this in carry the UNSPECIFIED_SOURCING_REGION sentinel; they
  // stay visible when no region filter is applied, but the sentinel itself is not a real
  // place so it is excluded from the dropdown options.
  const provinces = [...new Set(products.map((p) => p.province))].filter((p) => p !== UNSPECIFIED_SOURCING_REGION).sort();
  // Chỉ liệt kê chứng nhận thật sự có mặt trên ít nhất một sản phẩm của danh mục này,
  // để không hiện ô lọc luôn trống. Nhãn lấy từ chính dữ liệu đã duyệt trên thẻ sản
  // phẩm (certificateLabelsForProducts), không suy đoán hay gõ cứng danh sách riêng.
  const certificateOptions = [...new Set(products.flatMap((p) => p.certificates ?? []))].sort();
  // Incoterm cũng chỉ liệt kê những mã thật sự xuất hiện trong danh mục (FOB/CIF/...),
  // không hiện cả bảng Incoterms chuẩn nếu chưa ai dùng tới ở đây.
  const incotermOptions = [...new Set(products.map((p) => p.incoterm).filter((v): v is string => !!v))].sort();
  const visible = useMemo(() => products.filter((p) => {
    const pGrades = productGradesOf(p);
    return (
      (!selectedGrades.length || selectedGrades.some((g) => pGrades.includes(g))) &&
      attributeFilters.every((field) => !selectedAttributes[field.key] || productMatchesFieldOption(p, field.key, selectedAttributes[field.key])) &&
      (!moq || productMatchesMoqGroup(p, moq)) &&
      (!province || p.province === province) &&
      matchesVerificationFilter(p.verificationSteps, p.l2Scope, verified) &&
      (!oemOdmOnly || p.oem || p.odm) &&
      (!samplesOnly || p.samples) &&
      (!selectedCertificates.length || selectedCertificates.some((c) => p.certificates?.includes(c))) &&
      (!leadTimeMax || (p.leadTimeDays !== null && p.leadTimeDays <= Number(leadTimeMax))) &&
      (!incoterm || p.incoterm === incoterm)
    );
  }), [products, selectedGrades, selectedAttributes, moq, province, verified, oemOdmOnly, samplesOnly, selectedCertificates, leadTimeMax, incoterm, attributeFilters]);
  // Vùng đẩy phía trên là suất cộng thêm (additive slot): nhà cung cấp mua gói giữ
  // nguyên các thẻ dưới lưới tự nhiên và có thêm một thẻ ở trên. Người trả tiền
  // nhận giá trị hiển thị tăng thêm thật, còn người không mua không bị đẩy khỏi
  // chỗ của họ. Vì vậy thẻ đã lên vùng đẩy được lấy ra khỏi danh sách TRƯỚC khi
  // xen kẽ nhà cung cấp, chứ không phải sau.
  const listPool = useMemo(
    () => (active ? visible : withoutSponsoredBand(visible, sponsoredBand)),
    [active, visible, sponsoredBand],
  );
  // Xen kẽ nhà cung cấp (round-robin) trên TOÀN BỘ danh sách đã lọc, không giới hạn
  // số thẻ mỗi nhà cung cấp và không ẩn sản phẩm nào — một nhà cung cấp có nhiều
  // hàng vẫn được hiện đủ, chỉ rải ra thay vì dồn hết lên đầu. Tính một lần trên cả
  // danh sách rồi mới cắt trang, để trang hai tiếp đúng mạch, không tính lại từ đầu.
  const shown = useMemo(() => arrangeSupplierProducts(listPool), [listPool]);
  // Phân trang: cắt sau khi đã xen kẽ nhà cung cấp, nên trang hai tiếp đúng mạch
  // chứ không lặp lại thứ tự từ đầu. Đổi bộ lọc thì quay về trang một.
  const [page, setPage] = useState(initialPage);
  const filterSignature = JSON.stringify([selectedGrades, selectedAttributes, moq, province, verified, oemOdmOnly, samplesOnly, selectedCertificates, leadTimeMax, incoterm]);
  const lastSignature = useRef(filterSignature);
  useEffect(() => {
    if (lastSignature.current === filterSignature) return;
    lastSignature.current = filterSignature;
    setPage(1);
  }, [filterSignature]);
  const paged = categoryPageSlice(shown, page);
  const pageHref = (target: number) => {
    const params = [keepQuery, `page=${target}`].filter(Boolean).join("&");
    return `/products/${encodeURIComponent(categorySlug)}?${params}`;
  };
  // Chuyển trang ngay trong trình duyệt, không bắt máy chủ dựng lại cả danh mục.
  // Địa chỉ vẫn đổi để chia sẻ và bấm Back ra đúng trang.
  const goToPage = (target: number) => {
    setPage(target);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", pageHref(target));
      document.getElementById("category-products")?.scrollIntoView({ block: "start" });
    }
  };
  const comparisonOffers = useMemo(() => visible.map((product) => ({
    id: product.id, supplierId: product.supplierId, categorySlug: productCategorySlugs?.[product.id] ?? categorySlug, isDemo: product.isDemo,
  })), [visible, categorySlug, productCategorySlugs]);
  const reset = () => {
    setSelectedAttributes({});
    setSelectedGrades([]);
    setMoq("");
    setProvince("");
    setVerified(0);
    setOemOdmOnly(false);
    setSamplesOnly(false);
    setSelectedCertificates([]);
    setLeadTimeMax("");
    setIncoterm("");
  };
  const fields = <div className="space-y-5 text-sm">
    {attributeFilters.filter((field) => !field.showWhen || !selectedAttributes[field.showWhen.key] ||
      selectedAttributes[field.showWhen.key] === field.showWhen.value).map((field) => <label key={field.key} className="block"><span className="mb-2 block text-xs font-bold uppercase tracking-widest text-ink-500">{field.label}</span>
      <select className="input text-sm" value={selectedAttributes[field.key] ?? ""} onChange={(e) => setSelectedAttributes((current) => {
        const next = { ...current, [field.key]: e.target.value };
        for (const child of attributeFilters) if (child.showWhen?.key === field.key && child.showWhen.value !== e.target.value) delete next[child.key];
        return next;
      })}>
        <option value="">All</option>{field.options.filter((option) => products.some((p) => productMatchesFieldOption(p, field.key, option))).map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>)}
    {allGrades.length > 0 && <fieldset><legend className="mb-2 text-xs font-bold uppercase tracking-widest text-ink-500">Grade / type</legend>
      <div className="space-y-2">{allGrades.map((g) => <label key={g} className="flex cursor-pointer items-center gap-2 text-ink-700">
        <input type="checkbox" checked={selectedGrades.includes(g)} onChange={() => setSelectedGrades((xs) => xs.includes(g) ? xs.filter((x) => x !== g) : [...xs, g])} />{g}
      </label>)}</div>
    </fieldset>}
    <label className="block"><span className="mb-2 block text-xs font-bold uppercase tracking-widest text-ink-500">Minimum order</span>
      <select className="input text-sm" value={moq} onChange={(e) => setMoq(e.target.value)}>
        <option value="">Any MOQ</option><option value="small">Up to 1 ton</option><option value="medium">Over 1–5 tons</option>
        <option value="large">Over 5 tons</option><option value="container">Full container</option><option value="ask">On request / other</option>
      </select>
    </label>
    <label className="block"><span className="mb-2 block text-xs font-bold uppercase tracking-widest text-ink-500">Lead time</span>
      <select className="input text-sm" value={leadTimeMax} onChange={(e) => setLeadTimeMax(e.target.value)}>
        <option value="">Any lead time</option><option value="15">Ships within 15 days</option>
        <option value="30">Ships within 30 days</option><option value="45">Ships within 45 days</option>
      </select>
    </label>
    {incotermOptions.length > 0 && <label className="block"><span className="mb-2 block text-xs font-bold uppercase tracking-widest text-ink-500">Incoterm</span>
      <select className="input text-sm" value={incoterm} onChange={(e) => setIncoterm(e.target.value)}>
        <option value="">All incoterms</option>{incotermOptions.map((term) => <option key={term} value={term}>{term}</option>)}
      </select>
    </label>}
    <label className="block"><span className="mb-2 block text-xs font-bold uppercase tracking-widest text-ink-500">Source region</span>
      <select className="input text-sm" value={province} onChange={(e) => setProvince(e.target.value)}>
        <option value="">All regions</option>{provinces.map((p) => <option key={p} value={p}>{p}</option>)}
      </select>
    </label>
    <label className="block"><span className="mb-2 block text-xs font-bold uppercase tracking-widest text-ink-500">Supplier verification</span>
      <select className="input text-sm" value={verified} onChange={(e) => setVerified(Number(e.target.value))}>
        <option value={0}>All suppliers</option><option value={1}>Documents checked</option>
        <option value={2}>Factory verification</option><option value={4}>Partner factory contract reviewed</option><option value={3}>Delivery history reviewed</option>
      </select>
    </label>
    {certificateOptions.length > 0 && <fieldset>
      <legend className="mb-2 text-xs font-bold uppercase tracking-widest text-ink-500">Certifications</legend>
      <div className="space-y-2">{certificateOptions.map((cert) => <label key={cert} className="flex cursor-pointer items-center gap-2 text-ink-700">
        <input type="checkbox" checked={selectedCertificates.includes(cert)}
          onChange={() => setSelectedCertificates((xs) => xs.includes(cert) ? xs.filter((x) => x !== cert) : [...xs, cert])} />
        <span>{cert}</span>
      </label>)}</div>
    </fieldset>}
    <fieldset>
      <legend className="mb-2 text-xs font-bold uppercase tracking-widest text-ink-500">Product options</legend>
      <div className="space-y-2">
        <label className="flex cursor-pointer items-center gap-2 text-ink-700">
          <input type="checkbox" checked={oemOdmOnly} onChange={(e) => setOemOdmOnly(e.target.checked)} />
          <span>OEM / ODM</span>
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-ink-700">
          <input type="checkbox" checked={samplesOnly} onChange={(e) => setSamplesOnly(e.target.checked)} />
          <span>Samples</span>
        </label>
      </div>
      <p className="mt-1.5 text-[11px] leading-4 text-ink-400">Stated by the supplier</p>
    </fieldset>
    {active && <button type="button" onClick={reset} className="font-semibold text-brand-700 underline">Clear filters</button>}
  </div>;

  return <>
    <div className="mt-7 grid gap-5 lg:grid-cols-[200px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)]">
      {/* Cột lọc dài hơn khung nhìn khi danh mục có nhiều bộ lọc (chứng nhận, thuộc tính...).
          sticky một mình không đủ: nếu nội dung cao hơn viewport, người dùng phải cuộn hết
          lưới sản phẩm mới thấy được bộ lọc ở cuối. Giới hạn chiều cao + cuộn riêng bên trong
          (cùng mẫu với components/compose-sidebar.tsx) để cột lọc luôn nằm gọn trong màn hình,
          tự cuộn độc lập với lưới sản phẩm. */}
      <aside className="hidden lg:block"><div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto rounded-xl border border-ink-200 bg-white p-4">
        <h2 className="mb-5 flex items-center gap-2 font-bold text-ink-900"><Filter className="h-4 w-4" /> Filter products</h2>{fields}
      </div></aside>
      <div className="min-w-0">
        <details className="mb-4 rounded-xl border border-ink-200 bg-white lg:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between p-4 text-sm font-bold text-ink-800"><span className="flex items-center gap-2"><Filter className="h-4 w-4" /> Filter products</span><ChevronDown className="h-4 w-4" /></summary>
          <div className="border-t border-ink-100 p-4">{fields}</div>
        </details>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-600"><p><strong className="text-ink-900">{shown.length}</strong> of {visible.length} products{paged.pages > 1 ? ` · page ${paged.page} of ${paged.pages}` : ""}</p>
          {active && <button type="button" className="text-xs font-semibold text-brand-700 underline" onClick={reset}>Show all</button>}
        </div>
        {/* Vùng đẩy chỉ hiện khi người xem chưa lọc gì. Đang lọc mà vẫn thấy thẻ
            trả phí thì thẻ đó không khớp bộ lọc, và người xem sẽ hiểu sai rằng nó
            khớp. Thà ẩn cả vùng còn hơn hiện một thẻ sai. Bản thử nghiệm cũ chỉ
            hiện khi chưa có gói bán thật nào. */}
        {!active && (sponsoredBand.length > 0
          ? <SponsoredProductBand items={sponsoredBand} categorySlug={categorySlug} comparisonEnabled={comparisonEnabled} lang={lang} />
          : sponsored && <SponsoredPilotSlot product={sponsored.product} ticket={sponsored.ticket}
              campaignId={sponsored.campaignId} categorySlug={categorySlug} />)}
        {visible.length ? <div id="category-products" className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 scroll-mt-24">
          {paged.items.map((p) => {
            const productSlug = productCategorySlugs?.[p.id] ?? categorySlug;
            return <div key={p.id} className="min-w-0">
              <PublicProductCard lang={lang} href={`/products/${encodeURIComponent(productSlug)}/${encodeURIComponent(p.id)}`}
                imagePath={p.cardImagePath ?? p.imagePaths[0]} name={p.name} grades={productGradesOf(p)} gradeRows={p.gradeRows}
              volumePricing={p.quantityOffer?.hasVolumePricing}
                highlightedGrades={activeGrades} moq={p.moq} price={p.price} incoterm={p.incoterm} fob={p.incoterm?.toUpperCase() === "FOB"}
                leadTimeDays={p.leadTimeDays} leadTimeText={p.leadTimeText} supplierName={p.supplierName}
                supplierHref={`/suppliers/${encodeURIComponent(p.supplierSlug || p.supplierId)}`}
                verificationSteps={p.verificationSteps} l2Scope={p.l2Scope} certificates={p.certificates} test={p.isDemo}
                comparison={comparisonEnabled && hasProductComparisonPeer(comparisonOffers, {
                  id: p.id, supplierId: p.supplierId, categorySlug: productSlug, isDemo: p.isDemo,
                }) ? { id: p.id, categorySlug: productSlug } : undefined} />
            </div>;
          })}
        </div> : <div className="rounded-xl border border-ink-200 bg-white p-8 text-center">
          <h3 className="font-bold text-ink-900">No products match these filters</h3>
          <p className="mt-2 text-sm text-ink-600">Try another grade or tell us what you need.</p>
          <button type="button" className="mt-3 font-semibold text-brand-700 underline" onClick={reset}>Clear filters</button>
        </div>}
        {paged.pages > 1 && <nav aria-label="Pagination" className="mt-6 flex flex-wrap items-center justify-center gap-1.5 text-sm">
          {paged.page > 1 && <Link href={pageHref(paged.page - 1)} onClick={(event) => { event.preventDefault(); goToPage(paged.page - 1); }}
            rel="prev" aria-label="Previous page" title="Previous page" className="rounded-lg border border-ink-200 bg-white px-3 py-1.5 font-semibold text-ink-700 hover:border-brand-500"><ChevronLeft className="h-5 w-5" aria-hidden="true" /></Link>}
          <span aria-current="page" aria-label={`Page ${paged.page} of ${paged.pages}`} className="px-3 py-1.5 font-semibold tabular-nums text-ink-900">{paged.page}/{paged.pages}</span>
          {paged.page < paged.pages && <Link href={pageHref(paged.page + 1)} onClick={(event) => { event.preventDefault(); goToPage(paged.page + 1); }}
            rel="next" aria-label="Next page" title="Next page" className="rounded-lg border border-ink-200 bg-white px-3 py-1.5 font-semibold text-ink-700 hover:border-brand-500"><ChevronRight className="h-5 w-5" aria-hidden="true" /></Link>}
        </nav>}

      </div>
    </div>
  </>;
}
