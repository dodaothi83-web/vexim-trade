"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, Loader2 } from "lucide-react";

import { createStaffRfqAction, type StaffRfqFormState } from "./actions";
import { PAYMENT_TERMS, PAYMENT_TERM_LABELS } from "@/lib/rfq/payment-terms";
import { SHIPPING_METHODS, SHIPPING_METHOD_LABELS } from "@/lib/rfq/shipping";
import { STAFF_INTAKE_CHANNELS, STAFF_INTAKE_LABELS, STAFF_RFQ_INCOTERMS, STAFF_RFQ_UNITS, quantityConflict } from "@/lib/rfq/staff-intake";
import { detectCategory } from "@/lib/rfq/category-detect";
import { RequirementCheck } from "@/components/rfq-requirement-check";
import { REQUIREMENT_COPY } from "@/lib/i18n/rfq-examples";
import { coveredRequirements, REQUIREMENT_KEYS } from "@/lib/rfq/requirement-check";
import { BUYER_BUSINESS_TYPES } from "@/lib/rfq/buyer-contact";
import { BUSINESS_VI } from "@/lib/rfq/buyer-labels";
import { CountryInput } from "@/components/country-input";

const FREQUENCIES = ["One-time", "Monthly", "Quarterly", "Spot", "Contract"];

function Field({ label, required, hint, children, className }: { label: string; required?: boolean; hint?: string; children: React.ReactNode; className?: string }) {
  return <label className={`block ${className ?? ""}`}>
    <span className="label">{label}{required && <span className="text-rose-600"> *</span>}</span>
    {children}
    {hint && <span className="mt-1 block text-[11.5px] leading-snug text-ink-500">{hint}</span>}
  </label>;
}

const GUIDE_KEY = "vexim:crm-rfq-guide-closed";

/** Cách nhập đúng, mở sẵn; nhân viên đã gập lại thì lần sau vẫn gập. */
function EntryGuide() {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    try { if (ref.current && localStorage.getItem(GUIDE_KEY) === "1") ref.current.open = false; } catch { /* trình duyệt chặn lưu trữ: để mở */ }
  }, []);
  return <details ref={ref} open data-testid="staff-rfq-guide" className="group rounded-lg border border-brand-200 bg-brand-50/50"
    onToggle={(e) => { try { localStorage.setItem(GUIDE_KEY, e.currentTarget.open ? "0" : "1"); } catch { /* bỏ qua */ } }}>
    <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2.5 text-[13px] font-semibold text-brand-800 [&::-webkit-details-marker]:hidden">
      <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden /> Cách nhập đúng
    </summary>
    <div className="grid gap-3 px-3 pb-3 text-[12.5px] leading-5 text-ink-800 sm:grid-cols-2">
      <div><p className="font-bold text-emerald-800">Nên</p><ul className="mt-1 list-disc space-y-1 pl-4">
        <li>Dán nguyên văn lời người mua, kể cả câu ngắn hay sai chính tả.</li>
        <li>Thiếu thông tin thì hỏi lại người mua rồi bổ sung.</li>
        <li>Giữ đúng số lượng và đơn vị của tin gốc.</li>
      </ul></div>
      <div><p className="font-bold text-rose-800">Không nên</p><ul className="mt-1 list-disc space-y-1 pl-4">
        <li>Viết lại cho hay hơn hoặc dịch sang ngôn ngữ khác.</li>
        <li>Tự thêm quy cách, chứng nhận người mua không nói.</li>
        <li>Dùng một đoạn mô tả cho nhiều RFQ.</li>
      </ul></div>
    </div>
  </details>;
}

