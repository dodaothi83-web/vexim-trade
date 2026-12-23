import Link from "next/link";

import { requirePagePermission } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui";
import { ActionForm, BriefGenerator, CsvImporter } from "@/app/crm/seo/intel-client";
import {
  addKeywordAction, estimateBriefAction, generateBriefAction, importCsvAction, previewCsvAction, updateKeywordAction,
} from "@/app/crm/seo/intel-actions";
import { Phase3MigrationNotice, SeoNav } from "@/app/crm/seo/seo-nav";
import {
  EDITORIAL_STATUSES, filterKeywords, groupNearDuplicates, INTENT_LABELS, KEYWORD_FORMATS, KEYWORD_INTENTS, STATUS_LABELS, type KeywordRecord,
} from "@/lib/seo-agent/keywords";
import { BRIEF_ALLOWED_KEYWORD_STATUSES } from "@/lib/seo-agent/brief-engine";
import { listBriefs, listClusters, listKeywords } from "@/lib/seo-agent/phase3-store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Keywords | AI SEO Manager", robots: { index: false, follow: false } };

type Search = { category?: string; priority?: string; intent?: string; status?: string; q?: string };

function KeywordFields({ k, categories, clusters }: { k?: KeywordRecord; categories: Array<{ id: string; label: string }>; clusters: Array<{ id: string; name: string }> }) {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <label className="block md:col-span-2"><span className="label">Truy vấn *</span><input name="query" className="input" required maxLength={200} defaultValue={k?.query} /></label>
      <label className="block"><span className="label">Mã chủ đề</span><input name="topic_id" className="input" placeholder="C11" maxLength={4} defaultValue={k?.topic_id ?? ""} /></label>
      <label className="block"><span className="label">Định dạng</span><select name="format" className="input" defaultValue={k?.format ?? "guide"}>{KEYWORD_FORMATS.map((f) => <option key={f}>{f}</option>)}</select></label>
      <label className="block"><span className="label">Ý định</span><select name="intent" className="input" defaultValue={k?.intent ?? ""}>
        {!k && <option value="">Tự gợi ý</option>}{KEYWORD_INTENTS.map((i) => <option key={i} value={i}>{INTENT_LABELS[i]}</option>)}</select></label>
      <label className="block"><span className="label">Ưu tiên</span><select name="priority" className="input" defaultValue={k?.priority ? String(k.priority) : ""}><option value="">Chưa xếp</option><option value="1">1 (cao)</option><option value="2">2</option><option value="3">3</option></select></label>
      <label className="block"><span className="label">Ngôn ngữ</span><input name="language" className="input" defaultValue={k?.language ?? "en"} maxLength={2} /></label>
      <label className="block"><span className="label">Quốc gia mục tiêu</span><input name="target_country" className="input" placeholder="DE (để trống = không nhắm)" maxLength={2} defaultValue={k?.target_country ?? ""} /></label>
      <label className="block"><span className="label">Danh mục</span><select name="category_id" className="input" defaultValue={k?.category_id ?? ""}><option value="">—</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
      <label className="block md:col-span-2"><span className="label">Câu hỏi của người mua</span><input name="buyer_question" className="input" maxLength={400} defaultValue={k?.buyer_question ?? ""} /></label>
      <label className="block"><span className="label">CTA</span><input name="cta_label" className="input" maxLength={120} defaultValue={k?.cta_label ?? ""} /></label>
      <label className="block md:col-span-3"><span className="label">Bằng chứng cần có</span><input name="required_evidence" className="input" maxLength={600} defaultValue={k?.required_evidence ?? ""} /></label>
      {k && <>
        <label className="block"><span className="label">Trạng thái biên tập</span><select name="editorial_status" className="input" defaultValue={k.editorial_status}>{EDITORIAL_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}</select></label>
        <label className="block"><span className="label">Cluster</span><select name="cluster_id" className="input" defaultValue={k.cluster_id ?? ""}><option value="">—</option>{clusters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="block"><span className="label">Vai trò trong cluster</span><select name="cluster_role" className="input" defaultValue={k.cluster_role ?? "supporting"}><option value="supporting">Bài hỗ trợ</option><option value="pillar">Trụ cột</option></select></label>
        <label className="block md:col-span-3"><span className="label">URL đích có sẵn (bắt buộc với dạng update khi duyệt)</span><input name="assigned_url" className="input" placeholder="https://www.veximtrade.com/…" maxLength={500} defaultValue={k.assigned_url ?? ""} /></label>
      </>}
      <label className="block md:col-span-3"><span className="label">Ghi chú</span><input name="notes" className="input" maxLength={2000} defaultValue={k?.notes ?? ""} /></label>
    </div>
  );
}

