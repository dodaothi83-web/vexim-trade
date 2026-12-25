"use client";

import { useActionState, useEffect, useState } from "react";

import { LIST_FIELDS, SECTION_USAGE_OPTIONS, type EditorValues } from "@/lib/content-knowledge/admin-view";
import { AI_SECTION_LABEL } from "@/lib/content-knowledge/ai-sections";
import { specLinks } from "@/lib/content-knowledge/spec-links";
import { SECTION_KEYS } from "@/lib/content-knowledge/schema";
import {
  approveKnowledgeAction,
  archiveKnowledgeAction,
  rejectKnowledgeAction,
  restoreKnowledgeAction,
  saveKnowledgeDraftAction,
  submitKnowledgeAction,
  type KnowledgeActionResult,
} from "./actions";
import { RowList, type FieldDef } from "./rows";

const initial: KnowledgeActionResult = { ok: false, message: "" };

const SECTION_LISTS: { title: string; keys: (typeof LIST_FIELDS)[number]["key"][] }[] = [
  { title: "Câu hỏi và tiêu chí mua hàng", keys: ["buyer_questions", "supplier_evaluation", "procurement_priorities", "sourcing_checklists"] },
  { title: "Lưu ý biên tập", keys: ["editorial_guidance", "excluded_terms"] },
];

/** Thông số: nhập cơ bản trước; ý nghĩa chi tiết và câu hỏi NCC nằm trong phần mở rộng. Liên kết trường sản phẩm chọn từ danh mục. */
function specFields(linkable: { key: string; label: string }[]): FieldDef[] {
  return [
    { key: "name", label: "Tên thông số", basic: true, placeholder: "Ví dụ: Định lượng giấy" },
    {
      key: "field_key", label: "Liên kết với thông số của danh mục", kind: "select", basic: true,
      options: [{ value: "", label: "Không liên kết (thông số bổ sung)" }, ...linkable.map((f) => ({ value: f.key, label: f.label }))],
      hint: "Chọn trường đã có trong cấu hình danh mục để dùng chung cách hiểu. Đổi tên trường không làm mất liên kết.",
    },
    { key: "unit", label: "Đơn vị", basic: true, placeholder: "Ví dụ: gsm" },
    { key: "buyer_meaning", label: "Ý nghĩa với người mua", kind: "textarea", basic: true },
    { key: "how_to_check", label: "Cách đánh giá", kind: "textarea" },
    { key: "impact", label: "Tác động tới lựa chọn", kind: "textarea" },
    { key: "risk_if_unmet", label: "Rủi ro nếu không đạt", kind: "textarea" },
    { key: "supplier_questions", label: "Câu hỏi gửi nhà cung cấp", kind: "textarea", hint: "Mỗi dòng một câu hỏi." },
    { key: "scope", label: "Phạm vi áp dụng", kind: "textarea" },
    { key: "name_en", label: "Tên tiếng Anh" },
    { key: "description", label: "Mô tả", kind: "textarea" },
    { key: "source_ids", label: "Mã nguồn tham chiếu", hint: "Nhập mã nguồn, cách nhau bằng dấu phẩy. Chỉ dùng nguồn đã thêm ở mục Nguồn tham khảo." },
    { key: "reviewed_on", label: "Ngày rà soát", kind: "date" },
  ];
}

const SOURCE_KINDS = [
  { value: "public_document", label: "Tài liệu công khai" },
  { value: "association", label: "Tổ chức chuyên ngành" },
  { value: "standard", label: "Tiêu chuẩn" },
  { value: "regulation", label: "Quy định" },
  { value: "supplier_public", label: "Hồ sơ sản phẩm công khai" },
  { value: "expert_confirmed", label: "Kinh nghiệm chuyên môn được xác nhận" },
  { value: "internal_guidance", label: "Hướng dẫn nội bộ" },
  { value: "other", label: "Nguồn khác" },
];

