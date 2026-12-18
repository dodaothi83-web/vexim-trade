"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { setSeoEmergencyStopAction } from "@/app/crm/seo/seo-actions";

/** Nút dừng / bỏ dừng khẩn cấp AI SEO. Hỏi xác nhận trong trang, không dùng hộp thoại của trình duyệt. */
export function EmergencyStopButton({ stopped, disabled }: { stopped: boolean; disabled?: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const run = () => startTransition(async () => {
    const result = await setSeoEmergencyStopAction(!stopped);
    setMessage({ ok: result.ok, text: result.message });
    setConfirming(false);
    if (result.ok) router.refresh();
  });

  return (
    <div>
      {!confirming ? (
        <button type="button" disabled={disabled || pending} onClick={() => setConfirming(true)}
          className={`btn ${stopped ? "btn-soft" : "btn-danger"}`}>
          {stopped ? "Bỏ dừng khẩn cấp" : "Dừng khẩn cấp AI SEO"}
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink-700">{stopped ? "Cho phép AI SEO gọi lại OpenAI?" : "Chặn ngay mọi lời gọi AI SEO mới?"}</span>
          <button type="button" className={`btn ${stopped ? "btn-primary" : "btn-danger"}`} disabled={pending} onClick={run}>
            {pending ? "Đang lưu…" : "Xác nhận"}
          </button>
          <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => setConfirming(false)}>Huỷ</button>
        </div>
      )}
      <p className="mt-2 text-xs text-ink-500">Chỉ ảnh hưởng tính năng AI SEO. Dịch, chat và quét chứng nhận vẫn chạy bình thường.</p>
      {message && <p role="status" className={`mt-1 text-sm ${message.ok ? "text-emerald-700" : "text-red-700"}`}>{message.text}</p>}
    </div>
  );
}
