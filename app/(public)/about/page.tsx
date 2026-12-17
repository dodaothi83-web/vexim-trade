import { AboutContent, aboutMetadata } from "./about-content";

/**
 * Bản tiếng Anh tĩnh ở đúng URL /about. Lượt xem GET được middleware viết lại sang bản dựng sẵn
 * /about/render/en|vi (lib/public/lang-page-route.ts) để ?lang=vi nhận bản tiếng Việt; route này
 * giữ lại cho request không đi qua bước viết lại.
 */
export const metadata = aboutMetadata("en");

export default function AboutPage() {
  return <AboutContent lang="en" />;
}
