"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import type { ProductsMessages } from "@/lib/i18n/portal/products";

/** Tải file mẫu Excel theo danh mục, cho nhà cung cấp có nhiều sản phẩm muốn nhờ Vexim nhập hộ. */
export function ExcelTemplate({ categories, copy }: {
  categories: Array<{ slug: string; label: string }>;
  copy: ProductsMessages["list"]["excel"];
}) {
  const [slug, setSlug] = useState(categories.length === 1 ? categories[0].slug : "");
  if (!categories.length) return null;
  return <section aria-label={copy.title} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-xl border border-ink-200 bg-white px-3.5 py-3 sm:px-4">
    <div className="min-w-0 flex-1 basis-64">
      <h2 className="text-[13.5px] font-bold text-ink-900">{copy.title}</h2>
      <p className="text-[12px] leading-5 text-ink-600">{copy.body}</p>
    </div>
    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
      <select className="input w-full py-1.5 sm:w-60" aria-label={copy.category} value={slug} onChange={(event) => setSlug(event.target.value)}>
        <option value="">{copy.category}</option>
        {categories.map((c) => <option key={c.slug} value={c.slug}>{c.label}</option>)}
      </select>
      {slug
        ? <a className="btn btn-soft" href={`/api/supplier-portal/products/template?category=${encodeURIComponent(slug)}`}><Download className="size-4" aria-hidden="true" /> {copy.download}</a>
        : <button type="button" className="btn btn-soft" disabled><Download className="size-4" aria-hidden="true" /> {copy.download}</button>}
    </div>
  </section>;
}
