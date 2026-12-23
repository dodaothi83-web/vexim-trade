import Link from "next/link";

import { requirePagePermission } from "@/lib/auth/session";
import { envEmergencyStop, listAiUsage, readSeoSettings, summarizeBudget } from "@/lib/seo-agent/store";
import { monthStartIso } from "@/lib/seo-agent/settings-schema";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui";
import { listBriefs, listClusters, listKeywords } from "@/lib/seo-agent/phase3-store";
import { EmergencyStopButton } from "@/app/crm/seo/emergency-stop-button";
import { ERROR_LABELS, localTime, MigrationNotice, SeoNav, usd } from "@/app/crm/seo/seo-nav";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI SEO Manager | Vexim Trade", robots: { index: false, follow: false } };

export default async function SeoOverviewPage() {
  await requirePagePermission("seo.manage", "/crm/dashboard");
  const state = await readSeoSettings();
  const { settings } = state;
  const usage = state.migrationMissing
    ? { rows: [], migrationMissing: true, error: null }
    : await listAiUsage(monthStartIso(settings.timezone), 1000);
  const budget = summarizeBudget(settings, usage.rows);
  const errors = usage.rows.filter((r) => r.feature.startsWith("seo.") && (r.status === "failed" || r.status === "refused")).slice(0, 10);
  const envStop = envEmergencyStop();
  const stopped = settings.emergency_stop || envStop;
  const available = !state.migrationMissing && !state.error;
  const [keywords, clusters, briefs] = await Promise.all([listKeywords(), listClusters(), listBriefs()]);
  const intelMissing = keywords.migrationMissing;
  const count = <T,>(rows: T[], pick: (r: T) => boolean) => rows.filter(pick).length;

  const status = !available ? { label: "Chưa sẵn sàng", tone: "bg-ink-100 text-ink-700" }
    : stopped ? { label: "Dừng khẩn cấp", tone: "bg-red-100 text-red-800" }
    : settings.enabled ? { label: "Đang bật", tone: "bg-emerald-100 text-emerald-800" }
    : { label: "Đang tắt", tone: "bg-ink-100 text-ink-700" };

  return <>
    <PageHeader title="AI SEO Manager" sub="Keyword, topic cluster, kiểm kê nội dung và brief có kiểm chứng, cùng ngân sách, nhật ký chi phí và nút dừng khẩn cấp. Không có tính năng tự viết hay tự đăng bài." />
    <SeoNav current="/crm/seo" />
    {state.migrationMissing && <MigrationNotice />}
    {state.error && <Card className="mb-5 border-red-200 bg-red-50 p-5 text-sm text-red-900">{state.error}</Card>}
    {state.mode === "memory" && <Card className="mb-5 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Chế độ demo: cấu hình chỉ nằm trong bộ nhớ máy chủ và mất khi khởi động lại.</Card>}

    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="p-5">
        <p className="text-xs font-semibold text-ink-500 uppercase">Trạng thái agent</p>
        <p className="mt-2"><span className={`inline-flex rounded-full px-3 py-1 text-sm font-bold ${status.tone}`}>{status.label}</span></p>
        <ul className="mt-4 space-y-1.5 text-sm text-ink-700">
          <li>Tự nghiên cứu: <b>{settings.auto_research ? "bật" : "tắt"}</b> <span className="text-ink-500">(chưa có tác vụ nào dùng)</span></li>
          <li>Tự viết bài: <b>tắt</b> <span className="text-ink-500">(khoá trong giai đoạn này)</span></li>
          <li>Tự xuất bản: <b>tắt</b> <span className="text-ink-500">(luôn cần người duyệt)</span></li>
          <li>Giới hạn: {settings.daily_article_limit} bài/ngày · {settings.weekly_article_limit} bài/tuần</li>
        </ul>
        {envStop && <p className="mt-3 text-sm font-semibold text-red-700">Biến môi trường SEO_AGENT_EMERGENCY_STOP đang bật: mọi lời gọi AI SEO bị chặn dù cấu hình thế nào.</p>}
      </Card>

      <Card className="p-5">
        <p className="text-xs font-semibold text-ink-500 uppercase">Ngân sách AI SEO tháng này</p>
        {available ? <>
          <p className="mt-2 text-2xl font-black text-ink-900 tabular-nums">{usd(budget.spentUsd)} <span className="text-base font-semibold text-ink-500">/ {usd(budget.budgetUsd)}</span></p>
          <div className="mt-3 h-2 rounded-full bg-ink-100" role="img" aria-label={`Đã dùng ${usd(budget.spentUsd)} trên ${usd(budget.budgetUsd)}`}>
            <div className="h-2 rounded-full bg-brand-600" style={{ width: `${budget.budgetUsd > 0 ? Math.min(100, budget.spentUsd / budget.budgetUsd * 100) : 0}%` }} />
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
            <dt className="text-ink-500">Còn lại</dt><dd className="text-right font-semibold tabular-nums">{usd(budget.remainingUsd)}</dd>
            <dt className="text-ink-500">Lượt gọi</dt><dd className="text-right tabular-nums">{budget.requests}</dd>
            <dt className="text-ink-500">Đang giữ chỗ</dt><dd className="text-right tabular-nums">{budget.reservedOpen}</dd>
          </dl>
          <p className="mt-3 text-xs leading-5 text-ink-500">Chi phí ước tính theo bảng giá trong code, không phải hoá đơn OpenAI. Tính từ {localTime(budget.monthStart, settings.timezone)} ({settings.timezone}).</p>
        </> : <p className="mt-3 text-sm text-ink-600">Chưa có số liệu vì database chưa sẵn sàng.</p>}
      </Card>

      <Card className="p-5">
        <p className="text-xs font-semibold text-ink-500 uppercase">Dừng khẩn cấp</p>
        <p className="mt-2 mb-4 text-sm text-ink-700">{stopped ? "Mọi lời gọi AI SEO mới đang bị chặn trước khi tới OpenAI." : "Bấm để chặn ngay mọi lời gọi AI SEO mới."}</p>
        <EmergencyStopButton stopped={settings.emergency_stop} disabled={!available} />
      </Card>
    </div>


    <Card className="mt-5 p-5">
      <h2 className="text-base font-bold text-ink-900">SEO Intelligence</h2>
      {intelMissing ? <p className="mt-2 text-sm text-ink-600">Chưa áp dụng migration giai đoạn 3 (20270116_ai_seo_phase3.sql), nên chưa có keyword, cluster hay brief.</p> : (
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm md:grid-cols-6">
          <div><dt className="text-ink-500">Keyword</dt><dd className="text-xl font-black tabular-nums">{keywords.rows.length}</dd></div>
          <div><dt className="text-ink-500">Đã duyệt</dt><dd className="text-xl font-black tabular-nums">{count(keywords.rows, (k) => k.editorial_status === "approved")}</dd></div>
          <div><dt className="text-ink-500">Cluster</dt><dd className="text-xl font-black tabular-nums">{clusters.rows.length}</dd></div>
          <div><dt className="text-ink-500">Brief</dt><dd className="text-xl font-black tabular-nums">{briefs.rows.length}</dd></div>
          <div><dt className="text-ink-500">Chờ duyệt</dt><dd className="text-xl font-black tabular-nums">{count(briefs.rows, (b) => b.review_state === "submitted")}</dd></div>
          <div><dt className="text-ink-500">Brief đã duyệt</dt><dd className="text-xl font-black tabular-nums">{count(briefs.rows, (b) => b.review_state === "approved")}</dd></div>
        </dl>
      )}
    </Card>
    <Card className="mt-5 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold text-ink-900">Lỗi gần đây</h2>
        <Link href="/crm/seo/usage" className="text-sm font-semibold text-brand-700 hover:underline">Xem toàn bộ nhật ký</Link>
      </div>
      {errors.length === 0
        ? <p className="mt-3 text-sm text-ink-600">{available ? "Chưa có lỗi nào trong tháng này." : "Chưa có dữ liệu."}</p>
        : <div className="mt-3 overflow-x-auto"><table className="w-full text-sm">
          <thead><tr className="text-left text-ink-500"><th scope="col" className="py-2">Thời điểm</th><th scope="col">Tính năng</th><th scope="col">Model</th><th scope="col">Lý do</th></tr></thead>
          <tbody>{errors.map((row) => <tr key={row.request_id} className="border-t border-ink-100">
            <td className="py-2 whitespace-nowrap">{localTime(row.created_at, settings.timezone)}</td>
            <td><code>{row.feature}</code></td>
            <td>{row.model}</td>
            <td>{ERROR_LABELS[row.error_code ?? ""] ?? row.error_code ?? "Không rõ"}</td>
          </tr>)}</tbody>
        </table></div>}
    </Card>
  </>;
}
