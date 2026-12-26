"use client";

import { useState, useTransition } from "react";

import {
  addProductPhotosAction, applyBlockEditAction, approveDraftAction, createAiCoverAction, expertApproveAction, insertInternalLinkAction, keepBlockEditAction, proposeBlockEditAction,
  reviewDraftAction, rewriteDraftAction, verifyClaimAction, type DraftActionResult,
} from "@/app/crm/content-studio/drafts/actions";

export type PanelIssue = { severity: "BLOCK" | "REVISE" | "INFO"; location: string; explanation: string; correction: string };
export type PanelClaim = { index: number; statement: string; statusLabel: string; needsHuman: boolean };
export type PanelScores = Record<"buyer_decision" | "evidence_quality" | "industry_knowledge" | "practical_value" | "reading_experience", number>;

export interface PanelBlock { id: string; label: string; preview: string }
export interface PanelProposal { id: string; label: string; opLabel: string; original: string; proposed: string; newFacts: string[] }
export const PANEL_BLOCK_OPS: { id: string; label: string }[] = [
  { id: "rewrite", label: "Viết lại đoạn này" }, { id: "shorten", label: "Rút gọn" }, { id: "clarify", label: "Làm rõ nội dung" },
  { id: "deepen", label: "Phân tích sâu hơn" }, { id: "buyer_angle", label: "Bổ sung góc nhìn người mua" }, { id: "check_facts", label: "Kiểm tra thông tin" },
];

export interface PanelLink { blockId: string; blockLabel: string; anchor: string; url: string; targetTitle: string; reasonVi: string }
export interface EditorialPanelData {
  postId: string;
  linkSuggestions: PanelLink[];
  blocks: PanelBlock[];
  proposals: PanelProposal[];
  reviewed: boolean;
  decisionLabel: string | null;
  decisionTone: "block" | "revise" | "human" | null;
  scores: PanelScores | null;
  issues: PanelIssue[];
  claims: PanelClaim[];
  reviewedAt: string | null;
  stale: boolean;
  needsExpert: boolean;
  expertDone: boolean;
  approvedCurrent: boolean;
  /** Nội dung hiện tại đã kiểm tra và chỉ còn chờ người duyệt. */
  canApprove: boolean;
  /** Chiều sâu theo mục đích tìm kiếm (null khi chưa kiểm tra). */
  depth: { label: string; shallow: boolean; present: number; minimum: number; cappedLabels: string[] } | null;
  guidanceVi: string | null;
  /** Hình ảnh chưa kiểm tra (giai đoạn 4C). */
  visualPending: boolean;
  /** Bài còn là bản nháp đã viết xong, có thể chọn ảnh. */
  canAddImages: boolean;
  /** Viết lại cả bài: còn mấy lần, hoặc vì sao không dùng được. null khi không phải bản nháp AI. */
  rewrite: { allowed: true; left: number } | { allowed: false; reason: string } | null;
}

const SCORE_LABELS: Record<keyof PanelScores, string> = {
  buyer_decision: "Hỗ trợ quyết định của người mua",
  evidence_quality: "Chất lượng bằng chứng",
  industry_knowledge: "Kiến thức ngành",
  practical_value: "Giá trị thực tế",
  reading_experience: "Trải nghiệm đọc",
};

const TONE: Record<NonNullable<EditorialPanelData["decisionTone"]>, string> = {
  block: "border-red-300 bg-red-50 text-red-900",
  revise: "border-amber-300 bg-amber-50 text-amber-900",
  human: "border-emerald-300 bg-emerald-50 text-emerald-900",
};

