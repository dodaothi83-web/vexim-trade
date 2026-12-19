"use client";

import { useActionState } from "react";
import Link from "next/link";
import { saveRfqInstantAlertSettings, type RfqAlertResult } from "./actions";

const initial: RfqAlertResult = { ok: false, message: "" };

export function RfqInstantAlertForm({ enabled }: { enabled: boolean }) {
  const [result, action, pending] = useActionState(saveRfqInstantAlertSettings, initial);
  return <section className="rounded-xl border border-ink-200 bg-white p-5">
    <h2 className="font-bold text-ink-900">Công tắc chung</h2>
    <p className="mt-1 text-sm leading-6 text-ink-600">
      Khi Vexim duyệt đăng một RFQ chung, gửi email ngay cho nhà cung cấp đang có quyền vào bảng, theo dõi đúng ngành hàng và thuộc gói được nhận.
      Nhà cung cấp đã mở RFQ đó hoặc đã tắt ngành hàng trong cổng sẽ không nhận. Bản tổng hợp hằng ngày vẫn gửi như cũ.
    </p>
    <p className="mt-2 text-sm leading-6 text-ink-600">
      Quyền theo gói (gói nào được nhận, tối đa bao nhiêu email mỗi ngày) chỉnh ở{" "}
      <Link href="/crm/plans/catalog" className="font-semibold text-brand-700">Gói thành viên</Link>.
    </p>
    <form action={action} className="mt-4 space-y-4">
      <label className="flex items-start gap-3 text-sm font-semibold text-ink-700">
        <input type="checkbox" name="enabled" defaultChecked={enabled} className="mt-1 h-4 w-4" />
        <span>Bật thông báo ngay<span className="mt-0.5 block text-xs font-normal text-ink-500">Tắt thì không có email nào gửi ngay, kể cả gói được nhận.</span></span>
      </label>
      <div className="space-y-3">
        {result.message && <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-sm text-emerald-700" : "text-sm text-rose-700"}>{result.message}</p>}
        <button className="btn btn-primary btn-sm" disabled={pending}>{pending ? "Đang lưu…" : "Lưu cấu hình"}</button>
      </div>
    </form>
  </section>;
}
