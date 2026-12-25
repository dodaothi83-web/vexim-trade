"use client";

import { startTransition, useActionState, useState } from "react";
import Link from "next/link";
import { ChevronDown, Loader2 } from "lucide-react";

import { createStaffRfqAction, type StaffRfqFormState } from "./actions";
import { SHIPPING_METHODS, SHIPPING_METHOD_LABELS } from "@/lib/rfq/shipping";
import { STAFF_INTAKE_CHANNELS, STAFF_INTAKE_LABELS, STAFF_RFQ_INCOTERMS, STAFF_RFQ_UNITS } from "@/lib/rfq/staff-intake";
import { detectCategory } from "@/lib/rfq/category-detect";
import { CountryInput } from "@/components/country-input";

const FREQUENCIES = ["One-time", "Monthly", "Quarterly", "Spot", "Contract"];

function Field({ label, required, hint, children, className }: { label: string; required?: boolean; hint?: string; children: React.ReactNode; className?: string }) {
  return <label className={`block ${className ?? ""}`}>
    <span className="label">{label}{required && <span className="text-rose-600"> *</span>}</span>
    {children}
    {hint && <span className="mt-1 block text-[11.5px] leading-snug text-ink-500">{hint}</span>}
  </label>;
}

/**
 * Cùng thứ tự và cùng ô như form RFQ công khai (app/(public)/rfq/rfq-form.tsx): tên sản phẩm, một ô dán
 * nguyên văn, số lượng, nước nhận, tháng, Incoterm, email. Quy cách, đóng gói, chứng nhận, cảng... hệ thống
 * tách từ nguyên văn sau khi lưu (lib/rfq/enrich.ts); nhân viên chỉ mở "Thêm chi tiết" khi cần.
 */
