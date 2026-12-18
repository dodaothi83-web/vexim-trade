"use client";

import { useEffect } from "react";

/**
 * Bấm "Mở RFQ" trên trang công khai đưa NCC tới /supplier/portal/board#post-…. Trang có khung chờ
 * (loading.tsx) nên lúc trình duyệt xử lý #anchor thì bài chưa có trên trang; khi nội dung thật hiện
 * ra thì cuộn tới đúng bài đó, để NCC không phải tìm lại.
 */
export function ScrollToPost() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id.startsWith("post-")) return;
    const target = document.getElementById(id);
    if (!target) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }, []);
  return null;
}
