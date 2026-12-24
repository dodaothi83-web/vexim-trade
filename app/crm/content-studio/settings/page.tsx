import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { requirePagePermission } from "@/lib/auth/session";
import {
  loadMonthlyAiSpend,
  loadRecentAiUsage,
  loadStudioSettings,
  type StudioRead,
} from "@/lib/content-studio/read";
import { DEFAULT_STUDIO_VALUES, automationState, formatRunTime } from "@/lib/content-studio/settings-core";
import {
  FEATURE_LABELS,
  USAGE_REASON_LABELS,
  USAGE_STATUS_LABELS,
  formatUsd,
} from "@/lib/content-studio/labels";
import {
  DEFAULT_MONTHLY_BUDGET_USD,
  PROMPT_VERSION,
  RESEARCH_LIMITS,
  RETRY_CONFIG,
  STUDIO_TIMEZONE,
} from "@/lib/content-studio/constants";
import { PRICE_VERSION } from "@/lib/content-studio/pricing";
import type { AiUsageLog, SeoAgentSettings } from "@/lib/types";
import { Card, formatDateTime } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { EmergencyStopPanel, StudioSettingsForm } from "./forms";
import { DEFAULT_STUDIO_MODEL, resolveStudioModel, studioModelSpec } from "@/lib/content-studio/models";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cài đặt nội dung" };

