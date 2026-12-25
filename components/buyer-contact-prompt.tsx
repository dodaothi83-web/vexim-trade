import { CountryInput } from "@/components/country-input";
import type { Locale } from "@/lib/i18n/config";
import { RFQ_FIELD_LIMITS as LIMITS } from "@/lib/rfq/input-limits";
import { BUYER_BUSINESS_TYPES, BUYER_FREQUENCIES, isBuyerFrequency } from "@/lib/rfq/buyer-contact";


const COPY = {
  en: {
    title: "Tell suppliers who is asking",
    body: "Suppliers reply faster to a named company. This takes a minute and is optional.",
    direct: "Shared only with the supplier(s) you selected, as you agreed when sending.",
    open: "The suppliers that open your request (up to 8) see these details.",
    managedTitle: "Tell Vexim who is asking", managed: "Vexim uses these details to contact you. Suppliers do not see them.", managedSaved: "Saved.",
    company: "Company", name: "Your name", country: "Company country", phone: "Phone / WhatsApp (optional)", phoneRequired: "Phone / WhatsApp",
    website: "Website (optional)", type: "Business type (optional)", select: "Select...",
    frequency: "Buying frequency (optional)", frequencyNotSure: "Not sure yet", frequencyLabels: { "One-time": "One-time", Monthly: "Monthly", Quarterly: "Quarterly" },
    save: "Save details", saved: "Saved. Suppliers now see who is asking.", error: "Enter your company and your name.",
  },
  vi: {
    title: "Cho nhà cung cấp biết ai đang hỏi",
    body: "Nhà cung cấp trả lời nhanh hơn khi biết tên công ty. Chỉ mất một phút và không bắt buộc.",
    direct: "Chỉ chia sẻ với nhà cung cấp bạn đã chọn, như bạn đã đồng ý khi gửi.",
    open: "Nhà cung cấp mở yêu cầu của bạn (tối đa 8) thấy các thông tin này.",
    managedTitle: "Cho Vexim biết ai đang hỏi", managed: "Vexim dùng thông tin này để liên hệ bạn. Nhà cung cấp không thấy.", managedSaved: "Đã lưu.",
    company: "Công ty", name: "Tên của bạn", country: "Nước của công ty", phone: "Điện thoại / WhatsApp (không bắt buộc)", phoneRequired: "Điện thoại / WhatsApp",
    website: "Website (không bắt buộc)", type: "Loại hình (không bắt buộc)", select: "Chọn...",
    frequency: "Tần suất mua (không bắt buộc)", frequencyNotSure: "Chưa rõ", frequencyLabels: { "One-time": "Một lần", Monthly: "Hằng tháng", Quarterly: "Hằng quý" },
    save: "Lưu thông tin", saved: "Đã lưu. Nhà cung cấp đã thấy ai đang hỏi.", error: "Nhập tên công ty và tên của bạn.",
  },
} as const;

export type BuyerContactDraft = { company: string; contact_name: string; country: string; phone: string; website: string; business_type: string; frequency: string };

/**
 * Sau khi gửi thư hỏi hàng (chỉ cần email), người mua bổ sung công ty và tên ở đây, không chặn
 * việc gửi. Form thường, không cần JavaScript; action ghi vào bản liên hệ của chính RFQ này.
 */
export function BuyerContactPrompt({ rfqId, direct, managed = false, initial, status, locale, action }: {
  rfqId: string; direct: boolean; managed?: boolean; initial: BuyerContactDraft; status?: "saved" | "error" | null;
  locale: Locale; action: (fd: FormData) => Promise<void>;
}) {
  const t = COPY[locale === "vi" ? "vi" : "en"];
  const field = "mb-1 block text-[12.5px] font-semibold text-ink-700";
  return (
    <form id="contact" action={action} className="scroll-mt-20 rounded-xl border border-brand-200 bg-brand-50/50 p-5">
      <input type="hidden" name="rfq_id" value={rfqId} />
      <h2 className="text-[15px] font-bold text-ink-900">{managed ? t.managedTitle : t.title}</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-700">{managed ? t.managed : `${t.body} ${direct ? t.direct : t.open}`}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block"><span className={field}>{t.company} <span className="text-red-500">*</span></span>
          <input name="company" required minLength={2} maxLength={LIMITS.company} autoComplete="organization" defaultValue={initial.company} className="input" /></label>
        <label className="block"><span className={field}>{t.name} <span className="text-red-500">*</span></span>
          <input name="contact_name" required maxLength={LIMITS.contact_name} autoComplete="name" defaultValue={initial.contact_name} className="input" /></label>
        <label className="block"><span className={field}>{t.country}</span>
          <CountryInput name="country" defaultValue={initial.country} maxLength={LIMITS.country} /></label>
        <label className="block"><span className={field}>{managed ? <>{t.phoneRequired} <span className="text-red-500">*</span></> : t.phone}</span>
          <input name="phone" type="tel" required={managed} maxLength={LIMITS.phone} autoComplete="tel" defaultValue={initial.phone} className="input" /></label>
        <label className="block"><span className={field}>{t.website}</span>
          <input name="website" maxLength={LIMITS.website} defaultValue={initial.website} className="input" placeholder="company.com" /></label>
        <label className="block"><span className={field}>{t.type}</span>
          <select name="business_type" defaultValue={initial.business_type} className="input">
            <option value="">{t.select}</option>
            {BUYER_BUSINESS_TYPES.map((type) => <option key={type}>{type}</option>)}
          </select></label>
        <label className="block"><span className={field}>{t.frequency}</span>
          <select name="frequency" defaultValue={isBuyerFrequency(initial.frequency) ? initial.frequency : ""} className="input">
            <option value="">{t.frequencyNotSure}</option>
            {BUYER_FREQUENCIES.map((value) => <option key={value} value={value}>{t.frequencyLabels[value]}</option>)}
          </select></label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary min-h-10">{t.save}</button>
        {status === "saved" && <span role="status" className="text-[12.5px] font-semibold text-emerald-700">{managed ? t.managedSaved : t.saved}</span>}
        {status === "error" && <span role="alert" className="text-[12.5px] font-semibold text-red-700">{t.error}</span>}
      </div>
    </form>
  );
}
