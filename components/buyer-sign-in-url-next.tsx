"use client";

import { useEffect, useState, type ComponentProps } from "react";

import { AuthRoleTabs } from "@/components/auth-role-tabs";
import { BuyerSignInForm } from "@/components/buyer-sign-in-form";
import { safeNextPath } from "@/lib/buyer/next-path";

/**
 * Bản dựng sẵn của /buyer/sign-in dùng chung cho mọi người, nên đích quay lại (`?next=`) không
 * nằm trong HTML mà đọc từ URL trình duyệt sau khi tải (middleware chỉ viết lại đường dẫn, URL
 * người dùng thấy vẫn giữ nguyên `?next=`). Lọc qua safeNextPath như bản động; máy chủ lọc lại
 * lần nữa khi đăng nhập xong. Không dùng useSearchParams(): nó buộc cả khung render phía trình duyệt.
 */
function useUrlNext(): string | null {
  const [next, setNext] = useState<string | null>(null);
  useEffect(() => {
    setNext(safeNextPath(new URLSearchParams(window.location.search).get("next")));
  }, []);
  return next;
}

export function UrlNextRoleTabs(props: Omit<ComponentProps<typeof AuthRoleTabs>, "next">) {
  return <AuthRoleTabs {...props} next={useUrlNext()} />;
}

export function UrlNextBuyerSignInForm(props: Omit<ComponentProps<typeof BuyerSignInForm>, "next">) {
  return <BuyerSignInForm {...props} next={useUrlNext()} />;
}