/**
 * Cùng thứ tự và cùng ô như form RFQ công khai (app/(public)/rfq/rfq-form.tsx): tên sản phẩm, một ô dán
 * nguyên văn, số lượng, quốc gia nhập khẩu, cảng đích, tháng giao hàng, Incoterm, email. Quy cách, đóng gói, chứng nhận, cảng... hệ thống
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
  // Ô chi tiết điền tay cũng tính là đã có thông tin.
  const [filled, setFilled] = useState({ grade: false, packaging: false, certifications: false });
  const found = coveredRequirements(`${text.name}\n${text.details}`);
  const covered = { ...found, spec: found.spec || filled.grade, packing: found.packing || filled.packaging, certs: found.certs || filled.certifications };
  const missing = REQUIREMENT_KEYS.filter((key) => !covered[key]).map((key) => REQUIREMENT_COPY.vi[key].toLowerCase());
  const [amount, setAmount] = useState({ quantity: "", unit: "" });
  const conflict = quantityConflict(`${text.name}\n${text.details}`, Number(amount.quantity), amount.unit);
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
      <EntryGuide />
      <Field label="Tên sản phẩm" required>
        <input name="product_name" required minLength={2} maxLength={150} autoComplete="off" className="input mt-1 w-full" placeholder="Cashew kernels W320"
          value={text.name} onChange={(e) => setText((t) => ({ ...t, name: e.target.value }))} />
      </Field>
      <Field label="Nguyên văn yêu cầu" required hint="Dán đúng lời người mua. Hệ thống tự tách quy cách, đóng gói, chứng nhận, cảng. Người mua không nói thì để trống, không viết thêm.">
        <textarea name="product_text" required minLength={20} rows={6} maxLength={3800} className="input mt-1 w-full resize-y"
          value={text.details} onChange={(e) => setText((t) => ({ ...t, details: e.target.value }))} />
      </Field>
      {text.details.trim() && <RequirementCheck covered={covered} locale="vi" done="Đã đủ thông tin để nhà cung cấp báo giá."
        title={`Người mua chưa nói: ${missing.join(", ")}. Hãy hỏi lại nếu liên hệ được.`} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Số lượng" required>
          <span className="mt-1 flex">
            <input name="quantity" type="number" min="0" step="any" required className="input min-w-0 flex-1 rounded-r-none"
              value={amount.quantity} onChange={(e) => setAmount((a) => ({ ...a, quantity: e.target.value }))} />
            <select name="unit" required value={amount.unit} onChange={(e) => setAmount((a) => ({ ...a, unit: e.target.value }))} aria-label="Đơn vị" className="input w-28 shrink-0 rounded-l-none border-l-0">
              <option value="" disabled>Đơn vị</option>{STAFF_RFQ_UNITS.map((u) => <option key={u}>{u}</option>)}</select>
          </span>
          {conflict && <span role="status" className="mt-1 block rounded-md bg-amber-50 px-2.5 py-1.5 text-[12.5px] text-amber-900">Người mua viết &quot;{conflict}&quot;. Kiểm tra lại đơn vị.</span>}
        </Field>
        <Field label="Quốc gia nhập khẩu" required>
          <CountryInput name="destination_country" required className="input mt-1 w-full" placeholder="Gõ tên quốc gia bằng tiếng Anh" invalidMessage="Chọn một quốc gia trong danh sách." />
        </Field>
        <Field label="Cảng đích" hint="Cần có khi hỏi giá CFR hoặc CIF.">
          <input name="destination_port" maxLength={120} className="input mt-1 w-full" placeholder="Jebel Ali" />
        </Field>
        <Field label="Tháng giao hàng"><input name="shipment_month" type="month" className="input mt-1 w-full" /></Field>
        <Field label="Incoterm">
          <select name="incoterm" defaultValue="" className="input mt-1 w-full">
            <option value="">Chưa rõ</option>
            {STAFF_RFQ_INCOTERMS.map((i) => <option key={i}>{i}</option>)}
          </select>
        </Field>
        <Field label="Điều kiện thanh toán">
          <select name="payment_terms" defaultValue="" className="input mt-1 w-full">
            <option value="">Chưa rõ</option>
            {PAYMENT_TERMS.map((p) => <option key={p} value={p}>{PAYMENT_TERM_LABELS.vi[p]}</option>)}
          </select>
        </Field>
        <Field label="Ngành hàng" hint={picked === null && category ? "Hệ thống tự chọn theo nội dung. Sai thì chọn lại." : undefined}>
          <select name="category_slug" value={category} onChange={(e) => setPicked(e.target.value)} className="input mt-1 w-full">
            <option value="">Chưa chọn</option>
            {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        </Field>
      </div>
      <details className="group rounded-lg border border-ink-200" onChange={(e) => {
        const { name, value } = e.target as unknown as HTMLInputElement;
        if (name === "grade" || name === "packaging" || name === "certifications") setFilled((f) => ({ ...f, [name]: value.trim().length > 0 }));
      }}>
        <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2.5 text-[13px] font-semibold text-brand-700 [&::-webkit-details-marker]:hidden">
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden /> Thêm chi tiết (không bắt buộc)
        </summary>
        <div className="grid gap-4 border-t border-ink-100 p-3 sm:grid-cols-2">
          <Field label="Quy cách"><input name="grade" maxLength={200} className="input mt-1 w-full" /></Field>
          <Field label="Đóng gói"><input name="packaging" maxLength={200} className="input mt-1 w-full" /></Field>
          <Field label="Chứng nhận"><input name="certifications" maxLength={300} className="input mt-1 w-full" /></Field>
          <Field label="Tần suất mua">
            <select name="frequency" defaultValue="" className="input mt-1 w-full">
              <option value="">Chưa rõ</option>
              {FREQUENCIES.map((f) => <option key={f}>{f}</option>)}
            </select>
          </Field>
          <Field label="Phương thức vận chuyển">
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
          <Field label="Khối lượng mua/năm" hint="Nhà cung cấp thấy ô này."><input name="buyer_volume_note" maxLength={80} className="input mt-1 w-full" placeholder="200 đến 500 MT/năm" /></Field>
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
        <Field label="Loại hình doanh nghiệp">
          <select name="business_type" defaultValue="" className="input mt-1 w-full">
            <option value="">Chưa rõ</option>
            {BUYER_BUSINESS_TYPES.map((type) => <option key={type} value={type}>{BUSINESS_VI[type] ?? "Khác"}</option>)}
          </select>
        </Field>
        <Field label="Người liên hệ"><input name="contact_name" maxLength={120} className="input mt-1 w-full" /></Field>
        <Field label="Điện thoại / WhatsApp"><input name="phone" maxLength={40} className="input mt-1 w-full" /></Field>
        <Field label="Quốc gia người mua">
          <CountryInput name="country" className="input mt-1 w-full" placeholder="Gõ tên quốc gia bằng tiếng Anh" invalidMessage="Chọn một quốc gia trong danh sách." />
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
