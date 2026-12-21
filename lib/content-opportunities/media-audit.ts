/**
 * Kiểm kê sẵn sàng ảnh sản phẩm cho Phase 4 (chỉ đọc). Không sinh ảnh, không ghi dữ liệu.
 * Dùng lại productReadiness của Phase media để có cùng một quy tắc.
 */
import { productReadiness } from "@/lib/media/readiness";
import type { MediaAsset } from "@/lib/types";

export interface MediaAuditItem {
  productId: string;
  productName: string;
  ready: boolean;
  shareable: number;
  message: string;
}

export interface MediaAuditSummary {
  total: number;
  ready: number;
  notReady: number;
  items: MediaAuditItem[];
}

export function auditProductMedia(
  products: { id: string; name: string }[],
  media: Pick<MediaAsset, "product_id" | "kind" | "audience" | "status" | "expires_on">[],
): MediaAuditSummary {
  const byProduct = new Map<string, typeof media>();
  for (const m of media) {
    if (!m.product_id) continue;
    byProduct.set(m.product_id, [...(byProduct.get(m.product_id) ?? []), m]);
  }
  const items = products.map((p) => {
    const r = productReadiness(byProduct.get(p.id) ?? []);
    return { productId: p.id, productName: p.name, ready: r.ready, shareable: r.shareable, message: r.message };
  });
  const ready = items.filter((i) => i.ready).length;
  return { total: items.length, ready, notReady: items.length - ready, items };
}
