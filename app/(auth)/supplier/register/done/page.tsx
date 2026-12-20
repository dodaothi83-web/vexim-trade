import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { staffHomePath } from "@/lib/auth/permissions";
import { Logo } from "@/components/brand-logo";
import { getAuthMessages } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const { m } = await getAuthMessages();
  return { title: m.supplierRegister.form.done.title, robots: { index: false, follow: false } };
}

/**
 * Màn sau đăng ký: một mục tiêu duy nhất là đăng nhập để khai hồ sơ.
 * Không lặp lại email (không đưa thông tin tài khoản lên URL hay màn hình), không có
 * liên kết phụ, và không khẳng định tài khoản đã được tạo: phản hồi đăng ký luôn giống nhau
 * để không lộ email nào đã có tài khoản.
 */
export default async function SupplierRegisterDonePage() {
  const session = await getSession();
  if (session) redirect(staffHomePath(session.role));
  const { locale, m } = await getAuthMessages();
  const copy = m.supplierRegister.form.done;
  return (
    <main lang={locale} className="flex min-h-screen flex-col items-center justify-center bg-ink-50 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-ink-200 bg-white p-6 shadow-sm sm:p-8">
        <Logo className="h-11 w-11" />
        <h1 className="mt-5 text-xl font-black text-ink-900">{copy.title}</h1>
        <p className="mt-3 text-sm leading-6 text-ink-700">{copy.body}</p>
        <Link href="/login?next=%2Fsupplier%2Fportal" className="btn btn-primary mt-6 inline-flex w-full justify-center">
          {copy.signIn}
        </Link>
      </div>
    </main>
  );
}
