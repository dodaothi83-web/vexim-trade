import Link from "next/link";
import { BookOpen, ChevronRight } from "lucide-react";
import { redirect } from "next/navigation";

import { getStore } from "@/lib/db";
import { requireSession } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { isMissingSchemaError } from "@/lib/content-studio/settings-core";
import {
  buildKnowledgeTree,
  KNOWLEDGE_STATUS_LABEL,
  knowledgeScreenAccess,
  toCategoryLike,
  type KnowledgeListStatus,
} from "@/lib/content-knowledge/admin-view";
import { toVersionRecords } from "@/lib/content-knowledge/adapter";
import { Card, EmptyState, formatDateTime } from "@/components/ui";
import { PageHeader } from "@/components/page-header";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kiến thức ngành hàng" };

const STATUS_OPTIONS: { value: KnowledgeListStatus | "ALL"; label: string }[] = [
  { value: "ALL", label: "Tất cả trạng thái" },
  ...(Object.keys(KNOWLEDGE_STATUS_LABEL) as KnowledgeListStatus[]).map((s) => ({ value: s, label: KNOWLEDGE_STATUS_LABEL[s] })),
];

const BADGE: Record<KnowledgeListStatus, string> = {
  NOT_SET: "bg-ink-100 text-ink-700",
  INHERITED: "bg-sky-50 text-sky-800",
  DRAFTING: "bg-amber-50 text-amber-800",
  PENDING: "bg-amber-100 text-amber-900",
  APPROVED: "bg-emerald-50 text-emerald-800",
  NEEDS_UPDATE: "bg-rose-50 text-rose-800",
  ARCHIVED: "bg-ink-200 text-ink-600",
};