export function EditorialReviewPanel({ data, canExpert }: { data: EditorialPanelData; canExpert: boolean }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<DraftActionResult | null>(null);

  const run = (fn: () => Promise<DraftActionResult>) => start(async () => setMessage(await fn()));
  // Ảnh nằm trong bài nên phải tải lại trang, để trình soạn thảo không lưu đè bản cũ.
  const runImage = (fn: () => Promise<DraftActionResult>) => start(async () => {
    const r = await fn();
    setMessage(r);
    if (r.ok) window.location.reload();
  });
  const [note, setNote] = useState("");
  const [rewriting, setRewriting] = useState<string | null>(null);
  const rewrite = () => start(async () => {
    try {
      setRewriting("Đang viết lại…");
      const r = await rewriteDraftAction(data.postId, note);
      if (!r.ok) { setMessage(r); return; }
      setRewriting("Đang kiểm tra lại…");
      await reviewDraftAction(data.postId);
      window.location.reload();
    } catch {
      setMessage({ ok: false, message: "Mất kết nối khi đang xử lý. Tải lại trang để xem kết quả." });
    } finally {
      setRewriting(null);
    }
  });
  const [blockId, setBlockId] = useState(data.blocks[0]?.id ?? "");
  const [op, setOp] = useState(PANEL_BLOCK_OPS[0].id);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  return (
    <section id="kiem-tra-bai" aria-labelledby="editorial-review-title" className="mt-8 scroll-mt-24 rounded-lg border border-neutral-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="editorial-review-title" className="text-lg font-semibold">Kiểm tra bài viết</h2>
          <p className="text-sm text-neutral-600">Bài do AI soạn chỉ được xuất bản sau khi có kết quả kiểm tra và người duyệt xác nhận.</p>
        </div>
        <button type="button" disabled={pending} onClick={() => run(() => reviewDraftAction(data.postId))}
          className="rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium hover:bg-neutral-50 disabled:opacity-60">
          {data.reviewed ? "Kiểm tra lại" : "Kiểm tra bài viết"}
        </button>
      </div>

      {message && (
        <p role="status" className={`mt-3 text-sm ${message.ok ? "text-neutral-700" : "text-red-700"}`}>{message.message}</p>
      )}

      {!data.reviewed && <p className="mt-4 text-sm text-neutral-600">Chưa có kết quả kiểm tra. Bấm “Kiểm tra bài viết” để bắt đầu.</p>}

      {data.rewrite && (
        <div className="my-4 rounded-md border border-neutral-200 p-3 text-sm">
          <p className="font-medium">Viết lại theo góp ý</p>
          {data.rewrite.allowed ? (
            <>
              <p className="mt-1 text-xs text-neutral-600">AI sửa cả bài theo các vấn đề đã nêu và góp ý của bạn. Bài hiện tại sẽ được thay. Còn {data.rewrite.left} lần.</p>
              <label htmlFor="rewrite-note" className="mt-3 block text-xs font-medium">Góp ý của bạn (không bắt buộc)</label>
              <textarea id="rewrite-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={3}
                placeholder="Ví dụ: rút ngắn mở bài, thêm bảng so sánh hai loại." className="mt-1 w-full rounded-md border border-neutral-300 px-2 py-1" />
              <button type="button" disabled={pending} onClick={rewrite}
                className="mt-2 rounded-md bg-neutral-900 px-3 py-1 text-white hover:bg-neutral-800 disabled:opacity-60">{rewriting ?? "Viết lại bài"}</button>
              {rewriting && <p role="status" className="mt-1 text-xs text-neutral-600">Mất vài phút. Giữ trang này mở.</p>}
            </>
          ) : <p className="mt-1 text-xs text-neutral-600">{data.rewrite.reason}</p>}
        </div>
      )}

      {data.canAddImages && (
        <div className="my-4 rounded-md border border-neutral-200 p-3 text-sm">
          <p className="font-medium">Hình ảnh</p>
          <p className="mt-1 text-xs text-neutral-600">Lưu bài trước khi bấm. Ưu tiên ảnh sản phẩm thật. Ảnh AI chỉ làm ảnh bìa và luôn có ghi chú trên trang bài viết.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={() => runImage(() => addProductPhotosAction(data.postId))}
              className="rounded-md border border-neutral-300 px-3 py-1 hover:bg-neutral-50 disabled:opacity-60">Chọn ảnh từ sản phẩm</button>
            <button type="button" disabled={pending} onClick={() => runImage(() => createAiCoverAction(data.postId))}
              className="rounded-md border border-neutral-300 px-3 py-1 hover:bg-neutral-50 disabled:opacity-60">Tạo ảnh bìa bằng AI (khoảng 0,05 USD)</button>
          </div>
        </div>
      )}

      {data.blocks.length > 0 && (
        <details className="rounded-md border border-neutral-200 p-3 text-sm">
          <summary className="cursor-pointer font-medium">Chỉnh sửa từng đoạn bằng AI</summary>
          <p className="mt-2 text-xs text-neutral-600">AI chỉ nhận đúng đoạn bạn chọn. Đề xuất không thay nội dung cho đến khi bạn bấm Áp dụng.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <select aria-label="Chọn đoạn" value={blockId} onChange={(e) => setBlockId(e.target.value)} className="rounded-md border border-neutral-300 px-2 py-1">
              {data.blocks.map((b) => <option key={b.id} value={b.id}>{b.label}: {b.preview}</option>)}
            </select>
            <select aria-label="Chọn thao tác" value={op} onChange={(e) => setOp(e.target.value)} className="rounded-md border border-neutral-300 px-2 py-1">
              {PANEL_BLOCK_OPS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            <button type="button" disabled={pending || !blockId} onClick={() => run(() => proposeBlockEditAction(data.postId, blockId, op))}
              className="rounded-md border border-neutral-300 px-3 py-1 hover:bg-neutral-50 disabled:opacity-60">Tạo đề xuất</button>
          </div>
          {data.linkSuggestions.filter((g) => !dismissed.has(`${g.blockId}|${g.url}`)).length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-semibold text-neutral-500">Gợi ý liên kết nội bộ (chỉ trang đã công khai)</p>
              {data.linkSuggestions.filter((g) => !dismissed.has(`${g.blockId}|${g.url}`)).map((g) => (
                <div key={`${g.blockId}|${g.url}`} className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-neutral-200 p-3">
                  <div>
                    <p><span className="font-medium">“{g.anchor}”</span> → {g.targetTitle}</p>
                    <p className="mt-1 text-xs text-neutral-600">{g.blockLabel}. {g.reasonVi}</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" disabled={pending} onClick={() => run(() => insertInternalLinkAction(data.postId, g.blockId, g.anchor, g.url))}
                      className="rounded-md bg-neutral-900 px-3 py-1 text-white hover:bg-neutral-800 disabled:opacity-60">Chèn</button>
                    <button type="button" onClick={() => setDismissed((d) => new Set(d).add(`${g.blockId}|${g.url}`))}
                      className="rounded-md border border-neutral-300 px-3 py-1 hover:bg-neutral-50">Bỏ qua</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {data.proposals.map((p) => (
            <div key={p.id} className="mt-4 rounded-md border border-neutral-200 p-3">
              <p className="text-xs font-semibold text-neutral-500">{p.label} · {p.opLabel}</p>
              <div className="mt-2 grid gap-3 md:grid-cols-2">
                <div><p className="text-xs text-neutral-500">Nội dung hiện tại</p><p className="mt-1">{p.original}</p></div>
                <div><p className="text-xs text-neutral-500">Đề xuất</p><p className="mt-1">{p.proposed}</p></div>
              </div>
              {p.newFacts.length > 0 && (
                <p className="mt-2 text-xs text-amber-800">Khẳng định mới cần kiểm tra lại: {p.newFacts.join("; ")}</p>
              )}
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={pending} onClick={() => run(() => applyBlockEditAction(data.postId, p.id))}
                  className="rounded-md bg-neutral-900 px-3 py-1 text-white hover:bg-neutral-800 disabled:opacity-60">Áp dụng</button>
                <button type="button" disabled={pending} onClick={() => run(() => keepBlockEditAction(data.postId, p.id))}
                  className="rounded-md border border-neutral-300 px-3 py-1 hover:bg-neutral-50 disabled:opacity-60">Giữ nguyên</button>
              </div>
            </div>
          ))}
        </details>
      )}

      {data.reviewed && (
        <div className="mt-4 space-y-5">
          {data.decisionLabel && data.decisionTone && (
            <div className={`rounded-md border px-4 py-3 text-sm ${TONE[data.decisionTone]}`}>
              <p className="font-semibold">{data.decisionLabel}</p>
              {data.reviewedAt && <p className="mt-1 text-xs opacity-80">Kiểm tra lúc {new Date(data.reviewedAt).toLocaleString("vi-VN")}</p>}
              {data.stale && <p className="mt-1 text-xs">Nội dung đã thay đổi sau lần kiểm tra. Hãy kiểm tra lại.</p>}
              {data.guidanceVi && <p className="mt-2 text-xs">{data.guidanceVi}</p>}
            </div>
          )}

          <div className="rounded-md bg-neutral-50 px-4 py-3 text-sm">
            {data.depth && (
              <p>
                <span className="font-medium">Chiều sâu theo mục đích “{data.depth.label}”:</span>{" "}
                {data.depth.shallow
                  ? "Nội dung cần phân tích sâu hơn trước khi chuyển người duyệt."
                  : "Đạt mức chiều sâu cho mục đích này."}
                {data.depth.cappedLabels.length > 0 && (
                  <span className="block text-xs text-neutral-600">Điểm đã được hạ theo chiều sâu: {data.depth.cappedLabels.join(", ")}.</span>
                )}
              </p>
            )}
            {data.visualPending && (
              <p className="mt-1 text-neutral-600">Hình ảnh: người duyệt tự xem. Kiểm tra này chỉ đọc chữ.</p>
            )}
          </div>

          {data.scores && (
            <div>
              <h3 className="text-sm font-semibold">Điểm chất lượng (mỗi tiêu chí 0–2, tổng cần từ 7/10 và không có tiêu chí 0)</h3>
              <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                {(Object.keys(SCORE_LABELS) as (keyof PanelScores)[]).map((k) => (
                  <li key={k} className="flex justify-between gap-3 border-b border-neutral-100 py-1">
                    <span>{SCORE_LABELS[k]}</span><span className="font-medium">{data.scores![k]}/2</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.issues.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold">Vấn đề cần xử lý</h3>
              <ul className="mt-2 space-y-3 text-sm">
                {data.issues.map((i, idx) => (
                  <li key={idx} className="rounded-md border border-neutral-200 p-3">
                    <p className="text-xs font-semibold uppercase text-neutral-500">
                      {i.severity === "BLOCK" ? "Chặn xuất bản" : i.severity === "REVISE" ? "Cần sửa" : "Thông tin"} · {i.location}
                    </p>
                    <p className="mt-1">{i.explanation}</p>
                    <p className="mt-1 text-neutral-700"><span className="font-medium">Gợi ý:</span> {i.correction}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.claims.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold">Khẳng định cần đối chiếu</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {data.claims.map((c) => (
                  <li key={c.index} className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-neutral-200 p-3">
                    <div>
                      <p>{c.statement}</p>
                      <p className="mt-1 text-xs text-neutral-600">Trạng thái: {c.statusLabel}</p>
                    </div>
                    {c.needsHuman && (
                      <button type="button" disabled={pending} onClick={() => run(() => verifyClaimAction(data.postId, c.index))}
                        className="rounded-md border border-neutral-300 px-2 py-1 text-xs hover:bg-neutral-50 disabled:opacity-60">
                        Tôi đã đối chiếu nguồn
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap gap-2 border-t border-neutral-100 pt-4">
            {canExpert && data.needsExpert && !data.expertDone && (
              <button type="button" disabled={pending} onClick={() => run(() => expertApproveAction(data.postId))}
                className="rounded-md border border-neutral-300 px-3 py-2 text-sm hover:bg-neutral-50 disabled:opacity-60">
                Chuyên gia đã xác nhận nội dung pháp lý/an toàn
              </button>
            )}
            {!data.approvedCurrent && data.canApprove && (
              <button type="button" disabled={pending} onClick={() => run(() => approveDraftAction(data.postId))}
                className="rounded-md bg-neutral-900 px-3 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60">
                Ghi nhận duyệt biên tập
              </button>
            )}
            {data.approvedCurrent && <p className="text-sm text-emerald-800">Đã duyệt biên tập cho nội dung hiện tại. Bài vẫn là bản nháp cho đến khi bạn đăng.</p>}
          </div>
        </div>
      )}
    </section>
  );
}
