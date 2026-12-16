import "server-only";

import { revalidatePath } from "next/cache";

import { BOARD_PUBLIC_PATH, BOARD_RENDER_PREFIX } from "@/lib/public/board-route";
import { revalidateHomeShell } from "@/lib/public/revalidate-home";

/**
 * Làm mới phần công khai của bảng yêu cầu mua hàng sau khi bài hoặc suất thay đổi: trang
 * /buying-requests (bản động khi lọc và bản dựng sẵn theo ngôn ngữ) và khu "Yêu cầu mua hàng mới"
 * trên trang chủ (cùng hiện số suất còn lại). revalidatePath("/buying-requests") một mình KHÔNG xoá
 * bản dựng sẵn, nên mọi nơi gọi hàm này.
 */
export function revalidatePublicBoard(): void {
  revalidatePath(BOARD_PUBLIC_PATH);
  revalidatePath(`${BOARD_RENDER_PREFIX}/[lang]`, "page");
  revalidateHomeShell();
}
