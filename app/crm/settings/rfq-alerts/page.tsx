import Link from "next/link";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { getSupabaseClient, supabaseStore } from "@/lib/db/supabase";
import { loadInstantAlertSettings } from "@/lib/rfq/instant-alert";
import { PageHeader } from "@/components/page-header";
import { RfqInstantAlertForm } from "./forms";
import { BoardTranslationForm } from "./translation-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Thông báo RFQ chung" };

export default async function RfqAlertSettingsPage() {
  const session = await requireSession();
  if (session.role !== "admin") redirect("/crm/settings");
  const db = getSupabaseClient();
  const user = db ? await supabaseStore.getUser(session.uid) : null;
  if (!user?.is_active || user.role !== "admin" || user.email.trim().toLowerCase() !== session.email.trim().toLowerCase()) redirect("/crm/settings");

  let settings: Awaited<ReturnType<typeof loadInstantAlertSettings>> | null = null;
  try {
    settings = await loadInstantAlertSettings();
  } catch (error) {
    console.error("[rfq-alert] settings page", error);
  }

  return <>
    <PageHeader title="Thông báo RFQ chung" sub="Email ngay cho nhà cung cấp khi một RFQ chung được duyệt đăng lên bảng." />
    <Link href="/crm/settings" className="text-sm font-semibold text-brand-700">← Về Cài đặt</Link>
    <div className="mt-4 space-y-5">
      {settings ? <RfqInstantAlertForm enabled={settings.enabled} />
        : <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">Chưa tải được cấu hình. Báo người phụ trách kỹ thuật rồi thử lại; không có giá trị mặc định thay thế.</p>}
      <BoardTranslationForm />
    </div>
  </>;
}
