import Link from "next/link";

import { requirePagePermission } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { blogPostPath, getBlogCategory } from "@/lib/blog/blog-categories";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui";
import { SeoNav } from "@/app/crm/seo/seo-nav";
import { ACTION_LABELS, analyzeInventory, summarizeInventory, type InventoryAction } from "@/lib/seo-agent/inventory";
import { INTENT_LABELS } from "@/lib/seo-agent/keywords";
import { listKeywords } from "@/lib/seo-agent/phase3-store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kiểm kê nội dung | AI SEO Manager", robots: { index: false, follow: false } };

const ACTIONS: InventoryAction[] = ["KEEP", "OPTIMIZE", "EXPAND", "MERGE", "REVIEW"];
const TONE: Record<InventoryAction, string> = {
  KEEP: "bg-emerald-100 text-emerald-800", OPTIMIZE: "bg-sky-100 text-sky-800", EXPAND: "bg-indigo-100 text-indigo-800",
  MERGE: "bg-amber-100 text-amber-900", REVIEW: "bg-red-100 text-red-800",
};

export default async function SeoInventoryPage({ searchParams }: { searchParams: Promise<{ action?: string; lang?: string }> }) {
  await requirePagePermission("seo.manage", "/crm/dashboard");
  const f = await searchParams;
  const store = getStore();
  const [posts, categories, keywords] = await Promise.all([store.listPosts({ status: "published" }), store.listCategories({ publishedOnly: true }), listKeywords()]);
  const rows = analyzeInventory(posts, {
    pathOf: blogPostPath,
    languageOf: (c) => getBlogCategory(c)?.lang ?? "en",
    categories: categories.map((c) => ({ id: c.id, slug: c.slug, name: c.name_i18n?.en || c.slug })),
    keywords: keywords.rows.map((k) => ({ id: k.id, query: k.query, topic_id: k.topic_id, language: k.language, assigned_url: k.assigned_url })),
    now: new Date(),
    // Bài Tin tức luôn có khối ArticleCta trỏ /rfq ở cuối (components/blog/article-cta.tsx).
    templatePaths: (c) => (c === "tin-tuc" ? ["/rfq"] : []),
  });
  const summary = summarizeInventory(rows);
  const shown = rows.filter((r) => (!f.action || r.action === f.action) && (!f.lang || r.language === f.lang));
  const editLink = (id: string) => `/crm/posts/${id}`;

  return <>
    <PageHeader title="Kiểm kê nội dung" sub="Đọc các bài blog đã xuất bản và gợi ý theo quy tắc cố định. Chỉ đọc: trang này không sửa, gỡ, gộp hay chuyển hướng bài nào. Không có số traffic hay thứ hạng vì chưa nối Search Console/GA4 vào CRM." />
    <SeoNav current="/crm/seo/inventory" />
    <div className="grid gap-4 md:grid-cols-4">
      <Card className="p-4"><p className="text-xs uppercase text-ink-500">Bài đã xuất bản</p><p className="mt-1 text-2xl font-black">{summary.total}</p>
        <p className="text-xs text-ink-500">{Object.entries(summary.byLanguage).map(([k, v]) => `${k}: ${v}`).join(" · ")}</p></Card>
      <Card className="p-4"><p className="text-xs uppercase text-ink-500">Bài tiếng Anh chưa link sản phẩm</p><p className="mt-1 text-2xl font-black">{summary.withoutProductLinks}</p></Card>
      <Card className="p-4"><p className="text-xs uppercase text-ink-500">Bài tiếng Anh chưa link /rfq trong thân bài</p><p className="mt-1 text-2xl font-black">{summary.withoutRfqLinks}</p></Card>
      <Card className="p-4"><p className="text-xs uppercase text-ink-500">Bài gần trùng ý định</p><p className="mt-1 text-2xl font-black">{summary.duplicateIntent}</p></Card>
    </div>
    <nav aria-label="Lọc theo gợi ý" className="mt-5 flex flex-wrap gap-2 text-sm">
      <Link href="/crm/seo/inventory" className={`rounded-full px-3 py-1 ${!f.action ? "bg-brand-800 text-white" : "bg-ink-100"}`}>Tất cả ({summary.total})</Link>
      {ACTIONS.map((a) => <Link key={a} href={`/crm/seo/inventory?action=${a}`} className={`rounded-full px-3 py-1 ${f.action === a ? "bg-brand-800 text-white" : "bg-ink-100"}`}>{ACTION_LABELS[a]} ({summary.byAction[a] ?? 0})</Link>)}
    </nav>
    <Card className="mt-4 overflow-x-auto p-5">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-ink-500"><th scope="col" className="py-2">Bài</th><th scope="col">Từ khoá chính / ý định</th><th scope="col">Liên kết nội bộ</th><th scope="col">Độ liên quan người mua</th><th scope="col">Độ mới</th><th scope="col">Gợi ý</th></tr></thead>
        <tbody>{shown.map((r) => (
          <tr key={r.id} className="border-t border-ink-100 align-top">
            <td className="py-2 pr-3"><a className="font-semibold text-ink-900 hover:underline" href={r.url} target="_blank" rel="noreferrer">{r.title}</a>
              <span className="block text-xs text-ink-500">{r.language} · {r.words} từ · {r.h2Count} H2 · <Link className="underline" href={editLink(r.id)}>mở trong CMS</Link></span>
              {r.matchedKeywords.length > 0 && <span className="block text-xs text-brand-700">Khớp keyword: {r.matchedKeywords.map((k) => k.topic_id ?? k.query).join(", ")}</span>}
            </td>
            <td className="pr-3">{r.primaryKeyword}<span className="block text-xs text-ink-500">{r.primaryKeywordSource === "title" ? "lấy từ tiêu đề" : "focus keyword"} · {INTENT_LABELS[r.intent]}</span>
              {r.categories.length > 0 && <span className="block text-xs text-ink-500">Ngành: {r.categories.join(", ")}</span>}</td>
            <td className="pr-3 tabular-nums">{r.internalLinks.total}<span className="block text-xs text-ink-500">SP {r.internalLinks.products} · NCC {r.internalLinks.suppliers} · RFQ {r.internalLinks.rfq} · blog {r.internalLinks.blog}</span></td>
            <td className="pr-3">{r.buyerRelevance === "high" ? "Cao" : r.buyerRelevance === "medium" ? "Trung bình" : "Thấp"}</td>
            <td className="pr-3">{r.freshness === "fresh" ? "Mới" : r.freshness === "aging" ? "Cũ dần" : r.freshness === "stale" ? "Cũ" : "—"}{r.ageDays !== null && <span className="block text-xs text-ink-500">{r.ageDays} ngày</span>}</td>
            <td><span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${TONE[r.action]}`}>{r.action}</span>
              <ul className="mt-1 list-disc pl-4 text-xs text-ink-600">{r.reasons.slice(0, 5).map((x) => <li key={x}>{x}</li>)}</ul>
              {r.duplicateOf.length > 0 && <p className="text-xs text-amber-800">Gần trùng: {r.duplicateOf.map((d) => `${d.title} (${d.similarity})`).join("; ")}</p>}
            </td>
          </tr>
        ))}</tbody>
      </table>
      {shown.length === 0 && <p className="text-sm text-ink-600">Không có bài nào.</p>}
    </Card>
    <p className="mt-3 text-xs text-ink-500">Phân tích bằng AI (có trả phí) chưa bật trong giai đoạn này. Các gợi ý trên chỉ dựa trên cấu trúc bài và không thay đánh giá của người biên tập.</p>
  </>;
}
