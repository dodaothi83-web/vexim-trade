"use client";

import { useActionState, useState, useTransition } from "react";

import { Button } from "@/components/ui";
import { FORMAT_LABELS, TOPIC_FORMATS } from "@/lib/content-opportunities/topic-input";
import { INTENT_LABELS, SEARCH_INTENTS } from "@/lib/content-opportunities/intent";
import type { CsvPreview } from "@/lib/content-opportunities/csv-import";
import {
  adjustPriorityAction,
  approveBriefAction,
  discoverAction,
  researchAction,
  researchAgainAction,
  setTopicStatusAction,
  createDraftAction,
  createTopicAction,
  editBriefAction,
  importCsvAction,
  previewCsvAction,
  rejectBriefAction,
  type OpportunityActionResult,
} from "./actions";

const initial: OpportunityActionResult = { ok: false, message: "" };

function Notice({ result }: { result: OpportunityActionResult }) {
  if (!result.message) return null;
  return (
    <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-sm font-medium text-emerald-700" : "text-sm font-medium text-rose-700"}>
      {result.message}
    </p>
  );
}

/** Nút một hành động: hiện thông báo kết quả ngay bên cạnh, không để người dùng đoán. */
export function ActionButton({
  run,
  label,
  variant = "soft",
  size = "sm",
  confirm,
}: {
  run: () => Promise<OpportunityActionResult>;
  label: string;
  variant?: "primary" | "ghost" | "soft" | "danger";
  size?: "sm" | "md";
  confirm?: string;
}) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<OpportunityActionResult>(initial);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={pending}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          start(async () => setResult(await run()));
        }}
      >
        {pending ? "Đang xử lý…" : label}
      </Button>
      <Notice result={result} />
    </span>
  );
}

