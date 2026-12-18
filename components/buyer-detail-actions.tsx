"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CheckCircle2, Loader2, MessageSquarePlus, Trash2 } from "lucide-react";

import { addNoteAction, deleteBuyerAction, markBuyerContactedAction } from "@/app/actions";
import { Button } from "@/components/ui";
import { useToast } from "@/components/toast";

/* ----------------------------- Ghi chú ------------------------------ */

export function NoteBox({
  buyerId,
  owner,
  canManage = false,
}: {
  buyerId: string;
  owner: string | null;
  /** Có quyền thêm ghi chú (buyers.manage) */
  canManage?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function add() {
    if (!text.trim()) return;
    setBusy(true);
    const res = await addNoteAction(buyerId, text.trim(), owner);
    toast.push({ kind: res.ok ? "success" : "error", title: res.message });
    if (res.ok) setText("");
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="border-b border-ink-200 p-3">
      <div className="flex gap-2">
        <textarea
          rows={2}
          className="input resize-none"
          placeholder="Thêm ghi chú nội bộ (không gửi ra ngoài)..."
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void add();
          }}
          disabled={!canManage}
        />
        <Button variant="soft" disabled={busy || !canManage || !text.trim()} onClick={() => void add()}>
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <MessageSquarePlus className="h-4 w-4" />
          )}
          Gửi
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------- Xoá -------------------------------- */

export function DeleteBuyerButton({
  buyerId,
  company,
}: {
  buyerId: string;
  company: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!window.confirm(`Xoá người mua "${company}" và toàn bộ lịch sử? Hành động này không hoàn tác được.`)) {
      return;
    }
    setBusy(true);
    const res = await deleteBuyerAction(buyerId);
    toast.push({ kind: res.ok ? "success" : "error", title: res.message });
    if (res.ok) {
      router.push("/crm/buyers");
      router.refresh();
    } else {
      setBusy(false);
    }
  }

  return (
    <Button variant="danger" disabled={busy} onClick={() => void remove()}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
      Xoá
    </Button>
  );
}

/* ------------------------- Đánh dấu đã liên hệ ------------------------- */

/** Cho trường hợp đã phản hồi người mua ngoài CRM (điện thoại, Zalo, email riêng...). */
export function MarkContactedButton({ buyerId }: { buyerId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function mark() {
    setBusy(true);
    const res = await markBuyerContactedAction(buyerId);
    toast.push({ kind: res.ok ? "success" : "error", title: res.message });
    setBusy(false);
    if (res.ok) router.refresh();
  }

  return (
    <Button variant="ghost" disabled={busy} onClick={() => void mark()}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
      Đánh dấu đã liên hệ
    </Button>
  );
}
