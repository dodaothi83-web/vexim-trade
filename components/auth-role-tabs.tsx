import Link from "next/link";

import { VeximBuyerAccountIcon, VeximSupplierAccountIcon } from "@/components/brand/account-role-icons";
import { supplierNextPath } from "@/lib/auth/supplier-next";
import { safeNextPath } from "@/lib/buyer/next-path";

/**
 * Hai lối vào trên đầu thẻ đăng nhập: nhà cung cấp (mật khẩu hoặc Google, /login) và người mua
 * (mã email, /buyer/sign-in). Đây là hai trang và hai phiên riêng, nên "tab" là đường link chứ
 * không đổi form tại chỗ; trang nào đang mở thì tab đó sáng.
 *
 * Tab tự đúng theo nơi người dùng bấm vào vì mỗi luồng đã trỏ thẳng tới trang của mình: cổng NCC
 * và bảng RFQ đưa về /login, còn form gửi RFQ, lưu sản phẩm, tải PDF đưa về /buyer/sign-in.
 *
 * Đích quay lại (`next`) chỉ đi theo khi nó hợp với bên kia: đích trong cổng NCC chỉ sang tab
 * NCC, đích công khai chỉ sang tab người mua. Không tab nào đoán vai trò từ email.
 */
export type AuthRole = "supplier" | "buyer";

export type AuthRoleTabsMessages = { label: string; supplier: string; buyer: string };

export function authRoleHrefs(rawNext: unknown): Record<AuthRole, string> {
  const supplierNext = supplierNextPath(rawNext);
  const buyerNext = supplierNext ? null : safeNextPath(rawNext);
  return {
    supplier: supplierNext ? `/login?next=${encodeURIComponent(supplierNext)}` : "/login",
    buyer: buyerNext ? `/buyer/sign-in?next=${encodeURIComponent(buyerNext)}` : "/buyer/sign-in",
  };
}

export function AuthRoleTabs({
  active,
  messages,
  next,
}: {
  active: AuthRole;
  messages: AuthRoleTabsMessages;
  next?: string | null;
}) {
  const hrefs = authRoleHrefs(next);
  const tabs = [
    { role: "supplier" as const, label: messages.supplier, icon: VeximSupplierAccountIcon },
    { role: "buyer" as const, label: messages.buyer, icon: VeximBuyerAccountIcon },
  ];
  return (
    <nav aria-label={messages.label} className="-mx-1 mb-5">
      <ul className="grid grid-cols-2 gap-1 rounded-xl bg-ink-100 p-1">
        {tabs.map(({ role, label, icon: Icon }) => {
          const current = role === active;
          return (
            <li key={role} className="flex">
              <Link
                href={hrefs[role]}
                prefetch={false}
                aria-current={current ? "page" : undefined}
                data-auth-role-tab={role}
                className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-2 text-[13px] font-semibold transition focus-visible:outline-2 focus-visible:outline-brand-600 ${
                  current ? "bg-white text-brand-800 shadow-sm" : "text-ink-600 hover:bg-white/60 hover:text-ink-900"
                }`}
              >
                <Icon className={`h-5 w-5 shrink-0 ${current ? "text-brand-700" : "text-ink-400"}`} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
