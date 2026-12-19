import Link from "next/link";
import { notFound } from "next/navigation";

import { requirePagePermission } from "@/lib/auth/session";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui";
import { ReviewControls } from "@/app/crm/seo/intel-client";
import { reviewBriefAction, submitBriefAction } from "@/app/crm/seo/intel-actions";
import { localTime, SeoNav } from "@/app/crm/seo/seo-nav";
import type { Brief, Issue } from "@/lib/seo-agent/brief";
import { getBrief, getKeyword, listBriefs } from "@/lib/seo-agent/phase3-store";
import { readSeoSettings } from "@/lib/seo-agent/store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Brief | AI SEO Manager", robots: { index: false, follow: false } };

type SourceCtx = { id: string; kind: string; url: string; locator: string; facts: Record<string, unknown> | null };
type ClaimEvidence = { index: number; source_id: string; quote: string; found: boolean };

const REVIEW: Record<string, string> = { draft: "Bản nháp", submitted: "Chờ duyệt", approved: "Đã duyệt", rejected: "Từ chối" };

export default async function SeoBriefPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePagePermission("seo.manage", "/crm/dashboard");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const brief = await getBrief(id).catch(() => null);
  if (!brief) notFound();
  const [keyword, all, { settings }] = await Promise.all([getKeyword(brief.keyword_id), listBriefs(), readSeoSettings()]);
  const revisions = all.rows.filter((b) => b.keyword_id === brief.keyword_id).sort((a, b) => b.revision - a.revision);
  const payload = brief.payload as unknown as Brief;
  const validation = brief.validation as { review_outcome?: string; issues?: Issue[]; claim_evidence?: ClaimEvidence[]; model_status?: string };
  const ctx = brief.context as { sources?: SourceCtx[]; duplicate?: Record<string, unknown>; isolated_sources?: Array<{ url: string; reason: string }>; internal_links?: Array<{ url: string; title: string }>; buyer_question?: string | null };
  const sourceCtx = new Map((ctx.sources ?? []).map((s) => [s.id, s]));
  const evidence = new Map((validation.claim_evidence ?? []).map((c) => [c.index, c]));
  const issues = validation.issues ?? [];

  return <>
    <PageHeader title={`Brief ${brief.topic_id ?? ""} · revision ${brief.revision}`} sub={keyword?.query ?? ""} />
    <SeoNav current="/crm/seo/briefs" />
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="space-y-5 lg:col-span-2">
        <Card className="p-5">
          <p className="text-xs uppercase text-ink-500">Câu hỏi của người mua</p>
          <p className="mt-1 text-lg font-semibold text-ink-900">{ctx.buyer_question ?? payload.decision}</p>
          <dl className="mt-4 grid gap-2 text-sm md:grid-cols-2">
            <div><dt className="text-ink-500">Người đọc</dt><dd>{payload.buyer}</dd></div>
            <div><dt className="text-ink-500">Quyết định cần đưa ra</dt><dd>{payload.decision}</dd></div>
            <div className="md:col-span-2"><dt className="text-ink-500">H1</dt><dd className="font-semibold">{payload.h1}</dd></div>
            <div className="md:col-span-2"><dt className="text-ink-500">Truy vấn liên quan</dt><dd>{payload.related_queries.join(" · ") || "—"}</dd></div>
            <div><dt className="text-ink-500">Trang danh mục</dt><dd><a className="underline" href={payload.category_url} target="_blank" rel="noreferrer">{payload.category_url}</a></dd></div>
            <div><dt className="text-ink-500">Trang có sẵn (UPDATE)</dt><dd>{payload.existing_url ? <a className="underline" href={payload.existing_url} target="_blank" rel="noreferrer">{payload.existing_url}</a> : "—"}</dd></div>
            <div className="md:col-span-2"><dt className="text-ink-500">CTA</dt><dd>{payload.cta.label} → {payload.cta.url}</dd></div>
          </dl>
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-bold text-ink-900">Dàn ý (H2)</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">{payload.outline.map((o, i) => <li key={i}><b>{o.heading}</b> <span className="text-ink-600">— {o.answer_goal}</span></li>)}</ol>
          {payload.outline.length === 0 && <p className="text-sm text-ink-500">Chưa có dàn ý.</p>}
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-bold text-ink-900">Claim và bằng chứng</h2>
          <ul className="mt-3 space-y-3">{payload.claims.map((c, i) => {
            const ev = evidence.get(i);
            const src = sourceCtx.get(c.source_id);
            const claimIssues = issues.filter((x) => x.claim === i);
            return (
              <li key={i} className="grid gap-3 rounded-lg border border-ink-100 p-3 md:grid-cols-2">
                <div><p className="text-sm font-semibold text-ink-900">{c.statement}</p><p className="text-xs text-ink-500">Phạm vi: {c.scope}</p>
                  {claimIssues.map((x, j) => <p key={j} className={`mt-1 text-xs ${x.severity === "block" ? "text-red-700" : "text-amber-800"}`}>{x.message}</p>)}</div>
                <div className="rounded bg-ink-50 p-2 text-xs">
                  <p><b>{c.source_id}</b> · {src ? <a className="underline" href={src.url} target="_blank" rel="noreferrer">{src.locator}</a> : "nguồn không có"} · {payload.sources.find((s) => s.id === c.source_id)?.state ?? "—"}</p>
                  {ev && <p className={`mt-1 ${ev.found ? "text-emerald-800" : "text-red-700"}`}>“{ev.quote}” {ev.found ? "(đã đối chiếu)" : "(không tìm thấy trong nguồn)"}</p>}
                </div>
              </li>
            );
          })}</ul>
          {payload.claims.length === 0 && <p className="text-sm text-ink-500">Chưa có claim nào có bằng chứng.</p>}
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-bold text-ink-900">Nguồn</h2>
          <ul className="mt-2 space-y-1 text-sm">{payload.sources.map((s) => <li key={s.id}><b>{s.id}</b> · <a className="underline" href={s.url} target="_blank" rel="noreferrer">{s.locator}</a> · {s.state} · truy cập {s.accessed}</li>)}</ul>
          {(ctx.isolated_sources ?? []).length > 0 && <div className="mt-3 text-sm text-amber-900"><p className="font-semibold">Nguồn bị cách ly</p>{ctx.isolated_sources!.map((s) => <p key={s.url}>{s.url}: {s.reason}</p>)}</div>}
        </Card>
      </div>

      <div className="space-y-5">
        <Card className="p-5">
          <p className="text-xs uppercase text-ink-500">Trạng thái brief</p>
          <p className="mt-1 text-2xl font-black">{brief.status}</p>
          <p className="text-sm text-ink-600">Kiểm duyệt máy chủ: <b>{validation.review_outcome ?? "—"}</b>{validation.model_status && validation.model_status !== brief.status ? ` (AI đề xuất ${validation.model_status})` : ""}</p>
          <p className="mt-1 text-sm">Duyệt: <b>{REVIEW[brief.review_state]}</b></p>
          {payload.blockers.length > 0 && <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950"><p className="font-semibold">Lý do dừng</p><ul className="list-disc pl-4">{payload.blockers.map((b) => <li key={b}>{b}</li>)}</ul></div>}
          <div className="mt-4"><ReviewControls id={brief.id} state={brief.review_state} canApprove={brief.status !== "HOLD"} submit={submitBriefAction} review={reviewBriefAction} /></div>
          {brief.review_note && <p className="mt-3 text-sm text-ink-700">Ghi chú: {brief.review_note}</p>}
          <p className="mt-3 text-xs text-ink-500">Không có nút xuất bản: brief không bao giờ tự thành bài viết.</p>
        </Card>
        <Card className="p-5 text-xs text-ink-600">
          <p>KB {brief.kb_version} · prompt {brief.prompt_version}</p>
          <p className="break-all">prompt_hash {brief.prompt_hash.slice(0, 16)}… · evidence {brief.evidence_hash?.slice(0, 16) ?? "—"}…</p>
          <p>Model {brief.model ?? "—"} · tạo {localTime(brief.created_at, settings.timezone)}</p>
          {brief.reviewed_at && <p>Duyệt lúc {localTime(brief.reviewed_at, settings.timezone)}</p>}
          {issues.length > 0 && <details className="mt-2"><summary className="cursor-pointer">Tất cả kết quả kiểm tra ({issues.length})</summary><ul className="mt-1 list-disc pl-4">{issues.map((x, i) => <li key={i}>[{x.severity}] {x.code}{x.case ? ` (ca 08 #${x.case})` : ""}: {x.message}</li>)}</ul></details>}
        </Card>
        <Card className="p-5">
          <p className="text-sm font-semibold">Các revision</p>
          <ul className="mt-1 text-sm">{revisions.map((r) => <li key={r.id}>{r.id === brief.id ? <b>r{r.revision}</b> : <Link className="underline" href={`/crm/seo/briefs/${r.id}`}>r{r.revision}</Link>} · {r.status} · {REVIEW[r.review_state]}</li>)}</ul>
        </Card>
      </div>
    </div>
  </>;
}
