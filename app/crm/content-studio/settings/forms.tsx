"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";

import { WEEKDAYS } from "@/lib/content-studio/settings-core";
import { selectableStudioModels, studioModelSpec, WRITING_MODEL } from "@/lib/content-studio/models";
import { MAX_MONTHLY_BUDGET_USD } from "@/lib/content-studio/constants";
import { saveStudioSettingsAction, setStudioEmergencyStopAction, type StudioActionResult } from "./actions";

const initial: StudioActionResult = { ok: false, message: "" };

export interface StudioFormValues {
  automation_paused: boolean;
  auto_generate_enabled: boolean;
  weekly_post_target: number;
  publish_weekdays: number[];
  run_hour: number;
  monthly_budget_usd: number;
  ai_model: string;
}

function Message({ result }: { result: StudioActionResult }) {
  if (!result.message) return null;
  return (
    <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-sm font-medium text-emerald-700" : "text-sm font-medium text-rose-700"}>
      {result.message}
    </p>
  );
}

export function StudioSettingsForm({ values }: { values: StudioFormValues }) {
  const [result, action, pending] = useActionState(saveStudioSettingsAction, initial);
  const [weekly, setWeekly] = useState(values.weekly_post_target);
  const [days, setDays] = useState<number[]>(values.publish_weekdays);

  const toggleDay = (value: number) => {
    setDays((current) => (current.includes(value) ? current.filter((d) => d !== value) : [...current, value]));
  };
  const daysMatch = days.length === weekly;
  // Tự gửi thay vì dùng `action` của form: React đặt lại form sau khi action chạy xong, làm các ô
  // chọn quay về giá trị cũ. Lần lưu tiếp theo sẽ ghi đè cấu hình vừa lưu mà người dùng không biết.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <fieldset className="space-y-4">
        <legend className="text-[13px] font-bold uppercase tracking-wide text-ink-500">Lịch và ngân sách</legend>

        <label className="flex items-start gap-3">
          <input type="checkbox" name="auto_generate_enabled" defaultChecked={values.auto_generate_enabled} className="mt-1 h-4 w-4" />
          <span>
            <span className="block text-sm font-semibold text-ink-900">Tự viết bản nháp theo lộ trình</span>
            <span className="block text-sm text-ink-600">Mỗi ngày đã chọn, AI viết một bản nháp cho bước còn thiếu bài. Bạn đọc và duyệt trước khi đăng.</span>
          </span>
        </label>

        <label className="flex items-start gap-3">
          <input type="checkbox" name="automation_paused" defaultChecked={values.automation_paused} className="mt-1 h-4 w-4" />
          <span>
            <span className="block text-sm font-semibold text-ink-900">Tạm dừng tự động hóa</span>
            <span className="block text-sm text-ink-600">Không chạy tác vụ theo lịch mới. Yêu cầu đang xử lý vẫn hoàn tất. Thao tác thủ công không bị ảnh hưởng.</span>
          </span>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="weekly_post_target" className="label">Số bài mỗi tuần</label>
            <select
              id="weekly_post_target"
              name="weekly_post_target"
              className="input"
              value={weekly}
              onChange={(e) => setWeekly(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n}>{n} bài</option>
              ))}
            </select>
            <p className="hint">Tối đa một bài mỗi ngày.</p>
          </div>
          <div>
            <label htmlFor="run_hour" className="label">Giờ tạo bài</label>
            <select id="run_hour" name="run_hour" className="input" defaultValue={values.run_hour}>
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>
              ))}
            </select>
            <p className="hint">Theo giờ Việt Nam (Asia/Ho_Chi_Minh).</p>
          </div>
        </div>

        <div>
          <p className="label">Ngày tạo bài</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Ngày tạo bài trong tuần">
            {WEEKDAYS.map((day) => {
              const checked = days.includes(day.value);
              return (
                <label
                  key={day.value}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition focus-within:ring-2 focus-within:ring-brand-600 focus-within:ring-offset-2 ${
                    checked ? "border-brand-600 bg-brand-50 text-brand-800" : "border-ink-200 bg-white text-ink-700 hover:border-ink-300"
                  }`}
                >
                  <input
                    type="checkbox"
                    name="publish_weekdays"
                    value={day.value}
                    checked={checked}
                    onChange={() => toggleDay(day.value)}
                    className="h-4 w-4"
                  />
                  {day.label}
                </label>
              );
            })}
          </div>
          <p className={daysMatch ? "hint" : "mt-1 text-xs font-semibold text-amber-700"} aria-live="polite">
            {daysMatch ? `Đã chọn ${days.length} ngày.` : `Chọn đúng ${weekly} ngày để khớp với số bài mỗi tuần (hiện đã chọn ${days.length}).`}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="monthly_budget_usd" className="label">Ngân sách AI tháng (USD)</label>
            <input
              id="monthly_budget_usd"
              name="monthly_budget_usd"
              type="number"
              inputMode="decimal"
              min={0}
              max={MAX_MONTHLY_BUDGET_USD}
              step={0.5}
              defaultValue={values.monthly_budget_usd}
              className="input"
            />
            <p className="hint">Từ 0 đến {MAX_MONTHLY_BUDGET_USD} USD. Đặt 0 để ngừng mọi chi phí AI trong tháng.</p>
          </div>
        </div>

        <details className="rounded-lg border border-ink-200 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-ink-800">Nâng cao: mô hình AI</summary>
          <div className="mt-3 space-y-2">
            <label htmlFor="ai_model" className="label">Mô hình cho nghiên cứu và đề cương</label>
            <select id="ai_model" name="ai_model" defaultValue={values.ai_model} className="input">
              {selectableStudioModels().map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
            <p className="hint">Bước viết bài luôn dùng {studioModelSpec(WRITING_MODEL)?.label}.</p>
            <p className="hint">
              Chỉ hiển thị mô hình đã kiểm tra giá và khả năng tìm kiếm. Hệ thống không tự đổi sang mô hình khác khi lỗi.
              Quyền dùng mô hình trên tài khoản thật cần được kiểm tra bằng khóa thật trước khi bật.
            </p>
          </div>
        </details>
      </fieldset>

      <div className="space-y-2 border-t border-ink-200 pt-4">
        <Message result={result} />
        <button type="submit" className="btn btn-primary btn-sm" disabled={pending || !daysMatch}>
          {pending ? "Đang lưu…" : "Lưu thay đổi"}
        </button>
      </div>
    </form>
  );
}

export function EmergencyStopPanel({ stopped }: { stopped: boolean }) {
  const [result, action, pending] = useActionState(setStudioEmergencyStopAction, initial);
  return (
    <form action={action} className="space-y-3">
      {stopped ? (
        <>
          <label className="flex items-start gap-3 text-sm text-ink-700">
            <input type="checkbox" name="confirm" className="mt-1 h-4 w-4" />
            <span>Tôi đã kiểm tra lại và muốn mở lại Content Studio.</span>
          </label>
          <button type="submit" name="intent" value="resume" className="btn btn-soft btn-sm" disabled={pending}>
            {pending ? "Đang mở lại…" : "Mở lại Content Studio"}
          </button>
        </>
      ) : (
        <button type="submit" name="intent" value="stop" className="btn btn-danger btn-sm" disabled={pending}>
          {pending ? "Đang dừng…" : "Dừng khẩn cấp"}
        </button>
      )}
      <Message result={result} />
    </form>
  );
}
