import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { queueBoardDraftsAction } from "./queue-actions";
import { FormSubmitButton } from "@/components/form-submit-button";

import { requirePagePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { getStore } from "@/lib/db";
import { rfqChannel } from "@/lib/rfq/channel";
import { isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { assigneeLabel } from "@/lib/rfq/assignees";
import { openRfqSummary } from "@/lib/rfq/open-rules";
import { boardInQueue } from "@/lib/rfq/board-queue";
import { rfqBoardEligible } from "@/lib/rfq/board";
import { OPEN_RFQ_STAGE_LABEL, openRfqGroup, openRfqStage, type OpenRfqGroup, type OpenRfqStage } from "@/lib/rfq/open-stage";
import type { AppUser, Buyer, Rfq, RfqBoardPost, RfqMatch } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Hộp việc RFQ chung: RFQ người mua gửi mà không chọn nhà cung cấp (hoặc nhân viên nhập). Việc của Vexim
 * chỉ là duyệt đăng lên bảng yêu cầu mua hàng; sau đó nhà cung cấp tự nhận chỗ và báo giá, người mua tự chọn.
 * RFQ trực tiếp (gửi thẳng một nhà cung cấp) nằm ở /crm/rfqs, chỉ xem.
 */
const TABS: { key: OpenRfqGroup | "all"; label: string }[] = [
  { key: "todo", label: "Chờ duyệt đăng" },
  { key: "live", label: "Đang trên bảng" },
  { key: "done", label: "Đã kết thúc" },
  { key: "all", label: "Tất cả" },
];

const STAGE_TONE: Record<OpenRfqStage, string> = {
  review: "bg-amber-100 text-amber-900", spam: "bg-red-50 text-red-800", not_posted: "bg-ink-100 text-ink-600",
  collecting: "bg-sky-50 text-sky-800", quoted: "bg-emerald-50 text-emerald-800", expired: "bg-ink-100 text-ink-600",
  selected: "bg-emerald-50 text-emerald-800", closed: "bg-ink-100 text-ink-600",
};

const when = (iso: string) => new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso));

function tabFromQuery(value?: string): OpenRfqGroup | "all" {
  return value === "live" || value === "done" || value === "all" ? value : "todo";
}

