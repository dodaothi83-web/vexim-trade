/**
 * Làm giàu RFQ bằng AI **sau khi** yêu cầu đã được lưu — tác vụ nền, không bắt buộc.
 *
 * RÀNG BUỘC BẮT BUỘC (lý do tồn tại của file này):
 *   - Chạy bằng `after()` của Next, tức là SAU khi response đã gửi đi. Người mua không chờ AI.
 *   - Nếu `after()` không khả dụng (môi trường test, ngoài request scope) thì bỏ qua hoàn toàn —
 *     thà mất một lần trích xuất còn hơn ảnh hưởng luồng chính.
 *   - `scheduleRfqEnrichment()` và `enrichRfqAfterSubmit()` **không bao giờ throw**.
 *   - Chỉ điền vào ô đang trống; không ghi đè bất cứ thứ gì người mua đã nhập hoặc nhân viên đã sửa.
 *   - Mọi thay đổi được ghi dấu trong `specs.ai_extract` để nhân viên biết và có thể hoàn tác.
 */
import { after } from "next/server";

import type { Rfq } from "@/lib/types";
import { aiExtractionEnabled, extractRfqFields } from "./ai-extract";

/** Phần tầng dữ liệu mà tác vụ nền cần; tách ra để kiểm tra độc lập. */
export interface EnrichmentStore {
  getRfq(id: string): Promise<Rfq | null>;
  updateRfq(id: string, patch: Partial<Rfq>): Promise<Rfq>;
}

export interface EnrichmentJob {
  rfqId: string;
  productText: string;
  message?: string | null;
  categorySlug?: string | null;
  /**
   * Slug danh mục model được phép chọn. Truyền hàm khi cần đọc CSDL: hàm chỉ chạy trong tác vụ nền,
   * nên người mua không phải chờ thêm truy vấn lúc gửi.
   */
  allowedCategories?: string[] | (() => Promise<string[]>);
  store: EnrichmentStore;
}

/**
 * Ô nằm trong `specs` (bảng rfqs không có cột riêng). Nhà cung cấp đọc chúng qua projection
 * `specs->>key` (lib/db/supabase.ts listSupplierRfqInvitations), nên tên khoá phải giữ nguyên.
 */
const SPEC_KEYS = ["grade", "packaging", "certifications", "destination_port", "target_price_unit"] as const;
/** Ô là cột thật của bảng rfqs. */
const COLUMN_KEYS = ["quantity", "unit", "destination_country", "needed_by", "incoterm", "frequency", "target_price", "target_price_currency"] as const;
const FLAG_KEYS = ["wants_samples", "wants_inspection", "wants_video_call"] as const;

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || value === "" || (typeof value === "string" && !value.trim());
}

/**
 * Chạy tác vụ nền. Không await, không throw, không ảnh hưởng response.
 * `after()` ném lỗi khi gọi ngoài request scope → nuốt lỗi và bỏ qua lần trích xuất này.
 */
export function scheduleRfqEnrichment(job: EnrichmentJob): void {
  try {
    if (!aiExtractionEnabled()) return;
    after(async () => {
      await enrichRfqAfterSubmit(job);
    });
  } catch {
    // Không có request scope hoặc Next không hỗ trợ: bỏ qua, RFQ vẫn đã lưu bình thường.
  }
}

/**
 * Áp kết quả trích xuất vào RFQ. Luôn resolve; trả `{ applied: false, reason }` khi bỏ qua.
 * Hàm này chạy sau khi đã trả response nên mọi lỗi chỉ được ghi log.
 */
