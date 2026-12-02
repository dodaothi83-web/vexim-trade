"use client";

import { useEffect, useState } from "react";
import { cx } from "@/components/ui";
import { isSupplierActivity, SHOW_SUPPLIER_ACTIVITY_TO_BUYERS, supplierActivityLabel, type SupplierActivity } from "@/lib/public/supplier-activity";

/**
 * Nhãn "Online now / Active today / Active 3 days ago" cạnh tên nhà cung cấp. Hỏi ở trình duyệt vì
 * trang dựng sẵn; chưa có dữ liệu, lỗi mạng hoặc quá 30 ngày thì không hiện gì (không để chỗ trống).
 */
export function SupplierActivityBadge(props: { supplierId: string; className?: string }) {
  // Tạm ẩn với người mua: không hiện, không gọi API.
  if (!SHOW_SUPPLIER_ACTIVITY_TO_BUYERS) return null;
  return <ActivityBadge {...props} />;
}

function ActivityBadge({ supplierId, className }: { supplierId: string; className?: string }) {
  const [activity, setActivity] = useState<SupplierActivity | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/public/supplier-activity?id=${encodeURIComponent(supplierId)}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { activity?: unknown } | null) => {
        const value = data?.activity;
        if (isSupplierActivity(value)) setActivity(value);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [supplierId]);
  if (activity === null) return null;
  const online = activity === "online";
  return <span data-testid="supplier-activity" className={cx("inline-flex items-center gap-1.5", className)}>
    <span aria-hidden="true" className={cx("h-2 w-2 rounded-full", online ? "bg-emerald-500" : "bg-ink-300")} />
    {supplierActivityLabel(activity)}
  </span>;
}
