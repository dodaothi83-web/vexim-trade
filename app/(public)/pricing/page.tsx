import { PricingContent, pricingMetadata } from "./pricing-content";

/**
 * Bản tiếng Anh ở đúng URL /pricing. Lượt xem GET được middleware viết lại sang bản dựng sẵn
 * /pricing/render/en|vi (lib/public/lang-page-route.ts); route này giữ cho request không qua bước đó.
 */
export const metadata = pricingMetadata("en");

export default function PricingPage() {
  return <PricingContent lang="en" />;
}