/** Nguồn: tình trạng xác minh chỉ người duyệt chuyên môn đổi được. Người khác chỉ xem. */
function sourceFields(): FieldDef[] {
  return [
    { key: "title", label: "Tên nguồn", basic: true },
    { key: "kind", label: "Loại nguồn", kind: "select", options: SOURCE_KINDS, basic: true },
    { key: "url", label: "Đường dẫn (nếu có)", basic: true, placeholder: "https://...", hint: "Đường dẫn chỉ để tra cứu. Có đường dẫn không có nghĩa là nguồn đã được xác minh." },
    { key: "publisher", label: "Đơn vị phát hành" },
    { key: "scope_note", label: "Phạm vi áp dụng", kind: "textarea" },
    { key: "note", label: "Ghi chú", kind: "textarea" },
    { key: "last_verified_at", label: "Ngày kiểm tra gần nhất", kind: "date" },
    { key: "review_due_at", label: "Hạn rà soát", kind: "date" },
    { key: "verification", label: "Tình trạng xác minh", kind: "select", guarded: true, options: [{ value: "unverified", label: "Chưa xác minh" }, { value: "verified", label: "Đã xác minh" }] },
  ];
}

const USAGE_OPTIONS = [
  { value: "unclassified", label: "Chưa phân loại (không dùng công khai)" },
  { value: "public", label: "Được dùng trong nội dung công khai" },
  { value: "internal", label: "Chỉ dùng nội bộ" },
];

function experienceFields(): FieldDef[] {
  return [
    { key: "title", label: "Tiêu đề", basic: true, placeholder: "Ví dụ: MOQ thay đổi khi đặt bao bì riêng" },
    { key: "usage", label: "Quyền sử dụng", kind: "select", options: USAGE_OPTIONS, basic: true, hint: "Chỉ mục được dùng công khai và đã xác nhận mới đi vào nội dung và AI." },
    { key: "experience", label: "Kinh nghiệm hoặc nhận định", kind: "textarea", basic: true },
    { key: "context", label: "Bối cảnh áp dụng", kind: "textarea" },
    { key: "buyer_problem", label: "Vấn đề người mua thường gặp", kind: "textarea" },
    { key: "cause", label: "Nguyên nhân", kind: "textarea" },
    { key: "buyer_impact", label: "Tác động tới quyết định mua", kind: "textarea" },
    { key: "recommendation", label: "Khuyến nghị", kind: "textarea" },
    { key: "supplier_questions", label: "Câu hỏi nên đặt cho nhà cung cấp", kind: "textarea", hint: "Mỗi dòng một câu hỏi." },
    { key: "evidence_basis", label: "Cơ sở xác nhận", kind: "textarea", hint: "Ghi rõ dựa trên gì: đơn hàng đã xong, mẫu đã kiểm, tài liệu công khai..." },
    { key: "scope", label: "Phạm vi áp dụng", kind: "textarea", hint: "Áp dụng cho loại hàng, quy mô hay thị trường nào. Không khái quát thành kết luận cả ngành." },
    { key: "reviewed_on", label: "Ngày rà soát", kind: "date" },
    { key: "confirmation", label: "Trạng thái xác nhận", kind: "select", guarded: true, options: [{ value: "unconfirmed", label: "Chưa xác nhận" }, { value: "confirmed", label: "Đã xác nhận" }] },
    { key: "is_sample", label: "Đây là dữ liệu mẫu để thử (không dùng công khai)", kind: "checkbox" },
  ];
}

function Message({ result }: { result: KnowledgeActionResult }) {
  if (!result.message) return null;
  return (
    <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-sm font-medium text-emerald-700" : "text-sm font-medium text-rose-700"}>
      {result.message}
    </p>
  );
}

function Section({ title, children, open = false }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="rounded-md border border-ink-100 bg-white">
      <summary className="cursor-pointer select-none px-4 py-3 text-base font-semibold text-ink-900">{title}</summary>
      <div className="space-y-4 border-t border-ink-100 px-4 py-4">{children}</div>
    </details>
  );
}

/**
 * Trình biên tập bản nháp. Form theo nhóm thu gọn; không hiện JSON hay Markdown.
 * Nội dung đang nhập không bị mất khi mở/đóng nhóm (nhóm chỉ ẩn, không unmount).
 * Chỉ đổi mốc revision khi máy chủ xác nhận đã lưu.
 */
