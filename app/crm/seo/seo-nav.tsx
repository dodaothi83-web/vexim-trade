import Link from "next/link";

const TABS = [
  { href: "/crm/seo", label: "Tổng quan" },
  { href: "/crm/seo/keywords", label: "Keywords" },
  { href: "/crm/seo/clusters", label: "Topic Clusters" },
  { href: "/crm/seo/inventory", label: "Kiểm kê nội dung" },
  { href: "/crm/seo/briefs", label: "Content Briefs" },
  { href: "/crm/seo/sources", label: "Nguồn nghiên cứu" },
  { href: "/crm/seo/usage", label: "Chi phí AI" },
  { href: "/crm/seo/settings", label: "Cài đặt agent" },
] as const;

/** Thanh chuyển trang trong AI SEO Manager. */
export function SeoNav({ current }: { current: (typeof TABS)[number]["href"] }) {
  return (
    <nav aria-label="AI SEO Manager" className="mb-5 inline-flex flex-wrap gap-1 rounded-xl border border-ink-200 bg-white p-1">
      {TABS.map((tab) => (
        <Link key={tab.href} href={tab.href} aria-current={current === tab.href ? "page" : undefined}
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${current === tab.href ? "bg-brand-800 text-white" : "text-ink-600 hover:bg-ink-50"}`}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

/** Bảng giai đoạn 3 chưa có trên database. */
export function Phase3MigrationNotice() {
  return (
    <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950">
      <p className="font-bold">Chưa áp dụng migration giai đoạn 3</p>
      <p className="mt-1">
        Database chưa có bảng keyword, cluster, nguồn và brief, nên trang này chỉ đọc được và chưa lưu được gì.
        Kỹ thuật cần chạy <code className="rounded bg-amber-100 px-1">supabase/migrations/20270115_ai_seo_foundation.sql</code> rồi{" "}
        <code className="rounded bg-amber-100 px-1">supabase/migrations/20270116_ai_seo_phase3.sql</code> (xem docs/ai-seo-agent.md).
      </p>
    </div>
  );
}

export function usd(value: number, digits = 2): string {
  return `${value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: Math.max(digits, 4) })} USD`;
}

export function MigrationNotice() {
  return (
    <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950">
      <p className="font-bold">Chưa áp dụng migration AI SEO</p>
      <p className="mt-1">
        Database chưa có bảng của AI SEO Manager, nên cấu hình, ngân sách và nhật ký chưa hoạt động.
        Kỹ thuật cần chạy <code className="rounded bg-amber-100 px-1">supabase/migrations/20270115_ai_seo_foundation.sql</code> (xem docs/ai-seo-agent.md).
        Blog vẫn hoạt động như cũ.
      </p>
    </div>
  );
}

export const ERROR_LABELS: Record<string, string> = {
  emergency_stop: "Đang dừng khẩn cấp",
  agent_disabled: "Agent đang tắt",
  budget_exceeded: "Vượt ngân sách tháng",
  governor_unavailable: "Không kiểm được ngân sách",
  pricing_unknown: "Model chưa có giá",
  not_configured: "Chưa cấu hình khoá API",
  timeout: "Quá thời gian",
  rate_limited: "Bị giới hạn tần suất",
  openai_error: "Lỗi từ OpenAI",
  incomplete: "Câu trả lời bị cắt",
  refused: "Model từ chối",
  invalid_output: "Kết quả sai cấu trúc",
  stale_reservation: "Giữ chỗ bị treo",
};

/** Giờ theo múi giờ cấu hình (máy chủ Vercel chạy UTC nên không dùng giờ máy). */
export function localTime(iso: string, timezone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("vi-VN", { timeZone: timezone, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
}
