/**
 * Form /rfq: bản dựng sẵn (ISR) cho lượt vào "trần", hằng số dùng chung cho middleware.ts, route
 * app/(public)/rfq/render và các component đọc pathname.
 *
 * Vì sao: /rfq đọc phiên người mua và `searchParams` nên trước đây render động mỗi lượt xem. Lượt
 * vào từ menu, nút "Post a buying request", bảng yêu cầu mua hàng và quảng cáo không có tham số nội
 * dung, nên middleware viết lại (URL trên trình duyệt KHÔNG đổi) sang /rfq/render. Email đã đăng nhập
 * lấy từ phiên phía trình duyệt; gửi RFQ vẫn bắt buộc phiên người mua đã xác minh (server kiểm).
 *
 * Vẫn đi bản động khi có tham số đổi nội dung: ngành hàng, sản phẩm, grade, nhà cung cấp, mẫu, ý định, yêu cầu tương tự.
 * utm_*, gclid không đổi nội dung nên vẫn nhận bản dựng sẵn. ?lang=vi nhận bản dựng sẵn tiếng Việt
 * /rfq/render/vi; giá trị lang khác nhận bản tiếng Anh.
 *
 * Gõ thẳng /rfq/render sẽ được middleware chuyển về /rfq (và /rfq/render/vi về /rfq?lang=vi).
 */
export const RFQ_PUBLIC_PATH = "/rfq";
export const RFQ_RENDER_PATH = `${RFQ_PUBLIC_PATH}/render`;
export const RFQ_RENDER_PATH_VI = `${RFQ_RENDER_PATH}/vi`;

/** Tham số làm đổi nội dung trang (xem app/(public)/rfq/page.tsx). */
export const RFQ_CONTENT_PARAMS = ["category", "product", "product_id", "grade", "suppliers", "sample", "intent", "similar"] as const;

/** Đường dẫn bản dựng sẵn cho một lượt xem /rfq; null khi cần bản động. */
export function rfqRenderTarget(pathname: string, params: URLSearchParams): string | null {
  if (pathname !== RFQ_PUBLIC_PATH && pathname !== `${RFQ_PUBLIC_PATH}/`) return null;
  if (RFQ_CONTENT_PARAMS.some((key) => params.get(key)?.trim())) return null;
  return params.get("lang") === "vi" ? RFQ_RENDER_PATH_VI : RFQ_RENDER_PATH;
}

/** Pathname công khai của route nội bộ /rfq/render (cả bản /vi); null nếu không phải route đó. */
export function publicRfqPathFor(pathname: string): string | null {
  return pathname === RFQ_RENDER_PATH || pathname.startsWith(`${RFQ_RENDER_PATH}/`) ? RFQ_PUBLIC_PATH : null;
}

/** URL công khai (kèm ?lang=vi cho bản tiếng Việt) để chuyển hướng khi ai đó gõ thẳng route nội bộ. */
export function publicRfqUrlFor(pathname: string): string | null {
  if (pathname === RFQ_RENDER_PATH_VI || pathname.startsWith(`${RFQ_RENDER_PATH_VI}/`)) return `${RFQ_PUBLIC_PATH}?lang=vi`;
  return publicRfqPathFor(pathname);
}
