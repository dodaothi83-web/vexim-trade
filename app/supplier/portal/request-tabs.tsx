import Link from "next/link";

import type { ShellMessages } from "@/lib/i18n/portal/shell";

/**
 * Hai tab của mục "Yêu cầu mua hàng" (17/12/2026): bảng yêu cầu chung và RFQ của nhà cung cấp.
 * Trước đây là hai mục menu riêng nên nhà cung cấp không biết báo giá ở đâu. Hai trang giữ
 * đường dẫn cũ để liên kết trong thư đã gửi vẫn mở đúng.
 */
export function RequestTabs({ active, messages, className = "mb-4" }: { active: "board" | "mine"; messages: ShellMessages["requestTabs"]; className?: string }) {
  const tab = (key: "board" | "mine", href: string, label: string) => <Link key={key} href={href} aria-current={active === key ? "page" : undefined}
    className={`-mb-px border-b-2 px-3 py-2 text-[13.5px] font-semibold ${active === key ? "border-brand-700 text-brand-800" : "border-transparent text-ink-500 hover:text-ink-800"}`}>{label}</Link>;
  return <nav aria-label={messages.label} className={`${className} flex gap-1 border-b border-ink-200`}>
    {tab("board", "/supplier/portal/board", messages.board)}
    {tab("mine", "/supplier/portal/rfqs", messages.mine)}
  </nav>;
}
