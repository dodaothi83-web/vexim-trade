"use client";

import { useState } from "react";
import { FileDown, Loader2 } from "lucide-react";
import { useBuyerEnquiryAuth } from "@/components/buyer-enquiry-auth";

/**
 * Tải PDF khổ A4 của trang đang xem (Product sheet / Company profile), do máy chủ in từ bản in
 * app/print. Chưa đăng nhập thì mở hộp đăng nhập nhanh tại chỗ (hoặc sang trang đăng nhập khi chưa
 * có JS), xong tải tiếp. Cùng cách làm với nút tải báo cáo nhà máy.
 */
export function DownloadPagePdf({ href, nextPath, label = "Download PDF", className = "" }: {
  /** /api/public/pdf/... */
  href: string;
  /** Trang quay lại sau khi đăng nhập. */
  nextPath: string;
  label?: string;
  className?: string;
}) {
  const { email, requireBuyer } = useBuyerEnquiryAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const classes = "inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-ink-300 bg-white px-3.5 py-2 text-sm font-semibold text-ink-800 hover:bg-ink-50 disabled:cursor-wait disabled:opacity-60 " + className;

  async function download() {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch(href, { cache: "no-store" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({})) as { message?: string };
        if (response.status === 401) { requireBuyer(nextPath, () => void download()); return; }
        throw new Error(data.message || "Could not create the PDF. Please try again.");
      }
      const blob = await response.blob();
      const name = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? "vexim-trade.pdf";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the PDF. Please try again.");
    } finally { setBusy(false); }
  }

  if (!email) {
    return <a href={`/buyer/sign-in?next=${encodeURIComponent(nextPath)}`} className={classes} data-testid="download-page-pdf"
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        // Nhân viên hoặc nhà cung cấp đang đăng nhập tài khoản riêng: thử tải luôn, máy chủ tự kiểm tra.
        void download();
      }}>
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <FileDown className="size-4" aria-hidden="true" />}{busy ? "Preparing PDF…" : label}
    </a>;
  }
  return <span className="inline-flex flex-col gap-1">
    <button type="button" onClick={() => void download()} disabled={busy} aria-busy={busy} className={classes} data-testid="download-page-pdf">
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <FileDown className="size-4" aria-hidden="true" />}
      {busy ? "Preparing PDF…" : label}
    </button>
    {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
  </span>;
}
