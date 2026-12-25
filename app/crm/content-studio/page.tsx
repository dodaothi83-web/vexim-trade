import Link from "next/link";

import { getStore } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { loadMonthlyAiSpend, loadStudioSettings, type StudioRead } from "@/lib/content-studio/read";
import { DEFAULT_MONTHLY_BUDGET_USD } from "@/lib/content-studio/constants";
import {
  automationState,
  DEFAULT_STUDIO_VALUES,
  scheduleSummary,
  type AutomationState,
} from "@/lib/content-studio/settings-core";
import { formatUsd } from "@/lib/content-studio/labels";
import type { Post, SeoAgentSettings } from "@/lib/types";
import { Button, Card, formatDate } from "@/components/ui";
import { PageHeader } from "@/components/page-header";

export const dynamic = "force-dynamic";
export const metadata = { title: "Quản lý nội dung" };

type PostsRead = StudioRead<Post[]>;

async function loadPosts(): Promise<PostsRead> {
  try {
    return { state: "ok", value: await getStore().listPosts() };
  } catch {
    console.error("[content-studio] không đọc được danh sách bài viết");
    return { state: "unavailable" };
  }
}

/** Số đếm chỉ hiện khi đọc được; không đọc được thì nói rõ là chưa có dữ liệu. */
function countText(read: PostsRead, pick: (posts: Post[]) => number): string {
  return read.state === "ok" ? String(pick(read.value)) : "Chưa có dữ liệu";
}

