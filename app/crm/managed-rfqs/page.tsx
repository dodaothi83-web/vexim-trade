import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { requirePagePermission } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { assigneeLabel } from "@/lib/rfq/assignees";
import { rfqChannel } from "@/lib/rfq/channel";
import { MANAGED_STAGES, MANAGED_STAGE_LABEL, managedSourcingEnabled, managedStage } from "@/lib/rfq/managed";
import { rfqProductParts } from "@/lib/rfq/product-text";

export const dynamic = "force-dynamic";
export const metadata = { title: "RFQ qua Vexim", robots: { index: false, follow: false } };

const when = (iso: string) => new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso));

/** Hộp việc RFQ người mua nhờ Vexim tìm nguồn. Không yêu cầu nào ở đây lên bảng hay tới nhà cung cấp. */
export default async function ManagedRfqInbox({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  await requirePagePermission("rfq.view", "/crm/dashboard");
  const { stage: wanted } = await searchParams;
  const store = getStore();
  const [all, users, buyers] = await Promise.all([
    store.listRfqs(), store.listUsers().catch(() => []), store.listBuyers().catch(() => []),
  ]);
  const items = all.filter((r) => rfqChannel(r) === "managed").map((rfq) => ({ rfq, stage: managedStage(rfq) }));
  const tab = MANAGED_STAGES.find((s) => s === wanted) ?? null;
  const rows = tab ? items.filter((i) => i.stage === tab) : items;
  const userMap = new Map(users.map((u) => [u.id, u]));
  const buyerMap = new Map(buyers.map((b) => [b.id, b]));
  const tabs = [{ key: null, label: "Tất cả", count: items.length },
    ...MANAGED_STAGES.map((s) => ({ key: s, label: MANAGED_STAGE_LABEL[s], count: items.filter((i) => i.stage === s).length }))];

  return <div className="min-w-0 space-y-4">
    <header>
      <h1 className="text-2xl font-bold">RFQ qua Vexim</h1>
      <p className="mt-2 max-w-3xl text-sm text-ink-500">Người mua yêu cầu Vexim tìm nhà cung cấp. Nhắn WhatsApp để xác nhận yêu cầu và báo phí, rồi cập nhật giai đoạn ở đây.</p>
      {!managedSourcingEnabled() && <p role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Lựa chọn “Yêu cầu Vexim tìm nhà cung cấp” chưa mở cho người mua.</p>}
    </header>
    <nav aria-label="Lọc theo giai đoạn" className="flex gap-1 overflow-x-auto border-b border-ink-200">
      {tabs.map((t) => <Link key={t.label} href={t.key ? `/crm/managed-rfqs?stage=${t.key}` : "/crm/managed-rfqs"} aria-current={t.key === tab ? "page" : undefined}
        className={"inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] font-semibold " + (t.key === tab ? "border-brand-600 text-brand-700" : "border-transparent text-ink-500 hover:text-ink-800")}>
        {t.label}<span className="rounded-full bg-ink-100 px-1.5 text-[11px] text-ink-600">{t.count}</span></Link>)}
    </nav>
    {!rows.length ? <p className="rounded-xl border border-ink-200 bg-white p-8 text-center text-sm text-ink-500">Chưa có yêu cầu nào.</p>
      : <ul className="card divide-y divide-ink-100 overflow-hidden">{rows.map(({ rfq, stage }) => {
        const owner = rfq.assigned_to ? userMap.get(rfq.assigned_to) : null;
        const detail = [rfq.quantity && rfq.unit ? `${rfq.quantity} ${rfq.unit}` : null, rfq.destination_country].filter(Boolean).join(" · ");
        return <li key={rfq.id}><Link href={`/crm/managed-rfqs/${rfq.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-ink-50/60">
          <span className="min-w-0 flex-1 basis-full sm:basis-0">
            <span className="block truncate text-[14px] font-semibold text-ink-900">{rfqProductParts(rfq).product}</span>
            <span className="mt-0.5 block truncate text-[12px] text-ink-500">{buyerMap.get(rfq.buyer_id)?.company ?? "—"} · <span className="font-mono">{rfq.code}</span>{detail && ` · ${detail}`} · {when(rfq.created_at)}</span>
          </span>
          {(rfq.status === "spam" || rfq.status === "needs_review") && <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11.5px] font-semibold text-red-800">Nghi spam</span>}
          <span className={"rounded-full px-2 py-0.5 text-[11.5px] font-semibold " + (stage === "new" ? "bg-amber-100 text-amber-900" : stage === "closed" ? "bg-ink-100 text-ink-600" : "bg-sky-50 text-sky-800")}>{MANAGED_STAGE_LABEL[stage]}</span>
          <span className="w-36 truncate text-right text-[12px] text-ink-500">{owner ? assigneeLabel(owner) : "Chưa có người phụ trách"}</span>
          <ArrowRight className="h-4 w-4 shrink-0 text-ink-400" aria-hidden="true" />
        </Link></li>;
      })}</ul>}
  </div>;
}
