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
  toCategoryLike,
  valuesFromPayload,
} from "@/lib/content-knowledge/admin-view";
import { toVersionRecords } from "@/lib/content-knowledge/adapter";
import { EMPTY_PAYLOAD, validatePayload, type CategoryKnowledgePayload } from "@/lib/content-knowledge/schema";
import type { KnowledgeVersionRecord } from "@/lib/content-knowledge/resolver";
import { Card, EmptyState, formatDateTime } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { ArchivePanel, KnowledgeEditor, ReviewPanel } from "../editor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kiến thức ngành hàng" };

const STATE_LABEL: Record<KnowledgeVersionRecord["state"], string> = {
  DRAFT: "Bản nháp",
  PENDING_REVIEW: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Bị từ chối",
  SUPERSEDED: "Đã thay thế",
  ARCHIVED: "Đã lưu trữ",
};

function param(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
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
  const sp = await searchParams;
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

  const path = [...ancestorsOf(categoryId, categories).reverse(), me];
  const approved = own.find((v) => v.state === "APPROVED") ?? null;
  const pending = own.find((v) => v.state === "PENDING_REVIEW") ?? null;
  const draft = own.find((v) => v.state === "DRAFT") ?? null;
  const editing = param(sp.edit) === "1";
  const fromId = param(sp.from);
  const fromVersion = fromId ? own.find((v) => v.id === fromId) ?? null : null;
  // Nền để soạn: bản nháp hiện có, rồi bản người dùng chọn làm nền, rồi bản đang dùng.
  const base = draft ?? fromVersion ?? approved;
  const basePayload = base ? parsePayload(base.payload) : null;
  const sections = basePayload ? filledSections(basePayload) : null;
  // Trình biên tập chỉ mở khi người dùng bấm hoặc khi đang có bản nháp. Trang đã duyệt không tự mở form.
  const showEditor = access.manage && versionsReadable && (editing || primary === "CONTINUE_DRAFT");
  const showReview = primary === "REVIEW" && pending;

  const pendingPayload = pending ? parsePayload(pending.payload) : null;
  const url = `/crm/content-studio/settings/knowledge/${categoryId}`;

  return (
    <div>
      <PageHeader
        title={categoryDisplayName(raw)}
        sub={KNOWLEDGE_STATUS_HINT[status.status]}
        breadcrumbs={
          <nav aria-label="Đường dẫn" className="text-sm text-ink-500">
            <Link href="/crm/content-studio/settings/knowledge" className="font-semibold text-brand-700 hover:underline">Kiến thức ngành hàng</Link>
            {path.slice(0, -1).map((c) => (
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
          primary === "SETUP" || primary === "CONTINUE_DRAFT" || primary === "NEW_REVISION" || primary === "UPDATE_FROM_PARENT" ? (
            <Link href={`${url}?edit=1`} className="btn-primary">
              {primary === "SETUP" ? "Thiết lập kiến thức" : primary === "CONTINUE_DRAFT" ? "Tiếp tục chỉnh sửa" : primary === "UPDATE_FROM_PARENT" ? "Kiểm tra và cập nhật" : "Tạo bản chỉnh sửa"}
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

      <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-5">
          {/* Thông tin đang có, rõ là nội dung nào đang dùng */}
          <Card className="p-5">
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-ink-500">Trạng thái</dt>
                <dd className="mt-1 font-semibold text-ink-900">{KNOWLEDGE_STATUS_LABEL[status.status]}</dd>
              </div>
              <div>
                <dt className="text-ink-500">Đang dùng</dt>
                <dd className="mt-1 text-ink-900">
                  {approved ? `Kiến thức riêng, phiên bản ${approved.version} (đã duyệt ${approved.approved_at ? formatDateTime(approved.approved_at) : ""})` : "Chưa có kiến thức riêng đã duyệt"}
                </dd>
              </div>
              <div>
                <dt className="text-ink-500">Cập nhật gần nhất</dt>
                <dd className="mt-1 text-ink-900">{own[0] ? formatDateTime(own[0].updated_at) : "—"}</dd>
              </div>
              <div>
                <dt className="text-ink-500">Đang soạn</dt>
                <dd className="mt-1 text-ink-900">{draft ? "Có bản nháp chưa gửi duyệt" : pending ? "Bản đang chờ duyệt" : "Không có"}</dd>
              </div>
            </dl>
          </Card>

          {/* Nguồn kiến thức theo cấp, không gộp âm thầm */}
          <Card className="p-5">
            <h2 className="text-base font-semibold text-ink-900">Nguồn kiến thức</h2>
            <ul className="mt-3 space-y-2 text-sm">
              <li className="flex gap-2"><span className="font-semibold text-ink-900">Kiến thức B2B dùng chung</span><span className="text-ink-600">áp dụng cho mọi ngành</span></li>
              {[...ancestorsOf(categoryId, categories)].reverse().map((c) => {
                const ap = versions.find((v) => v.category_id === c.id && v.state === "APPROVED");
                return (
                  <li key={c.id} className="flex gap-2">
                    <span className="font-semibold text-ink-900">Kế thừa từ {c.name}</span>
                    <span className="text-ink-600">{ap ? `phiên bản ${ap.version}, đã duyệt` : "chưa có kiến thức đã duyệt"}</span>
                  </li>
                );
              })}
              <li className="flex gap-2">
                <span className="font-semibold text-ink-900">Kiến thức riêng của {me.name}</span>
                <span className="text-ink-600">{approved ? `phiên bản ${approved.version}, đã duyệt` : "chưa có"}</span>
              </li>
            </ul>
            <p className="mt-3 text-xs text-ink-500">Chỉ ngành cha trực tiếp được cập nhật ở trang của ngành cha. Ngành con không sửa được kiến thức của ngành cha.</p>
          </Card>

          {/* Khu vực làm việc: một hành động chính */}
          {showEditor && (
            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink-900">
                {draft ? "Bản nháp" : approved && primary === "NEW_REVISION" ? "Bản chỉnh sửa mới" : "Thiết lập kiến thức"}
              </h2>
              {approved && primary === "NEW_REVISION" && (
                <p className="mt-1 text-sm text-ink-600">Bản đang dùng vẫn giữ nguyên cho đến khi bản mới được duyệt.</p>
              )}
              {sections && (
                <p className="mt-2 text-sm text-ink-600">
                  Đã có: {sections.filled.join(", ") || "chưa có mục nào"}. Còn thiếu: {sections.missing.join(", ") || "không"}.
                </p>
              )}
              <div className="mt-5">
                <KnowledgeEditor
                  key={`${draft?.id ?? "new"}-${fromVersion?.id ?? ""}`}
                  categoryId={categoryId}
                  categoryName={me.name}
                  versionId={draft?.id ?? ""}
                  revision={draft?.revision ?? 0}
                  initialValues={valuesFromPayload(basePayload ?? EMPTY_PAYLOAD)}
                  changeReasonDefault={draft?.change_reason ?? ""}
                />
              </div>
            </Card>
          )}

          {showReview && pending && (
            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink-900">Duyệt kiến thức</h2>
              <p className="mt-1 text-sm text-ink-600">Đọc nội dung bản chờ duyệt rồi quyết định. Bạn không sửa được nội dung ở đây.</p>
              <div className="mt-4">
                <ReviewPanel
                  categoryId={categoryId}
                  versionId={pending.id}
                  revision={pending.revision}
                  submittedBy={pending.created_by}
                />
              </div>
              {pendingPayload && (
                <div className="mt-6 space-y-3 border-t border-ink-100 pt-4 text-sm">
                  {LIST_FIELDS.map((f) => {
                    const items = pendingPayload[f.key] as string[];
                    return (
                      <div key={f.key}>
                        <p className="font-semibold text-ink-800">{f.label}</p>
                        {items.length ? <ul className="ml-5 list-disc text-ink-700">{items.map((i) => <li key={i}>{i}</li>)}</ul> : <p className="text-ink-500">Chưa có</p>}
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          )}

          {access.manage && approved && !pending && !draft && (
            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink-900">Lưu trữ</h2>
              <div className="mt-3">
                <ArchivePanel categoryId={categoryId} versionId={approved.id} revision={approved.revision} />
              </div>
            </Card>
          )}

          {!showEditor && !showReview && primary === "WAITING" && (
            <Card className="p-5 text-sm text-ink-700">Kiến thức này đang chờ người có quyền duyệt. Bạn không cần thao tác thêm.</Card>
          )}
        </div>

        {/* Lịch sử phiên bản: thu gọn, không hiện mã kỹ thuật */}
        <aside>
          <Card className="p-5">
            <h2 className="text-base font-semibold text-ink-900">Lịch sử phiên bản</h2>
            {own.length === 0 ? (
              <p className="mt-2 text-sm text-ink-600">Chưa có phiên bản nào.</p>
            ) : (
              <ul className="mt-3 space-y-3 text-sm">
                {own.map((v) => (
                  <li key={v.id} className="border-b border-ink-100 pb-3 last:border-0">
                    <p className="font-semibold text-ink-900">Phiên bản {v.version} · {STATE_LABEL[v.state]}</p>
                    <p className="text-ink-600">Cập nhật {formatDateTime(v.updated_at)}</p>
                    {v.change_reason && <p className="mt-1 whitespace-pre-line text-ink-700">{v.change_reason}</p>}
                    {access.manage && v.state !== "DRAFT" && v.state !== "PENDING_REVIEW" && (
                      <Link href={`${url}?edit=1&from=${v.id}`} className="mt-1 inline-block text-sm font-semibold text-brand-700 hover:underline">
                        Dùng làm nền cho bản mới
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}

/** Payload trong DB được kiểm lại trước khi hiển thị. Dữ liệu không đọc được trả về null, không hiện giả. */
function parsePayload(raw: unknown): CategoryKnowledgePayload | null {
  const r = validatePayload(raw);
  return r.ok ? r.value : null;
}
