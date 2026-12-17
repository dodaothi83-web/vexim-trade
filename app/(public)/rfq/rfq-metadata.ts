import { rfqFormCopy, type RfqLang } from "@/lib/i18n/rfq-form";
import { pageTitle } from "@/lib/site";

/** Metadata form /rfq theo ngôn ngữ; dùng chung cho bản động (page.tsx) và hai bản dựng sẵn (render, render/vi). */
export function rfqMetadataFor(lang: RfqLang) {
  const t = rfqFormCopy[lang].page;
  return { title: pageTitle(t.metaTitle), description: t.metaDescription, robots: { index: false, follow: true } };
}
