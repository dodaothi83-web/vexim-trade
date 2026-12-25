import "server-only";

import { revalidatePath } from "next/cache";

import { HOME_RENDER_LANGS, homeRenderPath } from "@/lib/public/home-route";
import { revalidatePublicCatalog } from "@/lib/public/revalidate-public";

/**
 * Làm mới trang chủ sau khi dữ liệu hiển thị trên đó đổi (duyệt sản phẩm, công bố danh mục...).
 * Trang chủ có hai bản: bản động ở "/" (khi lọc ?q=/?cat=) và bản dựng sẵn theo ngôn ngữ ở
 * /homepage/[lang] mà middleware viết lại từ "/" — revalidatePath("/") một mình KHÔNG xoá bản
 * dựng sẵn, nên mọi nơi muốn làm mới trang chủ gọi hàm này thay cho revalidatePath("/").
 * Dùng đường dẫn cụ thể, không dùng mẫu "[lang]" (xem lib/public/revalidate-board.ts).
 */
export function revalidateHomePage(): void {
  // Trang chủ đọc bản cache catalog 1 giờ: làm mới cả bản cache, không chỉ trang.
  revalidatePublicCatalog();
  revalidatePath("/");
  for (const lang of HOME_RENDER_LANGS) revalidatePath(homeRenderPath(lang));
}

/**
 * Chỉ làm mới HTML trang chủ, không xoá cache catalog: dùng khi phần đổi không thuộc catalog,
 * ví dụ khu "Yêu cầu mua hàng mới" sau khi Vexim đăng hoặc đóng một bài trên bảng.
 */
export function revalidateHomeShell(): void {
  revalidatePath("/");
  for (const lang of HOME_RENDER_LANGS) revalidatePath(homeRenderPath(lang));
}