export function StaffRfqForm({ categories }: { categories: Array<{ slug: string; name: string }> }) {
  const [state, action, pending] = useActionState<StaffRfqFormState, FormData>(createStaffRfqAction, { error: null });
  const [channel, setChannel] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [text, setText] = useState({ name: "", details: "" });
  // null: theo hệ thống đoán; chuỗi: nhân viên tự chọn.
  const [picked, setPicked] = useState<string | null>(null);
  const category = picked ?? detectCategory(`${text.name}\n${text.details}`, categories) ?? "";
  const fromSite = channel === "b2b_site";
  const needsConfirm = fromSite || !agreed;

  // onSubmit thay vì action của form: React tự xoá trắng form sau action, kể cả khi server báo lỗi.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  }

  return <form onSubmit={submit} className="space-y-4">
    <section className="card space-y-4 p-5">
      <h2 className="text-[15px] font-bold text-ink-900">Nguồn tin</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Lấy yêu cầu từ đâu" required>
          <select name="channel" required value={channel} onChange={(e) => setChannel(e.target.value)} className="input mt-1 w-full">
            <option value="" disabled>Chọn nguồn</option>
            {STAFF_INTAKE_CHANNELS.map((c) => <option key={c} value={c}>{STAFF_INTAKE_LABELS[c]}</option>)}
          </select>
        </Field>
        {fromSite && <Field label="Ngày đăng của tin gốc" required>
          <input name="source_posted_on" type="date" required className="input mt-1 w-full" />
        </Field>}
        {fromSite && <Field label="Link tin gốc" required className="sm:col-span-2" hint="Tin đã nhập rồi thì hệ thống báo mã RFQ cũ.">
          <input name="source_url" type="url" required maxLength={1000} className="input mt-1 w-full" placeholder="https://" />
        </Field>}
        {channel && !fromSite && <Field label="Ghi rõ nguồn" required>
          <input name="intake_note" required minLength={3} maxLength={1000} className="input mt-1 w-full" placeholder="Email ngày 20/12, Gulfood 2027 gian B12" />
        </Field>}
      </div>
    </section>

    <section className="card space-y-4 p-5">
      <h2 className="text-[15px] font-bold text-ink-900">Yêu cầu của người mua</h2>
      <Field label="Tên sản phẩm" required>
        <input name="product_name" required minLength={2} maxLength={150} autoComplete="off" className="input mt-1 w-full" placeholder="Cashew kernels W320"
          value={text.name} onChange={(e) => setText((t) => ({ ...t, name: e.target.value }))} />
      </Field>
      <Field label="Nguyên văn yêu cầu" required hint="Dán đúng lời người mua. Hệ thống tự tách quy cách, đóng gói, chứng nhận, cảng. Người mua không nói thì để trống, không viết thêm.">
        <textarea name="product_text" required minLength={20} rows={6} maxLength={3800} className="input mt-1 w-full resize-y"
          value={text.details} onChange={(e) => setText((t) => ({ ...t, details: e.target.value }))} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Số lượng" required>
          <span className="mt-1 flex">
            <input name="quantity" type="number" min="0" step="any" required className="input min-w-0 flex-1 rounded-r-none" />
            <select name="unit" defaultValue="MT" aria-label="Đơn vị" className="input w-24 shrink-0 rounded-l-none border-l-0">{STAFF_RFQ_UNITS.map((u) => <option key={u}>{u}</option>)}</select>
          </span>
        </Field>
        <Field label="Nước nhận hàng" required>
          <CountryInput name="destination_country" required className="input mt-1 w-full" placeholder="Gõ tên nước bằng tiếng Anh" invalidMessage="Chọn một nước trong danh sách." />
        </Field>
        <Field label="Tháng cần hàng"><input name="shipment_month" type="month" className="input mt-1 w-full" /></Field>
        <Field label="Incoterm">
          <select name="incoterm" defaultValue="" className="input mt-1 w-full">
            <option value="">Chưa rõ</option>
            {STAFF_RFQ_INCOTERMS.map((i) => <option key={i}>{i}</option>)}
          </select>
        </Field>
        <Field label="Ngành hàng" hint={picked === null && category ? "Hệ thống tự chọn theo nội dung. Sai thì chọn lại." : undefined}>
          <select name="category_slug" value={category} onChange={(e) => setPicked(e.target.value)} className="input mt-1 w-full">
            <option value="">Chưa chọn</option>
            {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        </Field>
      </div>
      <details className="group rounded-lg border border-ink-200">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2.5 text-[13px] font-semibold text-brand-700 [&::-webkit-details-marker]:hidden">
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden /> Thêm chi tiết (không bắt buộc)
        </summary>
        <div className="grid gap-4 border-t border-ink-100 p-3 sm:grid-cols-2">
          <Field label="Quy cách / grade"><input name="grade" maxLength={200} className="input mt-1 w-full" /></Field>
          <Field label="Đóng gói"><input name="packaging" maxLength={200} className="input mt-1 w-full" /></Field>
          <Field label="Chứng nhận"><input name="certifications" maxLength={300} className="input mt-1 w-full" /></Field>
          <Field label="Cảng đến"><input name="destination_port" maxLength={120} className="input mt-1 w-full" /></Field>
          <Field label="Tần suất">
            <select name="frequency" defaultValue="" className="input mt-1 w-full">
              <option value="">Chưa rõ</option>
              {FREQUENCIES.map((f) => <option key={f}>{f}</option>)}
            </select>
          </Field>
          <Field label="Vận chuyển">
            <select name="shipping_method" defaultValue="" className="input mt-1 w-full">
              <option value="">Chưa rõ</option>
              {SHIPPING_METHODS.map((m) => <option key={m} value={m}>{SHIPPING_METHOD_LABELS.vi[m]}</option>)}
            </select>
          </Field>
          <Field label="Giá mục tiêu" hint="Chỉ Vexim thấy.">
            <span className="mt-1 flex gap-2">
              <input name="target_price" type="number" min="0" step="any" className="input w-full min-w-0" />
              <select name="target_price_currency" defaultValue="USD" aria-label="Tiền tệ" className="input w-20 shrink-0"><option>USD</option><option>EUR</option></select>
              <select name="target_price_unit" defaultValue="kg" aria-label="Đơn vị giá" className="input w-20 shrink-0"><option value="kg">/kg</option><option value="MT">/MT</option></select>
            </span>
          </Field>
          <Field label="Khối lượng mua mỗi năm" hint="Nhà cung cấp thấy ô này."><input name="buyer_volume_note" maxLength={80} className="input mt-1 w-full" placeholder="200 đến 500 MT/năm" /></Field>
          <Field label="Ghi chú cho Vexim" hint="Chỉ nhân viên Vexim đọc." className="sm:col-span-2">
            <textarea name="notes" rows={2} maxLength={4000} className="input mt-1 w-full resize-y" />
          </Field>
        </div>
      </details>
    </section>

    <section className="card space-y-4 p-5">
      <h2 className="text-[15px] font-bold text-ink-900">Người mua</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Email" required hint="Email của chính người đăng yêu cầu. Họ đăng nhập bằng email này để xác nhận và nhận báo giá.">
          <input name="email" type="email" required maxLength={200} className="input mt-1 w-full" placeholder="name@company.com" />
        </Field>
        <Field label="Công ty"><input name="company" maxLength={200} className="input mt-1 w-full" /></Field>
        <Field label="Người liên hệ"><input name="contact_name" maxLength={120} className="input mt-1 w-full" /></Field>
        <Field label="Điện thoại / WhatsApp"><input name="phone" maxLength={40} className="input mt-1 w-full" /></Field>
        <Field label="Quốc gia người mua">
          <CountryInput name="country" className="input mt-1 w-full" placeholder="Gõ tên nước bằng tiếng Anh" invalidMessage="Chọn một nước trong danh sách." />
        </Field>
        <Field label="Website"><input name="website" maxLength={200} className="input mt-1 w-full" placeholder="company.com" /></Field>
      </div>
      {channel && !fromSite && <label className="flex items-start gap-2 text-[13px] text-ink-800">
        <input type="checkbox" name="contact_agreed" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5" />
        <span>Người mua đã đồng ý cho tối đa 8 nhà cung cấp thấy công ty, tên, email và điện thoại.</span>
      </label>}
      <label className="flex items-start gap-2 text-[13px] text-ink-800">
        <input type="checkbox" name="send_ack" defaultChecked className="mt-0.5" />
        <span>{needsConfirm ? "Gửi email mời người mua xác nhận yêu cầu." : "Gửi email báo người mua đã nhận yêu cầu."}</span>
      </label>
      {channel && <p className={`rounded-md px-3 py-2 text-[12.5px] leading-relaxed ${needsConfirm ? "bg-amber-50 text-amber-900" : "bg-ink-50 text-ink-700"}`}>
        {needsConfirm
          ? "Bài lên bảng như RFQ thường. Nhà cung cấp mở được sau khi người mua xác nhận qua email, hoặc bạn xác thực với người mua trong trang RFQ."
          : "Sau khi Vexim duyệt đăng, nhà cung cấp mở RFQ là thấy liên hệ người mua."}
      </p>}
    </section>

    {state.error && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{state.error}</p>}
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Link href="/crm/sourcing" className="btn btn-ghost">Huỷ</Link>
      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending && <Loader2 className="h-4 w-4 animate-spin" />} Tạo RFQ
      </button>
    </div>
  </form>;
}
