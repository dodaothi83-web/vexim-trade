import Link from "next/link";

import { requirePagePermission } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { blogPostPath, getBlogCategory } from "@/lib/blog/blog-categories";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui";
import { ActionButton, ActionForm } from "@/app/crm/seo/intel-client";
import { deleteClusterAction, saveClusterAction } from "@/app/crm/seo/intel-actions";
import { Phase3MigrationNotice, SeoNav } from "@/app/crm/seo/seo-nav";
import { buildClusterView, suggestClustersFromKeywords, type ClusterRecord } from "@/lib/seo-agent/clusters";
import { analyzeInventory } from "@/lib/seo-agent/inventory";
import { STATUS_LABELS } from "@/lib/seo-agent/keywords";
import { listClusters, listKeywords } from "@/lib/seo-agent/phase3-store";
import { KB_INDUSTRIES } from "@/lib/seo-kb";

export const dynamic = "force-dynamic";
export const metadata = { title: "Topic Clusters | AI SEO Manager", robots: { index: false, follow: false } };

function ClusterFields({ c, categories }: { c?: ClusterRecord; categories: Array<{ id: string; label: string }> }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <label className="block"><span className="label">Tên *</span><input name="name" className="input" required maxLength={160} defaultValue={c?.name} /></label>
      <label className="block"><span className="label">Slug</span><input name="slug" className="input" maxLength={80} defaultValue={c?.slug} placeholder="tự tạo từ tên" /></label>
      <label className="block"><span className="label">Danh mục</span><select name="category_id" className="input" defaultValue={c?.category_id ?? ""}><option value="">—</option>{categories.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
      <label className="block"><span className="label">Trang trụ cột (URL công khai)</span><input name="pillar_url" className="input" maxLength={500} defaultValue={c?.pillar_url ?? ""} placeholder="https://www.veximtrade.com/products/…" /></label>
      <label className="block md:col-span-2"><span className="label">Ghi chú</span><input name="notes" className="input" maxLength={2000} defaultValue={c?.notes ?? ""} /></label>
    </div>
  );
}

