import { ForSuppliersContent, forSuppliersMetadata } from "./for-suppliers-content";

/**
 * Bản tiếng Anh tĩnh ở đúng URL /for-suppliers. Lượt xem GET được middleware viết lại sang bản dựng sẵn
 * /for-suppliers/render/en|vi (lib/public/lang-page-route.ts) để ?lang=vi nhận bản tiếng Việt; route này
 * giữ lại cho request không đi qua bước viết lại.
 */
export const metadata = forSuppliersMetadata("en");

export default function ForSuppliersPage() {
  return <ForSuppliersContent lang="en" />;
}