export default async function ContentStudioOverviewPage() {
  const session = await requirePagePermission("blog.manage");
  const canManageSettings = hasPermission(session.role, "seo.manage");

  const [posts, settingsRead, spendRead] = await Promise.all([loadPosts(), loadStudioSettings(), loadMonthlyAiSpend()]);

  const published = posts.state === "ok" ? posts.value.filter((p) => p.status === "published") : [];
  const drafts = posts.state === "ok" ? posts.value.filter((p) => p.status === "draft") : [];
  // Chờ duyệt = bản nháp do AI soạn, đang đợi người duyệt. Bài viết tay không nằm ở mục Bản nháp.
  const pendingReview = drafts.filter((p) => p.origin === "ai");
  const recent = posts.state === "ok" ? [...posts.value].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 5) : [];

  const settings: SeoAgentSettings | null = settingsRead.state === "ok" ? settingsRead.value : null;
  const settingsReady = settingsRead.state === "ok";
  const values = settings ?? null;
  const emergency = settings?.emergency_stopped ?? false;
  const paused = settings?.automation_paused ?? false;
  const automation: AutomationState | null = settingsReady
    ? automationState({ emergency_stopped: emergency, automation_paused: paused, auto_generate_enabled: settings?.auto_generate_enabled })
    : null;

  const budgetLimit = values?.monthly_budget_usd ?? DEFAULT_MONTHLY_BUDGET_USD;
  const spent = spendRead.state === "ok" ? spendRead.value.spentUsd : null;
  const remaining = spent === null ? null : Math.max(0, budgetLimit - spent);

  // Việc cần xử lý: chỉ những việc có thật.
  const tasks: { key: string; text: string; href?: string; cta?: string; tone: "warn" | "info" }[] = [];
  if (settingsRead.state === "needs_setup") {
    tasks.push({ key: "setup", text: "Cơ sở dữ liệu chưa được cập nhật nên Content Studio chưa đọc được cấu hình. Báo người phụ trách kỹ thuật.", tone: "warn" });
  }
  if (pendingReview.length > 0) {
    tasks.push({ key: "review", text: `${pendingReview.length} bài chờ duyệt`, href: "/crm/posts", cta: "Xem bài", tone: "info" });
  }
  if (drafts.length > 0) {
    tasks.push({ key: "drafts", text: `${drafts.length} bản nháp chưa đăng`, href: "/crm/posts", cta: "Mở bản nháp", tone: "info" });
  }
  if (spent !== null && remaining !== null && remaining <= 0) {
    tasks.push({
      key: "budget",
      text: "Đã dùng hết ngân sách AI của tháng này.",
      href: canManageSettings ? "/crm/content-studio/settings" : undefined,
      cta: canManageSettings ? "Xem ngân sách" : undefined,
      tone: "warn",
    });
  }

  return (
    <div>
      <PageHeader
        title="Quản lý nội dung"
        sub="Bài viết, lịch đăng và chi phí AI của trang tin Vexim Trade."
        actions={
          <Link href="/crm/posts/new">
            <Button variant="primary">Viết bài mới</Button>
          </Link>
        }
      />

      {emergency && (
        <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <p className="font-semibold">Content Studio đang dừng khẩn cấp.</p>
          <p className="mt-1">Mọi yêu cầu AI của Content Studio đang bị chặn. Bài viết vẫn soạn và đăng thủ công bình thường.</p>
          {canManageSettings && (
            <Link href="/crm/content-studio/settings" className="mt-2 inline-block font-semibold text-rose-900 underline">
              Mở cài đặt
            </Link>
          )}
        </div>
      )}
      {!emergency && paused && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">Tự động hóa đang tạm dừng.</p>
          <p className="mt-1">Không chạy tác vụ theo lịch mới. Thao tác thủ công vẫn dùng được.</p>
        </div>
      )}

      <section className="mb-5" aria-labelledby="studio-tasks">
        <h2 id="studio-tasks" className="mb-2 text-[13px] font-bold uppercase tracking-wide text-ink-500">Cần xử lý</h2>
        {tasks.length === 0 ? (
          <Card className="p-4 text-sm text-ink-600">Không có việc cần xử lý.</Card>
        ) : (
          <Card className="divide-y divide-ink-100 overflow-hidden p-0">
            {tasks.map((task) => (
              <div key={task.key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <p className={task.tone === "warn" ? "font-semibold text-amber-800" : "font-semibold text-ink-900"}>{task.text}</p>
                {task.href && task.cta && (
                  <Link href={task.href} className="font-semibold text-brand-700 hover:underline">{task.cta}</Link>
                )}
              </div>
            ))}
          </Card>
        )}
      </section>

      <section className="grid gap-3 sm:grid-cols-3" aria-label="Số liệu bài viết">
        <Stat label="Đã đăng" value={countText(posts, (p) => p.filter((x) => x.status === "published").length)} />
        <Stat label="Bản nháp" value={countText(posts, (p) => p.filter((x) => x.status === "draft").length)} />
        <Stat label="Chờ duyệt" value={countText(posts, (p) => p.filter((x) => x.status === "draft" && x.origin === "ai").length)} />
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-labelledby="recent-posts">
          <div className="mb-2 flex items-center justify-between">
            <h2 id="recent-posts" className="text-[13px] font-bold uppercase tracking-wide text-ink-500">Bài viết gần đây</h2>
            <Link href="/crm/posts" className="text-sm font-semibold text-brand-700 hover:underline">Xem tất cả</Link>
          </div>
          {posts.state !== "ok" ? (
            <Card className="p-4 text-sm text-ink-600">Chưa có dữ liệu. Tải lại trang sau ít phút.</Card>
          ) : recent.length === 0 ? (
            <Card className="p-6 text-center text-sm text-ink-600">
              <p className="font-semibold text-ink-900">Chưa có bài viết</p>
              <p className="mt-1">Bấm “Viết bài mới” để bắt đầu.</p>
            </Card>
          ) : (
            <Card className="overflow-x-auto p-0">
              <table className="w-full min-w-[480px] text-left text-[13px]">
                <thead className="border-b border-ink-200 text-[11px] uppercase tracking-wide text-ink-500">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Tiêu đề</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Trạng thái</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Cập nhật</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {recent.map((post) => (
                    <tr key={post.id} className="hover:bg-ink-50">
                      <td className="px-4 py-3">
                        <Link href={`/crm/posts/${post.id}`} className="font-semibold text-ink-900 hover:text-brand-700">{post.title}</Link>
                      </td>
                      <td className="px-4 py-3">
                        {post.status === "published"
                          ? <span className="rounded-full bg-brand-600/10 px-2 py-0.5 text-[12px] font-semibold text-brand-700">Đã đăng</span>
                          : <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[12px] font-semibold text-ink-600">Bản nháp</span>}
                      </td>
                      <td className="px-4 py-3 text-ink-600">{formatDate(post.updated_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </section>

        <aside className="space-y-5">
          <Card className="p-4">
            <h2 className="text-[13px] font-bold uppercase tracking-wide text-ink-500">Tự động hóa</h2>
            {automation ? (
              <>
                <p className="mt-2 font-semibold text-ink-900">{automation.label}</p>
                <p className="mt-1 text-sm leading-6 text-ink-600">{automation.hint}</p>
                {values && (
                  <p className="mt-3 text-sm text-ink-600">Lịch: {scheduleSummary(values)}</p>
                )}
              </>
            ) : (
              <p className="mt-2 text-sm text-ink-600">Chưa đọc được cấu hình.</p>
            )}
            {canManageSettings && (
              <Link href="/crm/content-studio/settings" className="mt-3 inline-block text-sm font-semibold text-brand-700 hover:underline">
                Cài đặt nội dung
              </Link>
            )}
          </Card>

          <Card className="p-4">
            <h2 className="text-[13px] font-bold uppercase tracking-wide text-ink-500">Ngân sách AI tháng này</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <Row label="Ngân sách" value={formatUsd(budgetLimit)} />
              <Row label="Đã dùng" value={spent === null ? "Chưa có dữ liệu" : formatUsd(spent)} />
              <Row label="Còn lại" value={remaining === null ? "Chưa có dữ liệu" : formatUsd(remaining)} />
            </dl>
            {spendRead.state === "needs_setup" && (
              <p className="mt-3 text-xs text-ink-500">Chi phí AI sẽ hiện sau khi cơ sở dữ liệu được cập nhật.</p>
            )}
          </Card>
        </aside>
      </div>

      {!settings && settingsReady && (
        <p className="mt-5 text-xs text-ink-500">
          Chưa lưu cấu hình. Hệ thống dùng lịch mặc định: {scheduleSummary(DEFAULT_STUDIO_VALUES)}.
        </p>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-4">
      <p className="text-[12px] font-semibold text-ink-500">{label}</p>
      <p className={value.startsWith("Chưa") ? "mt-1 text-sm font-semibold text-ink-500" : "mt-1 text-2xl font-bold text-ink-900"}>{value}</p>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-ink-600">{label}</dt>
      <dd className={value.startsWith("Chưa") ? "text-right text-ink-500" : "text-right font-semibold text-ink-900"}>{value}</dd>
    </div>
  );
}
