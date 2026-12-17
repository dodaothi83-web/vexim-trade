"use client";

import { useState } from "react";
import { FileDown, Loader2 } from "lucide-react";
import type { FactoryReportData, FactoryReportPhoto } from "@/lib/public/factory-report";
import { useBuyerEnquiryAuth } from "@/components/buyer-enquiry-auth";
import { supplierProfileCopy, type SupplierLang } from "@/lib/i18n/supplier-profile";

/**
 * Tải báo cáo xác minh nhà máy (PDF). Chưa đăng nhập thì đưa tới trang đăng nhập người mua
 * và quay lại đúng trang đang xem. PDF dựng trong trình duyệt bằng font Unicode đóng gói sẵn.
 *
 * `signedIn` bỏ trống (trang hồ sơ NCC dựng sẵn/ISR, không đọc cookie): trạng thái đăng nhập lấy ở
 * trình duyệt qua useBuyerEnquiryAuth; bấm khi chưa đăng nhập thì mở hộp đăng nhập nhanh rồi tải
 * tiếp. API báo cáo vẫn tự bắt buộc đăng nhập.
 */
export function DownloadFactoryReport({ code, signedIn, nextPath, label, className = "", lang = "en" }: {
  lang?: SupplierLang;
  code: string;
  signedIn?: boolean;
  nextPath: string;
  label?: string;
  className?: string;
}) {
  const t = supplierProfileCopy[lang].download;
  const text = label ?? t.report;
  const { email, requireBuyer } = useBuyerEnquiryAuth();
  const isSignedIn = signedIn ?? Boolean(email);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const classes = "inline-flex min-h-9 items-center gap-2 rounded-lg border border-brand-700 bg-white px-3 py-1.5 text-xs font-bold text-brand-800 hover:bg-brand-50 disabled:cursor-wait disabled:opacity-60 " + className;

  if (!isSignedIn) {
    // Thẻ <a> vẫn chạy khi chưa có JS; có JS (và trang có BuyerEnquiryAuthProvider) thì mở hộp
    // đăng nhập nhanh tại chỗ, đăng nhập xong tải luôn.
    const quickSignIn = signedIn === undefined;
    return <a href={`/buyer/sign-in?next=${encodeURIComponent(nextPath)}`} className={classes}
      onClick={quickSignIn ? (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        requireBuyer(nextPath, () => void download());
      } : undefined}>
      <FileDown className="size-4" aria-hidden="true" />{text}<span className="font-normal text-ink-500">{t.signIn}</span>
    </a>;
  }

  async function download() {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch(`/api/public/factory-report/${encodeURIComponent(code)}`, { cache: "no-store" });
      const data = await response.json() as { ok?: boolean; message?: string; report?: FactoryReportData; photos?: FactoryReportPhoto[] };
      if (!response.ok || !data.report) throw new Error(data.message || t.reportFailed);
      const [{ default: pdfMake }, { default: fonts }, { factoryReportPdfDefinition }] = await Promise.all([
        import("pdfmake/build/pdfmake"), import("pdfmake/build/vfs_fonts"), import("@/lib/public/factory-report"),
      ]);
      pdfMake.addVirtualFileSystem(fonts);
      await pdfMake.createPdf(factoryReportPdfDefinition(data.report, data.photos ?? [])).download(`vexim-factory-review-${data.report.code}.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.failed);
    } finally { setBusy(false); }
  }

  return <span className="inline-flex flex-col gap-1">
    <button type="button" onClick={() => void download()} disabled={busy} aria-busy={busy} className={classes}>
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <FileDown className="size-4" aria-hidden="true" />}
      {busy ? t.preparing : text}
    </button>
    {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
  </span>;
}