export default async function SeoKeywordsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requirePagePermission("seo.manage", "/crm/dashboard");
  const filters = await searchParams;
  const [keywords, clusters, briefs, categories] = await Promise.all([listKeywords(), listClusters(), listBriefs(), getStore().listCategories({ publishedOnly: true })]);
  const catOptions = categories.map((c) => ({ id: c.id, label: c.name_i18n?.vi || c.name_i18n?.en || c.slug, slug: c.slug })).sort((a, b) => a.label.localeCompare(b.label, "vi"));
  const catLabel = new Map(catOptions.map((c) => [c.id, c.label]));
  const rows = filterKeywords(keywords.rows, filters);
  const groups = groupNearDuplicates(keywords.rows);
  const latestBrief = new Map<string, { id: string; revision: number; status: string; review_state: string }>();
  for (const b of briefs.rows) if ((latestBrief.get(b.keyword_id)?.revision ?? 0) < b.revision) latestBrief.set(b.keyword_id, b);
  const counts = Object.fromEntries(EDITORIAL_STATUSES.map((s) => [s, keywords.rows.filter((k) => k.editorial_status === s).length]));
  const missing = keywords.migrationMissing;

  return <>
    <PageHeader title="Keywords" sub="Chủ đề ứng viên cho nội dung SEO. Không có search volume, độ khó hay CPC: hệ thống chưa nối nguồn số liệu nào nên không hiển thị số đoán. Keyword nhập vào luôn là Ứng viên cho tới khi người biên tập duyệt." />
    <SeoNav current="/crm/seo/keywords" />
    {missing && <Phase3MigrationNotice />}
    {keywords.error && <Card className="mb-5 border-red-200 bg-red-50 p-5 text-sm text-red-900">{keywords.error}</Card>}

    <div className="mb-5 flex flex-wrap gap-2 text-sm">
      <span className="rounded-full bg-ink-100 px-3 py-1">Tổng <b>{keywords.rows.length}</b></span>
      {EDITORIAL_STATUSES.map((s) => <span key={s} className="rounded-full bg-ink-50 px-3 py-1">{STATUS_LABELS[s]} <b>{counts[s]}</b></span>)}
    </div>

    <div className="grid gap-5">
      <Card className="p-5">
        <h2 className="text-base font-bold text-ink-900">Nhập CSV (xem trước, chọn từng dòng)</h2>
        <div className="mt-3">{missing ? <p className="text-sm text-ink-600">Cần migration giai đoạn 3 để nhập.</p> : <CsvImporter preview={previewCsvAction} importRows={importCsvAction} />}</div>
      </Card>
      <Card className="p-5">
        <h2 className="text-base font-bold text-ink-900">Thêm keyword</h2>
        {missing ? <p className="mt-3 text-sm text-ink-600">Cần migration giai đoạn 3 để thêm.</p> :
          <ActionForm action={addKeywordAction} submitLabel="Thêm (Ứng viên)" className="mt-3" resetOnSuccess><KeywordFields categories={catOptions} clusters={clusters.rows} /></ActionForm>}
      </Card>
    </div>

    {groups.length > 0 && (
      <Card className="mt-5 p-5">
        <h2 className="text-base font-bold text-ink-900">Nhóm gần trùng ({groups.length})</h2>
        <p className="hint">Truy vấn cùng ngôn ngữ có nhiều từ chung. Cân nhắc gộp về một keyword hoặc phân biệt rõ ý định.</p>
        <ul className="mt-2 space-y-1 text-sm">{groups.map((g) => <li key={g[0].id}>{g.map((k) => `${k.topic_id ? `${k.topic_id} · ` : ""}${k.query}`).join("  ↔  ")}</li>)}</ul>
      </Card>
    )}

    <Card className="mt-5 p-5">
      <form className="flex flex-wrap items-end gap-3" method="get">
        <label className="block"><span className="label">Tìm</span><input name="q" className="input" defaultValue={filters.q ?? ""} placeholder="truy vấn hoặc mã" /></label>
        <label className="block"><span className="label">Danh mục</span><select name="category" className="input" defaultValue={filters.category ?? ""}><option value="">Tất cả</option><option value="none">Chưa gán</option>{catOptions.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <label className="block"><span className="label">Ưu tiên</span><select name="priority" className="input" defaultValue={filters.priority ?? ""}><option value="">Tất cả</option><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="none">Chưa xếp</option></select></label>
        <label className="block"><span className="label">Ý định</span><select name="intent" className="input" defaultValue={filters.intent ?? ""}><option value="">Tất cả</option>{KEYWORD_INTENTS.map((i) => <option key={i} value={i}>{INTENT_LABELS[i]}</option>)}</select></label>
        <label className="block"><span className="label">Trạng thái</span><select name="status" className="input" defaultValue={filters.status ?? ""}><option value="">Tất cả</option>{EDITORIAL_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}</select></label>
        <button className="btn btn-soft" type="submit">Lọc</button>
        <Link className="btn btn-ghost" href="/crm/seo/keywords">Bỏ lọc</Link>
      </form>
      <p className="mt-3 text-sm text-ink-600">{rows.length} keyword khớp bộ lọc.</p>
      <ul className="mt-3 divide-y divide-ink-100">
        {rows.map((k) => {
          const brief = latestBrief.get(k.id);
          return (
            <li key={k.id} className="py-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-ink-900">{k.topic_id && <span className="mr-2 rounded bg-ink-100 px-1.5 text-xs">{k.topic_id}</span>}{k.query}</p>
                  <p className="text-xs text-ink-500">
                    {STATUS_LABELS[k.editorial_status]} · {INTENT_LABELS[k.intent]} · {k.format} · {k.language}{k.target_country ? `/${k.target_country}` : ""} · ưu tiên {k.priority ?? "—"} · {k.category_id ? catLabel.get(k.category_id) ?? "danh mục ẩn" : "chưa gán danh mục"}
                    {k.assigned_url ? ` · đích: ${k.assigned_url}` : ""}
                  </p>
                  {k.buyer_question && <p className="mt-1 text-sm text-ink-700">{k.buyer_question}</p>}
                  {brief && <p className="mt-1 text-xs"><Link className="text-brand-700 underline" href={`/crm/seo/briefs/${brief.id}`}>Brief r{brief.revision}: {brief.status} · {brief.review_state}</Link></p>}
                </div>
                {(BRIEF_ALLOWED_KEYWORD_STATUSES as readonly string[]).includes(k.editorial_status) && !missing
                  ? <BriefGenerator keywordId={k.id} estimate={estimateBriefAction} generate={generateBriefAction} />
                  : <span className="text-xs text-ink-500">Duyệt keyword trước khi tạo brief.</span>}
              </div>
              {!missing && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm text-brand-700">Sửa / duyệt</summary>
                  <ActionForm action={updateKeywordAction.bind(null, k.id)} submitLabel="Lưu" className="mt-3"><KeywordFields k={k} categories={catOptions} clusters={clusters.rows} /></ActionForm>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  </>;
}
