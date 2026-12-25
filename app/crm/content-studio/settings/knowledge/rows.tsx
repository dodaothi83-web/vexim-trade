"use client";

import { useState } from "react";

export type FieldDef = {
  key: string;
  label: string;
  kind?: "text" | "textarea" | "date" | "select" | "checkbox";
  options?: { value: string; label: string }[];
  /** Trường chính hiện luôn; trường khác nằm trong "Thông tin chi tiết". */
  basic?: boolean;
  hint?: string;
  /** Chỉ người đủ thẩm quyền xác nhận mới sửa được; người khác chỉ xem (giá trị vẫn được gửi để không mất dữ liệu). */
  guarded?: boolean;
  placeholder?: string;
};

let counter = 0;
function newId(prefix: string): string {
  counter += 1;
  return `${prefix}-n${Math.random().toString(36).slice(2, 7)}${counter.toString(36)}`;
}

/**
 * Danh sách hàng nhập liệu (thêm, sửa, xóa). Không dùng JSON trên giao diện.
 * Tên trường gửi đi có dạng `prefix__i__field`; máy chủ đọc lại theo đúng quy ước này.
 */
export function RowList(props: {
  prefix: string;
  title: string;
  addLabel: string;
  emptyText: string;
  fields: FieldDef[];
  initial: Record<string, string>[];
  canConfirm: boolean;
}) {
  const [rows, setRows] = useState(() => props.initial.map((r) => ({ uid: r.id || newId(props.prefix), values: r })));
  const blank = () => ({ id: newId(props.prefix), ...Object.fromEntries(props.fields.map((f) => [f.key, f.kind === "select" ? (f.options?.[0]?.value ?? "") : f.kind === "checkbox" ? "" : ""])) });

  return (
    <div className="space-y-3">
      <input type="hidden" name={`${props.prefix}__present`} value="1" />
      {rows.length === 0 && <p className="text-sm text-ink-500">{props.emptyText}</p>}
      {rows.map((row, i) => {
        const basic = props.fields.filter((f) => f.basic);
        const advanced = props.fields.filter((f) => !f.basic);
        return (
          <div key={row.uid} className="rounded-md border border-ink-100 p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-ink-800">{props.title} {i + 1}</p>
              <button type="button" className="text-sm font-semibold text-rose-700 hover:underline" onClick={() => setRows((rs) => rs.filter((r) => r.uid !== row.uid))}>
                Xóa mục này
              </button>
            </div>
            <input type="hidden" name={`${props.prefix}__${i}__id`} value={String(row.values.id ?? "")} />
            <div className="grid gap-3 sm:grid-cols-2">
              {basic.map((f) => <Field key={f.key} def={f} name={`${props.prefix}__${i}__${f.key}`} value={row.values[f.key] ?? ""} canConfirm={props.canConfirm} />)}
            </div>
            {advanced.length > 0 && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-semibold text-brand-700">Thông tin chi tiết</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {advanced.map((f) => <Field key={f.key} def={f} name={`${props.prefix}__${i}__${f.key}`} value={row.values[f.key] ?? ""} canConfirm={props.canConfirm} />)}
                </div>
              </details>
            )}
          </div>
        );
      })}
      <button type="button" className="btn-secondary" onClick={() => setRows((rs) => [...rs, { uid: newId(props.prefix), values: blank() }])}>
        {props.addLabel}
      </button>
    </div>
  );
}

function Field({ def, name, value, canConfirm }: { def: FieldDef; name: string; value: string; canConfirm: boolean }) {
  const id = name.replace(/__/g, "-");
  const label = <label htmlFor={id} className="label">{def.label}</label>;
  const hint = def.hint ? <p className="mb-1 text-xs text-ink-500">{def.hint}</p> : null;
  if (def.guarded && !canConfirm) {
    const shown = def.options?.find((o) => o.value === value)?.label ?? value;
    return (
      <div className="sm:col-span-2">
        <p className="label">{def.label}</p>
        <p className="text-sm text-ink-700">{shown || "Chưa có"}</p>
        <input type="hidden" name={name} value={value} />
        <p className="text-xs text-ink-500">Chỉ người duyệt chuyên môn mới đổi mục này.</p>
      </div>
    );
  }
  if (def.kind === "checkbox") {
    return (
      <label className="flex items-center gap-2 text-sm text-ink-700 sm:col-span-2">
        <input type="checkbox" name={name} defaultChecked={value === "on" || value === "true"} className="h-4 w-4" />
        {def.label}
      </label>
    );
  }
  if (def.kind === "select") {
    return (
      <div>
        {label}{hint}
        <select id={id} name={name} defaultValue={value} className="input">
          {def.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
    );
  }
  if (def.kind === "textarea") {
    return (
      <div className="sm:col-span-2">
        {label}{hint}
        <textarea id={id} name={name} defaultValue={value} rows={3} className="input" placeholder={def.placeholder} />
      </div>
    );
  }
  return (
    <div>
      {label}{hint}
      <input id={id} name={name} type={def.kind === "date" ? "date" : "text"} defaultValue={value} className="input" placeholder={def.placeholder} />
    </div>
  );
}
