import "server-only";

import { cache } from "react";

/**
 * Cờ theo từng request: trang /buying-requests đang render cho bản dựng sẵn (ISR) hay bản động.
 * Bản dựng sẵn không được lưu trang lỗi vào cache: khi không tải được bảng, trang ném lỗi để Next.js
 * giữ bản cũ còn tốt, còn bản động vẫn hiện thông báo "chưa tải được". Cùng kiểu với
 * lib/public/category-render-mode.ts (React cache() tách riêng mỗi request).
 */
const renderState = cache(() => ({ prebuilt: false }));

export function enablePrebuiltBoardRender(): void {
  renderState().prebuilt = true;
}

export function isPrebuiltBoardRender(): boolean {
  return renderState().prebuilt;
}
