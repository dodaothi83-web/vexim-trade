import Link from "next/link";

import { requirePagePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { isMissingSchemaError } from "@/lib/content-studio/settings-core";
import { loadOpportunityContext, categoryName, duplicateFor, readinessFor, scoreTopic, inventoryForDisplay, type OpportunityContext } from "@/lib/content-opportunities/service";
import { ACTION_LABELS, PRIORITY_LABELS } from "@/lib/content-opportunities/labels";
import { INTENT_LABELS } from "@/lib/content-opportunities/intent";
import { buildRoadmap, STAGE_STATUS_LABELS, type RoadmapStage, type StageStatus } from "@/lib/content-opportunities/roadmap";
import type { Post, SeoBrief, SeoTopic } from "@/lib/types";
import { Badge, Card, formatDate } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { Crumbs } from "./crumbs";
import { AddTopicForm, ArchiveTopicButton, DiscoverButton, PriorityForm, SuggestTopicsForm, WriteArticleButton } from "./forms";

export const dynamic = "force-dynamic";
/** Các chặng viết bài chờ AI, cần lâu hơn mặc định. */
export const maxDuration = 300;
export const metadata = { title: "Cơ hội nội dung" };

const TABS = [
  { id: "roadmap", label: "Lộ trình" },
  { id: "new", label: "1. Chọn chủ đề" },
  { id: "drafts", label: "2. Bài chờ duyệt" },
  { id: "updates", label: "Bài cũ cần cập nhật" },
] as const;
// Badge nhận mã màu CSS, không nhận tên màu của Tailwind.
const GREEN = "#047857";
const AMBER = "#b45309";
const RED = "#be123c";
const GREY = "#475569";

type TabId = (typeof TABS)[number]["id"];

type Read = { state: "ok"; ctx: OpportunityContext } | { state: "needs_setup" } | { state: "unavailable" };

async function read(): Promise<Read> {
  try {
    return { state: "ok", ctx: await loadOpportunityContext() };
  } catch (error) {
    if (isMissingSchemaError(error)) return { state: "needs_setup" };
    console.error("[content-opportunities] không đọc được dữ liệu cơ hội");
    return { state: "unavailable" };
  }
}

function activeBrief(ctx: OpportunityContext, topicId: string): SeoBrief | null {
  return ctx.briefs.find((b) => b.topic_id === topicId && b.status !== "ARCHIVED") ?? null;
}

export default async function ContentOpportunitiesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await requirePagePermission("blog.manage");
  const canManage = hasPermission(session.role, "seo.manage");
  const { tab: rawTab } = await searchParams;
  const tab: TabId = TABS.some((t) => t.id === rawTab) ? (rawTab as TabId) : "roadmap";
  const data = await read();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cơ hội nội dung"
        sub="Chọn chủ đề, AI viết và tự kiểm tra, bạn đọc rồi duyệt. Không bài nào tự đăng."
        breadcrumbs={<Crumbs items={[{ label: "Quản lý nội dung", href: "/crm/content-studio" }, { label: "Cơ hội nội dung" }]} />}
      />

      {data.state === "needs_setup" && (
        <Card className="p-5 text-sm text-slate-700">
          Cơ sở dữ liệu chưa được cập nhật nên chưa hiện được cơ hội. Báo người phụ trách kỹ thuật chạy migration Content Studio.
        </Card>
      )}
      {data.state === "unavailable" && (
        <Card className="p-5 text-sm text-slate-700">Chưa đọc được dữ liệu cơ hội nội dung. Vui lòng thử lại sau ít phút.</Card>
      )}

      {data.state === "ok" && (
        <>
          <nav aria-label="Các tab cơ hội nội dung" className="flex flex-wrap gap-2 border-b border-slate-200">
            {TABS.map((t) => (
              <Link
                key={t.id}
                href={`/crm/content-studio/opportunities?tab=${t.id}`}
                aria-current={tab === t.id ? "page" : undefined}
                className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === t.id ? "border-[#1F3E74] text-[#1F3E74]" : "border-transparent text-slate-600 hover:text-slate-900"}`}
              >
                {t.label}
              </Link>
            ))}
          </nav>

          {tab === "roadmap" && <Roadmap ctx={data.ctx} canManage={canManage} />}
          {tab === "new" && canManage && <Suggest ctx={data.ctx} />}
          {tab === "new" && <NewTopics ctx={data.ctx} canManage={canManage} />}
          {tab === "drafts" && <Drafts ctx={data.ctx} />}
          {tab === "updates" && <Updates ctx={data.ctx} />}

          {canManage && tab === "new" && (
            <Card className="space-y-4 p-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Thêm chủ đề</h2>
                <p className="text-sm text-slate-600">Dùng khi bạn đã có một câu hỏi cụ thể của người mua. Hệ thống kiểm tra trùng trước khi thêm.</p>
              </div>
              <AddTopicForm categories={data.ctx.categories.filter((c) => c.is_published).map((c) => ({ slug: c.slug, name: categoryName(c) }))} />
              <p className="text-sm text-slate-600">
                Có danh sách sẵn từ tệp? <Link className="font-medium text-[#1F3E74] underline" href="/crm/content-studio/opportunities/import">Nhập từ tệp CSV</Link>
              </p>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

const STAGE_COLORS: Record<StageStatus, string> = { published: GREEN, draft: AMBER, waiting: GREY, missing: RED };
const QUEUE_SHOWN = 6;
const ITEMS_SHOWN = 3;

/** Lộ trình từng ngành: người mua cần biết gì trước khi gửi yêu cầu báo giá, và bài nào còn thiếu. */
function Roadmap({ ctx, canManage }: { ctx: OpportunityContext; canManage: boolean }) {
  const { industries, notReady, queue } = buildRoadmap(ctx);
  const hasMissing = industries.some((i) => i.stages.some((s) => s.status === "missing"));
  return (
    <div className="space-y-6">
      <Card className="space-y-3 p-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Nên viết tiếp</h2>
          <p className="text-sm text-slate-600">Ưu tiên câu hỏi chưa có bài và gần lúc gửi yêu cầu báo giá nhất.</p>
        </div>
        {queue.length === 0 ? (
          <p className="text-sm text-slate-700">Chưa có chủ đề sẵn sàng để viết. Mở “Chọn chủ đề” để thêm.</p>
        ) : (
          <ol className="divide-y divide-slate-100">
            {queue.slice(0, QUEUE_SHOWN).map((q, i) => (
              <li key={q.topicId} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="font-medium text-slate-900">{i + 1}. {q.query}</p>
                  <p className="text-xs text-slate-600">{q.categoryName} · {q.stageLabel}{q.fillsGap ? "" : " · viết thêm"}</p>
                </div>
                {canManage && <WriteArticleButton topicId={q.topicId} />}
              </li>
            ))}
          </ol>
        )}
        {canManage && hasMissing && <DiscoverButton />}
      </Card>

      {industries.map((industry) => (
        <section key={industry.categoryId} aria-labelledby={`roadmap-${industry.categoryId}`} className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id={`roadmap-${industry.categoryId}`} className="text-base font-semibold text-slate-900">{industry.name}</h2>
            <p className="text-sm text-slate-600">{industry.stages.filter((s) => s.status === "published").length} trên {industry.stages.length} câu hỏi đã có bài</p>
          </div>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm">
            {industry.stages.map((s) => (
              <li key={s.key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_120px]">
                <div><p className="font-medium text-slate-900">{s.label}</p><p className="text-xs text-slate-500">{s.question}</p></div>
                <div className="order-last col-span-2 md:order-none md:col-span-1"><StageItems stage={s} /></div>
                <div><Badge color={STAGE_COLORS[s.status]}>{STAGE_STATUS_LABELS[s.status]}</Badge></div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {notReady.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-[#1F3E74]">{notReady.length} ngành chưa đủ sản phẩm để viết. Xem còn thiếu gì</summary>
          <ul className="mt-3 space-y-2">
            {notReady.map((r) => (
              <li key={r.slug} className="rounded-lg border border-slate-200 bg-white p-3">
                <span className="font-medium text-slate-900">{r.name}</span>
                <p className="mt-1 text-xs text-slate-600">{r.missing.join(" ")}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function StageItems({ stage }: { stage: RoadmapStage }) {
  const items = [
    ...stage.published.map((p) => ({ key: p.id, text: p.title, href: p.path })),
    ...stage.drafts.map((p) => ({ key: p.id, text: `${p.title} (bản nháp)`, href: `/crm/posts/${p.id}` })),
  ];
  // Đã có bài thì chỉ hiện bài. Chưa có thì hiện chủ đề đang chờ viết.
  const rows = items.length > 0 ? items : stage.topics.map((t) => ({ key: t.id, text: t.query, href: null }));
  if (rows.length === 0) return <span className="text-slate-500">Thêm chủ đề ở tab “Chọn chủ đề”.</span>;
  return (
    <ul className="space-y-1">
      {rows.slice(0, ITEMS_SHOWN).map((r) => (
        <li key={r.key}>{r.href ? <Link className="text-[#1F3E74] underline" href={r.href}>{r.text}</Link> : <span className="text-slate-700">{r.text}</span>}</li>
      ))}
      {rows.length > ITEMS_SHOWN && <li className="text-xs text-slate-500">và {rows.length - ITEMS_SHOWN} {items.length > 0 ? "bài" : "chủ đề"} khác</li>}
    </ul>
  );
}

/** Trạng thái bài AI theo chủ đề. */
function aiPostFor(ctx: OpportunityContext, topicId: string): Post | null {
  return ctx.posts.find((p) => p.origin === "ai" && (p.ai_review as { topic_id?: unknown } | null)?.topic_id === topicId) ?? null;
}

function aiState(post: Post): string {
  return String((post.ai_review as { state?: unknown } | null)?.state ?? "");
}

function Suggest({ ctx }: { ctx: OpportunityContext }) {
  const rows = ctx.categories
    .filter((c) => c.is_published)
    .map((c) => ({ slug: c.slug, name: categoryName(c), info: readinessFor(ctx, c) }))
    .filter((c) => c.info.publicProducts > 0)
    .sort((a, b) => Number(b.info.ready) - Number(a.info.ready) || b.info.completeProducts - a.info.completeProducts);
  const ready = rows.filter((r) => r.info.ready);
  return (
    <Card className="space-y-4 p-5">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Gợi ý chủ đề theo ngành</h2>
        <p className="text-sm text-slate-600">AI tìm câu hỏi người mua hay hỏi về đúng mặt hàng đó và bỏ các chủ đề trùng bài đã có.</p>
      </div>
      <SuggestTopicsForm categories={rows.map((r) => ({ slug: r.slug, name: r.name }))} />
      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-[#1F3E74]">{ready.length} trên {rows.length} ngành đủ dữ liệu để viết. Xem ngành còn thiếu gì</summary>
        <ul className="mt-3 space-y-2">
          {rows.map((r) => (
            <li key={r.slug} className="rounded-lg border border-slate-200 p-3">
              <span className="font-medium text-slate-900">{r.name}</span>{" "}
              <Badge color={r.info.ready ? GREEN : AMBER}>{r.info.ready ? "Đủ dữ liệu" : "Còn thiếu"}</Badge>
              <p className="mt-1 text-xs text-slate-600">
                {r.info.ready
                  ? `${r.info.completeProducts} sản phẩm đủ thông tin, ${r.info.suppliers} nhà cung cấp.`
                  : r.info.missing.join(" ")}
                {r.info.suggestions.length > 0 && ` ${r.info.suggestions.join(" ")}`}
              </p>
            </li>
          ))}
        </ul>
        <div className="mt-3"><DiscoverButton /></div>
      </details>
    </Card>
  );
}

function NewTopics({ ctx, canManage }: { ctx: OpportunityContext; canManage: boolean }) {
  const rows = ctx.topics
    .filter((t) => t.status !== "archived")
    .filter((t) => {
      const post = aiPostFor(ctx, t.id);
      return !post || aiState(post) === "failed";
    })
    .sort((a, b) => (b.priority_score ?? 0) - (a.priority_score ?? 0));

  if (rows.length === 0) {
    return (
      <Card className="p-5 text-sm text-slate-700">
        Chưa có chủ đề nào. {canManage ? "Chọn ngành rồi bấm “Gợi ý chủ đề” để bắt đầu." : "Nhờ người có quyền quản lý SEO thêm chủ đề."}
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">{rows.length} chủ đề, ưu tiên cao xếp trước</p>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2">Chủ đề</th>
              <th className="px-3 py-2">Ngành hàng</th>
              <th className="px-3 py-2">Mục đích tìm kiếm</th>
              <th className="px-3 py-2">Mức ưu tiên</th>
              <th className="px-3 py-2">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <TopicRow key={t.id} topic={t} ctx={ctx} canManage={canManage} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TopicRow({ topic, ctx, canManage }: { topic: SeoTopic; ctx: OpportunityContext; canManage: boolean }) {
  const category = ctx.categories.find((c) => c.id === topic.category_id);
  const brief = activeBrief(ctx, topic.id);
  const duplicate = duplicateFor(topic, ctx);
  const score = scoreTopic(topic, ctx, duplicate);
  const priority = topic.priority ?? score.priority;
  const reason = topic.priority_reason ?? (score.missing.length > 0 ? `Cần bổ sung: ${score.missing.join("; ")}` : null);
  const intentLabel = topic.intent ? INTENT_LABELS[topic.intent] : "Chưa phân loại";
  const priorityColor = priority === "high" ? GREEN : priority === "medium" ? AMBER : GREY;

  return (
    <tr className="border-t border-slate-100 align-top">
      <td className="px-3 py-3">
        <div className="font-medium text-slate-900">{topic.query}</div>
        {topic.buyer_question && <div className="mt-0.5 text-xs text-slate-500">{topic.buyer_question}</div>}
        {duplicate.decision !== "RESEARCH" && (
          <div className="mt-1 text-xs text-amber-700">{duplicate.reason}</div>
        )}
      </td>
      <td className="px-3 py-3">{category ? categoryName(category) : "Chưa chọn"}</td>
      <td className="px-3 py-3">{intentLabel}</td>
      <td className="px-3 py-3">
        <Badge color={priorityColor}>{PRIORITY_LABELS[priority]}</Badge>
        {reason && <div className="mt-1 max-w-[220px] text-xs text-slate-500">{reason}</div>}
        {canManage && <details className="mt-2 text-xs"><summary className="cursor-pointer text-[#1F3E74]">Chỉnh ưu tiên</summary><div className="mt-2"><PriorityForm topicId={topic.id} /></div></details>}
      </td>
      <td className="px-3 py-3">
        {!canManage ? <span className="text-xs text-slate-500">Chỉ xem</span> : (
          <div className="flex flex-col items-start gap-2">
            <WriteArticleButton topicId={topic.id} label={brief ? "Viết tiếp" : "Viết bài"} />
            {brief && <Link className="text-xs font-medium text-[#1F3E74] underline" href={`/crm/content-studio/opportunities/briefs/${brief.id}`}>Xem dàn ý</Link>}
            {topic.status !== "archived" && <ArchiveTopicButton topicId={topic.id} />}
          </div>
        )}
      </td>
    </tr>
  );
}

const DECISION_LABELS: Record<string, { label: string; color: string }> = {
  HUMAN_REVIEW: { label: "Chờ bạn đọc và duyệt", color: GREEN },
  REVISE: { label: "Cần sửa thêm", color: AMBER },
  BLOCK: { label: "Có lỗi phải sửa", color: RED },
};

function Drafts({ ctx }: { ctx: OpportunityContext }) {
  const rows = ctx.posts.filter((p) => p.origin === "ai" && p.status !== "published").sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  if (rows.length === 0) {
    return <Card className="p-5 text-sm text-slate-700">Chưa có bài nào chờ duyệt. Chọn một chủ đề rồi bấm “Viết bài”.</Card>;
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2">Bài viết</th>
            <th className="px-3 py-2">Trạng thái</th>
            <th className="px-3 py-2">Cập nhật</th>
            <th className="px-3 py-2">Mở</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const review = (p.ai_review ?? {}) as { brief_id?: unknown; editorial?: { decision?: string } };
            const state = aiState(p);
            const status = state === "generating" ? { label: "Đang viết", color: GREY }
              : state === "failed" ? { label: "Viết chưa xong", color: RED }
              : DECISION_LABELS[review.editorial?.decision ?? ""] ?? { label: "Chưa kiểm tra", color: GREY };
            return (
              <tr key={p.id} className="border-t border-slate-100">
                <td className="px-3 py-3 font-medium text-slate-900">{p.title}</td>
                <td className="px-3 py-3"><Badge color={status.color}>{status.label}</Badge></td>
                <td className="px-3 py-3">{formatDate(p.updated_at)}</td>
                <td className="px-3 py-3">
                  <Link className="font-medium text-[#1F3E74] underline" href={`/crm/posts/${p.id}`}>Đọc và duyệt</Link>
                  {typeof review.brief_id === "string" && <Link className="ml-3 text-slate-600 underline" href={`/crm/content-studio/opportunities/briefs/${review.brief_id}`}>Dàn ý</Link>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Updates({ ctx }: { ctx: OpportunityContext }) {
  const items = inventoryForDisplay(ctx).filter((r) => r.action !== "KEEP");
  if (items.length === 0) {
    return <Card className="p-5 text-sm text-slate-700">Chưa có nội dung nào cần cập nhật. Chỉ đọc, không thay đổi bài viết.</Card>;
  }
  const byId = new Map(ctx.posts.map((p) => [p.id, p]));
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">Danh sách chỉ để xem. Mở bài trong Bài viết để sửa.</p>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2">Bài viết</th>
              <th className="px-3 py-2">Đề xuất</th>
              <th className="px-3 py-2">Lý do</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 align-top">
                <td className="px-3 py-3 font-medium text-slate-900">{byId.get(r.id)?.title ?? r.id}</td>
                <td className="px-3 py-3">{ACTION_LABELS[r.action]}</td>
                <td className="px-3 py-3 text-xs text-slate-600">{r.reasons.join(" ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
