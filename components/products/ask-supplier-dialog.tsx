"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { CHAT_DOCK_CLASS, useChatDock } from "@/components/chat/dock";
import { useBuyerEnquiryAuth } from "@/components/buyer-enquiry-auth";
import { ChatWorkspace, type ChatDraftProduct } from "@/components/chat/chat-workspace";
import { BUYER_CHAT_LABELS } from "@/lib/chat/buyer-labels";
import { fillText, langHref, productPageCopy, type ProductLang } from "@/lib/i18n/product-page";

/** Câu hỏi hay gặp (lib/i18n/product-page.ts); bấm là chèn vào ô nhập, người mua sửa tiếp được. */

/**
 * "Ask supplier" mở cửa sổ chat ngay trên trang sản phẩm: thẻ sản phẩm đính kèm sẵn phía
 * trên ô nhập, gửi xong tin hiện luôn trong khung và người mua chat tiếp mà không rời trang.
 * Đã từng hỏi nhà cung cấp này thì cửa sổ mở lại đúng cuộc cũ; cột trái là các cuộc khác.
 */
export function AskSupplierDialog({ productId, productName, supplierName, grade, imageUrl, autoOpen = true, lang = "en" }: {
  category: string; productId: string; productName: string; supplierId: string;
  supplierName: string; grade: string; imageUrl: string | null; quoteHref: string;
  /** Mở sẵn khi quay lại với ?ask=1. Bản thứ hai (thanh nút trên điện thoại) tắt để không mở hai khung. */
  autoOpen?: boolean;
  lang?: ProductLang;
}) {
  const t = productPageCopy[lang];
  const { email, requireBuyer } = useBuyerEnquiryAuth();
  const dialog = useRef<HTMLDialogElement>(null);
  const params = useSearchParams();
  const [isOpen, setIsOpen] = useState(false);
  const product = useMemo<ChatDraftProduct>(() => ({
    id: productId, name: productName, imageUrl, supplierName, detail: [supplierName, grade].filter(Boolean).join(" · "),
  }), [productId, productName, imageUrl, supplierName, grade]);

  // Khung bám cạnh phải, không chặn trang: người mua vẫn xem sản phẩm trong lúc chat.
  function showChat() { setIsOpen(true); dialog.current?.show(); }
  const close = useCallback(() => { dialog.current?.close(); setIsOpen(false); }, []);
  useChatDock("supplier-chat", isOpen, close);
  function open() {
    const destination = new URL(window.location.href);
    destination.searchParams.set("ask", "1");
    requireBuyer(destination.pathname + destination.search, showChat);
  }
  useEffect(() => {
    if (autoOpen && params.get("ask") === "1") open();
  }, [params, email]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    <button type="button" onClick={open} aria-label={fillText(t.chatAbout, { name: productName })} className="btn btn-soft min-h-12 w-full justify-center px-2 text-sm font-bold sm:px-4 sm:text-base">
      <MessageCircle className="h-5 w-5 shrink-0" /><span className="sm:hidden">{t.chat}</span><span className="hidden sm:inline">{t.chatWithSupplier}</span>
    </button>
    <dialog ref={dialog} aria-labelledby="ask-supplier-title" className={CHAT_DOCK_CLASS} onClose={() => setIsOpen(false)}>
      <h2 id="ask-supplier-title" className="sr-only">{fillText(t.chatWith, { name: supplierName })}</h2>
      {isOpen && <ChatWorkspace side="buyer" variant="popup" labels={BUYER_CHAT_LABELS[lang]} locale={lang === "vi" ? "vi-VN" : "en-GB"}
        product={product} quickQuestions={t.quickQuestions} onClose={close} expandHref={langHref("/buyer/account/messages", lang)} />}
    </dialog>
  </>;
}
