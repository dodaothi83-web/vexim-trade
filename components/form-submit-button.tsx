"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";

/**
 * Nút gửi cho form server (form action) không tự có trạng thái chờ: bấm là khoá ngay, icon đổi
 * thành vòng quay và nhấn lún nhẹ, để người dùng thấy máy đã nhận cú bấm trong lúc server xử lý
 * và chuyển trang. Không đổi dữ liệu gửi đi, quyền hay đích redirect của action.
 */
export function FormSubmitButton({ children, icon, pendingLabel, className, testId, "aria-label": ariaLabel }: {
  children: ReactNode;
  /** Icon đứng trước chữ; lúc chờ thay bằng vòng quay cùng cỡ để nút không nhảy bề rộng. */
  icon?: ReactNode;
  /** Chữ lúc chờ; bỏ trống thì giữ nguyên chữ của nút. */
  pendingLabel?: ReactNode;
  className?: string;
  testId?: string;
  "aria-label"?: string;
}) {
  const { pending } = useFormStatus();
  return <button type="submit" data-testid={testId} aria-label={ariaLabel} disabled={pending} aria-busy={pending}
    className={`${className ?? ""} transition active:scale-[0.97] disabled:cursor-wait disabled:opacity-80 motion-reduce:active:scale-100`}>
    {pending ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" /> : icon}
    {pending && pendingLabel ? pendingLabel : children}
  </button>;
}
