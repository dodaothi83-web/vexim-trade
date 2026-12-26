import { CountryInput } from "@/components/country-input";

import type { Category, Rfq, RfqBoardPost } from "@/lib/types";
import { boardDaysLeft, boardPostOpen, draftBoardPost, maskedBuyerContact, rfqBoardEligible } from "@/lib/rfq/board";
import { buyerCompanyCheck, buyerVolumeNote } from "@/lib/rfq/board-display";
import { FREQUENCY_VI } from "@/lib/rfq/buyer-labels";
import { BOARD_REJECT_REASONS, boardRejectReason } from "@/lib/rfq/board-reject";
import { quantityConflict } from "@/lib/rfq/staff-intake";
import { boardInQueue } from "@/lib/rfq/board-queue";
import { boardBuyerSettingsAction, saveBoardPostAction } from "./board-actions";
import { saveBoardExtraAction } from "./board-extra-action";
import { BoardSubmitButton } from "./board-submit";

const NOTICES: Record<string, { tone: "ok" | "warn"; text: string }> = {
  saved: { tone: "ok", text: "Đã lưu bản nháp." },
  published: { tone: "ok", text: "Đã đăng lên bảng." },
  rejected: { tone: "ok", text: "Đã chọn không đăng." },
  locked: { tone: "warn", text: "Bài đã đăng hoặc đã chọn không đăng, nên không sửa được nữa." },
  leak: { tone: "warn", text: "Nội dung còn email, website, số điện thoại hoặc tên người mua. Sửa rồi đăng lại." },
  missing_category: { tone: "warn", text: "Chọn ngành hàng trước khi đăng để nhà cung cấp đúng ngành nhận email." },
  missing_reason: { tone: "warn", text: "Chọn lý do không đăng để người mua biết vì sao." },
  missing_title: { tone: "warn", text: "Cần tên hiển thị và tiêu đề trước khi lưu." },
  bad_country: { tone: "warn", text: "Thị trường phải là một nước trong danh sách (tên tiếng Anh)." },
  not_eligible: { tone: "warn", text: "Yêu cầu này không đăng được: RFQ đã đóng hoặc đang cách ly spam." },
  extra_saved: { tone: "ok", text: "Đã lưu. Thẻ RFQ đã cập nhật." },
  extra_leak: { tone: "warn", text: "Cảng đích hoặc tần suất còn thông tin liên hệ của người mua. Sửa rồi lưu lại." },
  extra_closed: { tone: "warn", text: "Bài không còn mở nên không sửa được." },
  buyer_saved: { tone: "ok", text: "Đã lưu." },
};

const STATUS_LABEL: Record<string, string> = { draft: "Bản nháp", published: "Đang đăng", rejected: "Không đăng", closed: "Đã đóng" };

/**
 * Mục "Bảng yêu cầu mua hàng" trong RFQ chung: soạn bài, duyệt đăng hoặc không đăng. Sau khi quyết định,
 * mục này chỉ để xem, trừ cảng đích và tần suất của bài đang mở (`canEditExtra`).
 */
