"use client";

import { Loader2, TableProperties } from "lucide-react";

export type MappingState = {
  columns: Array<{ index: number; header: string; sample: string; currency: string | null }>;
  mapping: Record<string, number>;
  targets: Array<{ key: string; label: string }>;
  sheetName: string;
};

/** Ghép cột của bảng Excel riêng với ô của Vexim. Cột chưa ghép luôn hiện rõ "Không nhập". */
export function ColumnMapper({ state, busy, onChange, onConfirm }: {
  state: MappingState;
  busy: boolean;
  onChange: (mapping: Record<string, number>) => void;
  onConfirm: () => void;
}) {
  const { columns, mapping, targets, sheetName } = state;
  const targetOf = (index: number) => Object.keys(mapping).find((key) => mapping[key] === index) ?? "";
  const skipped = columns.filter((c) => !targetOf(c.index)).length;
  const hasName = mapping.name !== undefined;
  const priceColumn = columns.find((c) => c.index === mapping.ref_price);

  function assign(index: number, key: string) {
    // Mỗi ô của Vexim chỉ nhận một cột: chọn lại thì cột cũ về "Không nhập".
    const next = Object.fromEntries(Object.entries(mapping).filter(([k, i]) => i !== index && k !== key));
    if (key) next[key] = index;
    onChange(next);
  }

  return (
    <section className="card p-5">
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink-900">
        <TableProperties className="h-4 w-4 text-brand-700" /> Ghép cột trong trang “{sheetName}”
      </h2>
      <p className="mt-1 text-[13px] text-ink-600">File không theo mẫu Vexim. Xem lại từng cột sẽ được nhập vào đâu.</p>

      <ul className="mt-3 divide-y divide-ink-100 border-y border-ink-100">
        {columns.map((c) => {
          const target = targetOf(c.index);
          const label = c.header || `Cột ${c.index + 1} (không có tên)`;
          return (
            <li key={c.index} className="grid gap-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:gap-4">
              <div className="min-w-0">
                <p className="break-words text-[13px] font-semibold text-ink-900">{label}</p>
                <p className="truncate text-xs text-ink-500">{c.sample ? `Ví dụ: ${c.sample}` : "Chưa có dữ liệu"}</p>
              </div>
              <select
                className={`input ${target ? "" : "text-ink-500"}`}
                aria-label={`Nhập cột ${label} vào`}
                value={target}
                disabled={busy}
                onChange={(e) => assign(c.index, e.target.value)}
              >
                <option value="">Không nhập</option>
                {targets.map((t) => (
                  <option key={t.key} value={t.key}>{t.label}{mapping[t.key] !== undefined && t.key !== target ? " (đã ghép)" : ""}</option>
                ))}
              </select>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 space-y-1 text-[13px]">
        {!hasName && <p className="font-medium text-red-700">Chọn cột chứa tên sản phẩm để tiếp tục.</p>}
        {skipped > 0 && <p className="text-amber-800">{skipped} cột sẽ không được nhập.</p>}
        {priceColumn && mapping.currency === undefined && (
          <p className="text-ink-600">Không có cột tiền tệ. Giá được hiểu là {priceColumn.currency ?? "USD"}.</p>
        )}
      </div>
      <button type="button" className="btn btn-primary mt-4" disabled={busy || !hasName} onClick={onConfirm}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} Kiểm tra dữ liệu
      </button>
    </section>
  );
}
