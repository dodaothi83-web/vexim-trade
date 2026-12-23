import { PlansContent, plansMetadata } from "./plans-content";

/**
 * Bản tiếng Anh ở đúng URL /for-suppliers/plans. Lượt xem GET được middleware viết lại sang
 * /for-suppliers/plans/render/en|vi (lib/public/lang-page-route.ts); route này giữ cho request không qua bước đó.
 */
export const dynamic = "force-dynamic";
export const metadata = plansMetadata("en");

export default function PlansPage() {
  return <PlansContent lang="en" />;
}
