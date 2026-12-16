"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";

import { createStaffRfqAction, type StaffRfqFormState } from "./actions";
import { SHIPPING_METHODS, SHIPPING_METHOD_LABELS } from "@/lib/rfq/shipping";
import { STAFF_INTAKE_CHANNELS, STAFF_INTAKE_LABELS, STAFF_RFQ_INCOTERMS, STAFF_RFQ_UNITS } from "@/lib/rfq/staff-intake";
import { CountryInput } from "@/components/country-input";

const FREQUENCIES = ["One-time", "Monthly", "Quarterly", "Spot", "Contract"];

function Field({ label, required, hint, children, className }: { label: string; required?: boolean; hint?: string; children: React.ReactNode; className?: string }) {
  return <label className={`block ${className ?? ""}`}>
    <span className="label">{label}{required && <span className="text-rose-600"> *</span>}</span>
    {children}
    {hint && <span className="mt-1 block text-[11.5px] leading-snug text-ink-500">{hint}</span>}
  </label>;
}

/** Form giữ nguyên dữ liệu đã nhập khi server trả lỗi (useActionState không tải lại trang). */
export function StaffRfqForm({ categories }: { categories: Array<{ slug: string; name: string }> }) {
  const [state, action, pending] = useActionState<StaffRfqFormState, FormData>(createStaffRfqAction, { error: null });
  return <form action={action} className="space-y-4">
    {state.error && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{state.error}</p>}

    <section className="card space-y-4 p-5">
      <h2 className="text-[15px] font-bold text-ink-900">Người mua</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Công ty" required><input name="company" required maxLength={200} className="input mt-1 w-full" /></Field>
        <Field label="Người liên hệ"><input name="contact_name" maxLength={120} className="input mt-1 w-full" /></Field>
        <Field label="Email" required hint="Người mua đăng nhập bằng email này để xem báo giá. Đã có trong CRM thì giữ nguyên hồ sơ cũ.">
          <input name="email" type="email" required maxLength={200} className="input mt-1 w-full" />
        </Field>
        <Field label="Điện thoại / WhatsApp"><input name="phone" maxLength={40} className="input mt-1 w-full" /></Field>
        <Field label="Quốc gia người mua" hint="Nước của công ty người mua. Hiện cờ trên thẻ khi người mua chọn công khai.">
          <CountryInput name="country" className="input mt-1 w-full" placeholder="Gõ tên nước bằng tiếng Anh" invalidMessage="Chọn một nước trong danh sách." />
        </Field>
        <Field label="Website người mua"><input name="website" maxLength={200} className="input mt-1 w-full" placeholder="company.com" /></Field>
      </div>
    </section>

    <section className="card space-y-4 p-5">
      <h2 className="text-[15px] font-bold text-ink-900">Yêu cầu</h2>
      <Field label="Sản phẩm và yêu cầu" required hint="Viết như người mua mô tả, bằng tiếng Anh nếu được. Nhà cung cấp đọc phần này.">
        <textarea name="product_text" required rows={4} maxLength={4000} className="input mt-1 w-full resize-y" placeholder="Cashew kernels W320, vacuum packed 2 x 10 kg cartons" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Ngành hàng">
          <select name="category_slug" defaultValue="" className="input mt-1 w-full">
            <option value="">Chưa chọn</option>
            {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Grade / quy cách"><input name="grade" maxLength={200} className="input mt-1 w-full" /></Field>
        <Field label="Đóng gói"><input name="packaging" maxLength={200} className="input mt-1 w-full" /></Field>
        <Field label="Chứng nhận cần có"><input name="certifications" maxLength={300} className="input mt-1 w-full" placeholder="HACCP, Organic" /></Field>
        <Field label="Số lượng" required>
          <span className="mt-1 flex gap-2">
            <input name="quantity" type="number" min="0" step="any" required className="input w-full" />
            <select name="unit" defaultValue="MT" aria-label="Đơn vị" className="input w-24">{STAFF_RFQ_UNITS.map((u) => <option key={u}>{u}</option>)}</select>
          </span>
        </Field>
        <Field label="Tần suất">
          <select name="frequency" defaultValue="" className="input mt-1 w-full">
            <option value="">Chưa rõ</option>
            {FREQUENCIES.map((f) => <option key={f}>{f}</option>)}
          </select>
        </Field>
        <Field label="Nước nhận hàng" required>
          <CountryInput name="destination_country" required className="input mt-1 w-full" placeholder="Gõ tên nước bằng tiếng Anh" invalidMessage="Chọn một nước trong danh sách." />
        </Field>
        <Field label="Cảng đến"><input name="destination_port" maxLength={120} className="input mt-1 w-full" /></Field>
        <Field label="Incoterm">
          <select name="incoterm" defaultValue="" className="input mt-1 w-full">
            <option value="">Chưa rõ</option>
            {STAFF_RFQ_INCOTERMS.map((i) => <option key={i}>{i}</option>)}
          </select>
        </Field>
        <Field label="Tháng giao hàng"><input name="shipment_month" type="month" className="input mt-1 w-full" /></Field>
        <Field label="Vận chuyển">
          <select name="shipping_method" defaultValue="" className="input mt-1 w-full">
            <option value="">Chưa rõ</option>
            {SHIPPING_METHODS.map((m) => <option key={m} value={m}>{SHIPPING_METHOD_LABELS.vi[m]}</option>)}
          </select>
        </Field>
        <Field label="Giá mục tiêu" hint="Chỉ Vexim thấy, không chia sẻ cho nhà cung cấp.">
          <span className="mt-1 flex gap-2">
            <input name="target_price" type="number" min="0" step="any" className="input w-full" />
            <select name="target_price_currency" defaultValue="USD" aria-label="Tiền tệ" className="input w-20"><option>USD</option><option>EUR</option></select>
            <select name="target_price_unit" defaultValue="kg" aria-label="Đơn vị giá" className="input w-20"><option value="kg">/kg</option><option value="MT">/MT</option></select>
          </span>
        </Field>
      </div>
      <Field label="Ghi chú cho Vexim" hint="Chỉ nhân viên Vexim đọc.">
        <textarea name="notes" rows={2} maxLength={4000} className="input mt-1 w-full resize-y" />
      </Field>
    </section>

    <section className="card space-y-4 p-5">
      <div>
        <h2 className="text-[15px] font-bold text-ink-900">Nguồn nội bộ</h2>
        <p className="mt-1 text-[12.5px] text-ink-500">Chỉ hiện trong CRM. Nhà cung cấp, người mua và trang công khai không thấy phần này.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Vexim nhận yêu cầu qua" required>
          <select name="channel" required defaultValue="" className="input mt-1 w-full">
            <option value="" disabled>Chọn kênh</option>
            {STAFF_INTAKE_CHANNELS.map((c) => <option key={c} value={c}>{STAFF_INTAKE_LABELS[c]}</option>)}
          </select>
        </Field>
        <Field label="Ghi chú nguồn"><input name="intake_note" maxLength={1000} className="input mt-1 w-full" placeholder="Gulfood 2027, gian B12" /></Field>
      </div>
      <label className="flex items-start gap-2 text-[13px] text-ink-800">
        <input type="checkbox" name="board_opt_in" defaultChecked className="mt-0.5" />
        <span>Đăng lên bảng yêu cầu mua hàng. Nhà cung cấp chỉ giữ suất báo giá qua bảng, không đăng thì chưa ai báo giá được. Bài nháp vẫn qua bước duyệt đăng trong trang RFQ.</span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Cách hiện trên bảng" hint="Công khai: nhà cung cấp đã đăng nhập thấy tên công ty và website, sau khi đánh dấu đã kiểm tra công ty. Chỉ chọn khi người mua đồng ý.">
          <select name="board_display" defaultValue="anonymous" className="input mt-1 w-full">
            <option value="anonymous">Ẩn danh</option>
            <option value="named">Công khai</option>
          </select>
        </Field>
        <Field label="Khối lượng tham khảo" hint="Hiện cho nhà cung cấp, ví dụ 200 đến 500 MT/năm.">
          <input name="buyer_volume_note" maxLength={80} className="input mt-1 w-full" />
        </Field>
      </div>
      <label className="flex items-start gap-2 text-[13px] text-ink-800">
        <input type="checkbox" name="send_ack" className="mt-0.5" />
        <span>Gửi email xác nhận cho người mua, kèm link xem yêu cầu trong tài khoản.</span>
      </label>
    </section>

    <div className="flex flex-wrap items-center justify-end gap-2">
      <Link href="/crm/sourcing" className="btn btn-ghost">Huỷ</Link>
      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending && <Loader2 className="h-4 w-4 animate-spin" />} Tạo RFQ
      </button>
    </div>
  </form>;
}