export function KnowledgeEditor(props: {
  categoryId: string;
  versionId: string;
  revision: number;
  initialValues: EditorValues;
  changeReasonDefault: string;
  canConfirm: boolean;
  productFields: { key: string; label: string; typeLabel: string; optionCount: number; supplierAdded: boolean }[];
}) {
  const [result, action, pending] = useActionState(saveKnowledgeDraftAction, initial);
  const [versionId, setVersionId] = useState(props.versionId);
  const [revision, setRevision] = useState(props.revision);
  const [dirty, setDirty] = useState(false);
  const v = props.initialValues;

  useEffect(() => {
    if (result.ok && result.versionId) setVersionId(result.versionId);
    if (result.ok && typeof result.revision === "number") setRevision(result.revision);
    if (result.ok) setDirty(false);
  }, [result]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const lineLabel = (key: string) => LIST_FIELDS.find((f) => f.key === key);
  // Trường chính thức hiện có, cộng các khóa đã mất mà thông số đang liên kết: giữ option để lưu không làm mất liên kết.
  const officialKeys = new Set(props.productFields.filter((f) => !f.supplierAdded).map((f) => f.key));
  const missingLinked = [...new Set((v.specs ?? []).map((s) => s.field_key ?? "").filter((k) => k && !officialKeys.has(k)))];
  const specLinkOptions = [
    ...props.productFields.filter((f) => !f.supplierAdded).map((f) => ({ key: f.key, label: f.label })),
    ...missingLinked.map((k) => ({ key: k, label: "Trường đã mất khỏi danh mục (giữ liên kết)" })),
  ];
  return (
    <form action={action} onChange={() => setDirty(true)} className="space-y-4" aria-busy={pending}>
      <input type="hidden" name="categoryId" value={props.categoryId} />
      <input type="hidden" name="versionId" value={versionId} />
      <input type="hidden" name="revision" value={revision} />

      <Section title="Tổng quan và thuật ngữ" open>
        <div>
          <label htmlFor="industry_overview" className="label">Tổng quan ngành hàng</label>
          <p className="mb-1 text-sm text-ink-600">Sản phẩm là gì, dùng để làm gì, ai thường mua.</p>
          <textarea id="industry_overview" name="industry_overview" rows={4} defaultValue={v.industry_overview} className="input" />
        </div>
        <div>
          <label htmlFor="terminology" className="label">Thuật ngữ chuyên ngành</label>
          <p className="mb-1 text-sm text-ink-600">Mỗi dòng một thuật ngữ. Viết theo dạng “Thuật ngữ | Giải thích”.</p>
          <textarea id="terminology" name="terminology" rows={4} defaultValue={v.terminology} className="input" />
        </div>
      </Section>

      <Section title="Thông số sản phẩm">
        <div>
          <p className="text-sm font-semibold text-ink-800">Thông số có sẵn trong danh mục</p>
          <p className="mb-2 text-sm text-ink-600">Lấy từ cấu hình sản phẩm của danh mục. Chỉnh ở phần cấu hình danh mục, không chỉnh ở đây.</p>
          {props.productFields.length === 0 ? (
            <p className="text-sm text-ink-500">Danh mục chưa có thông số sản phẩm.</p>
          ) : (
            <ul className="divide-y divide-ink-100 rounded-md border border-ink-100 text-sm">
              {props.productFields.map((f) => (
                <li key={f.key} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                  <span className="font-medium text-ink-900">{f.label}</span>
                  <span className="text-ink-600">{f.typeLabel}{f.optionCount ? ` · ${f.optionCount} lựa chọn` : ""}{f.supplierAdded ? " · do nhà cung cấp thêm" : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <p className="text-sm font-semibold text-ink-800">Thông số bổ sung cho kiến thức</p>
          <p className="mb-2 text-sm text-ink-600">Dùng khi thông số có sẵn chưa đủ để người mua hiểu. Không thay đổi thông số của sản phẩm.</p>
          {(() => {
            const broken = specLinks((v.specs ?? []).map((x) => ({ id: x.id ?? "", field_key: x.field_key || null })) as never, props.productFields.map((f) => ({ key: f.key, label: f.label, type: f.typeLabel, supplier_added: f.supplierAdded })))
              .filter((l) => l.state === "missing_field");
            return broken.length > 0 ? (
              <p role="status" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {broken.length} thông số đang liên kết tới trường không còn hợp lệ trong danh mục. Kiến thức vẫn được giữ; chọn lại trường hoặc để “Trường đã mất” nếu chưa cần đổi.
              </p>
            ) : null;
          })()}
          <RowList prefix="spec" title="Thông số" addLabel="Thêm thông số bổ sung" emptyText="Chưa có thông số bổ sung." fields={specFields(specLinkOptions)} initial={v.specs ?? []} canConfirm={props.canConfirm} />
        </div>
      </Section>

      {SECTION_LISTS.map((sec) => (
        <Section key={sec.title} title={sec.title}>
          {sec.keys.map((k) => {
            const f = lineLabel(k)!;
            return (
              <div key={k}>
                <label htmlFor={k} className="label">{f.label}</label>
                <p className="mb-1 text-sm text-ink-600">{f.hint}</p>
                <textarea id={k} name={k} rows={3} defaultValue={v.lists[k]} className="input" />
              </div>
            );
          })}
        </Section>
      ))}

      <Section title="Rủi ro và kinh nghiệm thương mại">
        <div>
          <label htmlFor="commercial_risks" className="label">{lineLabel("commercial_risks")!.label}</label>
          <p className="mb-1 text-sm text-ink-600">{lineLabel("commercial_risks")!.hint}</p>
          <textarea id="commercial_risks" name="commercial_risks" rows={3} defaultValue={v.lists.commercial_risks} className="input" />
        </div>
        <div>
          <p className="text-sm font-semibold text-ink-800">Kinh nghiệm thương mại</p>
          <p className="mb-2 text-sm text-ink-600">
            Kinh nghiệm từ đơn hàng hoặc quan sát thực tế. Ví dụ dưới đây chỉ để hướng dẫn nhập, không phải dữ liệu thật:
            “MOQ tăng khi đặt bao bì in riêng so với bao bì trung tính.” Ghi rõ phạm vi, không khái quát thành kết luận cho cả ngành.
          </p>
          <RowList prefix="exp" title="Kinh nghiệm" addLabel="Thêm kinh nghiệm" emptyText="Chưa có kinh nghiệm nào." fields={experienceFields()} initial={v.experiences ?? []} canConfirm={props.canConfirm} />
        </div>
      </Section>

      <Section title="Nguồn tham khảo">
        <p className="text-sm text-ink-600">Thêm nguồn cho các con số, tiêu chuẩn hoặc khẳng định. Nguồn mới luôn ở trạng thái chưa xác minh cho đến khi người duyệt chuyên môn xác minh.</p>
        <RowList prefix="src" title="Nguồn" addLabel="Thêm nguồn" emptyText="Chưa có nguồn nào." fields={sourceFields()} initial={v.sources ?? []} canConfirm={props.canConfirm} />
      </Section>

      <Section title="Dùng cho trợ lý AI">
        <p className="text-sm text-ink-600">
          Chỉ nhóm được chọn “Công khai” mới có thể gửi cho AI khi tạo nội dung hoặc gợi ý. Nhóm chưa chọn sẽ không được gửi.
          Thay đổi này chỉ có hiệu lực sau khi bản nháp được duyệt.
        </p>
        <input type="hidden" name="usage__present" value="1" />
        <div className="grid gap-3 sm:grid-cols-2">
          {SECTION_KEYS.map((key) => (
            <div key={key}>
              <label htmlFor={`usage__${key}`} className="label text-sm">{AI_SECTION_LABEL[key]}</label>
              <select id={`usage__${key}`} name={`usage__${key}`} defaultValue={v.usage?.[key] ?? ""} className="input">
                {SECTION_USAGE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
          ))}
        </div>
      </Section>

      <div>
        <label htmlFor="change_reason" className="label">Lý do thay đổi</label>
        <p className="mb-1 text-sm text-ink-600">Người duyệt sẽ đọc phần này.</p>
        <input id="change_reason" name="change_reason" required maxLength={300} defaultValue={props.changeReasonDefault} className="input" />
      </div>

      <Message result={result} />

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn-primary" disabled={pending}>{pending ? "Đang lưu…" : "Lưu bản nháp"}</button>
        {dirty && !pending && <span className="text-sm text-amber-700">Có thay đổi chưa lưu.</span>}
      </div>

      <SubmitForReview categoryId={props.categoryId} versionId={versionId} revision={revision} disabled={dirty || pending} />
    </form>
  );
}

function SubmitForReview({ categoryId, versionId, revision, disabled }: { categoryId: string; versionId: string; revision: number; disabled: boolean }) {
  const [result, action, pending] = useActionState(submitKnowledgeAction, initial);
  return (
    <div className="rounded-md border border-ink-100 p-4">
      <p className="text-sm text-ink-700">Gửi duyệt khi nội dung đã đầy đủ. Sau khi gửi, bạn không sửa được bản này.</p>
      <form action={action} className="mt-3 flex flex-wrap items-center gap-3">
        <input type="hidden" name="categoryId" value={categoryId} />
        <input type="hidden" name="versionId" value={versionId} />
        <input type="hidden" name="revision" value={revision} />
        <button type="submit" className="btn-secondary" disabled={disabled || pending || !versionId}>{pending ? "Đang gửi…" : "Gửi duyệt"}</button>
        <Message result={result} />
      </form>
    </div>
  );
}

export function ReviewPanel({ categoryId, versionId, revision, submittedBy }: { categoryId: string; versionId: string; revision: number; submittedBy: string | null }) {
  const [approve, approveAction, approving] = useActionState(approveKnowledgeAction, initial);
  const [reject, rejectAction, rejecting] = useActionState(rejectKnowledgeAction, initial);
  const [showReject, setShowReject] = useState(false);
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-700">Gửi bởi {submittedBy ?? "không rõ"}. Duyệt sẽ thay bản đang dùng bằng bản này.</p>
      <form action={approveAction} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="categoryId" value={categoryId} />
        <input type="hidden" name="versionId" value={versionId} />
        <input type="hidden" name="revision" value={revision} />
        <div>
          <label htmlFor="scope" className="label">Phạm vi duyệt</label>
          <select id="scope" name="scope" className="input" defaultValue="general">
            <option value="general">Kiến thức thương mại chung</option>
            <option value="specialist">Đã có xác nhận chuyên môn</option>
          </select>
        </div>
        <button type="submit" className="btn-primary" disabled={approving || rejecting}>{approving ? "Đang duyệt…" : "Duyệt kiến thức"}</button>
        <Message result={approve} />
      </form>
      {!showReject ? (
        <button type="button" className="btn-secondary" onClick={() => setShowReject(true)}>Từ chối…</button>
      ) : (
        <form action={rejectAction} className="space-y-3">
          <input type="hidden" name="categoryId" value={categoryId} />
          <input type="hidden" name="versionId" value={versionId} />
          <input type="hidden" name="revision" value={revision} />
          <div>
            <label htmlFor="reason" className="label">Lý do từ chối</label>
            <textarea id="reason" name="reason" rows={3} required maxLength={500} className="input" placeholder="Nêu điều cần sửa, ví dụ: thiếu nguồn cho con số." />
          </div>
          <div className="flex gap-3">
            <button type="submit" className="btn-danger" disabled={rejecting || approving}>{rejecting ? "Đang gửi…" : "Từ chối bản này"}</button>
            <button type="button" className="btn-secondary" onClick={() => setShowReject(false)}>Hủy</button>
          </div>
          <Message result={reject} />
        </form>
      )}
    </div>
  );
}

export function ArchivePanel({ categoryId, versionId, revision, label }: { categoryId: string; versionId: string; revision: number; label: string }) {
  const [result, action, pending] = useActionState(archiveKnowledgeAction, initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="categoryId" value={categoryId} />
      <input type="hidden" name="versionId" value={versionId} />
      <input type="hidden" name="revision" value={revision} />
      <button type="submit" className="btn-secondary" disabled={pending}>{pending ? "Đang xử lý…" : label}</button>
      <p className="text-xs text-ink-500">Lịch sử vẫn được giữ. Kiến thức đã lưu trữ không còn được dùng khi viết đề cương. Ngành con sẽ dùng lại kiến thức của ngành cha (nếu có).</p>
      <Message result={result} />
    </form>
  );
}

/** Khôi phục phiên bản cũ thành BẢN NHÁP mới. Không ghi đè bản đang dùng. */
export function RestorePanel({ categoryId, sourceVersionId, sourceLabel }: { categoryId: string; sourceVersionId: string; sourceLabel: string }) {
  const [result, action, pending] = useActionState(restoreKnowledgeAction, initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="categoryId" value={categoryId} />
      <input type="hidden" name="sourceVersionId" value={sourceVersionId} />
      <input type="hidden" name="revision" value="0" />
      <label htmlFor={`restore-${sourceVersionId}`} className="label">Lý do khôi phục</label>
      <input id={`restore-${sourceVersionId}`} name="change_reason" required maxLength={300} className="input" placeholder="Ví dụ: quay lại nội dung trước khi chỉnh thông số" />
      <button type="submit" className="btn-secondary" disabled={pending}>{pending ? "Đang tạo…" : `Tạo bản nháp từ ${sourceLabel}`}</button>
      <p className="text-xs text-ink-500">Bản nháp mới cần được duyệt lại. Bản đang dùng không đổi cho đến khi bản mới được duyệt.</p>
      <Message result={result} />
    </form>
  );
}
