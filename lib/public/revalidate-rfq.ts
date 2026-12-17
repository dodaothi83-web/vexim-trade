import "server-only";

import { revalidatePath } from "next/cache";

import { RFQ_PUBLIC_PATH, RFQ_RENDER_PATH, RFQ_RENDER_PATH_VI } from "@/lib/public/rfq-route";

/**
 * Làm mới form /rfq sau khi danh sách ngành hàng hoặc thông số của chúng đổi (công bố, sắp xếp,
 * grade). revalidatePath("/rfq") một mình KHÔNG xoá bản dựng sẵn /rfq/render và /rfq/render/vi.
 */
export function revalidateRfqForm(): void {
  revalidatePath(RFQ_PUBLIC_PATH);
  revalidatePath(RFQ_RENDER_PATH);
  revalidatePath(RFQ_RENDER_PATH_VI);
}
