"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { AuthMessages } from "@/lib/i18n/auth";

/**
 * Đọc kết quả từ liên kết trong thư xác nhận của Supabase (nằm ở phần hash của URL, máy chủ không đọc được).
 * `type=signup` không kèm lỗi nghĩa là email đã được xác nhận; `error_code=otp_expired` là liên kết đã hết hạn.
 */
export function ConfirmLinkNotice({ messages: m }: { messages: Pick<AuthMessages["login"], "confirmedNotice" | "linkExpiredNotice" | "requestNewLink"> }) {
  const [state, setState] = useState<"confirmed" | "expired" | null>(null);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    if (hash.get("error_code") === "otp_expired") setState("expired");
    else if (hash.get("type") === "signup" && !hash.get("error")) setState("confirmed");
  }, []);

  if (!state) return null;
  if (state === "confirmed") {
    return <p role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[12.5px] leading-relaxed text-emerald-900">{m.confirmedNotice}</p>;
  }
  return (
    <p role="alert" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12.5px] leading-relaxed text-amber-900">
      {m.linkExpiredNotice}{" "}
      <Link href="/supplier/register/verify" className="font-semibold underline">{m.requestNewLink}</Link>
    </p>
  );
}
