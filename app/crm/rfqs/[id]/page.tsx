import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarClock,
  Check,
  Globe,
  Mail,
  MapPin,
  Package,
  Phone,
  ShieldAlert,
  Tag,
  Timer,
} from "lucide-react";

import { Breadcrumbs, Badge } from "@/components/ui";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { ActionForm, PendingButton } from "@/components/action-form";
import { MessageTimeline } from "@/components/message-timeline";
import { LEAD_RATING_STAFF_NOTE, LeadRatingList } from "@/components/crm/lead-ratings";
import { toTimelineItem } from "@/lib/mail/timeline";
import { getStore } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { migrationHint } from "@/lib/db/migration-hints";
import { STAFF_INTAKE_LABELS, staffIntakeOf } from "@/lib/rfq/staff-create";
import { assigneeLabel, rfqAssigneeOptions } from "@/lib/rfq/assignees";
import { spamFlagDetail } from "@/lib/rfq/spam-flags";
import { rfqChannel } from "@/lib/rfq/channel";
import { sendBuyerConfirmAction, verifyBuyerAction } from "./confirm-action";
import { saveRfqQuantityAction } from "./quantity-action";
import { rfqQuantityLock } from "@/lib/rfq/quantity-edit";
import { STAFF_RFQ_UNITS } from "@/lib/rfq/staff-intake";
import { lastConfirmMail } from "@/lib/rfq/confirm-mail";
import { FormSubmitButton } from "@/components/form-submit-button";
import { awaitingBuyerConfirm, contactSharedWith, isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { openRfqSummary } from "@/lib/rfq/open-rules";
import { OPEN_RFQ_STAGE_LABEL, openRfqStage, type OpenRfqStage } from "@/lib/rfq/open-stage";
import { holdsSlot } from "@/lib/rfq/slots";
import { rfqProductParts } from "@/lib/rfq/product-text";
import { shippingMethodLabel } from "@/lib/rfq/shipping";
import type { RfqMatch, Supplier } from "@/lib/types";
import { RfqAssignmentSelect } from "../assignment-select";
import { quarantineRfqAction } from "../actions";
import { RfqBoardPanel } from "./board-panel";
import { uploadRfqAttachmentAction } from "./upload-action";
import { addRfqNoteAction } from "./note-action";
import { paymentTermLabel } from "@/lib/rfq/payment-terms";

export const dynamic = "force-dynamic";

/**
 * Trang một RFQ trong CRM.
 * - RFQ chung: việc của Vexim chỉ là duyệt đăng lên bảng (hoặc cách ly spam trước khi đăng). Sau khi đăng,
 *   nhà cung cấp tự nhận chỗ và báo giá, người mua tự xem, chọn và chia sẻ liên hệ. CRM chỉ theo dõi.
 * - RFQ trực tiếp (gửi từ trang sản phẩm hoặc trang nhà cung cấp): chỉ xem.
 */

const STAGE_TONE: Record<OpenRfqStage, string> = {
  review: "bg-amber-500", spam: "bg-red-500", not_posted: "bg-ink-400", collecting: "bg-sky-500",
  quoted: "bg-emerald-500", expired: "bg-ink-400", selected: "bg-emerald-600", closed: "bg-ink-400",
};

const STEPS = ["Duyệt đăng", "Nhận báo giá", "Người mua chọn"] as const;

function stepIndex(stage: OpenRfqStage): number {
  if (stage === "review") return 0;
  if (stage === "collecting" || stage === "quoted") return 1;
  return 2;
}

const DIRECT_STATUS: Record<string, string> = {
  new: "Chưa tới nhà cung cấp", needs_review: "Chờ kiểm tra spam", in_progress: "Đã tới nhà cung cấp",
  matching: "Đã tới nhà cung cấp", quoted: "Nhà cung cấp đã báo giá", sampling: "Đang gửi mẫu",
  won: "Người mua đã chọn", lost: "Đã đóng", spam: "Cách ly spam",
};

const CONFIRM_NOTICE: Record<string, string> = {
  sent: "Đã gửi email mời người mua xác nhận.",
  recent: "Email trước gửi chưa đủ 3 ngày. Chờ thêm rồi gửi lại.",
  failed: "Chưa gửi được email. Kiểm tra địa chỉ email người mua rồi thử lại.",
  verified: "Đã xác thực người mua. Nhà cung cấp mở được RFQ khi bài đã đăng.",
  agree: "Tích ô người mua đã đồng ý trước khi xác thực.",
  closed: "RFQ này không còn chờ xác nhận.",
};
const QUANTITY_NOTICE: Record<string, { ok: boolean; text: string }> = {
  saved: { ok: true, text: "Đã sửa số lượng." },
  saved_label_kept: { ok: true, text: "Đã sửa số lượng. Khoảng số lượng trên bài đăng do nhân viên tự viết nên giữ nguyên." },
  invalid: { ok: false, text: "Nhập số lượng lớn hơn 0 và chọn đơn vị." },
  conflict: { ok: false, text: "Đơn vị khác với yêu cầu của người mua. Đọc lại yêu cầu rồi chọn đúng đơn vị." },
  locked: { ok: false, text: "Không sửa được: RFQ đã đóng hoặc đã có nhà cung cấp nhận chỗ." },
};
const QUARANTINE_NOTICE: Record<string, { ok: boolean; text: string }> = {
  spam: { ok: true, text: "Đã cách ly RFQ. Bài không lên bảng, người mua không nhận thêm thông báo." },
  restored: { ok: true, text: "Đã bỏ cách ly. RFQ quay lại hàng chờ duyệt đăng." },
  posted: { ok: false, text: "Bài đã lên bảng: Vexim không can thiệp nữa, nên không cách ly được." },
};

/** Tháng giao hàng dạng MM/YYYY; RFQ cũ vẫn dùng needed_by. */
function deliveryLabel(rfq: { needed_by?: string | null; specs?: unknown }) {
  const month = String((rfq.specs as Record<string, unknown> | null)?.shipment_month ?? "").trim();
  if (/^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split("-");
    return `${m}/${y}`;
  }
  return rfq.needed_by ?? "—";
}

function fmtDate(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("vi-VN", { hour12: false, timeZone: "Asia/Ho_Chi_Minh" });
}

function supplierName(sup: Supplier | undefined, fallback: string) {
  return sup?.display_name ?? sup?.trade_name ?? sup?.name ?? fallback;
}

function quoteSummary(m: RfqMatch) {
  if (m.quote_price == null) return null;
  return [
    `${m.quote_price} ${m.quote_currency ?? ""}${m.quote_unit ? ` / ${m.quote_unit}` : ""}`.trim(),
    m.quote_incoterm,
    m.quote_lead_time_days != null ? `${m.quote_lead_time_days} ngày` : null,
  ].filter(Boolean).join(" · ");
}

const RELEASE_LABEL: Record<string, string> = {
  expired: "Hết 48 giờ, chưa báo giá", rejected: "Người mua chọn Không phù hợp", rfq_closed: "RFQ đã đóng",
};

/** Trạng thái một chỗ báo giá, đọc từ dữ liệu: CRM chỉ theo dõi. */
function slotLabel(m: RfqMatch, now: Date): { text: string; dot: string } {
  if (m.status === "selected") return { text: "Người mua đã chọn", dot: "bg-emerald-600" };
  if (m.slot_released_at) return { text: RELEASE_LABEL[m.slot_release_reason ?? ""] ?? "Đã trả chỗ", dot: "bg-ink-300" };
  if (m.sent_to_buyer_at) return { text: "Đã báo giá", dot: "bg-emerald-500" };
  if (holdsSlot(m, now)) return { text: `Đang giữ chỗ, hạn báo giá ${fmtDate(m.response_due_at)}`, dot: "bg-sky-500" };
  return { text: "Hết hạn giữ chỗ", dot: "bg-ink-300" };
}

export default async function RfqDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string>>;
}) {
  const session = await requirePagePermission("rfq.view", "/crm/dashboard");
  const { id } = await params;
  const sp = await searchParams;
  const store = getStore();
  const rfq = await store.getRfq(id);
  if (!rfq) notFound();
  if (rfqChannel(rfq) === "managed") redirect(`/crm/managed-rfqs/${encodeURIComponent(rfq.id)}`);
  const open = rfqChannel(rfq) === "sourcing" && isOpenPolicyRfq(rfq);
  const canManage = hasPermission(session.role, "rfq.manage") && open;
  const [buyer, matches, suppliers, users, attachments, category, messages, leadRatings, post] = await Promise.all([
    store.getBuyer(rfq.buyer_id).catch(() => null),
    store.listRfqMatches(rfq.id).catch(() => [] as RfqMatch[]),
    store.listSuppliers().catch(() => []),
    store.listUsers().catch(() => []),
    store.listRfqAttachments(rfq.id).catch(() => []),
    rfq.category_id ? store.getCategory(rfq.category_id).catch(() => null) : Promise.resolve(null),
    store.listMessagesForRfq(rfq.id).catch(() => []),
    store.listRfqLeadRatings({ rfqId: rfq.id }).catch((error) => {
      console.error("[rfq-lead-rating] could not load", migrationHint(error) ?? error);
      return [];
    }),
    open ? store.getRfqBoardPostByRfq(rfq.id).catch(() => null) : Promise.resolve(null),
  ]);
  const now = new Date();
  const supplierMap = new Map(suppliers.map((s) => [s.id, s]));
  const specs = (rfq.specs as Record<string, unknown> | null) ?? {};
  const productParts = rfqProductParts(rfq);
  const stage = open ? openRfqStage(rfq, post, matches, now) : null;
  const slots = open ? openRfqSummary(matches, now) : null;
  const posted = !!post && post.status !== "draft";
  const staffIntake = staffIntakeOf(rfq);
  const awaiting = open && awaitingBuyerConfirm(rfq);
  const quantityLock = rfqQuantityLock(rfq, matches);
  const quantityNotice = sp?.quantity ? QUANTITY_NOTICE[sp.quantity] : null;
  const confirmedAt = typeof specs.buyer_confirmed_at === "string" ? specs.buyer_confirmed_at : null;
  const confirmMail = awaiting ? lastConfirmMail(await store.listMessagesForRfq(rfq.id).catch(() => [])) : null;
  const assignee = users.find((u) => u.id === rfq.assigned_to);
  const slotRows = open ? matches.filter((m) => !!m.slot_claimed_at || m.status === "selected") : matches;
  const quarantine = sp?.quarantine ? QUARANTINE_NOTICE[sp.quarantine] : null;

  const statusText = stage ? OPEN_RFQ_STAGE_LABEL[stage] : DIRECT_STATUS[rfq.status] ?? rfq.status;
  const statusDot = stage ? STAGE_TONE[stage] : "bg-ink-400";
  const next: { text: React.ReactNode; tone: "todo" | "info" | "alert"; action?: React.ReactNode } = !open
    ? { tone: "info", text: "RFQ trực tiếp: người mua gửi thẳng cho nhà cung cấp đã chọn. Hai bên tự làm việc trong cổng, CRM chỉ xem." }
    : stage === "review"
      ? { tone: "todo", text: "Đọc lại bài đăng, chọn ngành hàng rồi duyệt đăng. Có dấu hiệu bất thường thì cách ly spam.",
        action: <a href="#board" className="btn btn-primary btn-sm">Đến mục duyệt đăng <ArrowRight className="h-3.5 w-3.5" /></a> }
      : stage === "spam"
        ? { tone: "alert", text: "RFQ đang cách ly spam, không lên bảng. Nếu yêu cầu hợp lệ, bỏ cách ly ở cột bên phải." }
        : stage === "not_posted"
          ? { tone: "info", text: "Vexim đã chọn không đăng yêu cầu này. Nhà cung cấp không thấy bài." }
          : awaiting && (stage === "collecting" || stage === "quoted")
            ? { tone: "info", text: "Bài đang trên bảng. Nhà cung cấp mở được khi xác thực xong người mua." }
          : stage === "collecting" || stage === "quoted"
            ? { tone: "info", text: <>Bài đang trên bảng: <strong>{slots!.held}/{slots!.total}</strong> chỗ đã nhận, <strong>{slots!.quoted}</strong> báo giá đã gửi người mua. Vexim không cần thao tác: hai bên làm việc trực tiếp trong cổng.</> }
            : { tone: "info", text: stage === "selected" ? "Người mua đã chọn báo giá. RFQ đã đóng." : stage === "expired" ? "Bài đã hết hạn trên bảng. Nhà cung cấp không nhận chỗ được nữa." : "RFQ đã đóng." };

  return (
    <div className="min-w-0">
      <Breadcrumbs items={[
        { label: "Tổng quan", href: "/crm/dashboard" },
        open ? { label: "RFQ chung", href: "/crm/sourcing" } : { label: "RFQ trực tiếp", href: "/crm/rfqs" },
        { label: rfq.code },
      ]} />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          {/* Menu bên trái đánh dấu đúng mục: RFQ chung hay RFQ trực tiếp. */}
          <span hidden data-crm-nav={open ? "/crm/sourcing" : "/crm/rfqs"} />
          <Link href={open ? "/crm/sourcing" : "/crm/rfqs"} className="btn btn-ghost btn-sm" aria-label="Quay lại danh sách">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <h1 className="font-mono text-xl font-bold text-ink-900">{rfq.code}</h1>
          <Badge className="inline-flex items-center gap-1">
            <span className={"h-2 w-2 shrink-0 rounded-full " + statusDot} />{statusText}
          </Badge>
          <Badge color="#0f766e">{open ? "RFQ chung" : "RFQ trực tiếp · chỉ xem"}</Badge>
        </div>
        {open && <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-500">
          <span>Người theo dõi RFQ</span>
          {canManage
            ? <RfqAssignmentSelect rfqId={rfq.id} assignedTo={rfq.assigned_to ?? null} users={rfqAssigneeOptions(users, rfq.assigned_to)} />
            : <span className="text-ink-800">{assignee ? assigneeLabel(assignee) : "Chưa có"}</span>}
        </div>}
      </div>

      {sp?.created === "1" && <div role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
        Đã tạo RFQ. Bước tiếp theo: duyệt và đăng bài ở mục Bảng yêu cầu mua hàng.</div>}
      {quarantine && <div role="status" className={`mt-4 rounded-lg border p-3 text-sm ${quarantine.ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>{quarantine.text}</div>}
      {staffIntake && <p className="mt-3 rounded-lg border border-ink-200 bg-ink-50 px-3 py-2 text-[12.5px] text-ink-700">
        <span className="font-semibold text-ink-900">Nguồn nội bộ:</span> nhân viên nhập · {STAFF_INTAKE_LABELS[staffIntake.channel]}
        {staffIntake.by_email ? ` · ${staffIntake.by_email}` : ""}{staffIntake.note ? ` · ${staffIntake.note}` : ""}
        {staffIntake.source_url && <> · <a href={staffIntake.source_url} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-brand-700 underline">Tin gốc</a></>}
        {staffIntake.source_posted_on ? ` · đăng ngày ${staffIntake.source_posted_on.split("-").reverse().join("/")}` : ""}
        <span className="text-ink-500"> (nhà cung cấp và người mua không thấy dòng này)</span>
      </p>}
      {sp?.confirm && CONFIRM_NOTICE[sp.confirm] && <p role="status" className={`mt-3 rounded-lg border px-3 py-2 text-[13px] ${sp.confirm === "sent" || sp.confirm === "verified" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>{CONFIRM_NOTICE[sp.confirm]}</p>}
      {awaiting && !["won", "lost", "spam"].includes(rfq.status) && <div data-testid="crm-awaiting-buyer" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-900">
        <p className="min-w-0 flex-1"><strong>Chưa xác thực người mua.</strong> Nhà cung cấp chưa mở được và chưa thấy liên hệ.{" "}
          {confirmMail ? `Đã gửi email mời xác nhận ngày ${new Date(confirmMail).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}.` : "Chưa gửi email mời xác nhận."}</p>
        {canManage && <form action={sendBuyerConfirmAction}><input type="hidden" name="rfq_id" value={rfq.id} />
          <FormSubmitButton className="btn btn-ghost btn-sm">{confirmMail ? "Gửi lại email" : "Gửi email mời xác nhận"}</FormSubmitButton></form>}
        {canManage && <form action={verifyBuyerAction} data-testid="crm-verify-buyer" className="flex w-full flex-wrap items-center justify-between gap-3 border-t border-amber-200 pt-2.5">
          <input type="hidden" name="rfq_id" value={rfq.id} />
          <label className="flex min-w-0 flex-1 items-start gap-2"><input type="checkbox" name="buyer_agreed" required className="mt-0.5" />
            <span>Tôi đã liên hệ: người mua xác nhận yêu cầu và đồng ý cho tối đa 8 nhà cung cấp thấy liên hệ.</span></label>
          <FormSubmitButton className="btn btn-primary btn-sm">Đã xác thực</FormSubmitButton></form>}
      </div>}
      {confirmedAt && <p className="mt-3 text-[13px] font-semibold text-emerald-800">{specs.buyer_confirmed_by ? "Vexim đã xác thực người mua" : "Người mua đã xác nhận"} ngày {new Date(confirmedAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}.</p>}

      <section className="card mt-4 p-4 sm:p-5">
        {stage && stage !== "spam" && stage !== "not_posted" && (
          <ol className="mb-4 grid grid-cols-3 gap-1.5" aria-label="Tiến trình RFQ chung">
            {STEPS.map((label, i) => {
              const at = stepIndex(stage);
              const done = i < at || (i === 2 && stage === "selected");
              const current = i === at && !done;
              const text = i === 1 && slots ? `${label} (${slots.quoted}/${slots.total})` : i === 2 && at === 2 ? OPEN_RFQ_STAGE_LABEL[stage] : label;
              return (
                <li key={label} aria-current={current ? "step" : undefined} className="min-w-0">
                  <div className={"h-1.5 rounded-full " + (done ? "bg-brand-600" : current ? "bg-brand-400" : "bg-ink-100")} />
                  <p className={"mt-1.5 truncate text-[11.5px] " + (current ? "font-semibold text-ink-900" : done ? "text-ink-600" : "text-ink-400")}>
                    {done && <Check className="mr-0.5 inline h-3 w-3 text-brand-600" />}{text}
                  </p>
                </li>
              );
            })}
          </ol>
        )}
        <div className={"flex flex-wrap items-center justify-between gap-3 rounded-md px-3 py-2.5 text-[13px] " + (next.tone === "alert" ? "bg-red-50 text-red-900" : next.tone === "todo" ? "bg-amber-50 text-ink-800" : "bg-brand-50 text-ink-800")}>
          <p className="min-w-0 flex-1"><span className="mr-1 font-semibold text-brand-900">{next.tone === "todo" ? "Việc của Vexim:" : "Tình trạng:"}</span>{next.text}</p>
          {next.action}
        </div>
      </section>

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-3">
        <div className="min-w-0 space-y-5 xl:col-span-2">
          <section className="card p-4 sm:p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-500">Yêu cầu</h2>
            <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 text-[13.5px] sm:grid-cols-2">
              <Field icon={<Package className="h-4 w-4" />} label="Sản phẩm" wide>
                {productParts.product}
                {category && (
                  <span className="ml-2 inline-flex items-center gap-1 rounded-md bg-brand-50 px-1.5 py-0.5 text-[11px] text-brand-700">
                    <Tag className="h-3 w-3" /> {String(category.name_i18n.vi ?? category.name_i18n.en ?? "")}
                  </span>
                )}
              </Field>
              {productParts.requirements && (
                <div className="sm:col-span-2">
                  <dt className="text-[11px] uppercase tracking-wider text-ink-400">Yêu cầu của người mua</dt>
                  <dd className="mt-1 whitespace-pre-line rounded-md bg-ink-50 p-3 text-[13px] text-ink-700">{productParts.requirements}</dd>
                </div>
              )}
              <Field icon={<Tag className="h-4 w-4" />} label="Số lượng">
                {rfq.quantity && rfq.unit ? `${rfq.quantity} ${rfq.unit}` : "—"}
                {rfq.frequency ? <span className="ml-1 text-ink-500">/ {rfq.frequency}</span> : null}
                <span id="quantity" className="block scroll-mt-24" />
                {quantityNotice && <p role="status" className={`mt-1 text-[12.5px] font-semibold ${quantityNotice.ok ? "text-emerald-700" : "text-amber-800"}`}>{quantityNotice.text}</p>}
                {canManage && !quantityLock && <details open={!!quantityNotice && !quantityNotice.ok} className="mt-1">
                  <summary className="cursor-pointer text-[12.5px] font-semibold text-brand-700">Sửa số lượng</summary>
                  <form action={saveRfqQuantityAction} className="mt-2 flex flex-wrap items-center gap-2">
                    <input type="hidden" name="rfq_id" value={rfq.id} />
                    <input name="quantity" type="number" min="0" step="any" required defaultValue={rfq.quantity ?? ""} aria-label="Số lượng" className="input w-28" />
                    <select name="unit" required defaultValue={rfq.unit ?? ""} aria-label="Đơn vị" className="input w-24">
                      <option value="" disabled>Đơn vị</option>
                      {STAFF_RFQ_UNITS.map((u) => <option key={u}>{u}</option>)}
                    </select>
                    <FormSubmitButton className="btn btn-primary btn-sm">Lưu</FormSubmitButton>
                  </form>
                </details>}
                {canManage && quantityLock === "claimed" && <span className="mt-1 block text-[12.5px] text-ink-500">Đã có nhà cung cấp nhận chỗ nên không sửa được số lượng.</span>}
              </Field>
              <Field icon={<MapPin className="h-4 w-4" />} label="Quốc gia nhập khẩu · Cảng đích · Incoterm">
                {rfq.destination_country ?? "—"}
                {String(specs.destination_port ?? "") && <span className="text-ink-500"> · {String(specs.destination_port)}</span>}
                <span className="text-ink-500"> · {rfq.incoterm ?? "—"}</span>
                {shippingMethodLabel(specs.shipping_method, "vi") && <span className="text-ink-500"> · {shippingMethodLabel(specs.shipping_method, "vi")}</span>}
              </Field>
              {paymentTermLabel(specs.payment_terms, "vi") && <Field icon={<Tag className="h-4 w-4" />} label="Điều kiện thanh toán">{paymentTermLabel(specs.payment_terms, "vi")}</Field>}
              <Field icon={<CalendarClock className="h-4 w-4" />} label="Giao hàng">{deliveryLabel(rfq)}</Field>
              <Field icon={<Tag className="h-4 w-4" />} label="Giá mục tiêu">
                {rfq.target_price
                  ? `${rfq.target_price} ${rfq.target_price_currency ?? ""}${String(specs.target_price_unit ?? "") ? ` / ${String(specs.target_price_unit)}` : ""}`
                  : "—"}
                {rfq.target_price && (
                  <span className="ml-1 text-[11px] text-ink-500">
                    {specs.share_target_price === true ? "người mua chia sẻ cho nhà cung cấp" : "người mua chưa chia sẻ"}
                  </span>
                )}
              </Field>
              <Field icon={<Timer className="h-4 w-4" />} label="Yêu cầu thêm">
                {[rfq.wants_samples && "gửi mẫu", rfq.wants_inspection && "kiểm định", rfq.wants_video_call && "video call"]
                  .filter(Boolean).join(", ") || "—"}
              </Field>
              <Field icon={<CalendarClock className="h-4 w-4" />} label="Người mua gửi lúc">{fmtDate(rfq.created_at)}</Field>
              {post?.published_at && <Field icon={<CalendarClock className="h-4 w-4" />} label="Đăng lên bảng lúc">{fmtDate(post.published_at)}</Field>}
              {String(specs.notes ?? "") && (
                <div className="sm:col-span-2">
                  <dt className="text-[11px] uppercase tracking-wider text-ink-400">Ghi chú của người mua cho Vexim</dt>
                  <dd className="mt-1 whitespace-pre-line rounded-md bg-ink-50 p-3 text-[13px] text-ink-700">{String(specs.notes)}</dd>
                </div>
              )}
            </dl>

            <h2 className="mt-5 border-t border-ink-100 pt-4 text-sm font-semibold uppercase tracking-wider text-ink-500">Người mua</h2>
            {buyer ? (
              <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 text-[13.5px] sm:grid-cols-2">
                <Field icon={<Building2 className="h-4 w-4" />} label="Công ty">
                  <Link href={`/crm/buyers/${buyer.id}`} className="text-brand-700 hover:underline">{buyer.company}</Link>
                  {(buyer.business_type || buyer.country) && <span className="text-ink-500"> · {[buyer.business_type, buyer.country].filter(Boolean).join(" · ")}</span>}
                </Field>
                <Field icon={<Mail className="h-4 w-4" />} label="Liên hệ">
                  {buyer.contact_name ?? "—"}
                  {buyer.email && <> · <span className="text-ink-800">{buyer.email}</span></>}
                </Field>
                {buyer.phone && <Field icon={<Phone className="h-4 w-4" />} label="Điện thoại">{buyer.phone}</Field>}
                {buyer.website && (
                  <Field icon={<Globe className="h-4 w-4" />} label="Website">
                    <a href={buyer.website.startsWith("http") ? buyer.website : `https://${buyer.website}`}
                       target="_blank" rel="noreferrer" className="text-brand-700 hover:underline">{buyer.website}</a>
                  </Field>
                )}
              </dl>
            ) : (
              <p className="mt-3 text-sm text-ink-500">Không tìm thấy hồ sơ người mua.</p>
            )}
          </section>

          {open && <RfqBoardPanel rfq={rfq} post={post} categories={await store.listCategories().catch(() => [])} canManage={canManage && !posted && rfq.status !== "spam"} canEditExtra={canManage} notice={sp?.board} />}

          <section className="card scroll-mt-20 p-4 sm:p-5" id="suppliers">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-500">
              {open ? `Nhà cung cấp nhận chỗ (${slots!.held}/${slots!.total})` : `Nhà cung cấp người mua chọn (${matches.length})`}
            </h2>
            <p className="mt-1 text-[12.5px] text-ink-600">
              {open
                ? "Tối đa 8 nhà cung cấp mở RFQ, thấy liên hệ người mua và chat thẳng với người mua. CRM chỉ xem."
                : "Người mua gửi thẳng cho nhà cung cấp này. Hai bên tự trao đổi trong cổng."}
            </p>
            <ul className="mt-2 divide-y divide-ink-100">
              {slotRows.length === 0 && <li className="py-6 text-center text-[13px] text-ink-500">{open ? "Chưa có nhà cung cấp nhận chỗ." : "Chưa có nhà cung cấp."}</li>}
              {slotRows.map((m) => {
                const name = supplierName(supplierMap.get(m.supplier_id), m.supplier_id);
                const label = open ? slotLabel(m, now) : { text: m.sent_to_buyer_at ? "Đã báo giá" : "Chưa báo giá", dot: m.sent_to_buyer_at ? "bg-emerald-500" : "bg-ink-300" };
                const quote = quoteSummary(m);
                return (
                  <li key={m.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                      <Link href={`/crm/suppliers/${m.supplier_id}`} className="text-[14px] font-semibold text-ink-900 hover:text-brand-700">{name}</Link>
                      <Badge className="inline-flex items-center gap-1 text-[11px]"><span className={"h-1.5 w-1.5 rounded-full " + label.dot} />{label.text}</Badge>
                      {open && contactSharedWith(rfq.specs, m.supplier_id) && <Badge className="bg-emerald-50 text-[10.5px] text-emerald-800">Người mua đã chia sẻ liên hệ</Badge>}
                    </div>
                    <p className="mt-1 text-[12px] text-ink-500">
                      {m.slot_claimed_at && <>Nhận chỗ {fmtDate(m.slot_claimed_at)}</>}
                      {quote && <> · <span className="font-medium text-ink-800">{quote}</span></>}
                      {m.sent_to_buyer_at && <> · gửi người mua {fmtDate(m.sent_to_buyer_at)}</>}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>

          <MessageTimeline title="Thông báo hệ thống đã gửi (chỉ đọc)" items={messages.map((msg) => {
            const sup = msg.rfq_match_id ? supplierMap.get(matches.find((m) => m.id === msg.rfq_match_id)?.supplier_id ?? "") : null;
            return toTimelineItem(msg, sup ? { name: supplierName(sup, sup.id), href: `/crm/suppliers/${sup.id}` } : null);
          })} empty="Chưa có thông báo nào." />
        </div>

        {/* CỘT PHỤ */}
        <div className="min-w-0 space-y-5">
          {rfq.spam_flags.length > 0 && (
            <section className={`card p-4 sm:p-5 ${rfq.status === "spam" ? "border-red-200 bg-red-50/40" : "border-amber-200 bg-amber-50/40"}`}>
              <h2 className={"flex items-center gap-1.5 text-sm font-semibold " + (rfq.status === "spam" ? "text-red-700" : "text-amber-800")}>
                <ShieldAlert className="h-4 w-4 shrink-0" /> Dấu hiệu cần kiểm tra
              </h2>
              <p className="mt-1.5 text-[12px] leading-5 text-ink-600">
                Tín hiệu tự động, không có nghĩa người mua là spam. Đối chiếu thông tin trước khi duyệt đăng.
              </p>
              <ul className="mt-3 space-y-2">
                {rfq.spam_flags.map((flag) => {
                  const detail = spamFlagDetail(flag);
                  return (
                    <li key={flag} className="rounded-md border border-ink-100 bg-white/80 px-3 py-2.5">
                      <p className="text-[12.5px] font-semibold text-ink-800">{detail.label}</p>
                      <p className="mt-0.5 text-[11.5px] leading-5 text-ink-600">{detail.description}</p>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {canManage && !posted && (
            <section className="card p-4 sm:p-5">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-500">Cách ly spam</h2>
              <p className="mt-1.5 text-[12px] leading-5 text-ink-600">
                {rfq.status === "spam" ? "RFQ đang cách ly. Bỏ cách ly để đưa lại vào hàng chờ duyệt đăng." : "Chỉ dùng trước khi đăng, khi yêu cầu rõ ràng là spam."}
              </p>
              <form action={quarantineRfqAction} className="mt-3">
                <input type="hidden" name="id" value={rfq.id} />
                <input type="hidden" name="op" value={rfq.status === "spam" ? "restore" : "spam"} />
                <ConfirmSubmitButton className={rfq.status === "spam" ? "btn btn-soft btn-sm" : "btn btn-danger btn-sm"}
                  message={rfq.status === "spam" ? "Bỏ cách ly RFQ này?" : "Cách ly RFQ này là spam? Bài sẽ không lên bảng."}>
                  {rfq.status === "spam" ? "Bỏ cách ly" : "Cách ly spam"}
                </ConfirmSubmitButton>
              </form>
            </section>
          )}

          {leadRatings.length > 0 && <section className="card p-4 sm:p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-500">Đánh giá lead từ nhà cung cấp</h2>
            <p className="mb-3 mt-1.5 text-[12px] leading-5 text-ink-600">{LEAD_RATING_STAFF_NOTE}</p>
            <LeadRatingList ratings={leadRatings}
              supplierNames={new Map(leadRatings.map((r) => [r.supplier_id, supplierName(supplierMap.get(r.supplier_id), "Nhà cung cấp")]))} />
          </section>}

          <section className="card p-4 sm:p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-500">Ghi chú nội bộ</h2>
            {String(specs.notes_internal ?? "") && (
              <pre className="mt-3 max-h-60 overflow-auto whitespace-pre-wrap rounded-md bg-ink-50 p-3 font-mono text-[12px] leading-relaxed text-ink-700">
                {String(specs.notes_internal)}
              </pre>
            )}
            {canManage ? (
              <ActionForm action={addRfqNoteAction} successText="Đã thêm ghi chú" resetOnSuccess className="space-y-2" wrapperClassName="mt-3">
                <input type="hidden" name="rfq_id" value={rfq.id} />
                <textarea name="note" rows={2} required placeholder="Ghi chú chỉ đội ngũ nhìn thấy…" className="input text-[13px]" />
                <div className="flex justify-end"><PendingButton variant="soft">Thêm ghi chú</PendingButton></div>
              </ActionForm>
            ) : !String(specs.notes_internal ?? "") && <p className="mt-3 text-[12.5px] text-ink-500">Chưa có ghi chú.</p>}
          </section>

          <section className="card p-4 sm:p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-500">Tệp đính kèm ({attachments.length})</h2>
            {attachments.length > 0 ? (
              <ul className="mt-3 space-y-1 text-[13px]">
                {attachments.map((a) => (
                  <li key={a.id} className="truncate text-ink-700">📎 {a.bucket === "rfq-attachments"
                    ? <a href={`/api/buyer/rfq/${rfq.id}/files/${a.id}`} className="font-semibold text-brand-700 underline">{a.file_name}</a>
                    : a.file_name} <span className="text-[11px] text-ink-400">({Math.round(a.size_bytes / 1024)}KB · {fmtDate(a.created_at)}{a.uploaded_by === "buyer" ? " · người mua gửi" : ""})</span></li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[12.5px] text-ink-500">Chưa có tệp đính kèm.</p>
            )}
            {canManage && !posted && staffIntake && (
              <ActionForm action={uploadRfqAttachmentAction} successText="Đã tải tệp lên" resetOnSuccess className="flex flex-wrap items-center gap-2" wrapperClassName="mt-3">
                <input type="hidden" name="rfq_id" value={rfq.id} />
                <input name="file" type="file" required aria-label="Chọn tệp (tối đa 10MB)" className="min-w-0 flex-1 text-[12.5px]" />
                <PendingButton variant="soft" pendingText="Đang tải lên…">Tải lên</PendingButton>
              </ActionForm>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function Field({ icon, label, wide, children }: { icon: React.ReactNode; label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={"flex min-w-0 items-start gap-2" + (wide ? " sm:col-span-2" : "")}>
      <span className="mt-0.5 shrink-0 text-ink-400">{icon}</span>
      <div className="min-w-0">
        <dt className="text-[11px] uppercase tracking-wider text-ink-400">{label}</dt>
        <dd className="mt-0.5 break-words text-[13.5px] leading-5 text-ink-800">{children}</dd>
      </div>
    </div>
  );
}
