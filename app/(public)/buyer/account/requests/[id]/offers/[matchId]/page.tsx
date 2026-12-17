import { redirect } from "next/navigation";

/**
 * Trang một báo giá đã bỏ (17/12/2026: không còn luồng báo giá). Liên kết cũ trong email hay lịch sử
 * trình duyệt về trang yêu cầu, nơi người mua thấy nhà cung cấp đã mở và chat với họ.
 */
export default async function BuyerOfferRedirect({ params }: { params: Promise<{ id: string; matchId: string }> }) {
  const { id } = await params;
  redirect(`/buyer/account/requests/${encodeURIComponent(id)}`);
}
