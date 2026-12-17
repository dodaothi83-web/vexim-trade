import "server-only";

import { revalidatePath } from "next/cache";

import { supplierRenderPath } from "@/lib/public/supplier-route";

/**
 * Làm mới trang hồ sơ nhà cung cấp cả hai ngôn ngữ. Làm mới mỗi đường dẫn tiếng Anh một mình
 * KHÔNG xoá bản tiếng Việt dựng sẵn /suppliers/supplier-render/vi/<slug> (lib/public/supplier-route.ts).
 */
export function revalidateSupplierProfile(slugOrId: string): void {
  revalidatePath(["", "suppliers", slugOrId].join("/"));
  revalidatePath(supplierRenderPath(slugOrId));
}
