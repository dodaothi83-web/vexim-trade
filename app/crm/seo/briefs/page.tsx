import Link from "next/link";

import { requirePagePermission } from "@/lib/auth/session";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui";
import { localTime, Phase3MigrationNotice, SeoNav } from "@/app/crm/seo/seo-nav";
import { listBriefs, listJobs, listKeywords } from "@/lib/seo-agent/phase3-store";
import { readSeoSettings } from "@/lib/seo-agent/store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Content Briefs | AI SEO Manager", robots: { index: false, follow: false } };

const REVIEW: Record<string, string> = { draft: "Bản nháp", submitted: "Chờ duyệt", approved: "Đã duyệt", rejected: "Từ chối" };
const STATUS_TONE: Record<string, string> = { READY: "bg-emerald-100 text-emerald-800", UPDATE: "bg-sky-100 text-sky-800", HOLD: "bg-amber-100 text-amber-900" };

export default async function SeoBriefsPage({ searchParams }: { searchParams: Promise<{ status?: string; review?: string }> }) {
  await requirePagePermission("seo.manage", "/crm/dashboard");
  const f = await searchParams;
  const [briefs, keywords, jobs, { settings }] = await Promise.all([listBriefs(), listKeywords(), listJobs(), readSeoSettings()]);
  const kw = new Map(keywords.rows.map((k) => [k.id, k]));
  const rows = briefs.rows.filter((b) => (!f.status || b.status === f.status) && (!f.review || b.review_state === f.review));
  const blockedJobs = jobs.rows.filter((j) => j.status === "blocked" || j.status === "failed").slice(0, 10);

  return <>
    <PageHeader title="Content Briefs" sub="Brief do AI lập theo hợp đồng 05-Brief.schema.json, đã được máy chủ kiểm tra. READY chỉ nghĩa là sẵn sàng cho người duyệt. Duyệt brief không tạo hay xuất bản bài viết." />
    <SeoNav current="/crm/seo/briefs" />
    {briefs.migrationMissing && <Phase3MigrationNotice />}
    <p className="mb-4 text-sm text-ink-600">Tạo brief bằng nút &quot;Tạo brief…&quot; ở từng keyword đã duyệt trong trang <Link className="underline" href="/crm/seo/keywords?status=approved">Keywords</Link>.</p>
    <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
      <label className="block"><span className="label">Trạng thái brief</span><select name="status" className="input" defaultValue={f.status ?? ""}><option value="">Tất cả</option><option>READY</option><option>UPDATE</option><option>HOLD</option></select></label>
      <label className="block"><span className="label">Duyệt</span><select name="review" className="input" defaultValue={f.review ?? ""}><option value="">Tất cả</option>{Object.entries(REVIEW).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <button className="btn btn-soft" type="submit">Lọc</button>
    </form>
    <Card className="overflow-x-auto p-5">
      {rows.length === 0 ? <p className="text-sm text-ink-600">Chưa có brief nào.</p> : (
        <table className="w-full text-sm">
          <thead><tr className="text-left text-ink-500"><th scope="col" className="py-2">Keyword</th><th scope="col">Revision</th><th scope="col">Trạng thái</th><th scope="col">Kiểm duyệt máy chủ</th><th scope="col">Duyệt</th><th scope="col">Tạo lúc</th></tr></thead>
          <tbody>{rows.map((b) => {
            const k = kw.get(b.keyword_id);
            const outcome = String((b.validation as { review_outcome?: string }).review_outcome ?? "—");
            return (
              <tr key={b.id} className="border-t border-ink-100">
                <td className="py-2"><Link className="font-semibold text-brand-700 hover:underline" href={`/crm/seo/briefs/${b.id}`}>{b.topic_id ? `${b.topic_id} · ` : ""}{k?.query ?? b.keyword_id}</Link></td>
                <td>r{b.revision}</td>
                <td><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_TONE[b.status]}`}>{b.status}</span></td>
                <td>{outcome}</td>
                <td>{REVIEW[b.review_state]}</td>
                <td className="whitespace-nowrap">{localTime(b.created_at, settings.timezone)}</td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
    </Card>
    {blockedJobs.length > 0 && (
      <Card className="mt-5 p-5">
        <h2 className="text-base font-bold text-ink-900">Lần tạo bị chặn hoặc lỗi gần đây</h2>
        <p className="hint">Brief có lỗi nghiêm trọng không được lưu. Chỉ ghi mã lỗi, không ghi nội dung riêng.</p>
        <ul className="mt-2 space-y-1 text-sm">{blockedJobs.map((j) => {
          const issues = ((j.error_detail as { issues?: Array<{ code: string; message: string }> } | null)?.issues ?? []);
          return <li key={j.id}>{localTime(j.started_at, settings.timezone)} · {kw.get(j.keyword_id)?.query ?? j.keyword_id} · <b>{j.status}</b> ({j.error_code ?? "—"}){issues.length > 0 && <span className="block text-xs text-ink-600">{issues.map((i) => i.message).join(" ")}</span>}</li>;
        })}</ul>
      </Card>
    )}
  </>;
}
