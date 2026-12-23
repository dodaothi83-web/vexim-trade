import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { staffHomePath } from "@/lib/auth/permissions";
import { Logo } from "@/components/brand-logo";
import { getAuthMessages } from "@/lib/i18n/server";
import { VerifyEmailPanel } from "./verify-email-panel";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const { m } = await getAuthMessages();
  return { title: m.supplierRegister.form.verify.title, robots: { index: false, follow: false } };
}

/**
 * Màn Xác nhận địa chỉ email: chỉ vào khi máy chủ báo tài khoản cần xác nhận.
 * Một mục tiêu duy nhất là mở thư và bấm liên kết. Nếu đã có phiên đăng nhập thì vào thẳng cổng.
 */
export default async function SupplierVerifyEmailPage() {
  const session = await getSession();
  if (session) redirect(staffHomePath(session.role));
  const { locale, m } = await getAuthMessages();
  return (
    <main lang={locale} className="flex min-h-screen flex-col items-center justify-center bg-ink-50 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-ink-200 bg-white p-6 shadow-sm sm:p-8">
        <Logo className="h-11 w-11" />
        <VerifyEmailPanel messages={m.supplierRegister.form.verify} lang={locale} />
      </div>
    </main>
  );
}
