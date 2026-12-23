import "server-only";

import { cache } from "react";

/**
 * Cờ theo từng request: trang đăng nhập người mua đang render cho bản dựng sẵn hay bản động.
 * Bản dựng sẵn tuyệt đối không đọc cookie/phiên/searchParams (đọc là Next.js buộc render động,
 * hoặc tệ hơn là đích quay lại của một người lọt vào cache chung). Xem lib/buyer/sign-in-route.ts.
 */
const renderState = cache(() => ({ prebuilt: false }));

export function enablePrebuiltBuyerSignInRender(): void {
  renderState().prebuilt = true;
}

export function isPrebuiltBuyerSignInRender(): boolean {
  return renderState().prebuilt;
}
