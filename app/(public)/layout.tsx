import { BuyerEnquiryAuthProvider } from "@/components/buyer-enquiry-auth";
import { BuyerGoogleOneTapGate } from "@/components/buyer-google-one-tap-gate";
import { BuyerSavedProductsProvider } from "@/components/buyer-saved-products";
import { PublicSessionProvider } from "@/lib/buyer/public-session-context";
import { Suspense, type ReactNode } from "react";

import { PublicHeaderControls } from "@/components/public-header-controls";
import { PublicHeaderShell } from "@/components/public-header-shell";
import { SimpleFooter } from "./simple-footer";
import { MarketplaceRail } from "@/components/marketplace-rail";
import { SiteTrafficBeacon } from "@/components/site-traffic-beacon";
import { BuyerInterestRecorder } from "@/components/buyer-interest-recorder";
import { ProductComparisonProvider } from "@/components/product-comparison-provider";
import { ProductComparisonTray } from "@/components/product-comparison-tray";

// Layout không đọc cookie/phiên lúc render (xem ghi chú dưới) nên cache/ISR như mọi trang công khai.
// Layout giữ revalidate thấp hơn sẽ kéo cả trang con xuống theo, nên phải bằng trang con.
// 1 giờ (chủ dự án duyệt 24/11/2026); NCC/nhân viên sửa thì làm mới ngay (revalidatePath/Tag).
export const revalidate = 3600;

/**
 * Public site layout.
 *  - Header: logo · nav · Language Switcher (EN/VI, default EN) · sign in · CTA "Sourcing request".
 *  - Trang chủ (/) tự render hero + sections + footer đầy đủ trong home.tsx
 *    (industries, links, contact). Các trang khác dùng SimpleFooter gọn
 *    (SimpleFooter tự ẩn ở pathname "/").
 *  - Back-office /crm/* ở route group riêng, không bị bọc bởi layout này.
 *
 * Cá nhân hoá theo người dùng (đăng nhập người mua, gợi ý Google One Tap, danh sách đã lưu)
 * KHÔNG còn đọc ở đây. Trước đây layout gọi getBuyerSession()/getLocale()/hasOneTapSession()
 * (đều đọc cookie) ngay lúc render — bất kỳ lần đọc cookie nào trong cây render cũng buộc
 * Next.js coi toàn bộ nhánh đó là "force-dynamic", nên không trang công khai nào cache/ISR
 * được, dù trang đó không tự đọc cookie. Giờ các phần việc đó do client tự gọi
 * /api/public/session SAU khi HTML tĩnh đã hiển thị (xem lib/buyer/public-session-context.tsx,
 * components/public-header-controls.tsx, components/buyer-google-one-tap-gate.tsx) — người
 * mua đã đăng nhập vẫn thấy đúng trạng thái của mình, chỉ trễ một nhịp rất ngắn thay vì chặn
 * toàn bộ trang render động trên mỗi request.
 */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <PublicSessionProvider>
    <BuyerSavedProductsProvider>
    <BuyerEnquiryAuthProvider>
    <ProductComparisonProvider>
    {/* Điện thoại: chừa chỗ cho thanh menu (hoặc thanh hai nút) cố định dưới đáy. */}
    <div lang="en" className="min-h-screen bg-white pb-[calc(4.25rem+env(safe-area-inset-bottom,0px))] text-ink-900 md:pb-0">
      <SiteTrafficBeacon />
      <Suspense fallback={null}><BuyerInterestRecorder /></Suspense>
      <BuyerGoogleOneTapGate />
      <PublicHeaderShell>
          <PublicHeaderControls />
      </PublicHeaderShell>

      <main>{children}</main>

      <ProductComparisonTray />
      <Suspense fallback={null}><MarketplaceRail /></Suspense>
      <SimpleFooter />
    </div>
    </ProductComparisonProvider>
    </BuyerEnquiryAuthProvider>
    </BuyerSavedProductsProvider>
    </PublicSessionProvider>
  );
}
