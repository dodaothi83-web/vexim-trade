import "server-only";

import { cache } from "react";

import { getStore } from "@/lib/db";
import { MANAGED_GUIDE, type BuyerGuideDraft, type BuyerGuideLang } from "./buyer-pages";

/** Bài nhân viên đã xuất bản; chưa có, đang là nháp hoặc lỗi đọc thì dùng nội dung mặc định. */
export const readManagedGuide = cache(async (lang: BuyerGuideLang): Promise<BuyerGuideDraft> => {
  const fallback = MANAGED_GUIDE[lang];
  try { return (await getStore().getSupplierGuideBySlug(fallback.slug, { publishedOnly: true })) ?? fallback; }
  catch (error) { console.error("[buyer-guide] read", error); return fallback; }
});
