"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { saveProductEnglishAction, translateProductEnglishAction } from "./review-actions";
import { ProductDescriptionEditor } from "@/components/products/product-description-editor";
import { ProductDescriptionPreview } from "@/components/products/product-description-preview";
import { useProductEditWorkspace, useRegisterProductEditDirty } from "./edit-workspace";

type Texts = {
  name: string;
  description: string;
  spec: string;
  description_detail: string;
  packaging: string;
  certifications: string;
  moq: string;
  monthly_capacity: string;
  payment_terms: string;
  raw_material_region: string;
  input_material_origin: string;
  incoterm_place: string;
  export_port: string;
};

const FIELDS: Array<{ key: keyof Texts; label: string; rows: number; limit: number }> = [
  { key: "name", label: "Tên sản phẩm", rows: 1, limit: 180 },
  { key: "description", label: "Mô tả ngắn", rows: 3, limit: 3000 },
  { key: "spec", label: "Quy cách / tiêu chuẩn", rows: 3, limit: 1600 },
  { key: "description_detail", label: "Mô tả chi tiết", rows: 6, limit: 12000 },
  { key: "packaging", label: "Đóng gói", rows: 2, limit: 600 },
  { key: "certifications", label: "Chứng nhận", rows: 2, limit: 600 },
  { key: "moq", label: "MOQ", rows: 1, limit: 360 },
  { key: "monthly_capacity", label: "Năng lực mỗi tháng", rows: 1, limit: 360 },
  { key: "payment_terms", label: "Điều kiện thanh toán", rows: 2, limit: 400 },
  { key: "raw_material_region", label: "Vùng nguyên liệu", rows: 1, limit: 360 },
  { key: "input_material_origin", label: "Xuất xứ nguyên liệu đầu vào", rows: 2, limit: 600 },
  { key: "incoterm_place", label: "Địa điểm Incoterm", rows: 1, limit: 360 },
  { key: "export_port", label: "Cảng xuất hàng", rows: 1, limit: 360 },
];

