import "server-only";

import { cache } from "react";

import { getStore } from "@/lib/db";
import type { BuyerService } from "@/lib/types";
import { MANAGED_GUIDE, type BuyerGuideDraft, type BuyerGuideLang } from "./buyer-pages";

/** Bài nhân viên đã xuất bản; chưa có, đang là nháp hoặc lỗi đọc thì dùng nội dung mặc định. */
export const readManagedGuide = cache(async (lang: BuyerGuideLang): Promise<BuyerGuideDraft> => {
  const fallback = MANAGED_GUIDE[lang];
  try { return (await getStore().getSupplierGuideBySlug(fallback.slug, { publishedOnly: true })) ?? fallback; }
  catch (error) { console.error("[buyer-guide] read", error); return fallback; }
});

/** Dịch vụ làm thêm đang bật; lỗi đọc hoặc chưa có bảng thì ẩn phần này, không làm hỏng trang. */
export const readBuyerServices = cache(async (): Promise<BuyerService[]> => {
  try { return await getStore().listBuyerServices({ visibleOnly: true }); }
  catch (error) { console.error("[buyer-services] read", error); return []; }
});
