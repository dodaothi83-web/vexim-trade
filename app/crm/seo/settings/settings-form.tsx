"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { saveSeoSettingsAction } from "@/app/crm/seo/seo-actions";
import { Card } from "@/components/ui";
import { LIMITS, type EditableSettings } from "@/lib/seo-agent/settings-schema";

function Toggle({ name, label, hint, defaultChecked, locked }: { name: string; label: string; hint: string; defaultChecked: boolean; locked?: boolean }) {
  return (
    <label className={`flex gap-3 rounded-lg border border-ink-100 p-3 ${locked ? "bg-ink-50" : ""}`}>
      <input type="checkbox" name={locked ? undefined : name} value="true" defaultChecked={locked ? false : defaultChecked} disabled={locked} className="mt-1 h-4 w-4" />
      <span><span className="block text-sm font-semibold text-ink-900">{label}</span><span className="block text-xs leading-5 text-ink-500">{hint}</span></span>
    </label>
  );
}

function ModelSelect({ name, label, value, models }: { name: string; label: string; value: string; models: string[] }) {
  const options = models.includes(value) ? models : [value, ...models];
  return (
    <label className="block">
      <span className="label">{label}</span>
      <select name={name} defaultValue={value} className="input">
        {options.map((m) => <option key={m} value={m}>{models.includes(m) ? m : `${m} (chưa có giá)`}</option>)}
      </select>
    </label>
  );
}

export function SeoSettingsForm({ initial, models, disabled }: { initial: EditableSettings; models: string[]; disabled: boolean }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      setMessage(null);
      startTransition(async () => {
        const result = await saveSeoSettingsAction(fd);
        setMessage({ ok: result.ok, text: result.message });
        if (result.ok) router.refresh();
      });
    }}>
      <fieldset disabled={disabled || pending} className="space-y-5">
        <Card className="space-y-3 p-5">
          <h2 className="text-base font-bold text-ink-900">Bật / tắt</h2>
          <Toggle name="enabled" label="Bật AI SEO Manager" hint="Tắt thì mọi lời gọi AI SEO bị từ chối trước khi tới OpenAI." defaultChecked={initial.enabled} />
          <Toggle name="emergency_stop" label="Dừng khẩn cấp" hint="Chặn ngay mọi lời gọi AI SEO mới. Không ảnh hưởng dịch, chat hay quét chứng nhận." defaultChecked={initial.emergency_stop} />
          <Toggle name="auto_research" label="Tự nghiên cứu từ khoá và nguồn" hint="Chỉ lưu lựa chọn. Chưa có tác vụ tự động nào trong giai đoạn này." defaultChecked={initial.auto_research} />
          <Toggle name="auto_generation" label="Tự viết bài nháp" hint="Khoá trong giai đoạn 2: chưa có pipeline viết bài." defaultChecked={false} locked />
          <Toggle name="auto_publish" label="Tự xuất bản" hint="Không hỗ trợ: bài AI luôn cần một nhân viên duyệt và bấm đăng." defaultChecked={false} locked />
          <Toggle name="require_separate_publisher" label="Bài AI: người đăng phải khác người sửa cuối" hint="Để tắt nếu chỉ có một người quản trị. Bài do người viết không bị ảnh hưởng." defaultChecked={initial.require_separate_publisher} />
        </Card>

        <Card className="grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="text-base font-bold text-ink-900 sm:col-span-2">Giới hạn và ngân sách</h2>
          <label className="block"><span className="label">Số bài mới tối đa mỗi ngày</span>
            <input name="daily_article_limit" type="number" min={LIMITS.daily.min} max={LIMITS.daily.max} step={1} defaultValue={initial.daily_article_limit} className="input" required /></label>
          <label className="block"><span className="label">Số bài mới tối đa mỗi tuần</span>
            <input name="weekly_article_limit" type="number" min={LIMITS.weekly.min} max={LIMITS.weekly.max} step={1} defaultValue={initial.weekly_article_limit} className="input" required /></label>
          <label className="block"><span className="label">Ngân sách AI SEO mỗi tháng (USD)</span>
            <input name="monthly_budget_usd" type="number" min={LIMITS.budget.min} max={LIMITS.budget.max} step="0.01" defaultValue={initial.monthly_budget_usd} className="input" required />
            <span className="hint">Mỗi lời gọi được giữ chỗ theo chi phí tối đa trước khi gọi, rồi đối soát theo số token thật.</span></label>
          <label className="block"><span className="label">Múi giờ</span>
            <input name="timezone" defaultValue={initial.timezone} className="input" required maxLength={64} />
            <span className="hint">Dùng để tính đầu tháng và giới hạn theo ngày.</span></label>
        </Card>

        <Card className="grid gap-4 p-5 sm:grid-cols-3">
          <h2 className="text-base font-bold text-ink-900 sm:col-span-3">Model</h2>
          <ModelSelect name="research_model" label="Nghiên cứu" value={initial.research_model} models={models} />
          <ModelSelect name="writer_model" label="Viết bài" value={initial.writer_model} models={models} />
          <ModelSelect name="reviewer_model" label="Kiểm duyệt" value={initial.reviewer_model} models={models} />
          <p className="text-xs text-ink-500 sm:col-span-3">Chỉ chọn được model đã có trong bảng giá (lib/ai/pricing.ts) để ngân sách luôn tính được.</p>
        </Card>

        <div className="flex items-center gap-3">
          <button type="submit" className="btn btn-primary">{pending ? "Đang lưu…" : "Lưu cấu hình"}</button>
          {message && <p role="status" className={`text-sm ${message.ok ? "text-emerald-700" : "text-red-700"}`}>{message.text}</p>}
        </div>
      </fieldset>
    </form>
  );
}
