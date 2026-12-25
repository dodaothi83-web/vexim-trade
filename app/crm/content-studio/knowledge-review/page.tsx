import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCheck, ChevronRight } from "lucide-react";

import { getStore } from "@/lib/db";
import { requireSession } from "@/lib/auth/session";
import { hasPermission, staffHomePath } from "@/lib/auth/permissions";
import { isMissingSchemaError } from "@/lib/content-studio/settings-core";
import { toCategoryLike } from "@/lib/content-knowledge/admin-view";
import { buildReviewQueue, recentReviewDecisions, reviewQueueAccess } from "@/lib/content-knowledge/review-queue";
import { Card, EmptyState, formatDateTime } from "@/components/ui";
import { PageHeader } from "@/components/page-header";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kiến thức chờ duyệt" };

function param(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

/**
 * Lối vào riêng cho người duyệt kiến thức (blog.expert_review) mà không cần seo.manage
 * hay toàn bộ Cài đặt. Duyệt và từ chối vẫn thực hiện ở trang chi tiết ngành, qua server action có kiểm quyền.
 */
export default async function KnowledgeReviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireSession();
  const perms = {
    manage: hasPermission(session.role, "seo.manage"),
    review: hasPermission(session.role, "blog.expert_review"),
  };
  if (reviewQueueAccess(perms) === "denied") redirect(staffHomePath(session.role));

  const sp = await searchParams;
  const store = getStore();
  const categories = (await store.listCategories()).map(toCategoryLike);
  let readable = true;
  let rows: Awaited<ReturnType<typeof store.listCategoryKnowledgeVersions>> = [];
  try {
    rows = await store.listCategoryKnowledgeVersions();
  } catch (error) {
    if (!isMissingSchemaError(error)) throw error;
    readable = false;
  }
  const queue = buildReviewQueue({ categories, versionRows: rows, industryId: param(sp.industry) || null });
  const decisions = readable ? recentReviewDecisions({ categories, versionRows: rows, limit: 20 }) : [];

  return (
    <div>
      <PageHeader
        title="Kiến thức chờ duyệt"
        sub="Kiến thức ngành hàng do người quản lý gửi lên. Bạn đọc, kiểm nguồn rồi duyệt hoặc từ chối. Không sửa nội dung ở đây."
        breadcrumbs={
          <nav aria-label="Đường dẫn" className="text-sm text-ink-500">
            <Link href="/crm/content-studio" className="font-semibold text-brand-700 hover:underline">Quản lý nội dung</Link>
            <ChevronRight className="mx-1 inline h-3.5 w-3.5" aria-hidden="true" />
            <span>Kiến thức chờ duyệt</span>
          </nav>
        }
      />

      {!readable ? (
        <Card className="mb-5 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Chưa đọc được danh sách chờ duyệt vì cơ sở dữ liệu chưa được cập nhật. Báo người phụ trách kỹ thuật trước khi duyệt.
        </Card>
      ) : (
        <>
          <Card className="mb-4 p-4">
            <form method="get" className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <div>
                <label htmlFor="industry" className="label">Lọc theo ngành hàng</label>
                <select id="industry" name="industry" defaultValue={queue.industryId ?? ""} className="input">
                  <option value="">Tất cả ngành hàng ({queue.total})</option>
                  {queue.industries.map((i) => (
                    <option key={i.id} value={i.id}>{i.name} ({i.count})</option>
                  ))}
                </select>
              </div>
              <button type="submit" className="btn-secondary">Lọc</button>
            </form>
            <p className="mt-3 text-sm text-ink-700">
              {queue.total === 0 ? "Hiện không có bản nào đang chờ duyệt." : `Có ${queue.total} bản đang chờ duyệt.`}
            </p>
          </Card>

          {queue.total === 0 ? (
            <EmptyState icon={<CheckCheck className="h-6 w-6" aria-hidden="true" />} title="Không có bản chờ duyệt" sub="Khi người quản lý gửi kiến thức, bản đó sẽ xuất hiện ở đây." />
          ) : queue.items.length === 0 ? (
            <EmptyState icon={<CheckCheck className="h-6 w-6" aria-hidden="true" />} title="Không có bản phù hợp" sub="Chọn 'Tất cả ngành hàng' để xem toàn bộ." />
          ) : (
            <Card className="mb-8 overflow-x-auto p-0">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-ink-100 text-xs font-semibold uppercase tracking-wide text-ink-500">
                  <tr>
                    <th className="px-4 py-3">Ngành hàng</th>
                    <th className="px-4 py-3">Phiên bản</th>
                    <th className="px-4 py-3">Gửi bởi</th>
                    <th className="px-4 py-3">Gửi lúc</th>
                    <th className="px-4 py-3"><span className="sr-only">Thao tác</span></th>
                  </tr>
                </thead>
                <tbody>
                  {queue.items.map((item) => (
                    <tr key={item.versionId} className="border-b border-ink-100 last:border-0">
                      <td className="px-4 py-3 font-semibold text-ink-900">{item.categoryName}</td>
                      <td className="px-4 py-3 text-ink-700">Phiên bản {item.version}</td>
                      <td className="px-4 py-3 text-ink-700">{item.submittedBy ?? "Không rõ"}</td>
                      <td className="px-4 py-3 text-ink-600">{item.submittedAt ? formatDateTime(item.submittedAt) : "—"}</td>
                      <td className="px-4 py-3 text-right">
                        <Link href={`/crm/content-studio/settings/knowledge/${item.categoryId}`} className="font-semibold text-brand-700 hover:underline">
                          Xem và duyệt
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}

      {readable && (
        <section aria-labelledby="decisions-title">
          <h2 id="decisions-title" className="mb-3 text-base font-semibold text-ink-900">Quyết định gần đây</h2>
          {decisions.length === 0 ? (
            <Card className="p-4 text-sm text-ink-600">Chưa có quyết định nào.</Card>
          ) : (
            <Card className="overflow-x-auto p-0">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-ink-100 text-xs font-semibold uppercase tracking-wide text-ink-500">
                  <tr>
                    <th className="px-4 py-3">Ngành hàng</th>
                    <th className="px-4 py-3">Kết quả</th>
                    <th className="px-4 py-3">Người quyết định</th>
                    <th className="px-4 py-3">Thời điểm</th>
                    <th className="px-4 py-3">Lý do</th>
                  </tr>
                </thead>
                <tbody>
                  {decisions.map((d) => (
                    <tr key={d.versionId} className="border-b border-ink-100 last:border-0">
                      <td className="px-4 py-3 text-ink-900">{d.categoryName} · phiên bản {d.version}</td>
                      <td className="px-4 py-3 text-ink-700">{d.outcome === "approved" ? "Đã duyệt" : "Đã từ chối"}</td>
                      <td className="px-4 py-3 text-ink-700">{d.decidedBy ?? "Không rõ"}</td>
                      <td className="px-4 py-3 text-ink-600">{d.decidedAt ? formatDateTime(d.decidedAt) : "—"}</td>
                      <td className="px-4 py-3 text-ink-700">{d.reason ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </section>
      )}
    </div>
  );
}
