"use client";

import { useEffect } from "react";

import { useCookieConsent } from "@/components/cookie-consent";
import { clickEventFor, trackEvent } from "@/lib/analytics/events";

/**
 * Sự kiện SEO cho trang bài viết: seo_article_view (một lần mỗi lượt xem, sau khi có đồng ý Analytics)
 * và seo_product_click / seo_supplier_click khi người đọc bấm liên kết sản phẩm, nhà cung cấp trong bài.
 * Không gửi dữ liệu cá nhân; chỉ slug bài, mục và đường dẫn đích.
 */
export function SeoArticleTracker({ slug, category, lang }: { slug: string; category: string; lang: string }) {
  const { analyticsAllowed, ready } = useCookieConsent();

  useEffect(() => {
    if (!ready || !analyticsAllowed) return;
    let sent = false;
    // gtag được tải sau khi có đồng ý; thử lại ngắn để không mất lượt xem đầu tiên.
    const tick = () => {
      if (!sent) sent = trackEvent("seo_article_view", { article_slug: slug, article_category: category, content_language: lang });
    };
    tick();
    const timers = [500, 1500, 4000].map((ms) => window.setTimeout(tick, ms));

    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || !anchor.closest("[data-seo-article]")) return;
      const hit = clickEventFor(anchor.getAttribute("href") ?? "", window.location.origin);
      if (hit) trackEvent(hit.name, { article_slug: slug, article_category: category, link_path: hit.path });
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      document.removeEventListener("click", onClick, { capture: true });
    };
  }, [analyticsAllowed, ready, slug, category, lang]);

  return null;
}
