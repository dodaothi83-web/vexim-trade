"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";

/**
 * Nút gửi trong khung "Bảng yêu cầu mua hàng". Form dùng chung nhiều nút (intent), nên chỉ nút vừa
 * bấm mới quay vòng và khoá; các nút còn lại chỉ bị khoá. Không đổi dữ liệu gửi đi hay đích redirect.
 */
export function BoardSubmitButton({ intent, name = "intent", className, children, pendingLabel }: {
  intent: string;
  /** Tên trường gửi kèm nút; mặc định "intent" như action đang đọc. */
  name?: string;
  className?: string;
  children: ReactNode;
  pendingLabel?: string;
}) {
  const { pending, data } = useFormStatus();
  const mine = pending && data?.get(name) === intent;
  return <button type="submit" name={name} value={intent} disabled={pending} aria-busy={mine}
    className={`${className ?? ""} transition active:scale-[0.97] disabled:cursor-wait disabled:opacity-80 motion-reduce:active:scale-100`}>
    {mine && <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />}
    {mine && pendingLabel ? pendingLabel : children}
  </button>;
}
