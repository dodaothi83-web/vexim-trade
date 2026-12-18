import { requirePagePermission } from "@/lib/auth/session";
import { pricedModels } from "@/lib/ai/pricing";
import { readSeoSettings, envEmergencyStop } from "@/lib/seo-agent/store";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui";
import { localTime, MigrationNotice, SeoNav } from "@/app/crm/seo/seo-nav";
import { SeoSettingsForm } from "@/app/crm/seo/settings/settings-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cài đặt AI SEO | Vexim Trade", robots: { index: false, follow: false } };

export default async function SeoSettingsPage() {
  await requirePagePermission("seo.manage", "/crm/dashboard");
  const state = await readSeoSettings();
  const { updated_by: _by, updated_at, ...editable } = state.settings;
  return <>
    <PageHeader title="Cài đặt agent" sub="Mọi thay đổi được ghi vào nhật ký thao tác. Tự viết bài và tự xuất bản bị khoá trong giai đoạn này." />
    <SeoNav current="/crm/seo/settings" />
    {state.migrationMissing && <MigrationNotice />}
    {state.error && <Card className="mb-5 border-red-200 bg-red-50 p-5 text-sm text-red-900">{state.error}</Card>}
    {envEmergencyStop() && <Card className="mb-5 border-red-200 bg-red-50 p-4 text-sm text-red-900">SEO_AGENT_EMERGENCY_STOP đang bật trên máy chủ: AI SEO bị chặn dù cấu hình ở đây thế nào.</Card>}
    <SeoSettingsForm initial={editable} models={pricedModels()} disabled={state.migrationMissing || Boolean(state.error)} />
    {updated_at && <p className="mt-3 text-xs text-ink-500">Cập nhật lần cuối: {localTime(updated_at, state.settings.timezone)}</p>}
  </>;
}
