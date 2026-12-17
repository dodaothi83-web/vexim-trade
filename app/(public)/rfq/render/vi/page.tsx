import { enablePrebuiltRfqRender } from "@/lib/public/rfq-render-mode";
import RfqPage from "../../page";
import { rfqMetadataFor } from "../../rfq-metadata";

/**
 * Bản dựng sẵn (ISR) tiếng Việt của form /rfq: middleware viết lại /rfq?lang=vi (không có tham số
 * nội dung) sang đây, URL trên trình duyệt giữ nguyên. Xem lib/public/rfq-route.ts.
 */
// Cùng chu kỳ với bản tiếng Anh (render/page.tsx); revalidate-rfq.ts làm mới cả hai.
export const revalidate = 3600;

export const metadata = rfqMetadataFor("vi");

export default async function StaticRfqPageVi() {
  enablePrebuiltRfqRender();
  return <RfqPage searchParams={Promise.resolve({ lang: "vi" })} />;
}
