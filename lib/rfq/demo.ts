import type { DataStore } from "@/lib/db/types";
import type { Rfq, RfqBoardPost } from "@/lib/types";
import { isDemoBuyer } from "@/lib/crm/buyer-contacted-core";

/**
 * RFQ demo (18/12/2026, chủ sàn duyệt): bài thử của Vexim không bao giờ hiện cho nhà cung cấp
 * thật hay người mua. Một bài là demo khi tiêu đề mở đầu bằng nhãn "[DEMO]" hoặc RFQ gốc thuộc
 * hồ sơ người mua demo (source = "demo"). Dữ liệu vẫn giữ nguyên trong DB và trong CRM để đội
 * Vexim thử nghiệm; chỉ hiện ở cổng nhà cung cấp demo (is_demo) hoặc khi VEXIM_SHOW_DEMO=true.
 */
export function hasDemoTag(text: string | null | undefined): boolean {
  return /^\s*(?:\[[^\]]*\]\s*)*\[\s*demo\s*\]/i.test(text ?? "");
}

export function showDemoEverywhere(): boolean {
  return process.env.VEXIM_SHOW_DEMO === "true";
}

/** Bài demo theo dữ liệu đã có sẵn (không đọc DB). */
export function isDemoBoardPost(post: Pick<RfqBoardPost, "title">, rfq?: Pick<Rfq, "product_text"> | null,
  buyer?: { source?: string | null } | null): boolean {
  return hasDemoTag(post.title) || hasDemoTag(rfq?.product_text) || (!!buyer && isDemoBuyer(buyer));
}

/** Trả về tập rfq_id là demo, đọc hồ sơ người mua mỗi người một lần. */
export async function demoRfqIds(store: DataStore, entries: Array<{ post: Pick<RfqBoardPost, "rfq_id" | "title">; rfq: Rfq | null | undefined }>): Promise<Set<string>> {
  const buyerIds = [...new Set(entries.map((e) => e.rfq?.buyer_id).filter((id): id is string => !!id))];
  const buyers = new Map(await Promise.all(buyerIds.map(async (id) => [id, await store.getBuyer(id).catch(() => null)] as const)));
  return new Set(entries.filter(({ post, rfq }) => isDemoBoardPost(post, rfq, rfq ? buyers.get(rfq.buyer_id) : null))
    .map(({ post }) => post.rfq_id));
}
