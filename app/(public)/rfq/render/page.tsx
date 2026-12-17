import { enablePrebuiltRfqRender } from "@/lib/public/rfq-render-mode";
import RfqPage from "../page";
import { rfqMetadataFor } from "../rfq-metadata";

/**
 * Bản dựng sẵn (ISR) của form /rfq khi không có tham số nội dung. Người dùng không bao giờ thấy URL
 * này: middleware.ts viết lại /rfq sang đây (xem lib/public/rfq-route.ts). Dùng CHUNG mã với
 * app/(public)/rfq/page.tsx, chỉ khác là không đọc phiên người mua. Bản tiếng Việt ở render/vi.
 */
// 1 giờ như trang ngành hàng; công bố, sắp xếp hay sửa ngành hàng thì làm mới ngay (revalidate-rfq.ts, revalidateAll).
export const revalidate = 3600;

export const metadata = rfqMetadataFor("en");

export default async function StaticRfqPage() {
  enablePrebuiltRfqRender();
  return <RfqPage searchParams={Promise.resolve({})} />;
}