export function RfqBoardPanel({ rfq, post, categories, canManage, canEditExtra = false, notice }: {
  rfq: Rfq; post: RfqBoardPost | null; categories: Category[]; canManage: boolean; canEditExtra?: boolean; notice?: string;
}) {
  const category = categories.find((c) => c.id === rfq.category_id);
  const values = post ?? { ...draftBoardPost(rfq, category?.slug ?? null), status: undefined };
  const eligible = rfqBoardEligible(rfq);
  const live = post ? boardPostOpen(post, rfq.status) : false;
  const message = notice ? NOTICES[notice] : null;
  const check = buyerCompanyCheck(rfq);
  const volume = buyerVolumeNote(rfq);
  const masked = maskedBuyerContact(((rfq.specs ?? {}) as Record<string, unknown>).buyer_contact as Record<string, unknown> | undefined);
  const draft = draftBoardPost(rfq, null);
  const conflict = quantityConflict(rfq.product_text, Number(rfq.quantity), rfq.unit);
  const input = "input mt-1 w-full text-[13px]";
  const label = "block text-[12px] font-semibold text-ink-600";
  // Gợi ý đúng nhãn chuẩn để trang tiếng Anh đổi được sang tiếng Anh.
  const frequencyOptions = <datalist id="board-frequency">{Object.entries(FREQUENCY_VI).filter(([key]) => key !== "One-time").map(([key, vi]) => <option key={key} value={vi} />)}</datalist>;

  return <section id="board" className="card scroll-mt-20 p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-500">Bảng yêu cầu mua hàng</h2>
      <span className="rounded-full border border-ink-200 px-2.5 py-0.5 text-[12px] font-semibold text-ink-700">
        {post ? STATUS_LABEL[post.status] : "Chưa soạn"}
        {live && post?.expires_at ? ` · còn ${boardDaysLeft(post.expires_at)} ngày` : ""}
      </span>
    </div>
    <p className="mt-1 text-[12.5px] leading-relaxed text-ink-600">
      {canManage
        ? "Nội dung dưới đây là bài nhà cung cấp sẽ thấy. Hệ thống đã gạch email, website, số điện thoại và tên người mua tìm thấy; đọc lại trước khi đăng. Đăng rồi thì chỉ sửa được cảng đích và tần suất."
        : post?.status === "published" ? "Bài đã đăng. Bài tự đóng khi hết hạn hoặc khi người mua chọn báo giá." : "Nội dung bài trên bảng (chỉ xem)."}
    </p>
    {canManage && boardInQueue(rfq) && <p className="mt-3 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-[12.5px] text-sky-900">Yêu cầu đang trong hàng chờ, thời gian xét duyệt chưa được tính. Lưu nháp hoặc duyệt đăng khi bắt đầu xét duyệt.</p>}

    <div className="mt-4 rounded-lg border border-ink-200 bg-ink-50/60 p-3 text-[12.5px] text-ink-700">
      <h3 className="text-[13px] font-semibold text-ink-900">Người mua trên bảng</h3>
      <p className="mt-1">
        Trên bảng, liên hệ người mua hiện dạng che ***: <strong data-testid="crm-buyer-masked" className="font-semibold text-ink-900">{masked
          ? [masked.company, masked.contact, masked.email, masked.phone].filter(Boolean).join(" · ") : "chưa có liên hệ"}</strong>
      </p>
      {volume && <p className="mt-1">Khối lượng người mua nhập: {volume}</p>}
      <p className="mt-1 text-ink-600">Chỉ còn chế độ ẩn danh. Dấu đã kiểm tra hiện cho nhà cung cấp là “Người mua đã được kiểm tra”.</p>
      {canManage ? (
        <form action={boardBuyerSettingsAction} className="mt-2 flex flex-wrap items-center gap-3">
          <input type="hidden" name="rfq_id" value={rfq.id} />
          <label className="flex items-center gap-2">
            <input type="checkbox" name="company_checked" defaultChecked={!!check} className="h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500" />
            Đã kiểm tra công ty
          </label>
          <BoardSubmitButton intent="buyer_save" name="buyer_action" className="btn btn-ghost min-h-9 text-[12.5px]" pendingLabel="Đang lưu…">Lưu</BoardSubmitButton>
          {message && message.tone === "ok" && notice === "buyer_saved" && <span role="status" className="font-semibold text-emerald-700">{message.text}</span>}
          {check && <span className="text-ink-500">Kiểm tra lúc {new Date(check.at).toLocaleString("vi-VN")}{check.by ? ` · ${check.by}` : ""}</span>}
        </form>
      ) : check ? <p className="mt-1 text-emerald-700">Đã kiểm tra công ty</p> : null}
    </div>

    {canManage ? (
      <form action={saveBoardPostAction} className="mt-4 space-y-3">
        <input type="hidden" name="rfq_id" value={rfq.id} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>Tên hiển thị<input name="buyer_label" className={input} defaultValue={values.buyer_label ?? ""} maxLength={120} required /></label>
          <label className={label}>Ngành hàng
            <select name="category_slug" className={input} defaultValue={values.category_slug ?? ""}>
              <option value="">Chưa chọn</option>
              {categories.map((c) => <option key={c.id} value={c.slug}>{c.name_i18n?.vi ?? c.name_i18n?.en ?? c.slug}</option>)}
            </select>
          </label>
        </div>
        <label className={label}>Tiêu đề<input name="title" className={input} defaultValue={values.title ?? ""} maxLength={200} required /></label>
        <label className={label}>Mô tả công khai<textarea name="description" rows={4} className={input} defaultValue={values.description ?? ""} maxLength={2000} /></label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={label}>Số lượng (theo khoảng)<input name="quantity_label" className={input} defaultValue={values.quantity_label ?? ""} maxLength={80} />
            {rfq.quantity ? <span className="mt-0.5 block font-normal text-ink-400">Thật: {rfq.quantity} {rfq.unit ?? ""}</span> : null}
            {conflict && <span className="mt-0.5 block font-semibold text-amber-800">Người mua viết &quot;{conflict}&quot;. Sửa khoảng số lượng trước khi đăng.</span>}</label>
          <label className={label}>Thị trường<CountryInput name="destination_country" className={input} defaultValue={values.destination_country ?? ""}
            placeholder="Gõ tên nước bằng tiếng Anh" invalidMessage="Chọn một nước trong danh sách." /></label>
          <label className={label}>Incoterm<input name="incoterm" className={input} defaultValue={values.incoterm ?? ""} maxLength={20} /></label>
          <label className={label}>Tháng giao hàng<input name="shipment_month" type="month" className={input} defaultValue={values.shipment_month ?? ""} /></label>
          <label className={label}>Giá mục tiêu<input name="target_price_label" className={input} defaultValue={values.target_price_label ?? ""} maxLength={80} />
            <span className="mt-0.5 block font-normal text-ink-400">Chỉ điền khi người mua chia sẻ giá.</span></label>
          <label className={label}>Tần suất<input name="frequency" className={input} defaultValue={values.frequency ?? ""} maxLength={40} list="board-frequency" /></label>
          <label className={label}>Cảng đích<input name="destination_port" className={input} defaultValue={values.destination_port ?? ""} maxLength={120} />
            {post && !post.destination_port && draft.destination_port ? <span className="mt-0.5 block font-normal text-ink-400">RFQ ghi: {draft.destination_port}</span> : null}</label>
        </div>
        {frequencyOptions}
        <label className={label}>Chứng nhận<input name="certifications" className={input} defaultValue={values.certifications ?? ""} maxLength={300} /></label>
        <label className={label}>Ghi chú thêm cho nhà cung cấp (không bắt buộc)
          <textarea name="clarification" rows={2} className={input} defaultValue={values.clarification ?? ""} maxLength={1000} placeholder="Thông tin người mua đã nêu nhưng chưa có trong các ô trên." />
        </label>
        <p className="rounded-md bg-ink-50 px-3 py-2 text-[12px] text-ink-600">Không đăng: tên công ty, người liên hệ, email, điện thoại, website, tệp đính kèm.</p>
        {message && notice !== "buyer_saved" && <p role="status" className={`rounded-md border px-3 py-2 text-[12.5px] ${message.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>{message.text}</p>}
        <div className="flex flex-wrap items-end justify-end gap-2">
          <label className={`${label} w-full`}>Lý do không đăng (người mua sẽ đọc được)
            <select name="reject_reason" className={input} defaultValue="">
              <option value="">Chưa chọn</option>
              {Object.entries(BOARD_REJECT_REASONS).map(([key, text]) => <option key={key} value={key}>{text.vi}</option>)}
            </select>
          </label>
          <BoardSubmitButton intent="reject" className="btn btn-ghost" pendingLabel="Đang xử lý…">Không đăng</BoardSubmitButton>
          <BoardSubmitButton intent="save" className="btn btn-ghost" pendingLabel="Đang lưu…">Lưu nháp</BoardSubmitButton>
          {eligible && <BoardSubmitButton intent="publish" className="btn btn-primary" pendingLabel="Đang đăng…">Duyệt và đăng</BoardSubmitButton>}
        </div>
      </form>
    ) : (
      <>
      {post?.status === "rejected" && boardRejectReason(rfq) && <p className="mt-4 text-[13px] text-ink-800">Lý do không đăng: {boardRejectReason(rfq)!.vi}</p>}
      <dl className="mt-4 grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2">
        {([["Tên hiển thị", values.buyer_label], ["Tiêu đề", values.title], ["Ngành hàng", categories.find((c) => c.slug === values.category_slug)?.name_i18n?.vi ?? values.category_slug],
          ["Số lượng", values.quantity_label], ["Quốc gia nhập khẩu", values.destination_country], ["Incoterm", values.incoterm], ["Tháng giao hàng", values.shipment_month],
          ["Giá mục tiêu", values.target_price_label], ["Cảng đích", values.destination_port], ["Tần suất", values.frequency], ["Chứng nhận", values.certifications]] as const)
          .filter(([, v]) => !!v).map(([k, v]) => <div key={k}><dt className="text-[11px] uppercase tracking-wider text-ink-400">{k}</dt><dd className="text-ink-800">{v}</dd></div>)}
        {values.description && <div className="sm:col-span-2"><dt className="text-[11px] uppercase tracking-wider text-ink-400">Mô tả</dt><dd className="whitespace-pre-line text-ink-800">{values.description}</dd></div>}
        {values.clarification && <div className="sm:col-span-2"><dt className="text-[11px] uppercase tracking-wider text-ink-400">Ghi chú thêm</dt><dd className="whitespace-pre-line text-ink-800">{values.clarification}</dd></div>}
      </dl>
      {canEditExtra && live && post && <form action={saveBoardExtraAction} className="mt-4 rounded-lg border border-ink-200 p-3">
        <input type="hidden" name="rfq_id" value={rfq.id} />
        <h3 className="text-[13px] font-semibold text-ink-900">Bổ sung từ người mua</h3>
        <p className="mt-0.5 text-[12.5px] text-ink-600">Ô để trống sẽ không hiện trên thẻ RFQ.</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <label className={label}>Cảng đích<input name="destination_port" className={input} defaultValue={post.destination_port ?? ""} maxLength={120} />
            {!post.destination_port && draft.destination_port ? <span className="mt-0.5 block font-normal text-ink-400">RFQ ghi: {draft.destination_port}</span> : null}</label>
          <label className={label}>Tần suất<input name="frequency" className={input} defaultValue={post.frequency ?? ""} maxLength={40} list="board-frequency" />
            {!post.frequency && draft.frequency ? <span className="mt-0.5 block font-normal text-ink-400">RFQ ghi: {draft.frequency}</span> : null}</label>
        </div>
        {frequencyOptions}
        <div className="mt-3 flex justify-end"><BoardSubmitButton intent="extra" className="btn btn-primary" pendingLabel="Đang lưu…">Lưu</BoardSubmitButton></div>
      </form>}
      {message && notice?.startsWith("extra_") && <p role="status" className={`mt-3 rounded-md border px-3 py-2 text-[12.5px] ${message.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>{message.text}</p>}
      </>
    )}

  </section>;
}