function param(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

export default async function KnowledgeListPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireSession();
  const access = knowledgeScreenAccess({
    manage: hasPermission(session.role, "seo.manage"),
    review: hasPermission(session.role, "blog.expert_review"),
  });
  if (access === "none") redirect("/crm/content-studio/settings");

  const sp = await searchParams;
  const q = param(sp.q).slice(0, 120);
  const status = (param(sp.status) || "ALL") as KnowledgeListStatus | "ALL";
  const openIds = new Set(param(sp.open).split(",").filter(Boolean).slice(0, 200));

  const store = getStore();
  const categories = (await store.listCategories()).map(toCategoryLike);
  let versionsReadable = true;
  let versions: ReturnType<typeof toVersionRecords>["versions"] = [];
  try {
    const rows = await store.listCategoryKnowledgeVersions();
    versions = toVersionRecords(rows).versions;
  } catch (error) {
    if (!isMissingSchemaError(error)) throw error;
    versionsReadable = false;
  }
  const rows = buildKnowledgeTree({
    categories, versions, query: q, statusFilter: status, expanded: openIds,
  });
  const filtering = !!q || status !== "ALL";
  const withQuery = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const next = { q, status, open: [...openIds].join(","), ...patch };
    for (const [k, v] of Object.entries(next)) if (v && v !== "ALL") p.set(k, v);
    const s = p.toString();
    return `/crm/content-studio/settings/knowledge${s ? `?${s}` : ""}`;
  };

  return (
    <div>
      <PageHeader
        title="Kiến thức ngành hàng"
        sub="Kiến thức riêng của từng ngành. Dùng để viết đề cương và kiểm tra bài."
        breadcrumbs={
          <nav aria-label="Đường dẫn" className="text-sm text-ink-500">
            <Link href="/crm/content-studio" className="font-semibold text-brand-700 hover:underline">Quản lý nội dung</Link>
            <ChevronRight className="mx-1 inline h-3.5 w-3.5" aria-hidden="true" />
            <Link href="/crm/content-studio/settings" className="font-semibold text-brand-700 hover:underline">Cài đặt</Link>
            <ChevronRight className="mx-1 inline h-3.5 w-3.5" aria-hidden="true" />
            <span>Kiến thức ngành hàng</span>
          </nav>
        }
      />

      {access === "review_only" && (
        <Card className="mb-5 border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
          Bạn đang xem với quyền duyệt. Bạn có thể xem và duyệt kiến thức đang chờ duyệt, nhưng không sửa nội dung.
        </Card>
      )}
      {!versionsReadable && (
        <Card className="mb-5 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Chưa đọc được trạng thái kiến thức vì cơ sở dữ liệu chưa được cập nhật. Báo người phụ trách kỹ thuật trước khi thay đổi.
        </Card>
      )}

      <Card className="mb-4 p-4">
        <form method="get" className="grid gap-3 sm:grid-cols-[1fr_220px_auto] sm:items-end">
          <div>
            <label htmlFor="q" className="label">Tìm ngành hàng</label>
            <input id="q" name="q" defaultValue={q} className="input" placeholder="Nhập tên hoặc đường dẫn" />
          </div>
          <div>
            <label htmlFor="status" className="label">Trạng thái</label>
            <select id="status" name="status" defaultValue={status} className="input">
              {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <button type="submit" className="btn-primary">Lọc</button>
        </form>
        <p className="mt-3 text-sm text-ink-600">
          <span className="font-semibold">Kiến thức B2B dùng chung</span> áp dụng cho mọi ngành. Ngành con kế thừa kiến thức của ngành cha đã duyệt và có thể bổ sung phần riêng.
        </p>
      </Card>

      {categories.length === 0 ? (
        <EmptyState icon={<BookOpen className="h-6 w-6" aria-hidden="true" />} title="Chưa có ngành hàng" sub="Tạo ngành hàng trong phần Danh mục, rồi quay lại đây để thiết lập kiến thức." />
      ) : rows.length === 0 ? (
        <EmptyState icon={<BookOpen className="h-6 w-6" aria-hidden="true" />} title="Không có ngành hàng phù hợp" sub="Thử từ khóa khác hoặc chọn 'Tất cả trạng thái'." />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-ink-100 text-xs font-semibold uppercase tracking-wide text-ink-500">
              <tr>
                <th className="px-4 py-3">Ngành hàng</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Nguồn kiến thức</th>
                <th className="px-4 py-3">Cập nhật gần nhất</th>
                <th className="px-4 py-3"><span className="sr-only">Thao tác</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-ink-100 last:border-0">
                  <td className="px-4 py-3" style={{ paddingLeft: `${16 + r.depth * 20}px` }}>
                    <div className="flex items-center gap-2">
                      {r.hasChildren && !filtering ? (
                        <Link
                          href={withQuery({ open: openIds.has(r.id) ? [...openIds].filter((x) => x !== r.id).join(",") : [...openIds, r.id].join(",") })}
                          className="rounded px-1 text-ink-500 hover:bg-ink-100"
                          aria-label={openIds.has(r.id) ? `Thu gọn ${r.name}` : `Mở rộng ${r.name}`}
                        >
                          {openIds.has(r.id) ? "▾" : "▸"}
                        </Link>
                      ) : (
                        <span className="w-4" aria-hidden="true" />
                      )}
                      <Link href={`/crm/content-studio/settings/knowledge/${r.id}`} className="font-semibold text-ink-900 hover:underline">{r.name}</Link>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {versionsReadable ? (
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${BADGE[r.status]}`} title={r.statusHint}>{r.statusLabel}</span>
                    ) : (
                      <span className="text-ink-500">Chưa đọc được</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-ink-700">
                    {r.inheritedFromName ? `Kế thừa từ ${r.inheritedFromName}` : r.status === "APPROVED" || r.status === "NEEDS_UPDATE" ? "Kiến thức riêng" : "Kiến thức B2B dùng chung"}
                  </td>
                  <td className="px-4 py-3 text-ink-600">{r.updatedAt ? formatDateTime(r.updatedAt) : "—"}</td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/crm/content-studio/settings/knowledge/${r.id}`} className="font-semibold text-brand-700 hover:underline">Xem</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
