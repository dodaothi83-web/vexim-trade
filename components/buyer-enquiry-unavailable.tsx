import Link from "next/link";
import { accountLink } from "@/lib/buyer/account-lang";
import { COMPANY } from "@/lib/config";
import { getLocale } from "@/lib/i18n/server";

const COPY = {
  en: {
    title: "Enquiry unavailable",
    body: "This enquiry is not available for this account. Use the account menu to switch to the email used to send it. For an older request, contact Vexim for help verifying ownership.",
    mine: "My enquiries", contact: "Contact Vexim",
  },
  vi: {
    title: "Không mở được yêu cầu này",
    body: "Yêu cầu này không thuộc tài khoản đang đăng nhập. Dùng menu tài khoản để chuyển sang email đã gửi yêu cầu. Với yêu cầu cũ, hãy liên hệ Vexim để kiểm tra quyền sở hữu.",
    mine: "Yêu cầu của tôi", contact: "Liên hệ Vexim",
  },
} as const;

export async function BuyerEnquiryUnavailable() {
  const locale = await getLocale();
  const t = COPY[locale];
  return <div lang={locale} className="mx-auto max-w-xl px-5 py-16">
    <h1 className="text-xl font-bold">{t.title}</h1>
    <p className="mt-3 text-sm text-ink-600">{t.body}</p>
    <div className="mt-5 flex flex-wrap gap-4"><Link href={accountLink("/buyer/account?tab=requests", locale)} className="font-semibold text-brand-700 underline">{t.mine}</Link><a href={`mailto:${COMPANY.contactEmail}`} className="font-semibold text-brand-700 underline">{t.contact}</a></div>
  </div>;
}
