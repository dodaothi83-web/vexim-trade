import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { redirect } from "next/navigation";

import { getStore } from "@/lib/db";
import { requireSession } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { isMissingSchemaError } from "@/lib/content-studio/settings-core";
import {
  KNOWLEDGE_STATUS_HINT,
  KNOWLEDGE_STATUS_LABEL,
  LIST_FIELDS,
  ancestorsOf,
  categoryDisplayName,
  filledSections,
  findNearestApproved,
  knowledgeScreenAccess,
  knowledgeStatusFor,
  primaryActionFor,
  productFieldSummary,
  summarizeChanges,
  toCategoryLike,
  valuesFromPayload,
} from "@/lib/content-knowledge/admin-view";
import { toVersionRecords } from "@/lib/content-knowledge/adapter";
import { EMPTY_PAYLOAD, validatePayload, type CategoryKnowledgePayload } from "@/lib/content-knowledge/schema";
import type { KnowledgeVersionRecord } from "@/lib/content-knowledge/resolver";
import { Card, EmptyState, formatDateTime } from "@/components/ui";
import { AiProposalPanel } from "../ai-proposal-panel";
import { toJobView } from "@/lib/content-knowledge/ai-proposal-service";
import { PageHeader } from "@/components/page-header";
import { ArchivePanel, KnowledgeEditor, RestorePanel, ReviewPanel } from "../editor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kiến thức ngành hàng" };

const STATE_LABEL: Record<KnowledgeVersionRecord["state"], string> = {
  DRAFT: "Bản nháp",
  PENDING_REVIEW: "Chờ duyệt",
  APPROVED: "Đang dùng",
  REJECTED: "Bị từ chối",
  SUPERSEDED: "Đã thay thế",
  ARCHIVED: "Đã lưu trữ",
};

/** Parse payload đã lưu, kiểm lại trước khi hiển thị. Không đọc được thì trả về null, không hiện giả. */
function parsePayload(raw: unknown): CategoryKnowledgePayload | null {
  const r = validatePayload(raw);
  return r.ok ? r.value : null;
}

function ListPreview({ items }: { items: string[] }) {
  if (items.length === 0) return <p className="text-ink-500">Chưa có</p>;
  return <ul className="ml-5 list-disc text-ink-700">{items.map((i) => <li key={i}>{i}</li>)}</ul>;
}

