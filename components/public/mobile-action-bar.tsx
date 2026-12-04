import type { ReactNode } from "react";

/**
 * Thanh hai nút cố định dưới đáy trên điện thoại ở trang chi tiết sản phẩm và trang nhà cung cấp
 * (thay cho thanh menu, như trang sản phẩm của Alibaba): [Chat] [Request a quote]. Không dùng
 * backdrop-filter hay transform để khung chat toàn màn hình bên trong vẫn phủ đúng cả màn hình.
 */
export function MobileActionBar({ chat, quote }: { chat?: ReactNode; quote: ReactNode }) {
  return <div data-testid="mobile-action-bar"
    className="fixed inset-x-0 bottom-0 z-50 border-t border-ink-200 bg-white px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] shadow-[0_-4px_16px_rgba(20,40,77,0.08)] md:hidden">
    <div className={chat ? "grid grid-cols-[2fr_3fr] gap-2" : "grid grid-cols-1"}>
      {chat && <div className="[&>button]:h-12 [&>button]:min-h-12 [&>button]:w-full">{chat}</div>}
      {quote}
    </div>
  </div>;
}