export async function enrichRfqAfterSubmit(
  job: EnrichmentJob,
  deps: { extract?: typeof extractRfqFields } = {},
): Promise<{ applied: boolean; reason?: string; filled?: string[] }> {
  try {
    const extract = deps.extract ?? extractRfqFields;
    const rfq = await job.store.getRfq(job.rfqId);
    if (!rfq) return { applied: false, reason: "rfq_not_found" };
    // Câu hỏi trực tiếp cho nhà cung cấp không có trường báo giá để điền.
    if (rfq.specs?.inquiry_kind === "supplier_question" || rfq.source_page === "/rfq?intent=question") {
      return { applied: false, reason: "supplier_question" };
    }
    // Nhân viên đã sửa tay rồi thì không động vào nữa.
    if ((rfq.specs as Record<string, unknown> | undefined)?.ai_extract) return { applied: false, reason: "already_extracted" };

    const allowedCategories = typeof job.allowedCategories === "function"
      ? await job.allowedCategories().catch(() => [] as string[])
      : job.allowedCategories ?? [];
    const result = await extract({
      productText: job.productText,
      message: job.message ?? null,
      categorySlug: job.categorySlug ?? null,
      allowedCategories,
    });

    const specs = (rfq.specs as Record<string, unknown>) ?? {};
    const now = new Date().toISOString();
    if (!result.ok) {
      await job.store.updateRfq(job.rfqId, {
        specs: { ...specs, ai_extract: { ok: false, reason: result.reason, at: now } },
      }).catch(() => null);
      return { applied: false, reason: result.reason };
    }

    // Chỉ điền ô trống. Đây là lớp bảo vệ quan trọng nhất: AI không được ghi đè dữ liệu người thật.
    const patch: Record<string, unknown> = {};
    const filled: string[] = [];
    const row = rfq as unknown as Record<string, unknown>;
    for (const key of COLUMN_KEYS) {
      const value = result.fields[key];
      if (value === undefined || value === null) continue;
      // Đơn vị chỉ có nghĩa đi cùng số lượng do chính lần trích xuất này điền.
      // Form luôn gửi sẵn đơn vị mặc định, nên đơn vị chỉ được thay khi số lượng cũng đến từ thư.
      if (key === "unit" ? !filled.includes("quantity") && !isBlank(row.unit) : !isBlank(row[key])) continue;
      if (key === "unit" && row.unit === value) continue;
      patch[key] = value;
      filled.push(key);
    }
    for (const key of FLAG_KEYS) {
      if (result.fields[key] === true && row[key] !== true) {
        patch[key] = true;
        filled.push(key);
      }
    }

    const nextSpecs: Record<string, unknown> = { ...specs };
    for (const key of SPEC_KEYS) {
      const value = result.fields[key];
      if (!value || !isBlank(specs[key])) continue;
      nextSpecs[key] = value;
      filled.push(key);
    }
    // Giá mục tiêu do người mua tự viết trong thư (nhà cung cấp vốn đã đọc thư): hiện ở ô giá như
    // form công khai luôn làm (chủ dự án quyết định 24/11/2026). Không đụng cờ người mua đã đặt.
    if (filled.includes("target_price") && specs.share_target_price !== true) nextSpecs.share_target_price = true;
    if (result.fields.category_slug && isBlank(rfq.category_id)) {
      // category_id cần UUID thật nên chỉ ghi gợi ý để nhân viên xác nhận.
      nextSpecs.ai_category_slug = result.fields.category_slug;
    }
    nextSpecs.ai_extract = {
      ok: true,
      model: result.model,
      at: now,
      // Tên khoá như nhà cung cấp đọc; cổng nhà cung cấp ghi "theo thư của người mua" cạnh các ô này.
      filled,
      // Tóm tắt để nhân viên đọc nhanh; không gửi cho người mua hay nhà cung cấp.
      summary: result.fields.summary ?? null,
    };
    patch.specs = nextSpecs;

    await job.store.updateRfq(job.rfqId, patch as Partial<Rfq>);
    return { applied: filled.length > 0, filled };
  } catch (err) {
    console.warn("[rfq] AI enrichment bỏ qua (RFQ đã lưu an toàn):", err instanceof Error ? err.message : err);
    return { applied: false, reason: "error" };
  }
}
