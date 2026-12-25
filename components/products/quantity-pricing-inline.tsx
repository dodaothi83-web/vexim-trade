"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { QuantityPricingEditor } from "@/components/products/quantity-pricing-editor";
import { publishQuantityPreview } from "@/components/products/quantity-preview-store";
import { issueMessage, validateQuantityPricing, type QuantityPricingInput } from "@/lib/products/quantity-pricing";
import type { QuantityEditorData } from "@/lib/products/quantity-editor-data";
import { submitQuantityPriceRevisionAction } from "@/app/supplier/portal/quantity-revision-actions";
import { submitStaffQuantityPriceAction } from "@/app/crm/products/[slug]/edit/quantity-price-actions";
import { productEditorMessages, type ProductEditorMessages } from "@/lib/i18n/portal/product-editor";
import { fill } from "@/lib/i18n/format";

/** Cập nhật bảng giá ngay trong form sản phẩm; lưu là áp dụng luôn, không qua bước duyệt. Không đụng tới trường giá cũ. */
export function QuantityPricingInline({ data, actor, disabled = false, dirty = false, onPreviewChange, publishPreview = false, onAddGrade,
  previewPriceVisible = data.pricePubliclyVisible, requireConsent = data.pricePubliclyVisible, saveRef, onDirtyChange,
  copy = productEditorMessages.vi.shared.quantityInline, lang = "vi" }: {
  data: QuantityEditorData; actor: "staff" | "supplier"; disabled?: boolean; dirty?: boolean;
  onPreviewChange?: (value: QuantityPricingInput) => void;
  /** Đẩy bảng giá đang nhập sang thẻ "Người mua sẽ thấy" ở cột phải (CRM). */
  publishPreview?: boolean;
  /** Người mua có thấy giá không, tính cả ô chọn đang sửa và sự đồng ý của nhà cung cấp. */
  previewPriceVisible?: boolean;
  /** Bắt xác nhận cam kết giá khi giá đang hoặc sắp công khai. */
  requireConsent?: boolean;
  /**
   * Có saveRef thì bảng giá dùng chung nút Lưu của form bên ngoài: không có nút riêng,
   * form ngoài gọi saveRef.current() và tự lo cảnh báo rời trang.
   */
  saveRef?: RefObject<(() => Promise<{ ok: boolean; message: string }>) | null>;
  onDirtyChange?: (dirty: boolean) => void;
  /** Nhãn nút và thông báo. Cổng nhà cung cấp truyền bản tiếng Anh. */
  copy?: ProductEditorMessages["shared"]["quantityInline"];
  /** Ngôn ngữ câu báo lỗi kiểm tra giá. */
  lang?: "vi" | "en";
  /**
   * Cho phép tự thêm grade ngay trong ô chọn. Trước đây chỉ form tạo sản phẩm mới
   * truyền hàm này, nên sản phẩm đã có bảng giá bị khoá vào danh sách grade chuẩn.
   */
  onAddGrade?: (grade: string) => Promise<{ ok: boolean; message: string; grades?: string[] }>;
}) {
  const router = useRouter();
  // Grade vừa thêm phải dùng được ngay, không chờ trang tải lại danh sách của danh mục.
  const [addedGrades, setAddedGrades] = useState<string[]>([]);
  const standardGrades = useMemo(() => [...data.standardGrades, ...addedGrades.filter((grade) => !data.standardGrades.includes(grade))],
    [data.standardGrades, addedGrades]);
  const addGrade = onAddGrade && (async (grade: string) => {
    const added = await onAddGrade(grade);
    if (added.ok) setAddedGrades(added.grades?.length ? added.grades : [grade]);
    return added;
  });
  const [consent, setConsent] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState<QuantityPricingInput>({ grade: data.grade, incoterm: data.incoterm, currency: data.currency, unit: data.unit,
    nameVi: data.nameVi, nameEn: actor === "supplier" ? data.nameEn : "", tiers: data.tiers });
  useEffect(() => { onPreviewChange?.(value); }, [onPreviewChange, value]);
  useEffect(() => {
    if (!publishPreview) return;
    return () => publishQuantityPreview(null);
  }, [publishPreview]);
  useEffect(() => {
    if (!publishPreview) return;
    publishQuantityPreview({ value, standardGrades, policy: data.policy,
      buyerPriceUnit: data.buyerPriceUnit, pricePubliclyVisible: previewPriceVisible });
  }, [publishPreview, value, data, standardGrades, previewPriceVisible]);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const priceDraftChanged = JSON.stringify({ grade: value.grade, incoterm: value.incoterm, currency: value.currency, unit: value.unit, tiers: value.tiers }) !==
    JSON.stringify({ grade: data.grade, incoterm: data.incoterm, currency: data.currency, unit: data.unit, tiers: data.tiers });
  const shared = !!saveRef;
  // Tích lại ô cam kết mà không đổi số vẫn là một lần cập nhật: người mua thấy ngày mới.
  const unsent = priceDraftChanged || (shared && consent);
  useEffect(() => { onDirtyChange?.(unsent); }, [onDirtyChange, unsent]);
  useEffect(() => {
    if (!unsent || shared) return;
    const onUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const confirmDiscard = () => window.confirm(copy.confirmDiscard);
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      const link = target instanceof Element ? target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || event.defaultPrevented) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin === window.location.origin && url.pathname === window.location.pathname) return;
      if (!confirmDiscard()) event.preventDefault();
    };
    const parentForm = root.current?.closest("form");
    const onSubmit = (event: Event) => { if (!confirmDiscard()) { event.preventDefault(); event.stopPropagation(); } };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    parentForm?.addEventListener("submit", onSubmit, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
      parentForm?.removeEventListener("submit", onSubmit, true);
    };
  }, [unsent, shared]);
  useEffect(() => {
    if (!saveRef) return;
    saveRef.current = submit;
    return () => { saveRef.current = null; };
  });
  async function submit(): Promise<{ ok: boolean; message: string }> {
    const fail = (message: string) => { const failed = { ok: false, message }; setResult(failed); return failed; };
    if (busy || (!shared && (disabled || dirty))) return { ok: false, message: "" };
    setShowErrors(true);
    const checked = validateQuantityPricing({ ...value, nameEn: "" }, standardGrades, data.policy);
    // Danh sách lỗi đã hiện ngay dưới bảng giá, không lặp lại câu đầu ở cuối phần này.
    if (!checked.value) { setResult(null); return { ok: false, message: checked.errors[0] ? issueMessage(checked.errors[0], lang) : copy.checkPricing }; }
    if (requireConsent && !consent) return fail(copy.needConsent);
    const form = new FormData();
    form.set("product_id", data.productId);
    form.set("expected_product_updated_at", data.updatedAt);
    form.set("grade", value.grade); form.set("incoterm", value.incoterm);
    form.set("quantity_currency", value.currency ?? "USD");
    form.set("quantity_sales_unit", value.unit ?? "kg");
    form.set("quantity_tiers_json", JSON.stringify(value.tiers));
    if (consent) form.set("confirm_quantity_price_consent", "yes");
    setBusy(true); setResult(null);
    try {
      const response = actor === "supplier" ? await submitQuantityPriceRevisionAction(form) : await submitStaffQuantityPriceAction(form);
      setResult(response);
      if (response.ok) { setConsent(false); router.refresh(); }
      return response;
    } catch { return fail(copy.networkError); }
    finally { setBusy(false); }
  }
  const updatedLabel = data.priceUpdatedAt ? fill(copy.updatedOn, { date: formatUpdatedDate(data.priceUpdatedAt, lang) }) : "";
  // Bảng giá v2 (kg/MT, đơn vị gốc) chỉ còn để đọc: form NCC không tạo hay sửa mới.
  if (data.v2) return <div ref={root} className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
    <p className="font-semibold text-amber-950">{copy.current}{updatedLabel}</p>
    <p>Grade: <strong>{data.grade}</strong>{data.v2.customGrade ? copy.customGrade : ""} · Incoterm: <strong>{data.incoterm}</strong></p>
    <table className="w-full text-left text-xs"><thead><tr><th>{fill(copy.fromQty, { unit: data.v2.unit === "mt" ? "MT" : "kg" })}</th><th>{fill(copy.price, { unit: data.v2.unit === "mt" ? "MT" : "kg" })}</th></tr></thead>
      <tbody>{data.v2.tiers.map((tier, index) => <tr key={index} className="border-t border-amber-200"><td className="py-1 tabular-nums">{tier.quantity}</td><td className="py-1 tabular-nums">{tier.price}</td></tr>)}</tbody>
    </table>
    <p className="text-xs text-amber-900">{copy.cannotEdit}</p>
  </div>;
  return <div ref={root} onChange={(event) => event.stopPropagation()} className="space-y-3">
    {shared ? data.priceUpdatedAt && <p className="text-xs text-ink-500">{copy.current}{updatedLabel}</p>
      : <p className="rounded-lg border border-brand-100 bg-brand-50/60 p-3 text-xs leading-5 text-ink-800">
      {data.priceUpdatedAt && <span className="block font-semibold">{copy.current}{updatedLabel}</span>}
      {copy.liveBody}
    </p>}
    {dirty && <p role="status" className="text-xs font-semibold text-amber-800">{copy.dirtyNote}</p>}
    <QuantityPricingEditor value={value} onChange={(next) => { setValue(next); setConsent(false); }} standardGrades={standardGrades}
      policy={data.policy} buyerPriceUnit={data.buyerPriceUnit} pricePubliclyVisible={requireConsent}
      showErrors={showErrors} disabled={disabled || dirty || busy} isolated consentChecked={consent} onConsentChange={setConsent}
      showPreview={!onPreviewChange && !publishPreview} showTitle={actor !== "supplier" && !shared} validateEnglishName={false}
      consentLabel={actor === "staff" ? copy.consentStaff : undefined} lang={lang} onAddGrade={addGrade}
      gradeScope={data.productId} />
    {!shared && <button type="button" disabled={disabled || dirty || busy} onClick={() => void submit()} className="btn btn-primary btn-sm">
      {busy ? copy.saving : actor === "staff" ? copy.saveForSupplier : copy.save}
    </button>}
    {result && <p role={result.ok ? "status" : "alert"} className={`text-xs ${result.ok ? "text-emerald-700" : "text-rose-700"}`}>{result.message}</p>}
  </div>;
}

function formatUpdatedDate(value: string, lang: "vi" | "en"): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat(lang === "vi" ? "vi-VN" : "en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" }).format(date);
}
