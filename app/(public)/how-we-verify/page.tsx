import { HowWeVerifyContent, howWeVerifyMetadata } from "./how-we-verify-content";

/**
 * Bản tiếng Anh tĩnh ở đúng URL /how-we-verify. Lượt xem GET được middleware viết lại sang bản dựng sẵn
 * /how-we-verify/render/en|vi (lib/public/lang-page-route.ts) để ?lang=vi nhận bản tiếng Việt.
 */
export const metadata = howWeVerifyMetadata("en");

export default function HowWeVerifyPage() {
  return <HowWeVerifyContent lang="en" />;
}
