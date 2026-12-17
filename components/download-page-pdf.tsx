"use client";

import { useState } from "react";
import { FileDown, Loader2 } from "lucide-react";
import { useBuyerEnquiryAuth } from "@/components/buyer-enquiry-auth";
import { supplierProfileCopy, type SupplierLang } from "@/lib/i18n/supplier-profile";

/**
 * Tải PDF khổ A4 của trang đang xem (Product sheet / Company profile), do máy chủ in từ bản in
 * app/print. Chưa đăng nhập thì mở hộp đăng nhập nhanh tại chỗ (hoặc sang trang đăng nhập khi chưa
 * có JS), xong tải tiếp. Cùng cách làm với nút tải báo cáo nhà máy.
 */
export function DownloadPagePdf({ href, nextPath, label = "Download PDF", className = "", lang = "en" }: {
  lang?: SupplierLang;
  /** /api/public/pdf/... */
  href: string;
  /** Trang quay lại sau khi đăng nhập. */
  nextPath: string;
  label?: string;
  className?: string;
}) {
  const t = supplierProfileCopy[lang].download;
  const { email, requireBuyer } = useBuyerEnquiryAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Nút phụ: chỉ là một dòng chữ nhỏ, không tranh chỗ với Request a quote / Chat.
  const classes = "inline-flex cursor-pointer items-center gap-1.5 py-1 text-xs font-medium text-ink-500 underline-offset-2 hover:text-brand-700 hover:underline disabled:cursor-wait disabled:opacity-60 " + className;

  async function download() {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch(href, { cache: "no-store" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({})) as { message?: string };
        if (response.status === 401) { requireBuyer(nextPath, () => void download()); return; }
        throw new Error(data.message || t.failed);
      }
      const blob = await response.blob();
      const name = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? "vexim-trade.pdf";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.failed);
    } finally { setBusy(false); }
  }

  const icon = busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <FileDown className="size-3.5" aria-hidden="true" />;
  const alert = error && <span role="alert" className="text-xs text-red-700">{error}</span>;
  if (!email) {
    return <span className="inline-flex flex-col gap-1"><a href={`/buyer/sign-in?next=${encodeURIComponent(nextPath)}`} className={classes} data-testid="download-page-pdf"
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        // Nhân viên hoặc nhà cung cấp đang đăng nhập tài khoản riêng: thử tải luôn, máy chủ tự kiểm tra.
        void download();
      }}>
      {icon}{busy ? t.preparing : label}
    </a>{alert}</span>;
  }
  return <span className="inline-flex flex-col gap-1">
    <button type="button" onClick={() => void download()} disabled={busy} aria-busy={busy} className={classes} data-testid="download-page-pdf">
      {icon}{busy ? t.preparing : label}
    </button>
    {alert}
  </span>;
}
