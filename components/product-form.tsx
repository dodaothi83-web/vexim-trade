"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, ImageIcon, Loader2, Save, TriangleAlert } from "lucide-react";

import { createProductAction, updateProductAction } from "@/app/actions";
import type { Category, Supplier, SupplierProduct } from "@/lib/types";
import { assignProductCategory } from "@/lib/public/category-assignment";
import { expandCategoryScope, isLeafCategory } from "@/lib/categories/tree";
import { CategoryPicker, type CategoryPickerOption } from "@/components/category-picker";
import { isTestOnlyProduct, supplierPriceConsentCurrent } from "@/lib/public/product-selection";
import { Button, Field, cx } from "@/components/ui";
import { useToast } from "@/components/toast";
import { ProductAttributeInputs } from "@/components/product-attribute-inputs";
import { RawMaterialRegionInput } from "@/components/raw-material-region-input";
import { ProductDescriptionEditor } from "@/components/products/product-description-editor";
import { GradePricingTable } from "@/components/products/grade-pricing-table";
import { addStaffGradeOptionAction } from "@/app/crm/products/[slug]/edit/quantity-price-actions";
import { QuantityPricingInline } from "@/components/products/quantity-pricing-inline";
import type { QuantityEditorData } from "@/lib/products/quantity-editor-data";
import {
  CUSTOM_GRADE_OPTION,
  LEAD_TIME_UNIT_OPTIONS,
  categoryMarketPriceUnit,
  formatGradeRowPriceVi,
  hydrateGradeRowsDraft,
  nonGradeProductFields,
  parseLeadTimeInput,
  readProductLeadTime,
  reconcileGradeRowsForCategory,
  summarizeGradeRowsForProduct,
  validateGradeRowsDraft,
  type LeadTimeUnit,
  type ProductGradeRowDraft,
} from "@/lib/products/grade-pricing";
import { formatMoney, priceRangeText } from "@/lib/products/price-display";
import { effectiveFieldsFor } from "@/lib/product-attributes";
import { gradeKey, resolveGrade } from "@/lib/public/grade-resolution";
import { correctSupplierProductCategoryAction } from "@/app/crm/products/[slug]/edit/review-actions";
import { toPickerOption } from "@/app/crm/products/[slug]/edit/review-controls";
import type { CategoryProposalOption } from "@/lib/supplier-portal/category-proposals";
import { useProductEditWorkspace, useRegisterProductEditDirty, type ProductEditTab } from "@/app/crm/products/[slug]/edit/edit-workspace";

type FormState = Record<string, string | number | boolean>;
type ProductTab = ProductEditTab;
type ProductSnapshot = {
  form: FormState;
  attributes: Record<string, string>;
  category: string;
  gradeRows: ProductGradeRowDraft[];
};

const ORIGINAL_TEXT_KEYS = [
  "name", "description", "spec", "description_detail", "packaging", "certifications",
  "raw_material_region", "input_material_origin",
] as const;

function init(p?: SupplierProduct | null): FormState {
  const lt = p ? readProductLeadTime(p) : { value: null, unit: "days" as LeadTimeUnit, daysEquivalent: null };
  return {
    name: p?.name ?? "",
    category: p?.category ?? "",
    description: p?.description ?? "",
    description_detail: p?.description_detail ?? "",
    spec: p?.spec ?? "",
    unit: p?.unit ?? "MT",
    moq: p?.moq ?? "",
    monthly_capacity: p?.monthly_capacity ?? "",
    raw_material_region: p?.raw_material_region ?? "",
    input_material_origin: p?.input_material_origin ?? "",
    lead_time_days: lt.daysEquivalent ?? "",
    lead_time_value: lt.value ?? "",
    lead_time_unit: lt.unit,
    packaging: p?.packaging ?? "",
    oem: p?.oem ?? false,
    odm: p?.odm ?? false,
    samples: p?.samples ?? false,
    ready_for_buyer: p?.ready_for_buyer ?? false,
    certifications: p?.certifications ?? "",
    export_port: p?.export_port ?? "",
    ref_price: p?.ref_price ?? "",
    ref_price_max: p?.ref_price_max ?? "",
    price_publicly_visible: p?.price_publicly_visible ?? false,
    currency: p?.currency ?? "USD",
    incoterm: p?.incoterm ?? "FOB",
    incoterm_place: p?.incoterm_place ?? "",
    payment_terms: p?.payment_terms ?? "",
    // Phase 2: từ khoá, giá mẫu và đóng gói có cấu trúc. Đây là thứ người mua thật sự
    // thấy; trước đây CRM chỉ sửa được dòng "Bao bì / đóng gói" tự do nên đổi bao bì
    // sang 50kg mà trang người mua vẫn hiện "bao 25 kg".
    keywords: (p?.keywords ?? []).join(", "),
    sample_price_usd: p?.sample_price_usd ?? "",
    package_type: p?.package_type ?? "",
    package_weight_kg: p?.package_weight_kg ?? "",
    package_size: p?.package_size ?? "",
    units_per_carton: p?.units_per_carton ?? "",
  };
}

function initAttributes(p?: SupplierProduct | null): Record<string, string> {
  return Object.fromEntries(
    Object.entries(p?.specs ?? {}).filter(([, value]) => typeof value === "string") as [string, string][],
  );
}

/** Thứ tự người mua đọc trang sản phẩm. Ảnh và bản dịch chỉ có khi sản phẩm đã được tạo. */
const EDIT_TABS: Array<{ key: ProductTab; label: string }> = [
  { key: "info", label: "Thông tin" },
  { key: "media", label: "Ảnh & tài liệu" },
  { key: "spec", label: "Quy cách" },
  { key: "trade", label: "Giá" },
  { key: "english", label: "Tiếng Anh" },
];
const NEW_TABS = EDIT_TABS.filter((item) => item.key !== "media" && item.key !== "english");

