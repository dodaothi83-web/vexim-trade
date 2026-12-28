"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ColumnMapper, type MappingState } from "./column-mapper";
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

export function ImportClient({ suppliers, categories, initialSupplierId = "" }: {
  initialSupplierId?: string;
  suppliers: Array<{ id: string; name: string; province: string | null }>;
  categories: Array<{ slug: string; name: string }>;
}) {
  const [supplierId, setSupplierId] = useState(initialSupplierId);
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState<"preview" | "commit" | null>(null);
  const [result, setResult] = useState<ImportResponse | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // Chỉ có khi file không theo mẫu Vexim: nhân viên xác nhận cột nào ứng với ô nào.
  const [mapper, setMapper] = useState<MappingState | null>(null);

  const ready = supplierId && category;
  const templateHref = useMemo(
    () => (category ? `/api/crm/products/import/template?category=${encodeURIComponent(category)}` : "#"),
    [category],
  );

  // Kết quả kiểm tra chỉ đúng với nhà cung cấp, danh mục và file lúc bấm kiểm tra.
  function resetResult() { setResult(null); setNotice(null); setDone(null); setMapper(null); }

  async function submit(mode: "preview" | "commit", mapping: MappingState["mapping"] | null) {
    if (!ready) { setNotice("Hãy chọn nhà cung cấp và danh mục trước."); return; }
    if (!file) { setNotice("Hãy chọn file Excel."); return; }
    setBusy(mode);
    setNotice(null);
    setDone(null);
    if (mode === "preview") { setResult(null); if (!mapping) setMapper(null); }
    try {
      const form = new FormData();
      form.set("supplier_id", supplierId);
      form.set("category", category);
      form.set("mode", mode);
      form.set("file", file);
      if (mapping) form.set("mapping", JSON.stringify(mapping));
      const res = await fetch("/api/crm/products/import", { method: "POST", body: form });
      const data = (await res.json()) as ImportResponse;
      if (!data.ok) { setNotice(data.message ?? "Không xử lý được file."); return; }
      if (data.mode === "map") {
        setMapper({ columns: data.columns ?? [], mapping: data.mapping ?? {}, targets: data.targets ?? [], sheetName: data.sheetName ?? "" });
        return;
      }
      setResult(data);
      if (mode === "commit") setDone(data.message ?? "Đã nhập xong.");
    } catch {
      if (mode === "commit") {
        setResult(null);
        setNotice("Chưa nhận được kết quả nhập. Bấm Kiểm tra file để xem dòng nào chưa được nhập, rồi nhập tiếp.");
      } else setNotice("Không gửi được file. Nếu vừa sửa file, hãy chọn lại file. Nếu không, kiểm tra kết nối rồi thử lại.");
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
        <h2 className="text-sm font-bold text-ink-900">1. Chọn nhà cung cấp và danh mục</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-ink-600">Nhà cung cấp</span>
            <select className="input" value={supplierId} disabled={busy !== null} onChange={(e) => { setSupplierId(e.target.value); resetResult(); }}>
              <option value="">Chọn nhà cung cấp</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}{s.province ? ` (${s.province})` : ""}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-ink-600">Danh mục sản phẩm</span>
            <select className="input" value={category} disabled={busy !== null} onChange={(e) => { setCategory(e.target.value); resetResult(); }}>
              <option value="">Chọn danh mục</option>
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>{c.name}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <a
            href={templateHref}
            aria-disabled={!category}
            className={`btn ${category ? "btn-soft" : "btn-ghost pointer-events-none opacity-50"}`}
          >
            <Download className="h-4 w-4" /> Tải file mẫu của danh mục
          </a>
          <p className="text-xs text-ink-500">Nhà cung cấp có bảng Excel riêng thì tải thẳng bảng đó ở bước 2. Tối đa 200 sản phẩm mỗi file.</p>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-bold text-ink-900">2. Chọn file và kiểm tra</h2>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="btn btn-soft cursor-pointer">
            <FileSpreadsheet className="h-4 w-4" /> Chọn file .xlsx
            <input type="file" accept=".xlsx" className="hidden" disabled={busy !== null} onChange={(e) => {
              const picked = e.target.files?.[0];
              // Xoá giá trị ô chọn để chọn lại đúng file vừa sửa vẫn được nhận.
              e.target.value = "";
              if (picked) { setFile(picked); resetResult(); }
            }} />
          </label>
          <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => submit("preview", null)}>
            {busy === "preview" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Kiểm tra file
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
              ? `Kết quả nhập: ${result.created?.length ?? 0} đã tạo, ${(result.failed?.length ?? 0) + (result.errorCount ?? 0)} chưa xong, tổng ${result.total ?? 0} dòng`
              : `Kết quả kiểm tra: ${result.validCount ?? 0} dòng hợp lệ, ${result.errorCount ?? 0} dòng lỗi, tổng ${result.total ?? 0} dòng`}
          </h2>

          {!!result.created?.length && (
            <ul className="mt-3 space-y-1.5">
              {result.created.map((c) => (
                <li key={c.id} className="text-[13px] text-ink-700">
                  Đã tạo nháp dòng {c.rowNumber}:{" "}
                  <Link className="font-semibold text-brand-700 hover:underline" href={`/crm/products/${c.id}/edit`}>{c.name}</Link>
                </li>
              ))}
            </ul>
          )}
          {!!result.failed?.length && (
            <ul className="mt-3 space-y-1.5">
              {result.failed.map((f) => (
                <li key={f.rowNumber} className="text-[13px] font-medium text-red-700">Dòng {f.rowNumber} ({f.name}): {f.message}{" "}
                  {f.id && <Link className="underline" href={`/crm/products/${f.id}/edit`}>Mở sản phẩm</Link>}</li>
              ))}
            </ul>
          )}

          {tableRows.length > 0 && <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-ink-200 text-xs uppercase tracking-wide text-ink-500">
                  <th className="py-2 pr-3 font-semibold">Dòng</th>
                  <th className="py-2 pr-3 font-semibold">Sản phẩm</th>
                  <th className="py-2 font-semibold">Kiểm tra</th>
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
                        <span className="font-medium text-brand-700">Hợp lệ</span>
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
                Nhập {result.importCount} sản phẩm nháp
              </button>
              <p className="text-xs text-ink-500">Dòng lỗi sẽ bị bỏ qua. Người mua chưa thấy sản phẩm cho tới khi có ảnh và được duyệt.</p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
