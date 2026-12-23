import { notFound } from "next/navigation";

import { getStore } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { briefKnowledgeChange, categoryName, loadOpportunityContext } from "@/lib/content-opportunities/service";
import { GATE_MESSAGES_VI, knowledgeUsageView } from "@/lib/content-opportunities/knowledge-usage";
import { BRIEF_STATUS_LABELS, researchLabel, SOURCE_STATE_LABELS } from "@/lib/content-opportunities/labels";
import { INTENT_LABELS } from "@/lib/content-opportunities/intent";
import type { BriefContract } from "@/lib/content-opportunities/brief-rules";
import { Badge, Card, formatDateTime } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { ApproveBriefButton, BriefEditForm, CreateDraftButton, RejectBriefForm, ResearchAgainButton } from "../../forms";
import { Crumbs } from "../../crumbs";

export const dynamic = "force-dynamic";
export const metadata = { title: "Đề cương nội dung" };

const REVISION_REASON: Record<string, string> = {
  generated: "Tạo đề cương",
  researched_again: "Nghiên cứu lại",
  edited: "Chỉnh sửa",
  approved: "Duyệt",
  rejected: "Từ chối",
  archived: "Lưu trữ",
};

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <Card className="space-y-3 p-5">
      <h2 className="text-base font-semibold text-slate-900">{n}. {title}</h2>
      {children}
    </Card>
  );
}

