import "server-only";

import { ensureSupplierProfileEnglish } from "@/lib/ai/supplier-translation-service";
import {
  SUPPLIER_PROFILE_TRANSLATION_VERSION,
  supplierProfileHasSource,
  supplierProfileSource,
  supplierProfileTranslationState,
  supplierSummarySourceHash,
} from "@/lib/ai/translate-supplier";
import { translationConfigured } from "@/lib/ai/translate-content";
import type { DataStore } from "@/lib/db/types";
import { revalidatePublicCatalog } from "@/lib/public/revalidate-public";
import { revalidateSupplierProfile } from "@/lib/public/revalidate-supplier";
import { hasVietnameseLegalForm } from "@/lib/public/supplier-name";
import type { Supplier } from "@/lib/types";

const RETRY_AFTER_MS = 24 * 60 * 60 * 1000;

function needsRefresh(supplier: Supplier, now: number): boolean {
  if (supplier.status !== "published" || supplier.is_demo) return false;
  if (!supplierProfileHasSource(supplierProfileSource(supplier)) || supplierProfileTranslationState(supplier).current) return false;
  const attempted = Date.parse(supplier.profile_translation_meta?.refresh_attempted_at ?? "");
  return !(now - attempted < RETRY_AFTER_MS);
}

/** Phần giới thiệu tiếng Anh đang dùng được thì giữ nguyên, chỉ dịch lại các trường khác. */
function summaryStillGood(supplier: Supplier): boolean {
  const summary = supplier.summary_i18n?.en?.trim();
  if (!summary || hasVietnameseLegalForm(summary)) return false;
  const hash = supplier.profile_translation_meta?.summary_source_hash;
  return !hash || hash === supplierSummarySourceHash(supplier.intro_source);
}

/** Dịch lại vài hồ sơ đang đăng có bản tiếng Anh thiếu, cũ hoặc còn tiếng Việt. */
export async function refreshSupplierTranslations(
  store: Pick<DataStore, "listSuppliers" | "getSupplier" | "updateSupplier" | "addAuditLog">,
  limit = 2,
  now = Date.now(),
): Promise<{ translated: number; failed: number }> {
  const report = { translated: 0, failed: 0 };
  if (!translationConfigured()) return report;
  const pending = (await store.listSuppliers()).filter((supplier) => needsRefresh(supplier, now)).slice(0, limit);
  for (const supplier of pending) {
    // Ghi mốc trước khi gọi AI: lượt chạy sau không gọi lại hồ sơ đang dịch hoặc vừa lỗi.
    await store.updateSupplier(supplier.id, {
      profile_translation_meta: {
        ...(supplier.profile_translation_meta ?? { version: SUPPLIER_PROFILE_TRANSLATION_VERSION - 1, source_hash: "", translated_at: "", origin: "ai" }),
        refresh_attempted_at: new Date(now).toISOString(),
      },
    });
    const result = await ensureSupplierProfileEnglish(store, supplier.id, null, { preserveSummary: summaryStillGood(supplier) });
    if (result.status === "translated") {
      report.translated += 1;
      revalidateSupplierProfile(supplier.slug || supplier.id);
    } else if (result.status === "failed") {
      report.failed += 1;
      console.error("[supplier-translation] refresh failed", supplier.id, result.message);
    }
  }
  // Tên nhà cung cấp còn nằm trong cache danh mục và tìm kiếm.
  if (report.translated) revalidatePublicCatalog();
  return report;
}
