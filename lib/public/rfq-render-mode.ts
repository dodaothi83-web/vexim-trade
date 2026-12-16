import "server-only";

import { cache } from "react";

/**
 * Cờ theo từng request: form /rfq đang render cho bản dựng sẵn (ISR) hay bản động. Bản dựng sẵn
 * tuyệt đối không đọc cookie/phiên (đọc là Next.js buộc render động và email người này lọt vào
 * cache chung), nên trang chỉ gọi getBuyerSession() khi cờ TẮT. Cùng kiểu với category-render-mode.ts.
 */
const renderState = cache(() => ({ prebuilt: false }));

export function enablePrebuiltRfqRender(): void {
  renderState().prebuilt = true;
}

export function isPrebuiltRfqRender(): boolean {
  return renderState().prebuilt;
}