/** Chỗ đặt ô "Sẵn sàng gửi người mua" trong khung trạng thái ở cột phải. */
export const READY_SLOT_ID = "product-ready-slot";

export function ProductForm({
  supplier,
  product,
  categories,
  supplierCategories = [],
  mediaState,
  savedPrice,
  savedTranslationCurrent = true,
  quantityEditor,
  correctionCategories,
}: {
  supplier: Supplier;
  product?: SupplierProduct | null;
  quantityEditor?: QuantityEditorData | null;
  categories: (Pick<Category, "id" | "slug" | "name_i18n" | "price_unit" | "moq_units" | "product_fields" | "supplier_product_fields"> & Partial<Pick<Category, "parent_id" | "status" | "is_published">>)[];
  supplierCategories?: string[];
  /** Trạng thái media cho sản phẩm do staff quản lý. */
  mediaState?: { ready: boolean; shareable: number };
  /** Server projection of the SAVED product, never inferred from unsaved checkbox edits. */
  savedPrice?: { buyerPrice: string | null; blockers: string[]; publicProduct: boolean; publicHref?: string | null; missingHref?: string | null };
  /** Trạng thái bản dịch đã lưu, để cảnh báo khi thao tác lưu có thể kích hoạt dịch lại. */
  savedTranslationCurrent?: boolean;
  /** Sản phẩm đã duyệt: danh mục được chốt lại bằng thao tác riêng, chọn trong mọi danh mục đang xuất bản. */
  correctionCategories?: CategoryProposalOption[];
}) {
  const router = useRouter();
  const toast = useToast();
  const supplierReviewedListing = !!(product?.supplier_originated || product?.supplier_category_proposal);
  const initialCategorySlug = product?.reviewed_category_slug ?? product?.category ?? "";
  const initialCategoryObj = categories.find((c) => c.slug === initialCategorySlug)
    ?? assignProductCategory(
      { name: product?.name ?? "", spec: product?.spec ?? null, description: product?.description ?? null, category: product?.category ?? null },
      categories,
      supplierCategories,
    )
    ?? null;
  const [form, setForm] = useState<FormState>(() => init(product));
  const [busy, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  /** Kết quả lần lưu gần nhất, giữ cạnh nút Lưu vì toast ở góc màn hình tự tắt sau vài giây. */
  const [saveResult, setSaveResult] = useState<{ ok: true; at: string } | { ok: false; message: string } | null>(null);
  const workspace = useProductEditWorkspace();
  const [newTab, setNewTab] = useState<ProductTab>("info");
  const tab = product ? workspace.tab : newTab;
  const setTab = product ? workspace.setTab : setNewTab;
  const tabs = product ? EDIT_TABS : NEW_TABS;
  const savePrice = useRef<(() => Promise<{ ok: boolean; message: string }>) | null>(null);
  const [priceDirty, setPriceDirty] = useState(false);
  const [priceResets, setPriceResets] = useState(0);
  const onPriceDirtyChange = useCallback((next: boolean) => setPriceDirty(next), []);
  const [readySlot, setReadySlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setReadySlot(document.getElementById(READY_SLOT_ID)); }, []);
  const [nameError, setNameError] = useState<string | null>(null);
  const [showGradeErrors, setShowGradeErrors] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState(initialCategorySlug);
  const [attributes, setAttributes] = useState<Record<string, string>>(() => initAttributes(product));
  const [gradeRows, setGradeRows] = useState<ProductGradeRowDraft[]>(() => hydrateGradeRowsDraft(product, initialCategoryObj));
  const [savedSnapshot, setSavedSnapshot] = useState<ProductSnapshot>(() => ({
    form: init(product),
    attributes: initAttributes(product),
    category: initialCategorySlug,
    gradeRows: hydrateGradeRowsDraft(product, initialCategoryObj),
  }));

  // Đổi nội dung có thể làm máy chủ tắt "Sẵn sàng gửi người mua": ô chọn phải theo trạng thái đã lưu.
  const savedReady = product?.ready_for_buyer ?? false;
  useEffect(() => {
    setForm((current) => current.ready_for_buyer === savedReady ? current : { ...current, ready_for_buyer: savedReady });
    setSavedSnapshot((saved) => saved.form.ready_for_buyer === savedReady ? saved : { ...saved, form: { ...saved.form, ready_for_buyer: savedReady } });
  }, [savedReady]);
  // Máy chủ có thể không nhận "Sẵn sàng" dù lần lưu thành công. Mốc đã lưu theo đúng máy chủ,
  // để nút Lưu còn bấm được thay vì mờ đi trong khi sản phẩm chưa đăng.
  const savedAt = product?.updated_at ?? null;
  useEffect(() => {
    setSavedSnapshot((saved) => saved.form.ready_for_buyer === savedReady ? saved : { ...saved, form: { ...saved.form, ready_for_buyer: savedReady } });
  }, [savedAt, savedReady]);

  const set = (k: string, v: string | number | boolean) => setForm((f) => ({ ...f, [k]: v }));
  const v = (k: string) => String(form[k] ?? "");
  const currentSnapshot: ProductSnapshot = { form, attributes, category: selectedCategory, gradeRows };
  const profileDirty = JSON.stringify(currentSnapshot) !== JSON.stringify(savedSnapshot);
  const dirty = profileDirty || priceDirty || workspace.translationDirty;
  const sourceDirty = ORIGINAL_TEXT_KEYS.some((key) => form[key] !== savedSnapshot.form[key]);
  useRegisterProductEditDirty("product", profileDirty);
  useRegisterProductEditDirty("price", priceDirty);
  useRegisterProductEditDirty("source", sourceDirty);
  const assignedCategory = assignProductCategory({
    name: v("name"), spec: v("spec"), description: v("description"), category: product?.category ?? null,
  }, categories, supplierCategories);

  // Danh mục đang có hiệu lực: người dùng chọn thì theo người dùng, chưa chọn thì
  // theo gợi ý từ tên/quy cách. Hiện gợi ý ra cho thấy, thay vì để nó chạy ngầm.
  const activeCategory = categories.find((c) => c.slug === (selectedCategory || assignedCategory?.slug)) ?? null;
  const activeCategorySource = activeCategory ?? (selectedCategory ? { slug: selectedCategory } : null);
  const unitMeta = categoryMarketPriceUnit(activeCategory?.slug ?? selectedCategory, activeCategory?.price_unit);
  const suggestedCategory = !selectedCategory && assignedCategory &&
    (!supplierCategories.length || supplierCategories.includes(assignedCategory.slug)) ? assignedCategory : null;

  // Ô chọn danh mục: chỉ nhóm cuối trong phạm vi NCC (được bán nhóm lớn thì được bán nhóm nhỏ) và nhóm lớn chứa chúng.
  const scopedSlugs = expandCategoryScope(supplierCategories, categories);
  const scopedLeaves = categories.filter((c) => scopedSlugs.includes(c.slug) && isLeafCategory(c, categories));
  const categoryPickerOptions: CategoryPickerOption[] = categories
    .filter((c) => scopedLeaves.includes(c) || scopedLeaves.some((leaf) => leaf.parent_id === c.id))
    .map((c) => ({ id: c.id, slug: c.slug, label: c.name_i18n.vi || c.name_i18n.en || c.slug, label_en: c.name_i18n.en || null,
      parent_slug: categories.find((p) => p.id === c.parent_id)?.slug ?? null, leaf: isLeafCategory(c, categories) }));

  function onCategoryChange(nextSlug: string) {
    setSelectedCategory(nextSlug);
    const nextCat = categories.find((c) => c.slug === nextSlug) ?? (nextSlug ? { slug: nextSlug } : assignedCategory);
    setGradeRows((current) => reconcileGradeRowsForCategory(current, nextCat));
  }

  const standardDraftGrades = product ? (quantityEditor?.grade ? [quantityEditor.grade] : []) : gradeRows
    .filter((row) => row.selectedGrade && row.selectedGrade !== CUSTOM_GRADE_OPTION)
    .map((row) => row.selectedGrade.trim())
    .filter(Boolean);
  const primaryDraftGrade = standardDraftGrades[0] ?? null;

  const grade = resolveGrade({
    name: v("name"),
    spec: v("spec"),
    categorySlug: activeCategory?.slug ?? "",
    attributes: primaryDraftGrade ? { ...attributes, grade: primaryDraftGrade } : attributes,
  });

  // Tên hiển thị cho khách mua: soạn từ danh mục, quy cách, tỉnh và thuộc tính còn lại.
  const attributeLabels = Object.fromEntries(nonGradeProductFields(effectiveFieldsFor(activeCategory)).map((f) => [f.key, f.label]));
  const attributeInputFields = nonGradeProductFields(effectiveFieldsFor(activeCategory))
    .map((field) => field.supplier_added ? { ...field, label: `${field.label} (nhà cung cấp tự thêm)` } : field);

  /**
   * Thẻ xem trước đọc đúng tên mà trang người mua sẽ hiện: tên hiển thị do hệ thống
   * soạn khi nhà cung cấp gửi duyệt, thiếu thì lùi về tên gốc. Nhân viên không sửa
   * tên ở đây — sản phẩm là của nhà cung cấp.
   */
  const previewName = (product?.display_name ?? "").trim() || v("name").trim() || "Chưa có tên sản phẩm";
  const gradeValidation = validateGradeRowsDraft(gradeRows, activeCategorySource);
  const priceRangeError = product || gradeValidation.valid ? null : (gradeValidation.message ?? "Kiểm tra lại bảng Grade & giá.");
  const draftSummary = gradeValidation.valid ? summarizeGradeRowsForProduct(gradeValidation.rows, activeCategorySource) : null;
  const previewPrice = priceRangeError
    ? "Kiểm tra bảng Grade & giá"
    : form.price_publicly_visible && draftSummary?.ref_price != null
      ? `${draftSummary.ref_price_max != null && draftSummary.ref_price_max > draftSummary.ref_price
        ? priceRangeText(draftSummary.ref_price, draftSummary.ref_price_max, "USD")
        : formatMoney(draftSummary.ref_price, "USD")}/${draftSummary.unit || unitMeta.tradeUnit}`
      : "On request";
  const previewMoq = draftSummary?.moq || gradeRows.find((r) => r.moq.trim())?.moq.trim() || "On request";

  function saveFailed(message: string, lines?: string[]) {
    toast.push({ kind: "error", title: message, lines });
    if (product) setSaveResult({ ok: false, message: [message, ...(lines ?? [])].join(": ") });
  }

  function saveSucceeded() {
    if (product) setSaveResult({ ok: true, at: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) });
    // Giữ "Đang lưu" tới khi trang nhận trạng thái mới, để không báo nhầm đã đăng hay chưa.
    startRefresh(() => router.refresh());
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || (product && !dirty)) return;
    if (!v("name").trim()) {
      setNameError("Hãy nhập tên sản phẩm.");
      setTab("info");
      requestAnimationFrame(() => document.getElementById("product-name")?.focus());
      saveFailed("Chưa nhập tên sản phẩm.");
      return;
    }
    if (priceRangeError) {
      setShowGradeErrors(true);
      setTab("trade");
      requestAnimationFrame(() => document.getElementById("grade-pricing-table")?.scrollIntoView({ behavior: "smooth", block: "center" }));
      saveFailed(priceRangeError);
      return;
    }
    const leadTimeCheck = parseLeadTimeInput({
      valueRaw: v("lead_time_value"),
      unitRaw: v("lead_time_unit"),
      legacyDaysRaw: v("lead_time_days"),
    });
    if (!leadTimeCheck.ok) {
      setTab("spec");
      saveFailed(leadTimeCheck.message);
      return;
    }
    const mayAutoTranslate = !!product && profileDirty && !supplierReviewedListing && Boolean(form.ready_for_buyer) &&
      (sourceDirty || !savedTranslationCurrent);
    if (mayAutoTranslate && product?.name_i18n?.en?.trim() &&
      !window.confirm("Lưu thay đổi này có thể kích hoạt AI dịch lại và thay thế bản tiếng Anh đã lưu. Tiếp tục?")) {
      setSaveResult({ ok: false, message: "Bạn đã huỷ lần lưu này. Bấm Lưu thay đổi để lưu lại." });
      return;
    }
    setNameError(null);
    setSaveResult(null);
    setBusy(true);
    // Một nút lưu cho cả trang. Giá đi trước vì máy chủ đối chiếu giá với phiên bản hồ sơ đang mở;
    // phần nào lỗi thì dừng ở đó, phần chưa lưu vẫn còn nguyên trong ô nhập.
    if (product && priceDirty && savePrice.current) {
      const priced = await savePrice.current();
      if (!priced.ok) {
        setTab("trade");
        requestAnimationFrame(() => document.getElementById("quantity-pricing-table")?.scrollIntoView({ block: "center" }));
        saveFailed(priced.message || "Chưa lưu được bảng giá.");
        setBusy(false);
        return;
      }
      if (!profileDirty) toast.push({ kind: "success", title: priced.message });
    }
    if (product && !profileDirty) {
      await saveTranslation();
      saveSucceeded();
      setBusy(false);
      return;
    }
    const summary = summarizeGradeRowsForProduct(gradeValidation.rows, activeCategorySource);
    const payload = {
      ...form,
      ...(product ? {} : { grade_rows: gradeValidation.rows }),
      product_attributes: attributes,
      category: selectedCategory || assignedCategory?.slug || null,
      supplier_id: supplier.id,
      lead_time_days: leadTimeCheck.daysEquivalent,
      lead_time_value: leadTimeCheck.value,
      lead_time_unit: leadTimeCheck.unit,
      ref_price: summary.ref_price,
      ref_price_max: summary.ref_price_max,
      currency: summary.currency,
      unit: summary.unit,
      incoterm: summary.incoterm,
      moq: summary.moq,
      moq_qty: summary.moq_qty,
      moq_unit: summary.moq_unit,
    };
    try {
      if (product && correctionCategories && selectedCategory !== savedSnapshot.category) {
        const correction = new FormData();
        correction.set("product_id", product.id);
        correction.set("reviewed_category_slug", selectedCategory);
        const corrected = await correctSupplierProductCategoryAction(correction);
        if (!corrected.ok) {
          setTab("info");
          saveFailed(corrected.message);
          return;
        }
        toast.push({ kind: "success", title: corrected.message, ...(corrected.warning ? { lines: [corrected.warning] } : {}) });
        setSavedSnapshot((saved) => ({ ...saved, category: selectedCategory, gradeRows }));
        // Chỉ đổi danh mục thì không ghi lại cả hồ sơ.
        if (JSON.stringify([form, attributes]) === JSON.stringify([savedSnapshot.form, savedSnapshot.attributes])) {
          await saveTranslation();
          saveSucceeded();
          return;
        }
      }
      const res = product
        ? await updateProductAction(product.id, payload)
        : await createProductAction(payload);
      if (!res.ok) saveFailed(res.message);
      else toast.push({ kind: "success", title: res.message });
      if (res.ok) {
        setShowGradeErrors(false);
        setSavedSnapshot(currentSnapshot);
        if (!product && res.id) router.push(`/crm/products/${res.id}/edit`);
        else {
          if (product) await saveTranslation();
          saveSucceeded();
        } // Stay here and show the persisted public-price diagnostics.
      }
    } catch (err) {
      saveFailed("Lỗi khi lưu", [err instanceof Error ? err.message : String(err)]);
    } finally {
      setBusy(false);
    }
  }

  /** Nội dung gốc vừa đổi thì không chốt bản dịch theo nó: để nhân viên đọc lại trước. */
  async function saveTranslation() {
    if (!workspace.translationDirty) return;
    if (sourceDirty) {
      setTab("english");
      toast.push({ kind: "error", title: "Bản tiếng Anh chưa lưu. Đọc lại theo nội dung gốc mới rồi lưu." });
      return;
    }
    const saved = await workspace.saveTranslation();
    if (!saved) setTab("english");
    toast.push(saved ? { kind: "success", title: "Đã lưu bản dịch tiếng Anh." } : { kind: "error", title: "Chưa lưu được bản dịch tiếng Anh." });
  }

  function resetChanges() {
    if (!dirty || !window.confirm("Hoàn tác toàn bộ thay đổi chưa lưu trong hồ sơ sản phẩm?")) return;
    setForm(savedSnapshot.form);
    setAttributes(savedSnapshot.attributes);
    setSelectedCategory(savedSnapshot.category);
    setGradeRows(savedSnapshot.gradeRows);
    setPriceResets((count) => count + 1);
    workspace.resetTranslation();
    setShowGradeErrors(false);
    setSaveResult(null);
    setNameError(null);
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, current: ProductTab) {
    const index = tabs.findIndex((item) => item.key === current);
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    const key = tabs[next].key;
    setTab(key);
    document.getElementById(`product-tab-${key}`)?.focus();
  }

  return (
    // Khi sửa, form không tạo khung riêng ("contents") để thanh tab còn dính trên cả mục ảnh và bản dịch nằm sau form.
    <form onSubmit={submit} className={product ? "contents" : "space-y-4"} aria-busy={busy}>
      <div className="sticky top-16 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-ink-200 bg-white p-2 shadow-sm">
        <div className={cx("grid w-full gap-1 sm:flex sm:w-auto", product ? "grid-cols-5" : "grid-cols-3")} role="tablist" aria-label="Mục hồ sơ sản phẩm">
          {tabs.map((t) => (
            <button
              key={t.key}
              id={`product-tab-${t.key}`}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              aria-controls={`product-panel-${t.key}`}
              tabIndex={tab === t.key ? 0 : -1}
              onClick={() => setTab(t.key)}
              onKeyDown={(event) => handleTabKeyDown(event, t.key)}
              className={cx(
                "min-h-10 rounded-xl px-1 text-[12.5px] leading-tight font-semibold transition sm:px-3 sm:text-[13.5px]",
                tab === t.key ? "bg-brand-50 text-brand-800 ring-1 ring-brand-200" : "text-ink-600 hover:bg-ink-50 hover:text-ink-900",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className={cx("ml-auto w-full items-center gap-2 sm:flex sm:w-auto", product && !dirty ? "hidden" : "flex")}>
          {product && dirty && (
            <Button type="button" size="sm" className="flex-1 sm:flex-none" disabled={busy} onClick={resetChanges}>
              Hoàn tác
            </Button>
          )}
          <Button type="submit" size="sm" variant="primary" className="flex-1 sm:flex-none" disabled={busy || (!!product && !dirty)}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {product ? "Lưu thay đổi" : "Thêm sản phẩm"}
          </Button>
        </div>
        {product && (busy || refreshing
          ? <p role="status" data-save-status className="w-full px-1 text-[13px] text-ink-600">Đang lưu…</p>
          : saveResult && !saveResult.ok && dirty
            ? <p role="alert" data-save-status className="flex w-full items-start gap-2 rounded-xl bg-rose-50 px-3 py-2 text-[13px] text-rose-800">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span>Chưa lưu. {saveResult.message}</span>
            </p>
            : saveResult?.ok && !dirty && savedPrice && (
              <p role="status" data-save-status className={cx("flex w-full items-start gap-2 rounded-xl px-3 py-2 text-[13px]",
                savedPrice.publicProduct ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900")}>
                {savedPrice.publicProduct
                  ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  : <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
                <span>
                  Đã lưu lúc {saveResult.at}. {savedPrice.publicProduct ? "Sản phẩm đang hiển thị với người mua." : "Sản phẩm chưa hiển thị với người mua."}
                  {savedPrice.publicProduct && savedPrice.publicHref && <>{" "}<a className="font-semibold underline underline-offset-2" href={savedPrice.publicHref} target="_blank" rel="noreferrer">Xem sản phẩm</a></>}
                  {!savedPrice.publicProduct && savedPrice.missingHref && <>{" "}<a className="font-semibold underline underline-offset-2" href={savedPrice.missingHref}>Xem mục còn thiếu</a></>}
                </span>
              </p>
            ))}
      </div>

      <fieldset disabled={busy} className={cx("min-w-0 space-y-4 border-0 p-0", (tab === "media" || tab === "english") && "hidden")}>
      {tab === "info" && (
        <section id="product-panel-info" role="tabpanel" aria-labelledby="product-tab-info" className="card space-y-4 p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Tên sản phẩm" required className="sm:col-span-2 lg:col-span-3">
              <input
                id="product-name"
                required
                className={`input ${nameError ? "border-rose-400 bg-rose-50/40" : ""}`}
                value={v("name")}
                aria-invalid={!!nameError}
                aria-describedby={nameError ? "product-name-error" : undefined}
                onChange={(e) => { set("name", e.target.value); setNameError(null); }}
                placeholder="VD: Gạo Jasmine 5% tấm"
                autoFocus={!product}
              />
              {nameError && <p id="product-name-error" className="mt-1 text-xs font-semibold text-rose-600">{nameError}</p>}
            </Field>
            {suggestedCategory && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-xs sm:col-span-2 lg:col-span-3">
                <span className="font-semibold text-ink-700">Danh mục gợi ý:</span>
                <span className="font-bold text-brand-800">{suggestedCategory.name_i18n.en || suggestedCategory.slug}</span>
                <span className="text-ink-500">theo tên sản phẩm</span>
                <button
                  type="button"
                  onClick={() => onCategoryChange(suggestedCategory.slug)}
                  className="btn btn-primary btn-sm ml-auto"
                >
                  Dùng danh mục này
                </button>
              </div>
            )}
            {(correctionCategories || supplierCategories.length > 0) && (
              <Field label="Danh mục" className="sm:col-span-2 lg:col-span-3">
                <CategoryPicker options={correctionCategories?.map(toPickerOption) ?? categoryPickerOptions} value={selectedCategory} onChange={onCategoryChange}
                  suggestFrom={v("name")} emptyLabel={correctionCategories ? undefined : "Tự nhận diện theo tên/quy cách"}
                  hasDependentInput={gradeRows.some((row) => !!row.selectedGrade) || Object.values(attributes).some((value) => !!String(value ?? "").trim())} />
              </Field>
            )}
            {isTestOnlyProduct(v("name")) && <p className="text-xs font-semibold text-amber-800 sm:col-span-2 lg:col-span-3">Tên bắt đầu bằng TEST ONLY: sản phẩm sẽ không xuất hiện công khai.</p>}
            <Field label="Mô tả ngắn" className="sm:col-span-2 lg:col-span-3">
              <input
                className="input"
                value={v("description")}
                onChange={(e) => set("description", e.target.value)}
                placeholder="VD: Gạo thơm xay xát trong ngày, đánh bóng nhẹ"
              />
            </Field>
            <Field label="Mô tả chi tiết" className="sm:col-span-2 lg:col-span-3">
              <ProductDescriptionEditor id="product-description-detail" value={v("description_detail")}
                onChange={(html) => set("description_detail", html)} disabled={busy} minHeight="lg" />
            </Field>
            <Field label="Từ khoá tìm kiếm" hint="Tối đa 3 từ khoá tiếng Anh, cách nhau bằng dấu phẩy." className="sm:col-span-2 lg:col-span-3">
              <input
                className="input"
                maxLength={120}
                value={v("keywords")}
                onChange={(e) => set("keywords", e.target.value)}
                placeholder="black pepper, pepper 570, vietnam pepper"
              />
            </Field>
          </div>
        </section>
      )}

      {tab === "spec" && (
        <section id="product-panel-spec" role="tabpanel" aria-labelledby="product-tab-spec" className="card space-y-5 p-5">
          <div>
            <h2 className="mb-3 text-sm font-bold text-ink-900">Thông số</h2>
            <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <ProductAttributeInputs fields={attributeInputFields} values={attributes} onChange={setAttributes} />
              <Field label="Thông số khác" className="sm:col-span-2 lg:col-span-3">
                <input
                  className="input"
                  value={v("spec")}
                  onChange={(e) => set("spec", e.target.value)}
                  placeholder="VD: 25kg PP bag, moisture <= 14%"
                />
              </Field>
            </div>
          </div>
          <div className="border-t border-ink-100 pt-5">
            <h2 className="mb-3 text-sm font-bold text-ink-900">Đóng gói người mua thấy</h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Loại kiện">
                    <input
                      className="input"
                      maxLength={40}
                      value={v("package_type")}
                      onChange={(e) => set("package_type", e.target.value)}
                      placeholder="bao, thùng, pallet"
                    />
                  </Field>
                  <Field label="Khối lượng mỗi kiện (kg)">
                    <input
                      className="input font-mono tabular-nums"
                      inputMode="decimal"
                      value={v("package_weight_kg")}
                      onChange={(e) => set("package_weight_kg", e.target.value)}
                      placeholder="25"
                    />
                  </Field>
                  <Field label="Số đơn vị mỗi thùng">
                    <input
                      className="input font-mono tabular-nums"
                      inputMode="numeric"
                      value={v("units_per_carton")}
                      onChange={(e) => set("units_per_carton", e.target.value)}
                      placeholder="20"
                    />
                  </Field>
                  <Field label="Kích thước kiện (cm)">
                    <input
                      className="input"
                      maxLength={60}
                      value={v("package_size")}
                      onChange={(e) => set("package_size", e.target.value)}
                      placeholder="60 × 40 × 40"
                    />
                  </Field>
                </div>
          </div>
          <div className="border-t border-ink-100 pt-5">
            <h2 className="mb-3 text-sm font-bold text-ink-900">Năng lực và giao hàng</h2>
            <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Công suất / tháng">
                <input
                  className="input"
                  value={v("monthly_capacity")}
                  onChange={(e) => set("monthly_capacity", e.target.value)}
                  placeholder="VD: 2.000 MT / tháng"
                />
              </Field>
              <Field label="Thời gian giao hàng">
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={v("lead_time_unit") === "weeks" ? 52 : 365}
                    disabled={v("lead_time_unit") === "on_request"}
                    className="input w-24 shrink-0 font-mono tabular-nums disabled:bg-ink-50 disabled:text-ink-400"
                    value={v("lead_time_unit") === "on_request" ? "" : v("lead_time_value")}
                    onChange={(e) => {
                      const rawVal = e.target.value;
                      const unit = (v("lead_time_unit") || "days") as LeadTimeUnit;
                      const num = /^\d+$/.test(rawVal.trim()) ? Number(rawVal.trim()) : null;
                      setForm((prev) => ({
                        ...prev,
                        lead_time_value: rawVal,
                        lead_time_days: num && num > 0 ? (unit === "weeks" ? num * 7 : num) : "",
                      }));
                    }}
                    placeholder={v("lead_time_unit") === "on_request" ? "-" : v("lead_time_unit") === "weeks" ? "VD: 2" : "VD: 15"}
                  />
                  <select
                    aria-label="Đơn vị thời gian giao hàng"
                    className="input min-w-0 flex-1"
                    value={v("lead_time_unit") || "days"}
                    onChange={(e) => {
                      const nextUnit = e.target.value as LeadTimeUnit;
                      const rawVal = nextUnit === "on_request" ? "" : v("lead_time_value");
                      const num = /^\d+$/.test(rawVal.trim()) ? Number(rawVal.trim()) : null;
                      setForm((prev) => ({
                        ...prev,
                        lead_time_unit: nextUnit,
                        lead_time_value: rawVal,
                        lead_time_days: nextUnit !== "on_request" && num && num > 0 ? (nextUnit === "weeks" ? num * 7 : num) : "",
                      }));
                    }}
                  >
                    {LEAD_TIME_UNIT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.viLabel}</option>
                    ))}
                  </select>
                </div>
              </Field>
              <Field label="Cảng xuất hàng">
                <input
                  className="input"
                  value={v("export_port")}
                  onChange={(e) => set("export_port", e.target.value)}
                  placeholder="VD: Cát Lái"
                />
              </Field>
              <div className="flex flex-wrap gap-x-6 gap-y-1 sm:col-span-2 lg:col-span-3">
                <label className="flex cursor-pointer items-center gap-2 py-1 text-[12.5px] font-semibold text-ink-700">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#0f766e]"
                    checked={Boolean(form.oem)}
                    onChange={(e) => set("oem", e.target.checked)}
                  />
                  Nhận làm nhãn riêng / OEM
                </label>
                <label className="flex cursor-pointer items-center gap-2 py-1 text-[12.5px] font-semibold text-ink-700">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#0f766e]"
                    checked={Boolean(form.samples)}
                    onChange={(e) => set("samples", e.target.checked)}
                  />
                  Free mẫu
                </label>
                <label className="flex cursor-pointer items-center gap-2 py-1 text-[12.5px] font-semibold text-ink-700">
                  <input type="checkbox" className="h-4 w-4 accent-[#0f766e]" checked={Boolean(form.odm)} onChange={(e) => set("odm", e.target.checked)} /> Thiết kế & sản xuất theo yêu cầu / ODM
                </label>
              </div>
            </div>
          </div>
          <details className="border-t border-ink-100 pt-4">
            <summary className="cursor-pointer text-sm font-semibold text-brand-800">Thông tin khác</summary>
            <div className="mt-4 grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="grid items-start gap-4 sm:col-span-2 sm:grid-cols-2 lg:col-span-3">
              <Field label="Vùng nguyên liệu">
                <RawMaterialRegionInput
                  value={v("raw_material_region")}
                  onChange={(e) => set("raw_material_region", e.target.value)}
                />
              </Field>
              <Field label="Xuất xứ nguyên liệu đầu vào">
                <input
                  className="input"
                  maxLength={300}
                  value={v("input_material_origin")}
                  onChange={(e) => set("input_material_origin", e.target.value)}
                  placeholder="Ví dụ: Việt Nam, Campuchia hoặc nguồn kết hợp"
                />
              </Field>
            </div>
            <Field label="Bao bì / đóng gói" className="sm:col-span-2 lg:col-span-3"
              hint="Người mua chỉ thấy dòng này khi chưa khai đóng gói có cấu trúc.">
              <input
                className="input"
                value={v("packaging")}
                onChange={(e) => set("packaging", e.target.value)}
                placeholder="VD: Bao PP 25kg, thùng carton 5 lớp"
              />
            </Field>
            <Field label="Chứng nhận / tiêu chuẩn tự khai" hint="Không tạo nhãn chứng nhận cho người mua. Nhãn lấy từ tệp Vexim đã duyệt." className="sm:col-span-2 lg:col-span-3">
              <input
                className="input"
                value={v("certifications")}
                onChange={(e) => set("certifications", e.target.value)}
                placeholder="VD: HACCP, ISO 22000, BRC, EU code"
              />
            </Field>
            </div>
          </details>
        </section>
      )}

      {/* Luôn giữ trong trang: bảng giá đang nhập dở không mất khi mở tab khác. */}
      <section id="product-panel-trade" role="tabpanel" aria-labelledby="product-tab-trade" hidden={tab !== "trade"} className="card p-5">
        <div className="mb-5 space-y-4">
          {product && <div className="space-y-3">
            <h3 className="text-sm font-bold text-ink-900">Giá theo số lượng</h3>
            {quantityEditor ? <QuantityPricingInline key={quantityEditorKey(quantityEditor, priceResets)}
              data={quantityEditor} actor="staff" disabled={busy} onAddGrade={(grade) => addStaffGradeOptionAction({ productId: product.id, grade })} publishPreview saveRef={savePrice} onDirtyChange={onPriceDirtyChange}
              requireConsent={quantityEditor.pricePubliclyVisible || form.price_publicly_visible === true}
              previewPriceVisible={form.price_publicly_visible === true && supplierPriceConsentCurrent(supplier)} />
              : <p role="alert" className="text-xs text-rose-700">Chưa tải được bảng giá mới. Kiểm tra kết nối và danh mục đã xuất bản; dữ liệu giá cũ không bị thay đổi.</p>}
          </div>}
          {!product && <GradePricingTable rows={gradeRows} onChange={setGradeRows} category={activeCategorySource} disabled={busy} showErrors={showGradeErrors} />}
          {!product && grade.fromName && standardDraftGrades.length > 0 && !standardDraftGrades.some((item) => gradeKey(item) === gradeKey(grade.fromName!)) && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
              Tên gốc ghi <strong>{grade.fromName}</strong> nhưng bảng Grade &amp; giá đang là{" "}
              <strong>{standardDraftGrades.join(", ")}</strong>. Khi công khai, hệ thống lấy theo bảng Grade &amp; giá. Sửa lại nếu cần khớp.
            </p>
          )}
          <div className="rounded-lg bg-ink-50 p-3 text-sm">
            <label className="flex items-start gap-2 font-semibold text-ink-800"><input type="checkbox" checked={form.price_publicly_visible === true}
              onChange={(e) => set("price_publicly_visible", e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-brand-700" /> Hiện giá sản phẩm này cho người mua</label>
            {!supplierPriceConsentCurrent(supplier) && !savedPrice?.blockers.length && <p className="mt-1 text-xs text-ink-600">Nhà cung cấp chưa đồng ý chia sẻ giá nên người mua chưa thấy giá.</p>}
            {product && savedPrice && <div className={"mt-3 rounded-md px-3 py-2 text-xs " + (savedPrice.buyerPrice ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-950")} role="status">
              <p className="font-semibold">Giá người mua · bản đã lưu: {savedPrice.buyerPrice ? <span className="font-mono tabular-nums">{savedPrice.buyerPrice}</span> : savedPrice.publicProduct ? "On request" : "Sản phẩm chưa công khai"}</p>
              {!savedPrice.buyerPrice && <>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">{savedPrice.blockers.map((reason) => <li key={reason}>{reason}</li>)}
                  {!savedPrice.publicProduct && <li>Sản phẩm chưa đăng.</li>}
                </ul>
                {savedPrice.blockers.some((reason) => reason.includes("chia sẻ giá")) && <Link href={`/crm/suppliers/${supplier.id}/edit#price-sharing`} className="mt-2 inline-block font-semibold text-brand-700 underline">Kiểm tra quyền chia sẻ giá trong hồ sơ nhà cung cấp</Link>}
              </>}
            </div>}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Địa điểm Incoterm" hint="VD: FOB Cát Lái, Incoterms 2020">
            <input
              className="input"
              value={v("incoterm_place")}
              onChange={(e) => set("incoterm_place", e.target.value)}
              placeholder="Cát Lái"
            />
          </Field>
          <Field label="Điều khoản thanh toán tham khảo">
            <input
              className="input"
              value={v("payment_terms")}
              onChange={(e) => set("payment_terms", e.target.value)}
              placeholder="30% cọc, 70% khi có B/L"
            />
          </Field>
          <Field label="Giá mẫu (USD)" hint="Bỏ trống nếu không bán mẫu. Nhập 0 nếu nhận mẫu miễn phí.">
            <input
              className="input font-mono tabular-nums"
              inputMode="decimal"
              value={v("sample_price_usd")}
              onChange={(e) => set("sample_price_usd", e.target.value)}
              placeholder="VD: 5"
            />
          </Field>
        </div>
      </section>
      </fieldset>

      {readySlot && mediaState && !supplierReviewedListing && createPortal(
        <label
          className={cx(
            "mt-3 flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[12.5px] font-semibold",
            mediaState.ready
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "cursor-not-allowed border-amber-200 bg-amber-50 text-amber-900",
          )}
          title={
            mediaState.ready
              ? "Khách đã có ảnh/catalogue để xem"
              : "Cần ít nhất 1 ảnh hoặc catalogue ở chế độ Chia sẻ cho người mua"
          }
        >
          <input
            type="checkbox"
            className="h-4 w-4 accent-[#0f766e]"
            disabled={busy || (!mediaState.ready && !form.ready_for_buyer)}
            checked={Boolean(form.ready_for_buyer)}
            onChange={(e) => set("ready_for_buyer", e.target.checked)}
          />
          Sẵn sàng gửi người mua
          {!mediaState.ready && !form.ready_for_buyer && (
            <span className="font-normal">(cần thêm ảnh/catalogue)</span>
          )}
        </label>,
        readySlot,
      )}

      {!product && <details className="card overflow-hidden">
        <summary className="cursor-pointer list-none p-4">
          <span className="text-sm font-bold text-ink-900">Xem trước thẻ sản phẩm</span>
          <span className="mt-0.5 block text-xs font-normal text-ink-500">Tên, danh mục, giá và MOQ cập nhật theo nội dung đang nhập.</span>
        </summary>
        <div className="border-t border-ink-100 bg-ink-50/50 p-4">
          <div className="max-w-xs overflow-hidden rounded-xl border border-ink-200 bg-white shadow-sm">
            <div className="flex aspect-square items-center justify-center overflow-hidden bg-ink-100 text-ink-400">
              <ImageIcon className="h-10 w-10" aria-hidden="true" />
            </div>
            <div className="p-4">
              <p className="text-xs font-semibold text-brand-700">{activeCategory?.name_i18n.en || activeCategory?.slug || "Chưa có danh mục"}</p>
              <h3 className="mt-1 line-clamp-2 text-[15px] font-bold leading-snug text-ink-900">{previewName}</h3>
              <dl className="mt-3 space-y-1.5 text-xs">
                <div className="flex justify-between gap-3"><dt className="text-ink-500">Giá trong form</dt><dd className="text-right font-semibold tabular-nums text-ink-800">{previewPrice}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-ink-500">MOQ</dt><dd className="text-right font-semibold text-ink-800">{previewMoq}</dd></div>
              </dl>
            </div>
          </div>
          <p className="mt-3 max-w-md text-xs leading-5 text-ink-500">{"Bản xem trước nội dung đang nhập, không phải trạng thái đã đăng." + " Ảnh và điều kiện hiện giá vẫn theo dữ liệu đã lưu."}</p>
        </div>
      </details>}
    </form>
  );
}

/** Dựng lại bảng giá khi giá đã lưu thật sự đổi hoặc khi Hoàn tác; các lần làm mới trang khác giữ nguyên phần đang nhập. */
function quantityEditorKey(data: QuantityEditorData, resets: number): string {
  return JSON.stringify([data.productId, data.priceUpdatedAt, data.grade, data.incoterm, data.currency, data.unit, data.tiers, resets]);
}