export function AddTopicForm({ categories, intents = SEARCH_INTENTS }: { categories: { slug: string; name: string }[]; intents?: readonly string[] }) {
  const [result, action, pending] = useActionState(createTopicAction, initial);
  return (
    <form action={action} className="grid gap-3 md:grid-cols-2">
      <label className="flex flex-col gap-1 text-sm md:col-span-2">
        <span className="font-medium">Từ khóa hoặc chủ đề (tiếng Anh cho người mua)</span>
        <input name="query" required minLength={3} maxLength={160} className="input" placeholder="Ví dụ: Vietnamese black pepper ASTA grades" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Ngành hàng</span>
        <select name="categorySlug" className="input" defaultValue="">
          <option value="">Chưa chọn</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>{c.name}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Mục đích tìm kiếm</span>
        <select name="intent" className="input" defaultValue="auto">
          <option value="auto">Tự xác định</option>
          {intents.map((i) => (
            <option key={i} value={i}>{INTENT_LABELS[i as keyof typeof INTENT_LABELS]}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Định dạng bài</span>
        <select name="format" className="input" defaultValue="guide">
          {TOPIC_FORMATS.map((f) => (
            <option key={f} value={f}>{FORMAT_LABELS[f]}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Câu hỏi của người mua (tuỳ chọn)</span>
        <input name="buyerQuestion" maxLength={300} className="input" />
      </label>
      <div className="flex flex-wrap items-center gap-3 md:col-span-2">
        <Button type="submit" variant="ghost" disabled={pending}>{pending ? "Đang thêm…" : "Thêm chủ đề"}</Button>
        <Notice result={result} />
      </div>
    </form>
  );
}

export function CsvImportForm() {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [notice, setNotice] = useState<OpportunityActionResult>(initial);
  const [pending, start] = useTransition();
  const [importResult, importAction, importing] = useActionState(importCsvAction, initial);

  const loadPreview = (content: string) => {
    start(async () => {
      const r = await previewCsvAction(content);
      if (!r.ok || !r.preview) {
        setPreview(null);
        setNotice({ ok: false, message: r.message });
        return;
      }
      setPreview(r.preview);
      setNotice({ ok: true, message: "" });
      setSelected(new Set(r.preview.rows.filter((row) => row.selectable).map((row) => row.line)));
    });
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const content = await file.text();
    setText(content);
    loadPreview(content);
  };

  const toggle = (line: number) => {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(line)) next.delete(line);
      else next.add(line);
      return next;
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Chọn tệp CSV (03-Topics.csv)</span>
          <input type="file" accept=".csv,text/csv" className="text-sm" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Hoặc dán nội dung CSV</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} className="input font-mono text-xs" />
          <Button type="button" variant="ghost" size="sm" className="self-start" disabled={pending || !text.trim()} onClick={() => loadPreview(text)}>
            Xem trước
          </Button>
        </label>
      </div>
      <Notice result={notice} />

      {preview && (
        <form action={importAction} className="space-y-3">
          <input type="hidden" name="csv" value={text} />
          <p className="text-sm text-slate-600">
            {preview.summary.total} dòng · {preview.summary.selectable} có thể nhập · {preview.summary.existing} đã có · {preview.summary.invalid} không hợp lệ
          </p>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2">Nhập</th>
                  <th className="px-3 py-2">Chủ đề</th>
                  <th className="px-3 py-2">Ngành hàng</th>
                  <th className="px-3 py-2">Mục đích</th>
                  <th className="px-3 py-2">Ghi chú</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row) => (
                  <tr key={row.line} className="border-t border-slate-100 align-top">
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        name="line"
                        value={row.line}
                        disabled={!row.selectable}
                        checked={selected.has(row.line)}
                        onChange={() => toggle(row.line)}
                        aria-label={`Nhập dòng ${row.line}`}
                      />
                    </td>
                    <td className="px-3 py-2">{row.query}</td>
                    <td className="px-3 py-2">{row.categoryName ?? "Chưa khớp ngành hàng"}</td>
                    <td className="px-3 py-2">{row.intent ? INTENT_LABELS[row.intent] : "Chưa phân loại"}</td>
                    <td className="px-3 py-2 text-xs text-slate-600">
                      {[...row.errors, ...row.warnings, row.duplicate === "existing" ? "Đã có trong danh sách" : row.duplicate === "in_file" ? "Trùng trong cùng tệp" : null].filter(Boolean).join(" · ") || "Sẵn sàng"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" disabled={importing || selected.size === 0}>
              {importing ? "Đang nhập…" : `Nhập ${selected.size} dòng đã chọn`}
            </Button>
            <Notice result={importResult} />
          </div>
        </form>
      )}
    </div>
  );
}

export function BriefEditForm({
  briefId,
  h1,
  headings,
  relatedQueries,
}: {
  briefId: string;
  h1: string;
  headings: string[];
  relatedQueries: string[];
}) {
  const [result, action, pending] = useActionState(editBriefAction, initial);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="briefId" value={briefId} />
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Tiêu đề bài (H1, tiếng Anh)</span>
        <input name="h1" defaultValue={h1} required minLength={10} maxLength={160} className="input" />
      </label>
      <div className="space-y-2">
        <p className="text-sm font-medium">Tiêu đề mục (giữ nguyên số mục)</p>
        {headings.map((h, i) => (
          <input key={i} name="heading" defaultValue={h} required minLength={4} maxLength={120} className="input" aria-label={`Mục ${i + 1}`} />
        ))}
      </div>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Truy vấn liên quan (mỗi dòng một truy vấn, tối đa 5)</span>
        <textarea name="relatedQueries" defaultValue={relatedQueries.join("\n")} rows={3} className="input" />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={pending}>{pending ? "Đang lưu…" : "Lưu chỉnh sửa"}</Button>
        <Notice result={result} />
      </div>
    </form>
  );
}

export function RejectBriefForm({ briefId }: { briefId: string }) {
  const [result, action, pending] = useActionState(rejectBriefAction, initial);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="briefId" value={briefId} />
      <label className="flex min-w-[240px] flex-1 flex-col gap-1 text-sm">
        <span className="font-medium">Lý do từ chối</span>
        <input name="reason" required minLength={5} maxLength={300} className="input" />
      </label>
      <Button type="submit" variant="danger" disabled={pending}>{pending ? "Đang xử lý…" : "Từ chối đề cương"}</Button>
      <Notice result={result} />
    </form>
  );
}

/* Nút theo từng hành động. Bọc trong client component để không truyền hàm qua ranh giới server/client. */
export function DiscoverButton() {
  return <ActionButton run={() => discoverAction()} label="Tìm cơ hội nội dung" variant="primary" size="md" />;
}

export function ResearchTopicButton({ topicId }: { topicId: string }) {
  return <ActionButton run={() => researchAction(topicId)} label="Tạo đề cương" variant="primary" />;
}

export function ApproveTopicButton({ topicId }: { topicId: string }) {
  return <ActionButton run={() => setTopicStatusAction(topicId, "approved")} label="Duyệt cơ hội" variant="soft" />;
}

export function ArchiveTopicButton({ topicId }: { topicId: string }) {
  return <ActionButton run={() => setTopicStatusAction(topicId, "archived")} label="Lưu trữ" variant="ghost" confirm="Lưu trữ cơ hội này? Có thể thêm lại sau." />;
}

export function ApproveBriefButton({ briefId }: { briefId: string }) {
  return <ActionButton run={() => approveBriefAction(briefId)} label="Duyệt đề cương" variant="primary" size="md" />;
}

export function CreateDraftButton({ briefId }: { briefId: string }) {
  return <ActionButton run={() => createDraftAction(briefId, "generate")} label="Viết bản nháp" variant="soft" size="md" confirm="Tạo bản nháp bằng AI? Thao tác này tốn ngân sách AI. Bản nháp chỉ lưu ở trạng thái nháp, không xuất bản." />;
}

export function ResearchAgainButton({ briefId }: { briefId: string }) {
  return <ActionButton run={() => researchAgainAction(briefId)} label="Nghiên cứu lại" variant="ghost" size="md" confirm="Đề cương hiện tại sẽ được lưu trữ trong lịch sử và nghiên cứu lại. Tiếp tục?" />;
}

export function PriorityForm({ topicId }: { topicId: string }) {
  const [result, action, pending] = useActionState(adjustPriorityAction, initial);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2 text-sm">
      <input type="hidden" name="topicId" value={topicId} />
      <select name="level" className="input" defaultValue="medium" aria-label="Mức ưu tiên">
        <option value="high">Cao</option>
        <option value="medium">Trung bình</option>
        <option value="low">Thấp</option>
      </select>
      <input name="reason" required minLength={3} maxLength={200} placeholder="Lý do" className="input" aria-label="Lý do chỉnh ưu tiên" />
      <Button type="submit" size="sm" variant="ghost" disabled={pending}>{pending ? "Đang lưu…" : "Đổi ưu tiên"}</Button>
      <Notice result={result} />
    </form>
  );
}
