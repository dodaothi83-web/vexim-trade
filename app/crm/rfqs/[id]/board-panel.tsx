import Link from "next/link";

import { CountryInput } from "@/components/country-input";

import type { DataStore } from "@/lib/db/types";
import type { Category, Rfq } from "@/lib/types";
import { boardDaysLeft, boardPostOpen, draftBoardPost, rfqBoardEligible, rfqBoardOptIn } from "@/lib/rfq/board";
import { boardDisplayChoice, buyerCompanyCheck, buyerVolumeNote } from "@/lib/rfq/board-display";
import { boardBuyerSettingsAction, boardInterestToMatchAction, boardQuestionHandledAction, saveBoardPostAction } from "./board-actions";

const NOTICES: Record<string, { tone: "ok" | "warn"; text: string }> = {
  saved: { tone: "ok", text: "Đã lưu bản nháp. Bài chưa hiện cho nhà cung cấp." },
  published: { tone: "ok", text: "Đã đăng. Nhà cung cấp thấy bài trong mục Yêu cầu mua hàng." },
  updated: { tone: "ok", text: "Đã cập nhật bài đang đăng." },
  closed: { tone: "ok", text: "Đã đóng bài. Nhà cung cấp không gửi quan tâm được nữa." },
  rejected: { tone: "ok", text: "Đã chọn không đăng yêu cầu này." },
  matched: { tone: "ok", text: "Đã thêm nhà cung cấp vào danh sách ghép. Gửi lời mời ở mục Nhà cung cấp." },
  leak: { tone: "warn", text: "Nội dung còn email, website, số điện thoại hoặc tên người mua. Sửa rồi đăng lại." },
  missing_category: { tone: "warn", text: "Chọn ngành hàng trước khi đăng để nhà cung cấp đúng ngành nhận email." },
  missing_title: { tone: "warn", text: "Cần tên hiển thị và tiêu đề trước khi lưu." },
  bad_country: { tone: "warn", text: "Thị trường phải là một nước trong danh sách (tên tiếng Anh)." },
  not_eligible: { tone: "warn", text: "Yêu cầu này không được đăng: người mua chưa đồng ý, RFQ đã đóng hoặc nghi spam." },
  cannot_invite: { tone: "warn", text: "Nhà cung cấp này chưa đủ điều kiện nhận lời mời RFQ." },
  buyer_saved: { tone: "ok", text: "Đã lưu phần người mua trên bảng." },
  missing: { tone: "warn", text: "Không tìm thấy bài đăng hoặc phản hồi. Tải lại trang." },
};

const STATUS_LABEL: Record<string, string> = { draft: "Bản nháp", published: "Đang đăng", rejected: "Không đăng", closed: "Đã đóng" };

