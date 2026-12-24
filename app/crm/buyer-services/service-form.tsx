"use client";

import { useActionState } from "react";

import { BUYER_SERVICE_DESCRIPTION_MAX, BUYER_SERVICE_NAME_MAX, BUYER_SERVICE_PRICE_MAX } from "@/lib/buyer-services";
import type { BuyerService } from "@/lib/types";
import { saveBuyerServiceAction, type BuyerServiceResult } from "./actions";

/** Form thêm hoặc sửa một dịch vụ. Dịch vụ mới mặc định ẩn, quản trị tự bật khi đội nhận làm được. */
export function BuyerServiceForm({ service, nextOrder = 0 }: { service?: BuyerService; nextOrder?: number }) {
  const [state, action, pending] = useActionState<BuyerServiceResult, FormData>(saveBuyerServiceAction, null);
  const value = state?.draft ?? service;
  const label = "block text-xs font-semibold text-ink-700";
  const field = "input mt-1 w-full font-normal";
  return (
    <form action={action} className="space-y-3">
      {service && <input type="hidden" name="id" value={service.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        {([["vi", "tiếng Việt"], ["en", "tiếng Anh"]] as const).map(([lang, name]) => <div key={lang} className="space-y-3">
          <label className={label}>Tên {name}
            <input name={`name_${lang}`} defaultValue={value?.[`name_${lang}`]} required maxLength={BUYER_SERVICE_NAME_MAX} className={field} />
          </label>
          <label className={label}>Mô tả {name}
            <textarea name={`description_${lang}`} defaultValue={value?.[`description_${lang}`]} rows={2} maxLength={BUYER_SERVICE_DESCRIPTION_MAX} className={field} />
          </label>
          <label className={label}>Giá {name}
            <input name={`price_${lang}`} defaultValue={value?.[`price_${lang}`]} maxLength={BUYER_SERVICE_PRICE_MAX}
              placeholder={lang === "vi" ? "Để trống: Báo giá riêng" : "Để trống: Quoted separately"} className={field} />
          </label>
        </div>)}
      </div>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <label className={label}>Thứ tự
          <input name="sort_order" type="number" min={0} max={999} defaultValue={value?.sort_order ?? nextOrder} className="input mt-1 !block !w-24 font-normal" />
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm text-ink-800">
          <input type="checkbox" name="is_visible" value="yes" defaultChecked={value?.is_visible ?? false} className="size-4 accent-brand-700" />
          Hiện với người mua
        </label>
        <button type="submit" disabled={pending} className="btn btn-primary">{pending ? "Đang lưu…" : service ? "Lưu" : "Thêm dịch vụ"}</button>
      </div>
      {state && <p role={state.ok ? "status" : "alert"} className={`text-sm ${state.ok ? "text-emerald-700" : "text-rose-700"}`}>{state.message}</p>}
    </form>
  );
}
