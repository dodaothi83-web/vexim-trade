import type { Rfq, RfqBoardPost, RfqMatch } from "@/lib/types";
import type { DataStore } from "@/lib/db/types";
import { rfqChannel } from "@/lib/rfq/channel";
import { MANAGED_STAGE_LABEL, managedStage } from "@/lib/rfq/managed";
import { isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { OPEN_RFQ_STAGE_LABEL, openRfqStage, type OpenRfqStage } from "@/lib/rfq/open-stage";

/** Trạng thái RFQ trực tiếp (người mua chọn sẵn nhà cung cấp): CRM chỉ xem. */
export const DIRECT_RFQ_STATUS: Record<string, string> = {
  new: "Chưa tới nhà cung cấp", needs_review: "Chờ kiểm tra spam", in_progress: "Đã tới nhà cung cấp",
  matching: "Đã tới nhà cung cấp", quoted: "Nhà cung cấp đã báo giá", sampling: "Đang gửi mẫu",
  won: "Người mua đã chọn", lost: "Đã đóng", spam: "Cách ly spam",
};

export type RfqTone = "todo" | "live" | "good" | "muted" | "alert";

const STAGE_TONE: Record<OpenRfqStage, RfqTone> = {
  review: "todo", spam: "alert", not_posted: "muted", collecting: "live",
  quoted: "good", expired: "muted", selected: "good", closed: "muted",
};

const DIRECT_TONE: Record<string, RfqTone> = {
  new: "todo", needs_review: "todo", in_progress: "live", matching: "live", quoted: "good",
  sampling: "live", won: "good", lost: "muted", spam: "alert",
};

const QUOTE_STATUSES = new Set(["quoted", "presented_to_buyer", "selected", "not_selected"]);

type SummaryMatch = Pick<RfqMatch, "id" | "supplier_id" | "status" | "response_due_at" | "sent_to_buyer_at" | "updated_at"> &
  Partial<Pick<RfqMatch, "slot_claimed_at" | "slot_released_at">>;

/** Báo giá người mua đã nhận: nhà cung cấp gửi báo giá thật, không tính chỗ mới nhận. */
export function isQuoteReceived(match: Pick<RfqMatch, "status" | "sent_to_buyer_at">): boolean {
  return Boolean(match.sent_to_buyer_at) || QUOTE_STATUSES.has(match.status);
}

export interface BuyerRfqItem {
  id: string;
  code: string;
  created_at: string;
  statusText: string;
  tone: RfqTone;
  quotes: number;
}

export interface BuyerRfqSummary {
  rfqs: BuyerRfqItem[];
  quotes: number;
  /** Lần gần nhất RFQ hoặc báo giá của người mua thay đổi; null khi chưa có RFQ. */
  lastActivityAt: string | null;
}

export function rfqStatusOf(
  rfq: Rfq,
  post: Pick<RfqBoardPost, "status" | "expires_at"> | null | undefined,
  matches: SummaryMatch[],
  now: Date,
): { statusText: string; tone: RfqTone } {
  const open = rfqChannel(rfq) === "sourcing" && isOpenPolicyRfq(rfq);
  if (open) {
    const stage = openRfqStage(rfq, post, matches, now);
    return { statusText: OPEN_RFQ_STAGE_LABEL[stage], tone: STAGE_TONE[stage] };
  }
  if (rfqChannel(rfq) === "managed" && rfq.status !== "spam") {
    const stage = managedStage(rfq);
    return { statusText: `Qua Vexim: ${MANAGED_STAGE_LABEL[stage]}`, tone: stage === "new" ? "todo" : stage === "delivered" ? "good" : stage === "closed" ? "muted" : "live" };
  }
  return { statusText: DIRECT_RFQ_STATUS[rfq.status] ?? rfq.status, tone: DIRECT_TONE[rfq.status] ?? "muted" };
}

export function summarizeBuyerRfqs(
  entries: Array<{
    rfq: Rfq;
    post: Pick<RfqBoardPost, "status" | "expires_at"> | null | undefined;
    matches: SummaryMatch[];
  }>,
  now = new Date(),
): BuyerRfqSummary {
  let last: string | null = null;
  const bump = (iso: string | null | undefined) => {
    if (iso && (!last || iso > last)) last = iso;
  };
  const rfqs = entries
    .map(({ rfq, post, matches }) => {
      bump(rfq.updated_at ?? rfq.created_at);
      for (const m of matches) bump(m.updated_at);
      return {
        id: rfq.id,
        code: rfq.code,
        created_at: rfq.created_at,
        ...rfqStatusOf(rfq, post, matches, now),
        quotes: matches.filter(isQuoteReceived).length,
      };
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { rfqs, quotes: rfqs.reduce((n, r) => n + r.quotes, 0), lastActivityAt: last };
}

export const RFQ_TONE_CLASS: Record<RfqTone, string> = {
  todo: "bg-amber-50 text-amber-800",
  live: "bg-sky-50 text-sky-800",
  good: "bg-emerald-50 text-emerald-800",
  muted: "bg-ink-100 text-ink-600",
  alert: "bg-red-50 text-red-700",
};

/** Gom RFQ thật của từng người mua (một lần đọc RFQ, rồi bài trên bảng và báo giá của từng RFQ). */
export async function loadBuyerRfqSummaries(
  store: Pick<DataStore, "listRfqs" | "getRfqBoardPostByRfq" | "listRfqMatches">,
  buyerIds: readonly string[],
  now = new Date(),
): Promise<Map<string, BuyerRfqSummary>> {
  const wanted = new Set(buyerIds);
  const rfqs = wanted.size ? (await store.listRfqs().catch(() => [] as Rfq[])).filter((r) => wanted.has(r.buyer_id)) : [];
  const [posts, matchLists] = await Promise.all([
    Promise.all(rfqs.map((r) => store.getRfqBoardPostByRfq(r.id).catch(() => null))),
    Promise.all(rfqs.map((r) => store.listRfqMatches(r.id).catch(() => [] as RfqMatch[]))),
  ]);
  const byBuyer = new Map<string, Array<{ rfq: Rfq; post: RfqBoardPost | null; matches: RfqMatch[] }>>();
  rfqs.forEach((rfq, i) => {
    const list = byBuyer.get(rfq.buyer_id) ?? [];
    list.push({ rfq, post: posts[i], matches: matchLists[i] });
    byBuyer.set(rfq.buyer_id, list);
  });
  const out = new Map<string, BuyerRfqSummary>();
  for (const id of wanted) out.set(id, summarizeBuyerRfqs(byBuyer.get(id) ?? [], now));
  return out;
}