export default async function KnowledgeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ categoryId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireSession();
  const access = { manage: hasPermission(session.role, "seo.manage"), review: hasPermission(session.role, "blog.expert_review") };
  if (knowledgeScreenAccess(access) === "none") redirect("/crm/content-studio/settings");

  const { categoryId } = await params;
  const store = getStore();
  const all = await store.listCategories();
  const raw = all.find((c) => c.id === categoryId);
  if (!raw) {
    return (
      <div>
        <PageHeader title="Kiến thức ngành hàng" />
        <EmptyState icon={<ChevronRight className="h-6 w-6" aria-hidden="true" />} title="Không tìm thấy ngành hàng" sub="Ngành hàng có thể đã bị xóa. Quay lại danh sách để chọn ngành khác." />
        <p className="mt-4"><Link href="/crm/content-studio/settings/knowledge" className="font-semibold text-brand-700 hover:underline">Về danh sách</Link></p>
      </div>
    );
  }
  const categories = all.map(toCategoryLike);
  const me = toCategoryLike(raw);

  let versionsReadable = true;
  let versions: KnowledgeVersionRecord[] = [];
  let invalidCount = 0;
  try {
    const parsed = toVersionRecords(await store.listCategoryKnowledgeVersions());
    versions = parsed.versions;
    invalidCount = parsed.invalid.length;
  } catch (error) {
    if (!isMissingSchemaError(error)) throw error;
    versionsReadable = false;
  }
  const own = versions.filter((v) => v.category_id === categoryId).sort((a, b) => b.version - a.version);
  const inherited = findNearestApproved(categoryId, categories, versions);
  const status = knowledgeStatusFor({ category: me, ownVersions: own, inheritedApproved: inherited });
  const primary = primaryActionFor(status.status, access);

  const path = [...ancestorsOf(categoryId, categories)].reverse();
  const approved = own.find((v) => v.state === "APPROVED") ?? null;
  const aiJobs = await loadAiJobs(categoryId, access.manage);
  const pending = own.find((v) => v.state === "PENDING_REVIEW") ?? null;
  const draft = own.find((v) => v.state === "DRAFT") ?? null;
  const approvedPayload = approved ? parsePayload(approved.payload) : null;
  const draftPayload = draft ? parsePayload(draft.payload) : null;
  const pendingPayload = pending ? parsePayload(pending.payload) : null;
  const sections = approvedPayload ? filledSections(approvedPayload) : null;
  const url = `/crm/content-studio/settings/knowledge/${categoryId}`;

  // Trình biên tập: mở khi đang có bản nháp, hoặc khi người dùng bấm "Thiết lập/Tạo bản chỉnh sửa".
  const sp = await searchParams;
  const editing = (Array.isArray(sp.edit) ? sp.edit[0] : sp.edit) === "1";
  const showEditor = access.manage && versionsReadable && (editing || primary === "CONTINUE_DRAFT");
  const editorBase = draftPayload ?? approvedPayload ?? EMPTY_PAYLOAD;
  const productFields = productFieldSummary((raw.product_fields ?? []) as never[]);

  // Lịch sử: so sánh với bản đang dùng; không sửa lịch sử.
  const history = own.filter((v) => v.state !== "DRAFT");
  const changeSummaries = new Map<string, ReturnType<typeof summarizeChanges> | null>();
  if (approvedPayload) {
    for (const h of history) {
      const p = parsePayload(h.payload);
      changeSummaries.set(h.id, p ? summarizeChanges(p, approvedPayload) : null);
    }
  }
  // Nội dung ngành cha đang dùng (chỉ đọc), để xem nội dung gốc.
  const parentViews = [...ancestorsOf(categoryId, categories)].map((c) => {
    const ap = versions.find((v) => v.category_id === c.id && v.state === "APPROVED");
    return { name: c.name, payload: ap ? parsePayload(ap.payload) : null, version: ap?.version ?? null };
  });

  return (
    <div>
      <PageHeader
        title={categoryDisplayName(raw)}
        sub={KNOWLEDGE_STATUS_HINT[status.status]}
        breadcrumbs={
          <nav aria-label="Đường dẫn" className="text-sm text-ink-500">
            <Link href="/crm/content-studio/settings/knowledge" className="font-semibold text-brand-700 hover:underline">Kiến thức ngành hàng</Link>
            {path.map((c) => (
              <span key={c.id}>
                <ChevronRight className="mx-1 inline h-3.5 w-3.5" aria-hidden="true" />
                <span>{c.name}</span>
              </span>
            ))}
            <ChevronRight className="mx-1 inline h-3.5 w-3.5" aria-hidden="true" />
            <span className="text-ink-900">{me.name}</span>
          </nav>
        }
        actions={
          access.manage && !editing && (primary === "SETUP" || primary === "NEW_REVISION" || primary === "UPDATE_FROM_PARENT") ? (
            <Link href={`${url}?edit=1`} className="btn-primary">
              {primary === "SETUP" ? "Thiết lập kiến thức" : primary === "UPDATE_FROM_PARENT" ? "Kiểm tra và cập nhật" : "Tạo bản chỉnh sửa"}
            </Link>
          ) : undefined
        }
      />

      {!versionsReadable && (
        <Card className="mb-5 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Chưa đọc được kiến thức vì cơ sở dữ liệu chưa được cập nhật. Báo người phụ trách kỹ thuật trước khi thay đổi.
        </Card>
      )}
      {invalidCount > 0 && (
        <Card className="mb-5 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Có {invalidCount} phiên bản không đọc được và đã bị bỏ qua. Báo người phụ trách kỹ thuật.
        </Card>
      )}
      {draft && (
        <Card className="mb-5 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Bạn đang sửa <strong>bản nháp</strong>. {approved ? `Bản đang dùng là phiên bản ${approved.version} và không đổi cho đến khi bản nháp được duyệt.` : "Chưa có bản nào đang dùng."}
        </Card>
      )}
      {pending && !draft && (
        <Card className="mb-5 border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
          Bản <strong>chờ duyệt</strong> không sửa được. {approved ? `Bản đang dùng là phiên bản ${approved.version}.` : ""}
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-5">
          <Card className="p-5">
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-ink-500">Trạng thái</dt>
                <dd className="mt-1 font-semibold text-ink-900">{KNOWLEDGE_STATUS_LABEL[status.status]}</dd>
              </div>
              <div>
                <dt className="text-ink-500">Đang dùng</dt>
                <dd className="mt-1 text-ink-900">
                  {approved ? `Kiến thức riêng, phiên bản ${approved.version}${approved.approved_at ? ` (duyệt ${formatDateTime(approved.approved_at)})` : ""}` : inherited ? `Kế thừa từ ${inherited.categoryName}, phiên bản ${inherited.version}` : "Chưa có kiến thức đã duyệt"}
                </dd>
              </div>
              {access.manage && approved && (
                <div>
                  <dt className="text-ink-500">Người duyệt gần nhất</dt>
                  <dd className="mt-1 text-ink-900">{approved.approved_by ?? "Không rõ"}</dd>
                </div>
              )}
              <div>
                <dt className="text-ink-500">Cập nhật gần nhất</dt>
                <dd className="mt-1 text-ink-900">{own[0] ? formatDateTime(own[0].updated_at) : "—"}</dd>
              </div>
            </dl>
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-semibold text-ink-900">Nguồn kiến thức</h2>
            <ul className="mt-3 space-y-2 text-sm">
              <li className="flex flex-wrap gap-2"><span className="font-semibold text-ink-900">Kiến thức B2B dùng chung</span><span className="text-ink-600">áp dụng cho mọi ngành</span></li>
              {parentViews.slice().reverse().map((p) => (
                <li key={p.name} className="flex flex-wrap gap-2">
                  <span className="font-semibold text-ink-900">Kế thừa từ {p.name}</span>
                  <span className="text-ink-600">{p.version ? `phiên bản ${p.version}, đã duyệt` : "chưa có kiến thức đã duyệt"}</span>
                </li>
              ))}
              <li className="flex flex-wrap gap-2">
                <span className="font-semibold text-ink-900">Kiến thức riêng của {me.name}</span>
                <span className="text-ink-600">{approved ? `phiên bản ${approved.version}, đã duyệt` : "chưa có"}</span>
              </li>
            </ul>
            <p className="mt-3 text-xs text-ink-500">Ngành con không sửa được kiến thức của ngành cha. Muốn thay đổi nội dung chung, mở trang của ngành cha.</p>
            {parentViews.some((p) => p.payload) && (
              <div className="mt-4 space-y-2">
                {parentViews.filter((p) => p.payload).map((p) => (
                  <details key={p.name} className="rounded-md border border-ink-100 p-3">
                    <summary className="cursor-pointer text-sm font-semibold text-ink-900">Xem nội dung gốc từ {p.name} (chỉ đọc)</summary>
                    <div className="mt-3 space-y-2 text-sm">
                      <p className="text-ink-700">{p.payload!.industry_overview || "Chưa có tổng quan."}</p>
                      <p className="text-ink-600">Câu hỏi người mua: {p.payload!.buyer_questions.length} · Rủi ro thương mại: {p.payload!.commercial_risks.length}</p>
                    </div>
                  </details>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-semibold text-ink-900">Thông số sản phẩm</h2>
            <p className="mt-1 text-sm text-ink-600">Thông số có sẵn trong cấu hình danh mục. Đây là phần để so sánh sản phẩm, không phải tiêu chuẩn chung của ngành.</p>
            {productFields.length === 0 ? (
              <p className="mt-3 text-sm text-ink-500">Danh mục này chưa có thông số sản phẩm.</p>
            ) : (
              <ul className="mt-3 divide-y divide-ink-100 text-sm">
                {productFields.map((f) => (
                  <li key={f.key} className="flex flex-wrap justify-between gap-2 py-2">
                    <span className="font-medium text-ink-900">{f.label}</span>
                    <span className="text-ink-600">{f.typeLabel}{f.optionCount ? ` · ${f.optionCount} lựa chọn` : ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Nội dung đang dùng (chỉ đọc) */}
          {approvedPayload && !showEditor && (
            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink-900">Nội dung đang dùng (phiên bản {approved!.version})</h2>
              {sections && (
                <p className="mt-2 text-sm text-ink-600">Đã có: {sections.filled.join(", ") || "chưa có mục nào"}. Còn thiếu: {sections.missing.join(", ") || "không"}.</p>
              )}
              <div className="mt-4 space-y-3 text-sm">
                <details open className="rounded-md border border-ink-100 p-3">
                  <summary className="cursor-pointer font-semibold text-ink-900">Tổng quan và thuật ngữ</summary>
                  <p className="mt-2 text-ink-700">{approvedPayload.industry_overview || "Chưa có tổng quan."}</p>
                  <p className="mt-2 text-ink-600">Thuật ngữ: {approvedPayload.terminology.length}</p>
                </details>
                {LIST_FIELDS.map((f) => (
                  <details key={f.key} className="rounded-md border border-ink-100 p-3">
                    <summary className="cursor-pointer font-semibold text-ink-900">{f.label} ({(approvedPayload[f.key] as string[]).length})</summary>
                    <div className="mt-2"><ListPreview items={approvedPayload[f.key] as string[]} /></div>
                  </details>
                ))}
                <details className="rounded-md border border-ink-100 p-3">
                  <summary className="cursor-pointer font-semibold text-ink-900">Thông số bổ sung ({approvedPayload.knowledge_specs.length})</summary>
                  <ul className="mt-2 space-y-2">{approvedPayload.knowledge_specs.map((k) => <li key={k.id}><strong>{k.name}</strong>{k.unit ? ` (${k.unit})` : ""}: {k.buyer_meaning || k.description || "chưa có mô tả"}</li>)}</ul>
                </details>
                <details className="rounded-md border border-ink-100 p-3">
                  <summary className="cursor-pointer font-semibold text-ink-900">Nguồn tham khảo ({approvedPayload.approved_sources.length})</summary>
                  <ul className="mt-2 space-y-2">
                    {approvedPayload.approved_sources.map((s) => (
                      <li key={s.id}><strong>{s.title}</strong> · {s.verification === "verified" ? "Đã xác minh" : "Chưa xác minh"}{s.scope_note ? ` · ${s.scope_note}` : ""}</li>
                    ))}
                  </ul>
                </details>
                <details className="rounded-md border border-ink-100 p-3">
                  <summary className="cursor-pointer font-semibold text-ink-900">Kinh nghiệm thương mại ({approvedPayload.commercial_experiences.length})</summary>
                  <ul className="mt-2 space-y-3">
                    {approvedPayload.commercial_experiences.map((e) => (
                      <li key={e.id}>
                        <p className="font-semibold text-ink-900">{e.title}</p>
                        <p className="text-ink-700">{e.experience}</p>
                        <p className="text-xs text-ink-600">
                          {e.usage === "public" ? "Dùng công khai" : e.usage === "internal" ? "Chỉ nội bộ" : "Chưa phân loại"} · {e.confirmation === "confirmed" ? "Đã xác nhận" : "Chưa xác nhận"}{e.is_sample ? " · Dữ liệu mẫu" : ""}{e.scope ? ` · Phạm vi: ${e.scope}` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                </details>
              </div>
            </Card>
          )}

          {access.manage && versionsReadable && (
            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink-900">Đề xuất nội dung bằng AI</h2>
              <div className="mt-4">
                <AiProposalPanel
                  categoryId={categoryId}
                  categoryName={categoryDisplayName(raw)}
                  jobs={aiJobs.jobs}
                  missingSchema={aiJobs.missingSchema}
                  hasOpenDraft={Boolean(draft || pending)}
                  knowledgeState={approved ? "own" : inherited ? "inherited" : "none"}
                />
              </div>
            </Card>
          )}

          {showEditor && (
            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink-900">{draft ? "Bản nháp" : "Bản chỉnh sửa mới"}</h2>
              <p className="mt-1 text-sm text-ink-600">
                {draft ? "Đang sửa bản nháp. Nội dung chưa được dùng cho đến khi duyệt." : approved ? `Đang tạo bản mới từ phiên bản ${approved.version}. Bản đang dùng vẫn giữ nguyên cho đến khi bản mới được duyệt.` : "Thiết lập lần đầu. Nhập phần cơ bản trước, bổ sung chi tiết sau."}
              </p>
              <div className="mt-5">
                <KnowledgeEditor
                  key={draft?.id ?? `new-${approved?.id ?? "none"}`}
                  categoryId={categoryId}
                  versionId={draft?.id ?? ""}
                  revision={draft?.revision ?? 0}
                  initialValues={valuesFromPayload(editorBase)}
                  changeReasonDefault={draft?.change_reason ?? ""}
                  canConfirm={access.review}
                  productFields={productFields}
                />
              </div>
            </Card>
          )}

          {primary === "REVIEW" && pending && pendingPayload && (
            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink-900">Duyệt kiến thức</h2>
              <p className="mt-1 text-sm text-ink-600">Đọc nội dung bản chờ duyệt rồi quyết định. Bạn không sửa được nội dung ở đây.</p>
              <div className="mt-4">
                <ReviewPanel categoryId={categoryId} versionId={pending.id} revision={pending.revision} submittedBy={pending.created_by} />
              </div>
              <div className="mt-6 space-y-3 border-t border-ink-100 pt-4 text-sm">
                {LIST_FIELDS.map((f) => (
                  <div key={f.key}>
                    <p className="font-semibold text-ink-800">{f.label}</p>
                    <ListPreview items={pendingPayload[f.key] as string[]} />
                  </div>
                ))}
                <div>
                  <p className="font-semibold text-ink-800">Kinh nghiệm thương mại</p>
                  {pendingPayload.commercial_experiences.length === 0 ? <p className="text-ink-500">Chưa có</p> : (
                    <ul className="ml-5 list-disc text-ink-700">{pendingPayload.commercial_experiences.map((e) => <li key={e.id}>{e.title} · {e.usage === "public" ? "công khai" : e.usage === "internal" ? "nội bộ" : "chưa phân loại"} · {e.confirmation === "confirmed" ? "đã xác nhận" : "chưa xác nhận"}</li>)}</ul>
                  )}
                </div>
                <div>
                  <p className="font-semibold text-ink-800">Nguồn</p>
                  <ListPreview items={pendingPayload.approved_sources.map((s) => `${s.title} · ${s.verification === "verified" ? "đã xác minh" : "chưa xác minh"}`)} />
                </div>
              </div>
            </Card>
          )}

          {primary === "WAITING" && (
            <Card className="p-5 text-sm text-ink-700">Kiến thức này đang chờ người có quyền duyệt. Bạn không cần thao tác thêm.</Card>
          )}
        </div>

        <aside className="space-y-5">
          <Card className="p-5">
            <h2 className="text-base font-semibold text-ink-900">Lịch sử phiên bản</h2>
            {history.length === 0 ? (
              <p className="mt-2 text-sm text-ink-600">Chưa có phiên bản đã duyệt hoặc đã thay thế.</p>
            ) : (
              <ul className="mt-3 space-y-4 text-sm">
                {history.map((v) => {
                  const sum = changeSummaries.get(v.id);
                  const p = parsePayload(v.payload);
                  return (
                    <li key={v.id} className="border-b border-ink-100 pb-4 last:border-0">
                      <p className="font-semibold text-ink-900">Phiên bản {v.version} · {STATE_LABEL[v.state]}</p>
                      <p className="text-ink-600">Cập nhật {formatDateTime(v.updated_at)}</p>
                      {v.change_reason && <p className="mt-1 whitespace-pre-line text-ink-700">{v.change_reason}</p>}
                      {sum && approved && v.id !== approved.id && (
                        <p className="mt-1 text-xs text-ink-600">
                          {sum.overviewChanged ? "Tổng quan đã đổi. " : ""}
                          {sum.sections.length ? `Khác bản đang dùng: ${sum.sections.map((s) => `${s.label} (+${s.added}/−${s.removed})`).join("; ")}` : "Nội dung chính giống bản đang dùng."}
                        </p>
                      )}
                      {access.manage && p && (
                        <details className="mt-2">
                          <summary className="cursor-pointer text-sm font-semibold text-brand-700">Xem nội dung phiên bản này</summary>
                          <div className="mt-2 space-y-2 text-sm text-ink-700">
                            <p>{p.industry_overview || "Chưa có tổng quan."}</p>
                            {LIST_FIELDS.map((f) => (p[f.key] as string[]).length ? <p key={f.key}><strong>{f.label}:</strong> {(p[f.key] as string[]).length} mục</p> : null)}
                          </div>
                        </details>
                      )}
                      {access.manage && v.state !== "PENDING_REVIEW" && !draft && (
                        <div className="mt-3">
                          <RestorePanel categoryId={categoryId} sourceVersionId={v.id} sourceLabel={`phiên bản ${v.version}`} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {access.manage && approved && !pending && !draft && (
            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink-900">Lưu trữ</h2>
              <div className="mt-3">
                <ArchivePanel
                  categoryId={categoryId}
                  versionId={approved.id}
                  revision={approved.revision}
                  label={inherited ? "Bỏ kiến thức riêng, dùng lại của ngành cha" : "Lưu trữ kiến thức"}
                />
              </div>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}

/** Lịch sử đề xuất AI của ngành (chỉ người có quyền quản lý). Thiếu migration thì báo cấu hình, không làm hỏng trang. */
async function loadAiJobs(categoryId: string, canManage: boolean): Promise<{ jobs: ReturnType<typeof toJobView>[]; missingSchema: boolean }> {
  if (!canManage) return { jobs: [], missingSchema: false };
  try {
    const rows = await getStore().listCategoryKnowledgeAiJobs(categoryId);
    return { jobs: rows.slice(0, 5).map((r) => toJobView(r)), missingSchema: false };
  } catch (error) {
    if (isMissingSchemaError(error)) return { jobs: [], missingSchema: true };
    throw error;
  }
}
