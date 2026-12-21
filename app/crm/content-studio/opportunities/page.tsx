import Link from "next/link";

import { requirePagePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { isMissingSchemaError } from "@/lib/content-studio/settings-core";
import { loadOpportunityContext, categoryName, duplicateFor, scoreTopic, inventoryForDisplay, type OpportunityContext } from "@/lib/content-opportunities/service";
import { ACTION_LABELS, BRIEF_STATUS_LABELS, PRIORITY_LABELS, researchLabel, writingStatus } from "@/lib/content-opportunities/labels";
import { INTENT_LABELS } from "@/lib/content-opportunities/intent";
import type { SeoBrief, SeoTopic } from "@/lib/types";
import { Badge, Card, formatDate } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { Crumbs } from "./crumbs";
import { AddTopicForm, ApproveTopicButton, ArchiveTopicButton, DiscoverButton, PriorityForm, ResearchTopicButton } from "./forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cơ hội nội dung" };

const TABS = [
  { id: "new", label: "Cơ hội mới" },
  { id: "briefs", label: "Đề cương" },
  { id: "updates", label: "Nội dung cần cập nhật" },
] as const;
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
  const tab: TabId = TABS.some((t) => t.id === rawTab) ? (rawTab as TabId) : "new";
  const data = await read();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cơ hội nội dung"
        sub="Tìm chủ đề người mua quốc tế đang cần, lập đề cương và duyệt trước khi viết bài."
        actions={canManage && data.state === "ok" ? <DiscoverButton /> : undefined}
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

          {tab === "new" && <NewTopics ctx={data.ctx} canManage={canManage} />}
          {tab === "briefs" && <Briefs ctx={data.ctx} />}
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

function NewTopics({ ctx, canManage }: { ctx: OpportunityContext; canManage: boolean }) {
  const rows = ctx.topics
    .filter((t) => t.status !== "archived")
    .filter((t) => t.status === "candidate" || !activeBrief(ctx, t.id))
    .sort((a, b) => (b.priority_score ?? 0) - (a.priority_score ?? 0));

  if (rows.length === 0) {
    return (
      <Card className="p-5 text-sm text-slate-700">
        Chưa có cơ hội nội dung nào. {canManage ? "Bấm “Tìm cơ hội nội dung” để bắt đầu." : "Nhờ người có quyền quản lý SEO tìm cơ hội."}
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">{rows.length} cơ hội · sắp xếp theo mức ưu tiên</p>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2">Chủ đề</th>
              <th className="px-3 py-2">Ngành hàng</th>
              <th className="px-3 py-2">Mục đích tìm kiếm</th>
              <th className="px-3 py-2">Mức ưu tiên</th>
              <th className="px-3 py-2">Trạng thái</th>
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
  const priorityColor = priority === "high" ? "emerald" : priority === "medium" ? "amber" : "slate";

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
      <td className="px-3 py-3">{writingStatus(Boolean(brief), brief?.status ?? null)}</td>
      <td className="px-3 py-3">
        {!canManage ? <span className="text-xs text-slate-500">Chỉ xem</span> : (
          <div className="flex flex-col items-start gap-2">
            {topic.status === "candidate" && <ApproveTopicButton topicId={topic.id} />}
            {topic.status === "approved" && <ResearchTopicButton topicId={topic.id} />}
            {topic.status !== "archived" && <ArchiveTopicButton topicId={topic.id} />}
          </div>
        )}
      </td>
    </tr>
  );
}

function Briefs({ ctx }: { ctx: OpportunityContext }) {
  const rows = ctx.briefs.filter((b) => b.status !== "ARCHIVED").sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  if (rows.length === 0) {
    return <Card className="p-5 text-sm text-slate-700">Chưa có đề cương nào. Duyệt một cơ hội rồi bấm “Tạo đề cương”.</Card>;
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2">Tiêu đề</th>
            <th className="px-3 py-2">Kết quả kiểm tra</th>
            <th className="px-3 py-2">Trạng thái</th>
            <th className="px-3 py-2">Cập nhật</th>
            <th className="px-3 py-2">Mở</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => {
            const topic = ctx.topics.find((t) => t.id === b.topic_id);
            const h1 = String((b.payload as { h1?: string }).h1 ?? topic?.query ?? "Đề cương");
            return (
              <tr key={b.id} className="border-t border-slate-100">
                <td className="px-3 py-3 font-medium text-slate-900">{h1}</td>
                <td className="px-3 py-3">{researchLabel(b.research_decision)}</td>
                <td className="px-3 py-3">{BRIEF_STATUS_LABELS[b.status]}</td>
                <td className="px-3 py-3">{formatDate(b.updated_at)}</td>
                <td className="px-3 py-3"><Link className="font-medium text-[#1F3E74] underline" href={`/crm/content-studio/opportunities/briefs/${b.id}`}>Xem đề cương</Link></td>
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