export default async function BriefDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePagePermission("blog.manage");
  const canManage = hasPermission(session.role, "seo.manage");
  const { id } = await params;
  const store = getStore();
  const brief = await store.getSeoBrief(id);
  if (!brief) notFound();
  const [topic, revisions, ctx] = await Promise.all([
    store.getSeoTopic(brief.topic_id),
    store.listSeoBriefRevisions(brief.id),
    loadOpportunityContext(store),
  ]);
  const payload = brief.payload as unknown as BriefContract;
  const category = topic?.category_id ? ctx.categories.find((c) => c.id === topic.category_id) : undefined;
  const sourceById = new Map(payload.sources.map((s) => [s.id, s]));
  const editable = brief.status === "DRAFT" || brief.status === "PENDING_REVIEW";
  const canEdit = canManage && editable;
  const canApprove = canManage && editable;
  const canResearchAgain = canManage && brief.status !== "APPROVED";
  const canDraft = canManage && brief.status === "APPROVED" && brief.research_decision === "READY";
  const knowledge = await briefKnowledgeChange(store, brief, topic ?? { category_id: null, intent: null }, ctx);
  const usage = knowledgeUsageView(knowledge.stored, (iso) => formatDateTime(iso));
  // Thông báo chặn theo đúng cổng đang áp dụng: đã duyệt thì là AI Writer, chưa duyệt thì là duyệt.
  const gate = knowledge.gates ? (brief.status === "APPROVED" ? knowledge.gates.writer : knowledge.gates.approval) : null;
  const blockMessage = gate && !gate.allowed ? GATE_MESSAGES_VI[gate.reason] : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={payload.h1 || topic?.query || "Đề cương"}
        sub={`${BRIEF_STATUS_LABELS[brief.status]} · cập nhật ${formatDateTime(brief.updated_at)}`}
        breadcrumbs={
          <Crumbs
            items={[
              { label: "Quản lý nội dung", href: "/crm/content-studio" },
              { label: "Cơ hội nội dung", href: "/crm/content-studio/opportunities?tab=briefs" },
              { label: "Đề cương" },
            ]}
          />
        }
      />

      {brief.status === "APPROVED" && (
        <Card className="p-4 text-sm text-emerald-800">
          Đề cương đã duyệt. Nếu nội dung hoặc bằng chứng thay đổi, đề cương sẽ cần duyệt lại.
        </Card>
      )}

      {knowledge.change.level === "important" && (
        <Card className="border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Kiến thức ngành hàng đã thay đổi. Vui lòng kiểm tra lại đề cương.
        </Card>
      )}
      {blockMessage && (
        <Card className="border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">{blockMessage}</Card>
      )}
      {knowledge.change.level === "unrecorded" && !blockMessage && (
        <Card className="p-4 text-sm text-slate-700">
          Đề cương này được tạo trước khi ghi nhận kiến thức đã dùng. Nghiên cứu lại trước khi viết bài.
        </Card>
      )}

      <Section n={1} title="Tóm tắt">
        <dl className="grid gap-3 text-sm md:grid-cols-2">
          <div><dt className="text-slate-500">Chủ đề</dt><dd className="font-medium text-slate-900">{topic?.query ?? "—"}</dd></div>
          <div><dt className="text-slate-500">Ngành hàng</dt><dd>{category ? categoryName(category) : "—"}</dd></div>
          <div><dt className="text-slate-500">Mục đích tìm kiếm</dt><dd>{topic?.intent ? INTENT_LABELS[topic.intent] : "—"}</dd></div>
          <div><dt className="text-slate-500">Kết quả kiểm tra</dt><dd>{researchLabel(brief.research_decision)}</dd></div>
          <div><dt className="text-slate-500">Trạng thái</dt><dd><Badge>{BRIEF_STATUS_LABELS[brief.status]}</Badge></dd></div>
        </dl>
        <div className="flex flex-wrap gap-2 pt-2">
          {canApprove && <ApproveBriefButton briefId={brief.id} />}
          {canDraft && <CreateDraftButton briefId={brief.id} />}
          {canResearchAgain && <ResearchAgainButton briefId={brief.id} />}
        </div>
      </Section>

      <Section n={2} title="Tiêu đề và truy vấn liên quan">
        {canEdit ? (
          <BriefEditForm briefId={brief.id} h1={payload.h1} headings={payload.outline.map((o) => o.heading)} relatedQueries={payload.related_queries} />
        ) : (
          <>
            <p className="text-lg font-semibold text-slate-900">{payload.h1}</p>
            {payload.related_queries.length > 0 ? (
              <ul className="list-disc pl-5 text-sm text-slate-700">{payload.related_queries.map((q) => <li key={q}>{q}</li>)}</ul>
            ) : <p className="text-sm text-slate-500">Chưa có truy vấn liên quan.</p>}
          </>
        )}
      </Section>

      <Section n={3} title="Dàn ý">
        <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-800">
          {payload.outline.map((o, i) => (
            <li key={i}>
              <span className="font-medium">{o.heading}</span>
              {o.answer_goal && <span className="text-slate-600"> — {o.answer_goal}</span>}
            </li>
          ))}
        </ol>

        <details className="rounded-lg border border-slate-200 p-3 text-sm">
          <summary className="cursor-pointer font-medium text-[#1F3E74]">Kiến thức được sử dụng</summary>
          {!usage ? (
            <p className="pt-2 text-slate-600">Đề cương này được tạo trước khi ghi nhận kiến thức đã dùng.</p>
          ) : (
            <div className="space-y-3 pt-3">
              <dl className="grid gap-2 md:grid-cols-2">
                <div><dt className="text-slate-500">Ngành gốc</dt><dd>{usage.industryName ?? "—"}</dd></div>
                <div><dt className="text-slate-500">Ngành hàng</dt><dd>{usage.categoryName ?? "—"}</dd></div>
                <div><dt className="text-slate-500">Thời điểm đối chiếu</dt><dd>{usage.resolvedAtLabel ?? "—"}</dd></div>
              </dl>
              <div>
                <p className="text-slate-500">Nguồn tri thức ngành</p>
                {usage.sources.length === 0 ? (
                  <p className="text-slate-600">Chưa có tri thức ngành được duyệt. Đề cương chỉ dùng hướng dẫn chung.</p>
                ) : (
                  <ul className="list-disc pl-5">
                    {usage.sources.map((x, i) => <li key={i}>{x.label} · phiên bản {x.version}</li>)}
                  </ul>
                )}
              </div>
              <div>
                <p className="text-slate-500">Thuộc tính sản phẩm đã dùng</p>
                {usage.attributes.length === 0 ? (
                  <p className="text-slate-600">Chưa có thuộc tính công khai.</p>
                ) : (
                  <ul className="list-disc pl-5">
                    {usage.attributes.map((a, i) => <li key={i}>{a.label}{a.unit ? ` (${a.unit})` : ""}</li>)}
                  </ul>
                )}
              </div>
            </div>
          )}
        </details>
      </Section>

      <Section n={4} title="Nguồn">
        {payload.sources.length === 0 ? (
          <p className="text-sm text-slate-600">Chưa có nguồn công khai đã kiểm tra. Đề cương cần bổ sung nguồn trước khi duyệt.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {payload.sources.map((s) => (
              <li key={s.id} className="rounded-lg border border-slate-200 p-3">
                <a className="font-medium text-[#1F3E74] underline" href={s.url} target="_blank" rel="noopener noreferrer">{s.url}</a>
                <div className="text-xs text-slate-600">
                  Ngày truy cập: {s.accessed} · Vị trí: {s.locator} · {SOURCE_STATE_LABELS[s.state] ?? "Chưa rõ"}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section n={5} title="Khẳng định chính">
        {payload.claims.length === 0 ? (
          <p className="text-sm text-slate-600">Chưa có khẳng định nào được gắn nguồn.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {payload.claims.map((c, i) => (
              <li key={i} className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-900">{c.statement}</p>
                <p className="text-xs text-slate-600">
                  Nguồn: {sourceById.get(c.source_id)?.url ?? "chưa có"} · Phạm vi: {c.scope}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section n={6} title="Liên kết và kêu gọi hành động">
        <dl className="grid gap-3 text-sm md:grid-cols-2">
          <div><dt className="text-slate-500">Trang danh mục công khai</dt><dd className="break-all">{payload.category_url}</dd></div>
          <div><dt className="text-slate-500">Bài đã có (nếu cập nhật)</dt><dd className="break-all">{payload.existing_url ?? "Không có"}</dd></div>
          <div><dt className="text-slate-500">Nút kêu gọi</dt><dd>{payload.cta.label} → {payload.cta.url}</dd></div>
        </dl>
      </Section>

      <Section n={7} title="Việc cần làm trước khi duyệt">
        {payload.blockers.length === 0 ? (
          <p className="text-sm text-slate-700">Không còn việc chặn. Duyệt vẫn cần người phụ trách xem lại.</p>
        ) : (
          <ul className="list-disc space-y-1 pl-5 text-sm text-rose-800">
            {payload.blockers.map((b) => <li key={b}>{b}</li>)}
          </ul>
        )}
        {canEdit && <div className="pt-2"><RejectBriefForm briefId={brief.id} /></div>}
      </Section>

      <Section n={8} title="Lịch sử phiên bản">
        {revisions.length === 0 ? (
          <p className="text-sm text-slate-600">Chưa có lịch sử.</p>
        ) : (
          <ol className="space-y-2 text-sm">
            {revisions.map((r) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-2">
                <span>Phiên bản {r.revision} · {REVISION_REASON[r.reason] ?? "Cập nhật"}</span>
                <span className="text-slate-500">{formatDateTime(r.created_at)}</span>
              </li>
            ))}
          </ol>
        )}
        {canManage && (
          <details className="pt-2 text-xs text-slate-600">
            <summary className="cursor-pointer font-medium text-[#1F3E74]">Chi tiết kỹ thuật (quản trị viên)</summary>
            <dl className="mt-2 grid gap-1">
              <div>Phiên bản bộ tri thức: {brief.kb_version ?? "—"}</div>
              <div>Phiên bản hướng dẫn: {brief.prompt_version ?? "—"}</div>
              <div>Mô hình: {brief.model ?? "—"}</div>
            </dl>
          </details>
        )}
      </Section>
    </div>
  );
}