export default async function OpenRfqInbox({ searchParams }: { searchParams: Promise<{ status?: string; queued?: string; skipped?: string }> }) {
  const actor = await requirePagePermission("rfq.view", "/crm/dashboard");
  const manage = hasPermission(actor.role, "rfq.manage");
  const query = await searchParams;
  const store = getStore();
  const [allRfqs, users, buyers] = await Promise.all([
    store.listRfqs().catch(() => [] as Rfq[]),
    store.listUsers().catch(() => [] as AppUser[]),
    store.listBuyers().catch(() => [] as Buyer[]),
  ]);
  const rfqs = allRfqs.filter((r) => rfqChannel(r) === "sourcing" && isOpenPolicyRfq(r));
  const [posts, matchLists] = await Promise.all([
    Promise.all(rfqs.map((r) => store.getRfqBoardPostByRfq(r.id).catch(() => null as RfqBoardPost | null))),
    Promise.all(rfqs.map((r) => store.listRfqMatches(r.id).catch(() => [] as RfqMatch[]))),
  ]);
  const now = new Date();
  const userMap = new Map(users.map((u) => [u.id, u]));
  const buyerMap = new Map(buyers.map((b) => [b.id, b]));
  const items = rfqs.map((rfq, i) => {
    const stage = openRfqStage(rfq, posts[i], matchLists[i], now);
    return { rfq, stage, group: openRfqGroup(stage), slots: openRfqSummary(matchLists[i], now), hasPost: !!posts[i] };
  }).sort((a, b) => b.rfq.created_at.localeCompare(a.rfq.created_at));

  const tab = tabFromQuery(query.status);
  const counts = Object.fromEntries(TABS.map((t) => [t.key, t.key === "all" ? items.length : items.filter((i) => i.group === t.key).length]));
  const rows = tab === "all" ? items : items.filter((i) => i.group === tab);
  const queueable = new Set(rows.filter(({ rfq, stage, hasPost }) => !hasPost && stage === "review" && rfqBoardEligible(rfq) && !boardInQueue(rfq)).map((r) => r.rfq.id));

  return <div className="min-w-0 space-y-4">
    <header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">RFQ công khai</h1>
        {/* Người mua liên hệ ngoài website: nhân viên nhập RFQ tại đây. */}
        {manage && <Link href="/crm/sourcing/new" className="btn btn-primary btn-sm">Tạo RFQ</Link>}
      </div>
      <p className="mt-2 max-w-3xl text-sm text-ink-500">
        Người mua gửi yêu cầu mà không chọn nhà cung cấp. Việc của Vexim: đọc lại và <strong>duyệt đăng</strong> lên bảng yêu cầu mua hàng.
        Sau đó nhà cung cấp tự nhận chỗ (tối đa 8) và báo giá thẳng, người mua tự chọn và chia sẻ liên hệ. Vexim không thao tác thay hai bên.
      </p>
    </header>

    <nav aria-label="Lọc RFQ công khai" className="flex gap-1 overflow-x-auto border-b border-ink-200">
      {TABS.map((t) => (
        <Link key={t.key} href={t.key === "todo" ? "/crm/sourcing" : `/crm/sourcing?status=${t.key}`} aria-current={tab === t.key ? "page" : undefined}
          className={"inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] font-semibold transition " +
            (tab === t.key ? "border-brand-600 text-brand-700" : "border-transparent text-ink-500 hover:text-ink-800")}>
          {t.label}
          <span className={"rounded-full px-1.5 text-[11px] " + (t.key === "todo" && counts.todo > 0 ? "bg-amber-100 font-bold text-amber-800" : "bg-ink-100 text-ink-500")}>{counts[t.key]}</span>
        </Link>
      ))}
    </nav>

    {!rows.length ? <p className="rounded-xl border border-ink-200 bg-white p-8 text-center text-sm text-ink-500">
      {tab === "todo" ? "Không có RFQ nào chờ duyệt đăng." : "Chưa có RFQ trong nhóm này."}</p> : (
      <form action={queueBoardDraftsAction} className="space-y-3">
      {manage && queueable.size > 0 && <div className="flex flex-wrap items-center gap-3 rounded-lg border border-ink-200 bg-ink-50/60 px-4 py-2.5 text-[12.5px] text-ink-700">
        <span>Chọn yêu cầu rồi xếp vào hàng chờ. Hàng chờ chưa tính thời gian; bấm vào từng yêu cầu để lưu nháp hoặc duyệt đăng khi bắt đầu xét duyệt.</span>
        <FormSubmitButton className="btn btn-primary btn-sm" pendingLabel="Đang xếp hàng…">Xếp hàng chờ đã chọn</FormSubmitButton>
      </div>}
      {query.queued && <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-900">Đã xếp {query.queued} yêu cầu vào hàng chờ{query.skipped && query.skipped !== "0" ? `, bỏ qua ${query.skipped} yêu cầu đã có bài hoặc không đủ điều kiện` : ""}.</p>}
      <ul className="card divide-y divide-ink-100 overflow-hidden">
        {rows.map(({ rfq, stage, slots }) => {
          const buyer = buyerMap.get(rfq.buyer_id);
          const detail = [rfq.quantity && rfq.unit ? `${rfq.quantity} ${rfq.unit}` : null, rfq.destination_country].filter(Boolean).join(" · ");
          const watcher = rfq.assigned_to ? userMap.get(rfq.assigned_to) : null;
          const canQueue = manage && queueable.has(rfq.id);
          const queued = boardInQueue(rfq);
          return <li key={rfq.id} className="flex items-center">
            {canQueue && <input type="checkbox" name="rfq_id" value={rfq.id} aria-label={`Chọn ${rfq.code}`} className="ml-4 h-4 w-4 shrink-0" />}
            <Link href={`/crm/rfqs/${rfq.id}`} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 transition hover:bg-ink-50/60">
              <span className="min-w-0 flex-1 basis-full sm:basis-0">
                <span className="block truncate text-[14px] font-semibold text-ink-900">{rfq.product_text || rfq.code}</span>
                <span className="mt-0.5 block truncate text-[12px] text-ink-500">{buyer?.company ?? "—"} · <span className="font-mono">{rfq.code}</span>{detail && ` · ${detail}`} · {when(rfq.created_at)}</span>
              </span>
              <span className={"rounded-full px-2 py-0.5 text-[11.5px] font-semibold " + STAGE_TONE[stage]}>{queued ? "Trong hàng chờ" : OPEN_RFQ_STAGE_LABEL[stage]}</span>
              {(stage === "collecting" || stage === "quoted") && <span className="text-[12px] text-ink-600">{slots.held}/{slots.total} chỗ · {slots.quoted} báo giá</span>}
              <span className="w-36 truncate text-right text-[12px] text-ink-500" title="Người theo dõi RFQ">{watcher ? assigneeLabel(watcher) : "Chưa có người theo dõi"}</span>
              <ArrowRight className="h-4 w-4 shrink-0 text-ink-400" />
            </Link>
          </li>;
        })}
      </ul>
      </form>
    )}
  </div>;
}
