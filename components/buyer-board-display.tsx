import type { BoardDisplay } from "@/lib/rfq/board-display";
import type { Locale } from "@/lib/i18n/config";

const COPY = {
  en: {
    title: "How your post appears on the buying requests board",
    anonymous: ["Anonymous", "Suppliers see your business type and country only."],
    named: ["Company name", "Signed-in suppliers see your company name, country, website and business type once Vexim checks your company."],
    pending: "Vexim has not checked your company yet, so the post still shows as anonymous.",
    warning: "Suppliers may find your website and contact you directly. Email and phone are never shown.",
    save: "Save",
    saved: "Saved.",
  },
  vi: {
    title: "Cách bài của bạn hiện trên bảng yêu cầu mua hàng",
    anonymous: ["Ẩn danh", "Nhà cung cấp chỉ thấy loại hình và quốc gia của bạn."],
    named: ["Hiện tên công ty", "Nhà cung cấp đã đăng nhập thấy tên công ty, quốc gia, website và loại hình sau khi Vexim kiểm tra công ty."],
    pending: "Vexim chưa kiểm tra công ty của bạn nên bài vẫn hiện ẩn danh.",
    warning: "Nhà cung cấp có thể tìm website và liên hệ trực tiếp với bạn. Email và điện thoại không bao giờ hiện.",
    save: "Lưu",
    saved: "Đã lưu.",
  },
} as const;

/** Người mua đổi cách hiện bài trên bảng (ẩn danh hoặc tên công ty). Không cần JavaScript. */
export function BuyerBoardDisplay({ rfqId, choice, checked, saved, locale, action }: {
  rfqId: string; choice: BoardDisplay; checked: boolean; saved?: boolean; locale: Locale;
  action: (fd: FormData) => Promise<void>;
}) {
  const t = COPY[locale === "vi" ? "vi" : "en"];
  return (
    <form id="board-display" action={action} className="scroll-mt-20 rounded-xl border border-ink-200 bg-ink-50/60 p-4">
      <input type="hidden" name="rfq_id" value={rfqId} />
      <fieldset>
        <legend className="text-[13.5px] font-semibold text-ink-900">{t.title}</legend>
        <div className="mt-2 space-y-2">
          {(["anonymous", "named"] as const).map((value) => (
            <label key={value} className="flex items-start gap-2 text-[13px] leading-relaxed text-ink-700">
              <input type="radio" name="board_display" value={value} defaultChecked={choice === value}
                className="mt-1 h-4 w-4 shrink-0 border-ink-300 text-brand-600 focus:ring-brand-500" />
              <span><strong className="font-semibold text-ink-900">{t[value][0]}.</strong> {t[value][1]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {choice === "named" && <p className="mt-2 text-[12.5px] leading-relaxed text-amber-800">{t.warning}</p>}
      {choice === "named" && !checked && <p className="mt-1 text-[12.5px] leading-relaxed text-ink-600">{t.pending}</p>}
      <div className="mt-3 flex items-center gap-3">
        <button type="submit" className="btn btn-soft min-h-9 text-[13px]">{t.save}</button>
        {saved && <span role="status" className="text-[12.5px] font-semibold text-emerald-700">{t.saved}</span>}
      </div>
    </form>
  );
}
