/**
 * CTA chính cho một bài B2B: mỗi bài có đúng một hành động chính, khớp mục đích tìm kiếm.
 * Chỉ dùng đường dẫn đã xác minh có trang thật trong app/(public). Không dùng ngôn ngữ bán lẻ.
 */
export type SearchIntent = "comparison" | "purchase" | "sourcing" | "trial_order" | "general";

export interface CtaOption {
  id: string;
  label: string;
  href: string;
  /** Trang tương ứng trong app/(public) — kiểm tra bằng test để không tạo đường dẫn không tồn tại. */
  page: string;
  intents: SearchIntent[];
}

export const CTA_OPTIONS: CtaOption[] = [
  { id: "compare", label: "Compare Product Specifications", href: "/compare", page: "compare", intents: ["comparison"] },
  { id: "quote", label: "Request a Quote", href: "/rfq", page: "rfq", intents: ["purchase", "trial_order"] },
  { id: "buying_requests", label: "Post a Buying Request", href: "/buying-requests", page: "buying-requests", intents: ["sourcing"] },
];

/** Cụm từ bán lẻ không dùng trong ngữ cảnh B2B. */
export const RETAIL_PHRASES = [/buy now/i, /add to cart/i, /flash sale/i, /hot deals?/i];

export function recommendCta(intent: SearchIntent): CtaOption | null {
  return CTA_OPTIONS.find((c) => c.intents.includes(intent)) ?? null;
}

export function ctaLabelIsB2B(label: string): boolean {
  return !RETAIL_PHRASES.some((re) => re.test(label));
}
