import type { MaskedBuyer } from "@/lib/rfq/board";
import type { Locale } from "@/lib/i18n/config";

const COPY = {
  en: {
    title: "How your post appears on the buying requests board",
    body: "Your post is anonymous. Your company, name, email and phone are partly hidden with ***, so suppliers know a real buyer is asking but cannot contact you directly. Quotes reach you through Vexim.",
    preview: "Suppliers see",
  },
  vi: {
    title: "Cách bài của bạn hiện trên bảng yêu cầu mua hàng",
    body: "Bài của bạn hiện ẩn danh. Tên công ty, tên người, email và số điện thoại được che phần lớn bằng ***, nhà cung cấp biết đây là người mua thật nhưng không liên hệ trực tiếp được. Báo giá đến bạn qua Vexim.",
    preview: "Nhà cung cấp thấy",
  },
} as const;

/** Người mua xem bài của mình hiện thế nào trên bảng (17/12/2026: chỉ còn chế độ ẩn danh, che bằng ***). */
export function BuyerBoardDisplay({ masked, locale }: { masked: MaskedBuyer | null; locale: Locale }) {
  const t = COPY[locale === "vi" ? "vi" : "en"];
  const parts = masked ? [masked.company, masked.contact, masked.email, masked.phone].filter(Boolean) : [];
  return (
    <section id="board-display" className="scroll-mt-20 rounded-xl border border-ink-200 bg-ink-50/60 p-4">
      <h2 className="text-[13.5px] font-semibold text-ink-900">{t.title}</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-700">{t.body}</p>
      {parts.length > 0 && <p className="mt-2 text-[12.5px] text-ink-600">{t.preview}: <span data-testid="buyer-masked-preview" className="font-semibold text-ink-900">{parts.join(" · ")}</span></p>}
    </section>
  );
}
