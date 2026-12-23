import { requirePagePermission } from "@/lib/auth/session";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui";
import { ActionForm } from "@/app/crm/seo/intel-client";
import { addSourceAction } from "@/app/crm/seo/intel-actions";
import { localTime, Phase3MigrationNotice, SeoNav } from "@/app/crm/seo/seo-nav";
import { listSources } from "@/lib/seo-agent/phase3-store";
import { readSeoSettings } from "@/lib/seo-agent/store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Nguồn nghiên cứu | AI SEO Manager", robots: { index: false, follow: false } };

const STATE: Record<string, string> = { checked: "Đã tải và kiểm tra", pending: "Chưa tải được", observed: "Đã thấy, chưa đối chiếu", conflict: "Mâu thuẫn / cách ly", expired: "Hết hạn" };

export default async function SeoSourcesPage() {
  await requirePagePermission("seo.manage", "/crm/dashboard");
  const [sources, { settings }] = await Promise.all([listSources(), readSeoSettings()]);
  return <>
    <PageHeader title="Nguồn nghiên cứu" sub="Nguồn bên ngoài được phép dùng làm bằng chứng cho brief. Máy chủ tự tải trang qua lớp URL an toàn (chặn địa chỉ nội bộ, giới hạn chuyển hướng, dung lượng và thời gian). Trạng thái do máy chủ đặt, AI không tự đánh dấu đã kiểm tra." />
    <SeoNav current="/crm/seo/sources" />
    {sources.migrationMissing && <Phase3MigrationNotice />}
    <div className="grid gap-5 lg:grid-cols-3">
      <Card className="p-5 lg:col-span-2 overflow-x-auto">
        <h2 className="text-base font-bold text-ink-900">Nguồn đã thêm ({sources.rows.length})</h2>
        {sources.rows.length === 0 ? <p className="mt-2 text-sm text-ink-600">Chưa có nguồn ngoài. Brief vẫn tạo được từ dữ liệu công khai của Vexim (trang danh mục, listing, hồ sơ nhà cung cấp).</p> : (
          <table className="mt-3 w-full text-sm">
            <thead><tr className="text-left text-ink-500"><th scope="col" className="py-2">Nguồn</th><th scope="col">Trạng thái</th><th scope="col">Tải lần cuối</th></tr></thead>
            <tbody>{sources.rows.map((s) => <tr key={s.id} className="border-t border-ink-100 align-top">
              <td className="py-2"><a className="font-semibold underline" href={s.url} target="_blank" rel="noreferrer nofollow">{s.title ?? s.url}</a><span className="block text-xs text-ink-500">{s.domain}</span></td>
              <td>{STATE[s.state] ?? s.state}{s.last_error && <span className="block text-xs text-red-700">{s.last_error}</span>}</td>
              <td className="whitespace-nowrap">{s.fetched_at ? localTime(s.fetched_at, settings.timezone) : "—"}</td>
            </tr>)}</tbody>
          </table>
        )}
      </Card>
      <Card className="p-5">
        <h2 className="text-base font-bold text-ink-900">Thêm nguồn</h2>
        {sources.migrationMissing ? <p className="mt-2 text-sm text-ink-600">Cần migration giai đoạn 3.</p> : (
          <ActionForm action={addSourceAction} submitLabel="Tải và kiểm tra" className="mt-3" resetOnSuccess>
            <label className="block"><span className="label">URL (https, công khai)</span><input name="url" className="input" required maxLength={300} placeholder="https://…" /></label>
            <label className="mt-3 block"><span className="label">Tên hiển thị</span><input name="title" className="input" maxLength={300} /></label>
            <p className="hint mt-2">Chỉ thêm trang công khai, ví dụ tiêu chuẩn, cơ quan nhà nước, hiệp hội. Không thêm tài liệu riêng của nhà cung cấp hay người mua. Trang của veximtrade.com không cần thêm vì hệ thống đọc thẳng từ database.</p>
          </ActionForm>
        )}
      </Card>
    </div>
  </>;
}
