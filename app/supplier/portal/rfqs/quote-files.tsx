"use client";

import { useEffect, useRef, useState } from "react";
import { Paperclip } from "lucide-react";

import { ComposerFiles, chatFileLabels, useChatUploads } from "@/components/chat/chat-attachments";
import { CHAT_FILE_ACCEPT } from "@/lib/chat/attachments-core";
import type { RfqsMessages } from "@/lib/i18n/portal/rfqs";
import { prepareQuoteFilesAction } from "./[matchId]/actions";

/**
 * Tệp kèm báo giá (RFQ chung đang giữ suất). Dùng chung cách tải của Tin nhắn: chọn tệp là tải lên
 * cuộc riêng của RFQ này; bấm Gửi báo giá thì máy chủ gửi các tệp đã sẵn sàng thành một tin.
 */
export function QuoteFiles({ matchId, locale, copy, onBusyChange }: {
  matchId: string; locale: string; copy: RfqsMessages["quote"]["files"]; onBusyChange: (busy: boolean) => void;
}) {
  const labels = chatFileLabels(locale);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const queued = useRef<File[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const uploads = useChatUploads(conversationId, "supplier", labels);
  const { addFiles } = uploads;

  // Cuộc vừa sẵn sàng: tải các tệp đã chọn trong lúc chờ.
  useEffect(() => {
    if (!conversationId || !queued.current.length) return;
    const files = queued.current;
    queued.current = [];
    void addFiles(files);
  }, [conversationId, addFiles]);

  const busy = preparing || uploads.busy;
  useEffect(() => { onBusyChange(busy); }, [busy, onBusyChange]);

  const pick = async (files: File[]) => {
    if (!files.length) return;
    if (conversationId) { void addFiles(files); return; }
    queued.current = [...queued.current, ...files];
    setPreparing(true);
    const result = await prepareQuoteFilesAction(matchId).catch(() => ({ conversationId: null }));
    setPreparing(false);
    if (!result.conversationId) { queued.current = []; setUnavailable(true); return; }
    setConversationId(result.conversationId);
  };

  const ready = uploads.drafts.filter((d) => d.status === "ready" && d.attachmentId).map((d) => d.attachmentId!);
  return <div className="mt-4 rounded-lg border border-ink-200 bg-white p-4">
    <p className="text-sm font-semibold text-ink-700">{copy.title}</p>
    <p className="mt-1 text-[12.5px] leading-5 text-ink-600">{copy.hint}</p>
    {conversationId && <input type="hidden" name="conversation_id" value={conversationId} />}
    <input type="hidden" name="attachment_ids" value={ready.join(",")} />
    <div className="mt-3"><ComposerFiles drafts={uploads.drafts} labels={labels} locale={locale} onRetry={uploads.retry} onRemove={uploads.remove} /></div>
    {uploads.notice && <p role="alert" className="mt-2 text-[12.5px] font-semibold text-rose-700">{uploads.notice}</p>}
    {unavailable && <p role="alert" className="mt-2 text-[12.5px] font-semibold text-amber-800">{copy.unavailable}</p>}
    <input ref={input} type="file" multiple accept={CHAT_FILE_ACCEPT} className="hidden" data-testid="quote-file-input"
      onChange={(e) => { const picked = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ""; void pick(picked); }} />
    {!unavailable && <button type="button" onClick={() => input.current?.click()} disabled={preparing}
      className="btn btn-ghost mt-2 min-h-10 text-[13px]"><Paperclip className="h-4 w-4" aria-hidden="true" />{copy.add}</button>}
  </div>;
}