/** Mục "Bảng yêu cầu mua hàng" trong RFQ chung: soạn bản ẩn danh, duyệt đăng, xem lượt quan tâm. */
export async function RfqBoardPanel({ rfq, store, categories, canManage, notice }: {
  rfq: Rfq; store: DataStore; categories: Category[]; canManage: boolean; notice?: string;
}) {
  const optIn = rfqBoardOptIn(rfq);
  const post = await store.getRfqBoardPostByRfq(rfq.id).catch(() => null);
  if (!optIn && !post) {
    return <section id="board" className="card scroll-mt-20 p-4 sm:p-5">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-500">Bảng yêu cầu mua hàng</h2>
      <p className="mt-2 text-[13px] text-ink-600">Người mua không chọn đăng lên bảng. Yêu cầu này không lên bảng.</p>
    </section>;
  }
  const category = categories.find((c) => c.id === rfq.category_id);
  const values = post ?? { ...draftBoardPost(rfq, category?.slug ?? null), status: undefined };
  const responses = post ? await store.listRfqBoardResponses({ postId: post.id }).catch(() => []) : [];
  const interests = responses.filter((r) => r.kind === "interest");
  const questions = responses.filter((r) => r.kind === "question");
  const supplierIds = [...new Set(responses.map((r) => r.supplier_id))];
  const suppliers = new Map((await Promise.all(supplierIds.map((id) => store.getSupplier(id).catch(() => null))))
    .filter(Boolean).map((s) => [s!.id, s!]));
  const eligible = rfqBoardEligible(rfq);
  const live = post ? boardPostOpen(post, rfq.status) : false;
  const message = notice ? NOTICES[notice] : null;
  const display = boardDisplayChoice(rfq);
  const check = buyerCompanyCheck(rfq);
  const volume = buyerVolumeNote(rfq);
  const contact = ((rfq.specs ?? {}) as Record<string, unknown>).buyer_contact as Record<string, unknown> | undefined;
  const staffEntry = !!(rfq.specs as Record<string, unknown> | null)?.staff_intake;
  const input = "input mt-1 w-full text-[13px]";
  const label = "block text-[12px] font-semibold text-ink-600";

  return <section id="board" className="card scroll-mt-20 p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-500">Bảng yêu cầu mua hàng</h2>
      <span className="rounded-full border border-ink-200 px-2.5 py-0.5 text-[12px] font-semibold text-ink-700">
        {post ? STATUS_LABEL[post.status] : "Chưa soạn"}
        {live && post?.expires_at ? ` · còn ${boardDaysLeft(post.expires_at)} ngày` : ""}
      </span>
    </div>
    <p className="mt-1 text-[12.5px] leading-relaxed text-ink-600">
      Người mua đồng ý đăng lên bảng. Bản dưới đây là nội dung nhà cung cấp sẽ thấy. Hệ thống đã gạch email, website,
      số điện thoại và tên người mua tìm thấy; hãy đọc lại trước khi đăng.
    </p>
    {message && <p role="status" className={`mt-3 rounded-md border px-3 py-2 text-[12.5px] ${message.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>{message.text}</p>}

    <div className="mt-4 rounded-lg border border-ink-200 bg-ink-50/60 p-3 text-[12.5px] text-ink-700">
      <h3 className="text-[13px] font-semibold text-ink-900">Người mua trên bảng</h3>
      <p className="mt-1">
        Người mua chọn: <strong className="font-semibold text-ink-900">{display === "named" ? "Công khai" : "Ẩn danh"}</strong>
        {display === "named" && <> · {String(contact?.company ?? "") || "chưa có tên công ty"}{contact?.website ? ` · ${String(contact.website)}` : ""}</>}
      </p>
      {volume && <p className="mt-1">Khối lượng người mua nhập: {volume}</p>}
      <p className="mt-1 text-ink-600">
        {display === "named"
          ? "Tên công ty chỉ hiện cho nhà cung cấp đã đăng nhập, sau khi đánh dấu đã kiểm tra. Trang /buying-requests, trang chủ và email vẫn ẩn danh."
          : "Bài hiện ẩn danh. Dấu đã kiểm tra hiện cho nhà cung cấp là “Vexim đã kiểm tra người mua”."}
      </p>
      {canManage ? (
        <form action={boardBuyerSettingsAction} className="mt-2 flex flex-wrap items-center gap-3">
          <input type="hidden" name="rfq_id" value={rfq.id} />
          {staffEntry && (
            <label className="flex items-center gap-2">Cách hiện
              <select name="board_display" defaultValue={display} className="input min-h-9 py-1 text-[12.5px]">
                <option value="anonymous">Ẩn danh</option>
                <option value="named">Công khai (người mua đã đồng ý)</option>
              </select>
            </label>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" name="company_checked" defaultChecked={!!check} className="h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500" />
            Đã kiểm tra công ty
          </label>
          <button type="submit" className="btn btn-ghost min-h-9 text-[12.5px]">Lưu</button>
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
            {rfq.quantity ? <span className="mt-0.5 block font-normal text-ink-400">Thật: {rfq.quantity} {rfq.unit ?? ""}</span> : null}</label>
          <label className={label}>Thị trường<CountryInput name="destination_country" className={input} defaultValue={values.destination_country ?? ""}
            placeholder="Gõ tên nước bằng tiếng Anh" invalidMessage="Chọn một nước trong danh sách." /></label>
          <label className={label}>Incoterm<input name="incoterm" className={input} defaultValue={values.incoterm ?? ""} maxLength={20} /></label>
          <label className={label}>Tháng cần hàng<input name="shipment_month" type="month" className={input} defaultValue={values.shipment_month ?? ""} /></label>
          <label className={label}>Giá mục tiêu<input name="target_price_label" className={input} defaultValue={values.target_price_label ?? ""} maxLength={80} />
            <span className="mt-0.5 block font-normal text-ink-400">Chỉ điền khi người mua chia sẻ giá.</span></label>
          <label className={label}>Tần suất<input name="frequency" className={input} defaultValue={values.frequency ?? ""} maxLength={40} /></label>
        </div>
        <label className={label}>Chứng nhận<input name="certifications" className={input} defaultValue={values.certifications ?? ""} maxLength={300} /></label>
        <label className={label}>Vexim đã làm rõ (không bắt buộc)
          <textarea name="clarification" rows={2} className={input} defaultValue={values.clarification ?? ""} maxLength={1000} placeholder="Trả lời câu hỏi của nhà cung cấp để mọi người cùng thấy." />
        </label>
        <p className="rounded-md bg-ink-50 px-3 py-2 text-[12px] text-ink-600">Không đăng: tên công ty, người liên hệ, email, điện thoại, website, tệp đính kèm, cảng cụ thể.</p>
        <div className="flex flex-wrap justify-end gap-2">
          {post && post.status !== "rejected" && post.status !== "closed" && (
            <button type="submit" name="intent" value={post.status === "published" ? "close" : "reject"} className="btn btn-ghost">
              {post.status === "published" ? "Đóng bài" : "Không đăng"}
            </button>
          )}
          {!post && <button type="submit" name="intent" value="reject" className="btn btn-ghost">Không đăng</button>}
          <button type="submit" name="intent" value="save" className="btn btn-ghost">Lưu nháp</button>
          {eligible && <button type="submit" name="intent" value="publish" className="btn btn-primary">{post?.status === "published" ? "Cập nhật bài" : "Duyệt và đăng"}</button>}
        </div>
      </form>
    ) : (
      <p className="mt-3 text-[13px] text-ink-600">Bạn đang ở chế độ chỉ xem.</p>
    )}

    {post && (
      <div className="mt-5 border-t border-ink-100 pt-4">
        <h3 className="text-[13px] font-semibold text-ink-900">Muốn báo giá ({interests.length})</h3>
        {interests.length === 0 ? <p className="mt-1 text-[12.5px] text-ink-500">Chưa có nhà cung cấp nào gửi quan tâm.</p> : (
          <ul className="mt-2 space-y-2">
            {interests.map((r) => {
              const supplier = suppliers.get(r.supplier_id);
              return <li key={r.id} className="rounded-lg border border-ink-200 p-3 text-[12.5px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/crm/suppliers/${r.supplier_id}`} className="font-semibold text-brand-700 hover:underline">{supplier?.name ?? "Nhà cung cấp"}</Link>
                  <span className="text-ink-500">{new Date(r.created_at).toLocaleString("vi-VN")}</span>
                </div>
                {(r.price_note || r.capacity_note) && <p className="mt-1 text-ink-700">{[r.price_note && `Giá dự kiến: ${r.price_note}`, r.capacity_note && `Khả năng: ${r.capacity_note}`].filter(Boolean).join(" · ")}</p>}
                {r.note && <p className="mt-1 whitespace-pre-line text-ink-600">{r.note}</p>}
                <div className="mt-2">
                  {r.match_id ? <span className="font-semibold text-emerald-700">Đã thêm vào danh sách ghép</span> : canManage && (
                    <form action={boardInterestToMatchAction}>
                      <input type="hidden" name="rfq_id" value={rfq.id} />
                      <input type="hidden" name="response_id" value={r.id} />
                      <button type="submit" className="btn btn-ghost min-h-9 text-[12.5px]">Thêm vào danh sách ghép</button>
                    </form>
                  )}
                </div>
              </li>;
            })}
          </ul>
        )}
        <h3 className="mt-4 text-[13px] font-semibold text-ink-900">Câu hỏi gửi Vexim ({questions.filter((q) => !q.handled_at).length} chưa trả lời)</h3>
        {questions.length === 0 ? <p className="mt-1 text-[12.5px] text-ink-500">Chưa có câu hỏi.</p> : (
          <ul className="mt-2 space-y-2">
            {questions.map((q) => (
              <li key={q.id} className="rounded-lg border border-ink-200 p-3 text-[12.5px]">
                <p className="font-semibold text-ink-900">{suppliers.get(q.supplier_id)?.name ?? "Nhà cung cấp"}</p>
                <p className="mt-1 whitespace-pre-line text-ink-700">{q.note}</p>
                {q.handled_at ? <p className="mt-1 text-emerald-700">Đã trả lời</p> : canManage && (
                  <form action={boardQuestionHandledAction} className="mt-2">
                    <input type="hidden" name="rfq_id" value={rfq.id} />
                    <input type="hidden" name="response_id" value={q.id} />
                    <button type="submit" className="btn btn-ghost min-h-9 text-[12.5px]">Đánh dấu đã trả lời</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    )}
  </section>;
}
