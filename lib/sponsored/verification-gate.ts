/**
 * Điều kiện mua gói đẩy sản phẩm (chủ dự án chốt 08/12/2026).
 *
 * Nhà cung cấp: chỉ cần xác thực doanh nghiệp (L1). Xác thực nhà máy hay lịch sử xuất
 * khẩu KHÔNG còn là điều kiện: theo nguyên tắc "Equal visibility. Transparent
 * verification", xác thực không phải vé mua chỗ hiển thị. Thẻ trong vùng đẩy vẫn hiện
 * đúng các mục đã/chưa xác thực để người mua tự đánh giá. L1 vẫn bắt buộc vì quảng cáo
 * cho doanh nghiệp chưa kiểm tra pháp lý là rủi ro lớn nhất; L2 + L3 mà thiếu L1 vẫn
 * không đủ.
 *
 * Sản phẩm: ngoài các cổng công khai của danh mục, thẻ phải có giá công khai và MOQ cụ
 * thể (sponsoredOfferReady), để người mua bấm vào vùng đẩy không gặp thẻ trống.
 *
 * Chứng nhận hết hạn không làm mất quyền mua. Trả tiền không mua được quyền vượt các
 * cổng này. Hàm thuần, không đọc dữ liệu.
 */
export type SponsoredVerificationGate = "ok" | "needs_l1";

export function sponsoredVerificationGate(approvedSteps: readonly number[]): SponsoredVerificationGate {
  return approvedSteps.includes(1) ? "ok" : "needs_l1";
}

export function sponsoredVerificationEligible(approvedSteps: readonly number[]): boolean {
  return sponsoredVerificationGate(approvedSteps) === "ok";
}

/**
 * Thẻ công khai đủ thông tin thương mại để đẩy: có giá người mua thấy được (đã qua cổng
 * chia sẻ giá) và MOQ cụ thể, không phải "On request". Đọc từ chính thẻ danh mục công
 * khai nên trùng với thứ người mua nhìn thấy.
 */
export function sponsoredOfferReady(card: { price: string | null; moq: string }): boolean {
  const moq = card.moq.trim();
  return card.price != null && moq !== "" && moq !== "On request";
}