export default async function ContentStudioSettingsPage() {
  await requirePagePermission("seo.manage", "/crm/content-studio");

  const [settingsRead, spendRead, usageRead] = await Promise.all([
    loadStudioSettings(),
    loadMonthlyAiSpend(),
    loadRecentAiUsage(20),
  ]);

  const stored: SeoAgentSettings | null = settingsRead.state === "ok" ? settingsRead.value : null;
  const formValues = {
    automation_paused: stored?.automation_paused ?? DEFAULT_STUDIO_VALUES.automation_paused,
    auto_generate_enabled: stored?.auto_generate_enabled ?? DEFAULT_STUDIO_VALUES.auto_generate_enabled,
    weekly_post_target: stored?.weekly_post_target ?? DEFAULT_STUDIO_VALUES.weekly_post_target,
    publish_weekdays: stored?.publish_weekdays ?? [...DEFAULT_STUDIO_VALUES.publish_weekdays],
    run_hour: stored?.run_hour ?? DEFAULT_STUDIO_VALUES.run_hour,
    monthly_budget_usd: stored?.monthly_budget_usd ?? DEFAULT_MONTHLY_BUDGET_USD,
    ai_model: stored?.ai_model ?? DEFAULT_STUDIO_MODEL,
  };
  const emergency = stored?.emergency_stopped ?? false;
  const automation = automationState({ emergency_stopped: emergency, automation_paused: formValues.automation_paused, auto_generate_enabled: formValues.auto_generate_enabled });
  const hasKey = Boolean(process.env.OPENAI_API_KEY?.trim());
  const resolvedModel = resolveStudioModel(stored?.ai_model, process.env.OPENAI_CONTENT_STUDIO_MODEL);
  const activeModelLabel = resolvedModel.valid
    ? (studioModelSpec(resolvedModel.id)?.label ?? resolvedModel.id)
    : "Cấu hình chưa hợp lệ. Báo người phụ trách kỹ thuật.";
  const needsSetup = settingsRead.state === "needs_setup";

  return (
    <div>
      <PageHeader
        title="Cài đặt nội dung"
        sub="Lịch tạo bài, ngân sách AI và điều kiện dừng khẩn cấp."
        breadcrumbs={
          <nav aria-label="Đường dẫn" className="text-sm text-ink-500">
            <Link href="/crm/content-studio" className="font-semibold text-brand-700 hover:underline">Quản lý nội dung</Link>
            <ChevronRight className="mx-1 inline h-3.5 w-3.5" aria-hidden="true" />
            <span>Cài đặt</span>
          </nav>
        }
      />

      <Card className="mb-5 flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="font-semibold text-ink-900">Kiến thức ngành hàng</p>
          <p className="text-sm text-ink-600">Kiến thức riêng của từng ngành, dùng để viết đề cương và kiểm tra bài.</p>
        </div>
        <Link href="/crm/content-studio/settings/knowledge" className="btn-secondary">Mở kiến thức ngành hàng</Link>
      </Card>

      {needsSetup && (
        <Card className="mb-5 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Cơ sở dữ liệu chưa được cập nhật nên không đọc được cấu hình. Báo người phụ trách kỹ thuật trước khi thay đổi.
        </Card>
      )}

      <Card className={`mb-5 p-5 ${emergency ? "border-rose-200 bg-rose-50/60" : ""}`}>
        <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-start">
          <div>
            <h2 className="text-[15px] font-bold text-ink-900">Dừng khẩn cấp toàn bộ Content Studio</h2>
            <p className="mt-1 text-sm leading-6 text-ink-600">
              Chặn mọi yêu cầu AI của Content Studio, kể cả thao tác thủ công. Dịch thuật, tin nhắn và kiểm tra chứng nhận không bị ảnh hưởng.
            </p>
            <p className="mt-2 text-sm font-semibold text-ink-800">
              Trạng thái: {emergency ? "Đang dừng khẩn cấp" : "Đang hoạt động"}
            </p>
            {stored?.emergency_stopped_at && emergency && (
              <p className="mt-1 text-xs text-ink-500">Dừng lúc {formatDateTime(stored.emergency_stopped_at)}</p>
            )}
          </div>
          <EmergencyStopPanel stopped={emergency} />
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
        <Card className="p-5">
          <h2 className="text-[15px] font-bold text-ink-900">Cài đặt chung</h2>
          <p className="mt-1 text-sm text-ink-600">{automation.hint}</p>
          <div className="mt-5">
            <StudioSettingsForm values={formValues} />
          </div>
        </Card>

        <aside className="space-y-5">
          <Card className="p-4">
            <h2 className="text-[13px] font-bold uppercase tracking-wide text-ink-500">Cố định</h2>
            <dl className="mt-3 space-y-3 text-sm">
              <Fixed label="Trạng thái" value={automation.label} />
              <Fixed label="Tự động đăng" value="Tắt. AI không tự đăng bài." />
              <Fixed label="Duyệt bài" value="Bắt buộc có người duyệt trước khi đăng." />
              <Fixed label="Ngôn ngữ nội dung" value="Tiếng Anh" />
              <Fixed label="Múi giờ" value={STUDIO_TIMEZONE} />
            </dl>
          </Card>
        </aside>
      </div>

      <details className="group mt-6 rounded-xl border border-ink-200 bg-white">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-[15px] font-bold text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600">
          Cài đặt nâng cao
          <span className="text-sm font-semibold text-brand-700 group-open:hidden">Mở</span>
          <span className="hidden text-sm font-semibold text-brand-700 group-open:inline">Thu gọn</span>
        </summary>
        <div className="space-y-6 border-t border-ink-200 p-5">
          <section aria-labelledby="adv-model">
            <h3 id="adv-model" className="text-[13px] font-bold uppercase tracking-wide text-ink-500">Mô hình AI</h3>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <Fixed label="Mô hình đang dùng" value={activeModelLabel} />
              <Fixed label="Kết nối dịch vụ" value={hasKey ? "Đã cấu hình" : "Chưa cấu hình"} />
              <Fixed label="Phiên bản prompt" value={PROMPT_VERSION} />
            </dl>
            <p className="mt-2 text-xs text-ink-500">Khóa dịch vụ chỉ lưu trên máy chủ và không hiển thị ở đây.</p>
          </section>

          <section aria-labelledby="adv-cost">
            <h3 id="adv-cost" className="text-[13px] font-bold uppercase tracking-wide text-ink-500">Quản lý chi phí</h3>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
              <Fixed label="Đã dùng tháng này" value={spendRead.state === "ok" ? formatUsd(spendRead.value.spentUsd) : unavailable(spendRead)} />
              <Fixed label="Số lần gọi" value={spendRead.state === "ok" ? String(spendRead.value.calls) : unavailable(spendRead)} />
              <Fixed label="Lần bị chặn" value={spendRead.state === "ok" ? String(spendRead.value.blocked) : unavailable(spendRead)} />
              <Fixed label="Bảng giá" value={`Phiên bản ${PRICE_VERSION}`} />
            </dl>
            <p className="mt-2 text-xs text-ink-500">Chi phí được tính theo bảng giá của phiên bản trên. Khi đang chờ kết quả, chi phí tối đa được tính trước.</p>
          </section>

          <section aria-labelledby="adv-research">
            <h3 id="adv-research" className="text-[13px] font-bold uppercase tracking-wide text-ink-500">Giới hạn nghiên cứu</h3>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
              <Fixed label="Nguồn tối thiểu mỗi bài" value={String(RESEARCH_LIMITS.minSources)} />
              <Fixed label="Nguồn tối đa mỗi bài" value={String(RESEARCH_LIMITS.maxSources)} />
              <Fixed label="Lượt tìm kiếm tối đa" value={String(RESEARCH_LIMITS.maxSearchCalls)} />
            </dl>
          </section>

          <section aria-labelledby="adv-tech">
            <h3 id="adv-tech" className="text-[13px] font-bold uppercase tracking-wide text-ink-500">Cấu hình kỹ thuật</h3>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
              <Fixed label="Thử lại tối đa" value={`${RETRY_CONFIG.maxRetries} lần`} />
              <Fixed label="Thời gian chờ mỗi lần gọi" value={`${RETRY_CONFIG.timeoutMs / 1000} giây`} />
              <Fixed label="Giờ chạy (khi bật tự viết)" value={formatRunTime(formValues.run_hour)} />
            </dl>
          </section>

          <section aria-labelledby="adv-log">
            <h3 id="adv-log" className="text-[13px] font-bold uppercase tracking-wide text-ink-500">Nhật ký hoạt động</h3>
            <div className="mt-3">
              {usageRead.state !== "ok" ? (
                <p className="text-sm text-ink-500">
                  {usageRead.state === "needs_setup"
                    ? "Nhật ký sẽ hiện sau khi cơ sở dữ liệu được cập nhật."
                    : "Chưa có dữ liệu. Tải lại trang sau ít phút."}
                </p>
              ) : usageRead.value.length === 0 ? (
                <p className="text-sm text-ink-500">Chưa có hoạt động AI nào.</p>
              ) : (
                <UsageTable rows={usageRead.value} />
              )}
            </div>
          </section>
        </div>
      </details>
    </div>
  );
}