export default async function SeoClustersPage() {
  await requirePagePermission("seo.manage", "/crm/dashboard");
  const store = getStore();
  const [clusters, keywords, posts, categories] = await Promise.all([listClusters(), listKeywords(), store.listPosts({ status: "published" }), store.listCategories({ publishedOnly: true })]);
  const catOptions = categories.map((c) => ({ id: c.id, label: c.name_i18n?.vi || c.name_i18n?.en || c.slug }));
  const inventory = analyzeInventory(posts, {
    pathOf: blogPostPath, languageOf: (c) => getBlogCategory(c)?.lang ?? "en",
    categories: categories.map((c) => ({ id: c.id, slug: c.slug, name: c.name_i18n?.en || c.slug })),
    keywords: keywords.rows.map((k) => ({ id: k.id, query: k.query, topic_id: k.topic_id, language: k.language, assigned_url: k.assigned_url })),
    now: new Date(),
    // Bài Tin tức luôn có khối ArticleCta trỏ /rfq ở cuối (components/blog/article-cta.tsx).
    templatePaths: (c) => (c === "tin-tuc" ? ["/rfq"] : []),
  });
  const views = clusters.rows.map((c) => buildClusterView(c, keywords.rows, inventory));
  const suggestions = suggestClustersFromKeywords(keywords.rows, KB_INDUSTRIES).filter((s) => !clusters.rows.some((c) => c.slug === s.slug));
  const unclustered = keywords.rows.filter((k) => !k.cluster_id && k.editorial_status !== "rejected").length;
  const missing = clusters.migrationMissing;

  return <>
    <PageHeader title="Topic Clusters" sub="Mỗi cluster có một trang trụ cột (thường là trang danh mục) và các chủ đề hỗ trợ. Độ phủ tính theo keyword đã có bài hoặc URL đích. Gợi ý liên kết chỉ để người biên tập thêm tay." />
    <SeoNav current="/crm/seo/clusters" />
    {missing && <Phase3MigrationNotice />}
    <p className="mb-4 text-sm text-ink-600">{clusters.rows.length} cluster · {unclustered} keyword chưa thuộc cluster nào (gán ở trang <Link className="underline" href="/crm/seo/keywords">Keywords</Link>).</p>

    {!missing && suggestions.length > 0 && (
      <Card className="mb-5 p-5">
        <h2 className="text-base font-bold text-ink-900">Gợi ý từ KB</h2>
        <p className="hint">Theo ngành trong KB v1.0 và URL danh mục tham chiếu của keyword đã nhập. Bấm để tạo; không có gì được tạo tự động.</p>
        <ul className="mt-3 space-y-3">{suggestions.map((s) => (
          <li key={s.slug} className="flex flex-wrap items-center gap-3 text-sm">
            <span><b>{s.name}</b> · trụ cột {s.pillar_url} · {s.topics} keyword sẽ được gán</span>
            <ActionForm action={saveClusterAction} submitLabel="Tạo cluster này">
              <input type="hidden" name="name" value={s.name} /><input type="hidden" name="slug" value={s.slug} /><input type="hidden" name="pillar_url" value={s.pillar_url} /><input type="hidden" name="assign_topic_prefix" value={s.code} />
            </ActionForm>
          </li>
        ))}</ul>
      </Card>
    )}

    <div className="space-y-5">
      {views.map((v) => (
        <Card key={v.cluster.id} className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-ink-900">{v.cluster.name}</h2>
              <p className="text-sm text-ink-600">Trụ cột: {v.pillar.url ? <a className="underline" href={v.pillar.url} target="_blank" rel="noreferrer">{v.pillar.url}</a> : <span className="text-amber-700">chưa đặt</span>}</p>
            </div>
            <div className="text-right"><p className="text-2xl font-black tabular-nums">{v.coverage.percent}%</p><p className="text-xs text-ink-500">{v.coverage.covered}/{v.coverage.total} chủ đề có trang</p></div>
          </div>
          <ul className="mt-4 border-l-2 border-ink-200 pl-4" aria-label="Cây chủ đề">
            {v.topics.map((t) => (
              <li key={t.keyword.id} className="relative py-1.5 text-sm">
                <span className={`mr-2 inline-block h-2 w-2 rounded-full ${t.covered ? "bg-emerald-500" : "bg-amber-500"}`} aria-hidden />
                {t.keyword.cluster_role === "pillar" && <span className="mr-1 rounded bg-brand-100 px-1 text-xs text-brand-800">trụ cột</span>}
                {t.keyword.topic_id && <span className="mr-1 text-xs text-ink-500">{t.keyword.topic_id}</span>}
                <b>{t.keyword.query}</b> <span className="text-xs text-ink-500">({STATUS_LABELS[t.keyword.editorial_status]})</span>
                {t.posts.length > 0 && <ul className="ml-5 text-xs text-ink-600">{t.posts.map((p) => <li key={p.id}>↳ <a className="underline" href={p.url} target="_blank" rel="noreferrer">{p.title}</a></li>)}</ul>}
                {!t.covered && <span className="ml-2 text-xs text-amber-700">chưa có trang</span>}
              </li>
            ))}
            {v.topics.length === 0 && <li className="text-sm text-ink-500">Chưa có keyword nào.</li>}
          </ul>
          {v.linkSuggestions.length > 0 && (
            <details className="mt-3"><summary className="cursor-pointer text-sm text-brand-700">Gợi ý liên kết nội bộ ({v.linkSuggestions.length})</summary>
              <ul className="mt-2 space-y-1 text-xs">{v.linkSuggestions.map((l, i) => <li key={i}>{l.fromTitle} → {l.toUrl} <span className="text-ink-500">({l.reason})</span></li>)}</ul></details>
          )}
          {!missing && (
            <details className="mt-3"><summary className="cursor-pointer text-sm text-brand-700">Sửa cluster</summary>
              <ActionForm action={saveClusterAction} submitLabel="Lưu" className="mt-3"><input type="hidden" name="_id" value={v.cluster.id} /><ClusterFields c={v.cluster} categories={catOptions} /></ActionForm>
              <div className="mt-3"><ActionButton action={deleteClusterAction.bind(null, v.cluster.id)} label="Xoá cluster" tone="btn-danger" confirmText="Xoá cluster? Keyword và bài viết giữ nguyên, chỉ bỏ gán cluster." /></div>
            </details>
          )}
        </Card>
      ))}
    </div>

    {!missing && (
      <Card className="mt-5 p-5">
        <h2 className="text-base font-bold text-ink-900">Tạo cluster</h2>
        <ActionForm action={saveClusterAction} submitLabel="Tạo cluster" className="mt-3" resetOnSuccess><ClusterFields categories={catOptions} /></ActionForm>
      </Card>
    )}
  </>;
}