/** Bản dịch tiếng Anh: AI hỗ trợ, nhân viên đọc lại và chốt trước khi công khai. */
export function ProductTranslationPanel({ id, source, english, hasEnglish, current, translatedAt, origin, supplierProduct = false }: {
  id: string;
  source: Texts;
  english: Texts;
  hasEnglish: boolean;
  current: boolean;
  translatedAt: string | null;
  origin: "ai" | "staff" | null;
  supplierProduct?: boolean;
}) {
  const router = useRouter();
  const { sourceDirty, registerTranslation } = useProductEditWorkspace();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [values, setValues] = useState<Texts>(english);
  const [savedValues, setSavedValues] = useState<Texts>(english);
  const dirty = JSON.stringify(values) !== JSON.stringify(savedValues);
  useRegisterProductEditDirty("translation", dirty);
  const englishSnapshot = JSON.stringify(english);
  const previousEnglishSnapshot = useRef(englishSnapshot);

  // Lưu hồ sơ cũng có thể kích hoạt dịch AI trên server. Đồng bộ panel sạch,
  // nhưng không ghi đè phần tiếng Anh mà nhân viên đang chỉnh dở.
  useEffect(() => {
    if (previousEnglishSnapshot.current === englishSnapshot) return;
    previousEnglishSnapshot.current = englishSnapshot;
    setValues((currentValues) => JSON.stringify(currentValues) === JSON.stringify(savedValues) ? english : currentValues);
    setSavedValues(english);
  }, [english, englishSnapshot, savedValues]);

  const visibleFields = FIELDS.filter((field) =>
    field.key === "name" || source[field.key].trim() || values[field.key].trim());

  async function translate() {
    if (busy) return;
    if (sourceDirty) {
      setResult({ ok: false, message: "Lưu nội dung gốc trước khi dịch để AI không đọc bản cũ." });
      return;
    }
    const hasDisplayedEnglish = Object.values(values).some((value) => value.trim());
    if ((hasDisplayedEnglish || dirty) && !window.confirm("Dịch lại bằng AI sẽ thay thế bản tiếng Anh hiện tại, kể cả nội dung đã chỉnh tay. Tiếp tục?")) return;
    setBusy(true); setResult(null);
    try {
      const response = await translateProductEnglishAction(id);
      setResult(response);
      if (response.ok) {
        if (response.english) {
          setValues(response.english);
          setSavedValues(response.english);
        }
        router.refresh();
      }
    } catch { setResult({ ok: false, message: "Không kết nối được máy chủ." }); }
    finally { setBusy(false); }
  }

  /** Nút "Lưu thay đổi" chung gọi hàm này sau khi hồ sơ đã lưu xong. */
  async function save(): Promise<boolean> {
    if (busy) return false;
    if (!dirty) return true;
    setBusy(true); setResult(null);
    try {
      const response = await saveProductEnglishAction(translationFormData(id, values));
      setResult(response);
      if (response.ok) {
        setSavedValues(values);
        router.refresh();
      }
      return response.ok;
    } catch { setResult({ ok: false, message: "Không kết nối được máy chủ." }); return false; }
    finally { setBusy(false); }
  }

  useEffect(() => {
    registerTranslation({ save, reset: () => { setValues(savedValues); setResult(null); } });
    return () => registerTranslation(null);
  });

  const status = !hasEnglish
    ? supplierProduct
      ? "Chưa có bản dịch tiếng Anh. Bản dịch không chặn việc duyệt và đăng."
      : "Chưa có bản dịch tiếng Anh. Sản phẩm chưa thể bật sẵn sàng gửi người mua."
    : current
      ? `Đã có bản dịch ${origin === "ai" ? "do AI soạn" : "do nhân viên chốt"}${translatedAt ? `, cập nhật ${new Date(translatedAt).toLocaleString("vi-VN")}` : ""}.`
      : supplierProduct
        ? "Nội dung gốc đã thay đổi. Có thể dịch lại; bản dịch không chặn việc duyệt và đăng."
        : "Nội dung gốc đã thay đổi sau lần dịch gần nhất; bản dịch có thể đã cũ, nên dịch lại trước khi công khai.";

  return <section id="product-translation" className="card scroll-mt-36 p-5" aria-label="Bản dịch tiếng Anh của sản phẩm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-base font-bold text-ink-900">Bản dịch tiếng Anh</h2>
      <button type="button" disabled={busy || sourceDirty} onClick={() => void translate()} className={`btn ${current ? "btn-soft" : "btn-primary"}`}>
        {busy ? "Đang xử lý..." : hasEnglish ? "Dịch lại bằng AI" : "Dịch bằng AI"}
      </button>
    </div>
    {result
      ? <p role="status" className={`mt-2 text-sm ${result.ok ? "text-emerald-700" : "text-rose-700"}`}>{result.message}</p>
      : <p role="status" className={`mt-2 text-sm ${current ? "text-ink-500" : "font-semibold text-amber-800"}`}>{status}</p>}
    {sourceDirty && <p className="mt-2 text-xs font-semibold text-amber-800">Lưu nội dung gốc trước khi dịch.</p>}

    <fieldset disabled={busy} className="mt-4 min-w-0 divide-y divide-ink-100 border-0 border-t border-ink-100 p-0">
      {visibleFields.map((field) => (
        <div key={field.key} className="py-4">
          <p className="mb-2 text-[13px] font-semibold text-ink-900">{field.label}</p>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="min-w-0 text-sm leading-6 text-ink-600" aria-label={`Nội dung gốc ${field.label}`}>
              {field.key === "description_detail"
                ? <ProductDescriptionPreview value={source[field.key]} />
                : <p className="whitespace-pre-wrap break-words lg:py-2">{source[field.key] || "—"}</p>}
            </div>
            <div className="min-w-0 text-sm">
              {field.key === "description_detail"
                ? <ProductDescriptionEditor
                    name="description_detail_en"
                    value={values.description_detail}
                    onChange={(html) => setValues((prev) => ({ ...prev, description_detail: html }))}
                    disabled={busy}
                    minHeight="md"
                    ariaLabel="Bản tiếng Anh Mô tả chi tiết"
                  />
                : <textarea
                    name={`${field.key}_en`}
                    rows={field.rows}
                    maxLength={field.limit}
                    value={values[field.key]}
                    onChange={(e) => setValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    className="input resize-y"
                    aria-label={`Bản tiếng Anh ${field.label}`}
                  />}
            </div>
          </div>
        </div>
      ))}
    </fieldset>
  </section>;
}

/** Gửi đủ mọi trường, kể cả trường đang ẩn vì trống, như form trước đây. */
function translationFormData(id: string, values: Texts): FormData {
  const form = new FormData();
  form.set("product_id", id);
  for (const field of FIELDS) form.set(`${field.key}_en`, values[field.key]);
  return form;
}