function unavailable<T>(read: StudioRead<T>): string {
  return read.state === "needs_setup" ? "Chưa cập nhật CSDL" : "Chưa có dữ liệu";
}

function Fixed({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[12px] font-semibold text-ink-500">{label}</dt>
      <dd className="mt-0.5 font-medium text-ink-900">{value}</dd>
    </div>
  );
}

function UsageTable({ rows }: { rows: AiUsageLog[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-ink-200">
      <table className="w-full min-w-[560px] text-left text-[13px]">
        <thead className="border-b border-ink-200 text-[11px] uppercase tracking-wide text-ink-500">
          <tr>
            <th scope="col" className="px-3 py-2 font-semibold">Thời gian</th>
            <th scope="col" className="px-3 py-2 font-semibold">Việc</th>
            <th scope="col" className="px-3 py-2 font-semibold">Trạng thái</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">Chi phí</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {rows.map((row) => {
            const reason = row.error_code ? USAGE_REASON_LABELS[row.error_code as keyof typeof USAGE_REASON_LABELS] : null;
            const cost = row.status === "reserved" ? row.reserved_usd : row.cost_usd;
            return (
              <tr key={row.id}>
                <td className="px-3 py-2 text-ink-600">{formatDateTime(row.created_at)}</td>
                <td className="px-3 py-2 text-ink-900">{FEATURE_LABELS[row.feature] ?? row.feature}</td>
                <td className="px-3 py-2">
                  <span className="font-medium text-ink-800">{USAGE_STATUS_LABELS[row.status] ?? row.status}</span>
                  {reason && <span className="block text-xs text-ink-500">{reason}</span>}
                </td>
                <td className="px-3 py-2 text-right text-ink-700">{cost === null || cost === undefined ? "—" : formatUsd(cost)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
