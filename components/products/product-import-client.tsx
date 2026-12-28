"use client";

import { useState } from "react";
import Link from "next/link";
import { fill } from "@/lib/i18n/format";
import type { ProductImportMessages } from "@/lib/i18n/portal/product-import";
import { ColumnMapper, type MappingState } from "./product-import-mapper";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";

type PreviewRow = { rowNumber: number; name: string; errors: string[]; warnings: string[] };
type ImportResponse = {
  ok: boolean;
  mode?: string;
  message?: string;
  total?: number;
  validCount?: number;
  errorCount?: number;
  importCount?: number;
  planNotice?: string | null;
  columns?: MappingState["columns"];
  mapping?: MappingState["mapping"];
  sheetName?: string;
  targets?: MappingState["targets"];
  rows?: PreviewRow[];
  created?: Array<{ rowNumber: number; name: string; id: string }>;
  failed?: Array<{ rowNumber: number; name: string; message: string; id?: string }>;
};

/** Nhập sản phẩm từ Excel. Nhân viên chọn nhà cung cấp; trong cổng nhà cung cấp thì không có ô đó. */
export function ProductImportClient({ endpoint, templateEndpoint, productHref, copy, maxRows, suppliers, categories, initialSupplierId = "" }: {
  endpoint: string;
  templateEndpoint: string;
  /** Đường dẫn mở một sản phẩm vừa tạo, có chỗ giữ {id}. */
  productHref: string;
  copy: ProductImportMessages;
  maxRows: number;
  initialSupplierId?: string;
  suppliers?: Array<{ id: string; name: string; province: string | null }>;
  categories: Array<{ slug: string; name: string }>;
}) {
  const [supplierId, setSupplierId] = useState(initialSupplierId);
  const [category, setCategory] = useState(categories.length === 1 ? categories[0].slug : "");
  const [busy, setBusy] = useState<"preview" | "commit" | null>(null);
  const [result, setResult] = useState<ImportResponse | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // Chỉ có khi file không theo mẫu Vexim: nhân viên xác nhận cột nào ứng với ô nào.
  const [mapper, setMapper] = useState<MappingState | null>(null);

  const ready = category && (!suppliers || supplierId);
  const hrefOf = (id: string) => fill(productHref, { id });

  // Kết quả kiểm tra chỉ đúng với nhà cung cấp, danh mục và file lúc bấm kiểm tra.
  function resetResult() { setResult(null); setNotice(null); setDone(null); setMapper(null); }

  async function submit(mode: "preview" | "commit", mapping: MappingState["mapping"] | null) {
    if (!ready) { setNotice(suppliers ? copy.upload.needSupplier : copy.upload.needCategory); return; }
    if (!file) { setNotice(copy.upload.needFile); return; }
    setBusy(mode);
    setNotice(null);
    setDone(null);
    if (mode === "preview") { setResult(null); if (!mapping) setMapper(null); }
    try {
      const form = new FormData();
      if (suppliers) form.set("supplier_id", supplierId);
      form.set("category", category);
      form.set("mode", mode);
      form.set("file", file);
      if (mapping) form.set("mapping", JSON.stringify(mapping));
      const res = await fetch(endpoint, { method: "POST", body: form });
      const data = (await res.json()) as ImportResponse;
      if (!data.ok) { setNotice(data.message ?? copy.upload.failed); return; }
      if (data.mode === "map") {
        setMapper({ columns: data.columns ?? [], mapping: data.mapping ?? {}, targets: data.targets ?? [], sheetName: data.sheetName ?? "" });
        return;
      }
      setResult(data);
      if (mode === "commit") setDone(data.message ?? copy.result.done);
    } catch {
      if (mode === "commit") {
        setResult(null);
        setNotice(copy.upload.lost);
      } else setNotice(copy.upload.network);
    } finally {
      setBusy(null);
    }
  }

  const committed = result?.mode === "commit";
  // Sau khi nhập, dòng đã tạo và dòng nhập lỗi có danh sách riêng; bảng chỉ còn dòng cần sửa trong file.
  const tableRows = (result?.rows ?? []).filter((r) => !committed || r.errors.length > 0);

  return (
    <div className="space-y-5">
      <section className="card p-5">
        <h2 className="text-sm font-bold text-ink-900">{copy.setup.title}</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {suppliers && <label className="block">
            <span className="mb-1 block text-xs font-semibold text-ink-600">{copy.setup.supplier}</span>
            <select className="input" value={supplierId} disabled={busy !== null} onChange={(e) => { setSupplierId(e.target.value); resetResult(); }}>
              <option value="">{copy.setup.chooseSupplier}</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}{s.province ? ` (${s.province})` : ""}</option>
              ))}
            </select>
          </label>}
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-ink-600">{copy.setup.category}</span>
            <select className="input" value={category} disabled={busy !== null} onChange={(e) => { setCategory(e.target.value); resetResult(); }}>
              <option value="">{copy.setup.chooseCategory}</option>
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>{c.name}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {category
            ? <a href={`${templateEndpoint}?category=${encodeURIComponent(category)}`} className="btn btn-soft"><Download className="h-4 w-4" aria-hidden="true" /> {copy.setup.template}</a>
            : <button type="button" className="btn btn-soft" disabled><Download className="h-4 w-4" aria-hidden="true" /> {copy.setup.template}</button>}
          <p className="text-xs text-ink-500">{fill(copy.setup.note, { max: maxRows })}</p>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-bold text-ink-900">{copy.upload.title}</h2>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="btn btn-soft cursor-pointer">
            <FileSpreadsheet className="h-4 w-4" /> {copy.upload.choose}
            <input type="file" accept=".xlsx" className="hidden" disabled={busy !== null} onChange={(e) => {
              const picked = e.target.files?.[0];
              // Xoá giá trị ô chọn để chọn lại đúng file vừa sửa vẫn được nhận.
              e.target.value = "";
              if (picked) { setFile(picked); resetResult(); }
            }} />
          </label>
          <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => submit("preview", null)}>
            {busy === "preview" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} {copy.upload.check}
          </button>
          {file && <span className="min-w-0 break-all text-[13px] text-ink-700">{file.name}</span>}
        </div>
        {notice && (
          <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] font-medium text-amber-800 ring-1 ring-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {notice}
          </p>
        )}
        {done && (
          <p role="status" className="mt-3 flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-[13px] font-medium text-emerald-800 ring-1 ring-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {done}
          </p>
        )}
      </section>

      {mapper && !committed && (
        <ColumnMapper
          state={mapper}
          copy={copy.mapper}
          busy={busy !== null}
          onChange={(mapping) => { setMapper({ ...mapper, mapping }); setResult(null); setNotice(null); setDone(null); }}
          onConfirm={() => submit("preview", mapper.mapping)}
        />
      )}

      {result && (
        <section className="card p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink-900">
            <CheckCircle2 className="h-4 w-4 text-brand-700" />
            {committed
              ? fill(copy.result.imported, { created: result.created?.length ?? 0, failed: (result.failed?.length ?? 0) + (result.errorCount ?? 0), total: result.total ?? 0 })
              : fill(copy.result.checked, { valid: result.validCount ?? 0, errors: result.errorCount ?? 0, total: result.total ?? 0 })}
          </h2>

          {!!result.created?.length && (
            <ul className="mt-3 space-y-1.5">
              {result.created.map((c) => (
                <li key={c.id} className="text-[13px] text-ink-700">
                  {fill(copy.result.created, { row: c.rowNumber })}{" "}
                  <Link className="font-semibold text-brand-700 hover:underline" href={hrefOf(c.id)}>{c.name}</Link>
                </li>
              ))}
            </ul>
          )}
          {!!result.failed?.length && (
            <ul className="mt-3 space-y-1.5">
              {result.failed.map((f) => (
                <li key={f.rowNumber} className="text-[13px] font-medium text-red-700">{fill(copy.result.failed, { row: f.rowNumber, name: f.name, message: f.message })}{" "}
                  {f.id && <Link className="underline" href={hrefOf(f.id)}>{copy.result.open}</Link>}</li>
              ))}
            </ul>
          )}

          {tableRows.length > 0 && <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-ink-200 text-xs uppercase tracking-wide text-ink-500">
                  <th className="py-2 pr-3 font-semibold">{copy.result.row}</th>
                  <th className="py-2 pr-3 font-semibold">{copy.result.product}</th>
                  <th className="py-2 font-semibold">{copy.result.check}</th>
                </tr>
              </thead>
              <tbody>
                {tableRows.map((r) => (
                  <tr key={r.rowNumber} className="border-b border-ink-100 align-top">
                    <td className="py-2 pr-3 font-semibold text-ink-700">{r.rowNumber}</td>
                    <td className="py-2 pr-3 text-ink-800">{r.name}</td>
                    <td className="py-2">
                      {r.errors.length ? (
                        <ul className="space-y-0.5 font-medium text-red-700">{r.errors.map((e) => <li key={e}>{e}</li>)}</ul>
                      ) : (
                        <span className="font-medium text-brand-700">{copy.result.valid}</span>
                      )}
                      {!!r.warnings.length && (
                        <ul className="mt-0.5 space-y-0.5 text-amber-700">{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}

          {result.planNotice && (
            <p className="mt-4 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] font-medium text-amber-800 ring-1 ring-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {result.planNotice}
            </p>
          )}
          {(result.importCount ?? 0) > 0 && result.mode !== "commit" && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => submit("commit", mapper?.mapping ?? null)}>
                {busy === "commit" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {fill(copy.result.commit, { count: result.importCount ?? 0 })}
              </button>
              <p className="text-xs text-ink-500">{copy.result.commitNote}</p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
