import Link from "next/link";

import { requirePagePermission } from "@/lib/auth/session";
import { listAiUsage, readSeoSettings, type UsageRow } from "@/lib/seo-agent/store";
import { monthStartIso } from "@/lib/seo-agent/settings-schema";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui";
import { ActionButton, ActionForm } from "@/app/crm/seo/intel-client";
import { markStaleAction, reconcileAction } from "@/app/crm/seo/intel-actions";
import { ERROR_LABELS, localTime, MigrationNotice, SeoNav, usd } from "@/app/crm/seo/seo-nav";

export const dynamic = "force-dynamic";
export const metadata = { title: "Chi phí AI | Vexim Trade", robots: { index: false, follow: false } };

const STATUS: Record<UsageRow["status"], string> = {
  reserved: "Đang giữ chỗ",
  succeeded: "Thành công",
  failed: "Lỗi",
  refused: "Bị chặn",
};

/** Chi phí tính vào ngân sách: phần giữ chỗ nếu chưa đối soát, ngược lại là chi phí ước tính. */
function counted(row: UsageRow): number {
  if (row.status === "refused") return 0;
  return row.status === "reserved" ? row.reserved_cost_usd : row.estimated_cost_usd ?? 0;
}

export default async function SeoUsagePage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requirePagePermission("seo.manage", "/crm/dashboard");
  const range = (await searchParams).range === "90" ? "90" : "month";
  const { settings, migrationMissing } = await readSeoSettings();
  const since = range === "90" ? new Date(Date.now() - 90 * 86_400_000).toISOString() : monthStartIso(settings.timezone);
  const usage = migrationMissing ? { rows: [], migrationMissing: true, error: null } : await listAiUsage(since, 1000);

  const groups = new Map<string, { feature: string; model: string; calls: number; input: number; cached: number; output: number; searches: number; cost: number }>();
  for (const row of usage.rows) {
    if (row.status === "refused") continue;
    const key = `${row.feature}|${row.model}`;
    const g = groups.get(key) ?? { feature: row.feature, model: row.model, calls: 0, input: 0, cached: 0, output: 0, searches: 0, cost: 0 };
    g.calls += 1; g.input += row.input_tokens; g.cached += row.cached_input_tokens; g.output += row.output_tokens;
    g.searches += row.web_search_calls; g.cost += counted(row);
    groups.set(key, g);
  }
  const total = [...groups.values()].reduce((s, g) => s + g.cost, 0);
  const n = (v: number) => v.toLocaleString("vi-VN");
  const staleCutoff = new Date(Date.now() - 30 * 60_000).toISOString();
  const openStale = usage.rows.filter((r) => r.status === "reserved" && r.created_at < staleCutoff);
  const marked = usage.rows.filter((r) => r.status === "failed" && r.error_code === "stale_reservation");

  return <>
    <PageHeader title="Chi phí AI" sub="Nhật ký các lời gọi AI đi qua client dùng chung. Chỉ lưu số đếm (token, lượt tìm kiếm, chi phí ước tính), không lưu nội dung prompt hay câu trả lời." />
    <SeoNav current="/crm/seo/usage" />
    {migrationMissing && <MigrationNotice />}
    {usage.error && <Card className="mb-5 border-red-200 bg-red-50 p-5 text-sm text-red-900">{usage.error}</Card>}
    <nav aria-label="Khoảng thời gian" className="mb-4 inline-flex gap-1 rounded-xl border border-ink-200 bg-white p-1">
      {([["month", "Tháng này"], ["90", "90 ngày"]] as const).map(([value, label]) => <Link key={value} href={value === "month" ? "/crm/seo/usage" : "/crm/seo/usage?range=90"}
        aria-current={range === value ? "page" : undefined}
        className={`rounded-lg px-4 py-2 text-sm font-semibold ${range === value ? "bg-brand-800 text-white" : "text-ink-600 hover:bg-ink-50"}`}>{label}</Link>)}
    </nav>

    {!migrationMissing && (openStale.length > 0 || marked.length > 0) && (
      <Card className="mb-5 border-amber-200 p-5">
        <h2 className="text-base font-bold text-ink-900">Giữ chỗ ngân sách bị treo</h2>
        <p className="hint">Lời gọi giữ chỗ quá 30 phút mà chưa có kết quả (ví dụ máy chủ dừng giữa chừng). Hệ thống KHÔNG tự nhả phần chi phí chưa chắc chắn: dòng treo vẫn tính đủ mức trần vào ngân sách. Nếu kết quả thật về muộn, số thật tự ghi đè. Admin chỉ đối soát tay sau khi xem trang Usage của OpenAI.</p>
        {openStale.length > 0 && <div className="mt-3"><p className="text-sm">{openStale.length} dòng đang giữ chỗ quá 30 phút.</p>
          <ActionButton action={markStaleAction} label="Đánh dấu là treo" confirmText="Đánh dấu các dòng này là treo? Chi phí vẫn tính đủ mức trần." /></div>}
        {marked.length > 0 && <ul className="mt-3 space-y-3">{marked.map((row) => (
          <li key={row.request_id} className="rounded-lg border border-ink-100 p-3 text-sm">
            <p>{localTime(row.created_at, settings.timezone)} · <code>{row.feature}</code> · đang tính {usd(row.estimated_cost_usd ?? row.reserved_cost_usd, 4)} · request <code className="text-xs">{row.request_id}</code></p>
            <ActionForm action={reconcileAction.bind(null, row.request_id)} submitLabel="Đối soát" className="mt-2 grid gap-2 md:grid-cols-3">
              <label className="block"><span className="label">Chi phí thật (USD)</span><input name="cost_usd" className="input" inputMode="decimal" required /></label>
              <label className="block md:col-span-2"><span className="label">Đã đối chiếu ở đâu</span><input name="note" className="input" required minLength={5} maxLength={500} /></label>
            </ActionForm>
          </li>
        ))}</ul>}
      </Card>
    )}
    <p className="mb-4 text-xs text-ink-500">Các tính năng AI cũ (dịch, chat, chứng nhận, mùa vụ) chưa chuyển sang client mới nên chưa có trong bảng này.</p>

    {usage.rows.length === 0 ? (
      <Card className="p-6 text-sm text-ink-600">{migrationMissing ? "Chưa có dữ liệu vì database chưa sẵn sàng." : "Chưa có lời gọi AI nào trong khoảng thời gian này."}</Card>
    ) : <>
      <Card className="overflow-x-auto p-5">
        <h2 className="text-base font-bold text-ink-900">Theo tính năng và model</h2>
        <table className="mt-3 w-full text-sm tabular-nums">
          <thead><tr className="text-left text-ink-500"><th scope="col" className="py-2">Tính năng</th><th scope="col">Model</th><th scope="col" className="text-right">Lượt</th><th scope="col" className="text-right">Token vào (cache)</th><th scope="col" className="text-right">Token ra</th><th scope="col" className="text-right">Web search</th><th scope="col" className="text-right">Chi phí ước tính</th></tr></thead>
          <tbody>{[...groups.values()].map((g) => <tr key={`${g.feature}|${g.model}`} className="border-t border-ink-100">
            <td className="py-2"><code>{g.feature}</code></td><td>{g.model}</td><td className="text-right">{n(g.calls)}</td>
            <td className="text-right">{n(g.input)} ({n(g.cached)})</td><td className="text-right">{n(g.output)}</td><td className="text-right">{n(g.searches)}</td><td className="text-right">{usd(g.cost, 4)}</td>
          </tr>)}</tbody>
          <tfoot><tr className="border-t border-ink-200 font-semibold"><td className="py-2" colSpan={6}>Tổng</td><td className="text-right">{usd(total, 4)}</td></tr></tfoot>
        </table>
      </Card>
      <Card className="mt-5 overflow-x-auto p-5">
        <h2 className="text-base font-bold text-ink-900">Từng lời gọi</h2>
        <table className="mt-3 w-full text-sm tabular-nums">
          <thead><tr className="text-left text-ink-500"><th scope="col" className="py-2">Thời điểm</th><th scope="col">Tính năng</th><th scope="col">Trạng thái</th><th scope="col" className="text-right">Lượt thử</th><th scope="col" className="text-right">Thời gian</th><th scope="col" className="text-right">Chi phí</th><th scope="col">Bảng giá</th></tr></thead>
          <tbody>{usage.rows.slice(0, 200).map((row) => <tr key={row.request_id} className="border-t border-ink-100">
            <td className="py-2 whitespace-nowrap">{localTime(row.created_at, settings.timezone)}</td>
            <td><code>{row.feature}</code>{row.job_id ? <span className="ml-1 text-xs text-ink-500">#{row.job_id}</span> : null}</td>
            <td>{STATUS[row.status]}{row.error_code ? <span className="ml-1 text-xs text-ink-500">({ERROR_LABELS[row.error_code] ?? row.error_code})</span> : null}</td>
            <td className="text-right">{row.attempts}</td>
            <td className="text-right">{row.duration_ms === null ? "—" : `${(row.duration_ms / 1000).toFixed(1)} giây`}</td>
            <td className="text-right">{usd(counted(row), 4)}</td>
            <td className="text-xs text-ink-500">{row.pricing_version}</td>
          </tr>)}</tbody>
        </table>
      </Card>
    </>}
  </>;
}
