"use client";

import { useActionState } from "react";
import { saveRfqInstantAlertSettings, type RfqAlertResult } from "./actions";

const initial: RfqAlertResult = { ok: false, message: "" };

export function RfqInstantAlertForm({ enabled, maxPerDay }: { enabled: boolean; maxPerDay: number }) {
  const [result, action, pending] = useActionState(saveRfqInstantAlertSettings, initial);
  return <section className="rounded-xl border border-ink-200 bg-white p-5">
    <h2 className="font-bold text-ink-900">Thông báo ngay khi duyệt đăng</h2>
    <p className="mt-1 text-sm leading-6 text-ink-600">
      Khi Vexim duyệt đăng một RFQ chung, gửi email ngay cho nhà cung cấp đang có quyền vào bảng và theo dõi đúng ngành hàng đó.
      Nhà cung cấp đã mở RFQ đó hoặc đã tắt ngành hàng trong cổng sẽ không nhận. Bản tổng hợp hằng ngày vẫn gửi như cũ.
    </p>
    <form action={action} className="mt-4 grid gap-4 sm:grid-cols-2">
      <label className="flex items-start gap-3 text-sm font-semibold text-ink-700 sm:col-span-2">
        <input type="checkbox" name="enabled" defaultChecked={enabled} className="mt-1 h-4 w-4" />
        <span>Bật thông báo ngay<span className="mt-0.5 block text-xs font-normal text-ink-500">Tắt thì không có email nào gửi ngay; mọi thứ quay về bản tổng hợp hằng ngày.</span></span>
      </label>
      <label className="text-sm font-semibold text-ink-700">Tối đa mỗi nhà cung cấp mỗi ngày
        <input name="max_per_supplier_per_day" type="number" required min={1} max={10} step={1} defaultValue={maxPerDay} className="input mt-1 w-full" />
        <span className="mt-1 block text-xs font-normal text-ink-500">Từ 1 đến 10. Vượt hạn mức thì để lại cho bản tổng hợp.</span>
      </label>
      <div className="space-y-3 sm:col-span-2">
        {result.message && <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-sm text-emerald-700" : "text-sm text-rose-700"}>{result.message}</p>}
        <button className="btn btn-primary btn-sm" disabled={pending}>{pending ? "Đang lưu…" : "Lưu cấu hình"}</button>
      </div>
    </form>
  </section>;
}
