import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs, Badge } from "@/components/ui";
import { FormSubmitButton } from "@/components/form-submit-button";
import { requirePagePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { getStore } from "@/lib/db";
import { assigneeLabel, rfqAssigneeOptions } from "@/lib/rfq/assignees";
import { rfqChannel } from "@/lib/rfq/channel";
import { MANAGED_NOTE_MAX, MANAGED_STAGE_LABEL, MANAGED_STEPS, managedStage, nextManagedStages, type ManagedStage } from "@/lib/rfq/managed";
import { rfqProductParts } from "@/lib/rfq/product-text";
import { spamFlagDetail } from "@/lib/rfq/spam-flags";
import { whatsappLink } from "@/lib/whatsapp";
import { addManagedNoteAction, assignManagedRfqAction, moveManagedStageAction } from "../actions";
import { paymentTermLabel } from "@/lib/rfq/payment-terms";

export const dynamic = "force-dynamic";
export const metadata = { title: "RFQ qua Vexim", robots: { index: false, follow: false } };

const NOTICE: Record<string, { ok: boolean; text: string }> = {
  moved: { ok: true, text: "Đã chuyển giai đoạn. Người mua thấy trạng thái mới trong tài khoản." },
  noted: { ok: true, text: "Đã thêm ghi chú." },
  assigned: { ok: true, text: "Đã cập nhật người phụ trách." },
  stale: { ok: false, text: "Người khác vừa đổi giai đoạn. Xem lại rồi thao tác tiếp." },
  invalid: { ok: false, text: "Không thực hiện được thao tác này. Xem lại giai đoạn hiện tại." },
  note: { ok: false, text: "Nhập căn cứ trước khi ghi nhận tiền hoặc đóng yêu cầu." },
};

/** Việc cần làm ở mỗi giai đoạn, và câu gợi ý cho ô ghi chú khi chuyển sang bước sau. */
const TODO: Record<ManagedStage, { text: string; hint: string }> = {
  new: { text: "Liên hệ người mua qua WhatsApp, thống nhất phạm vi, mức phí và điều kiện hoàn tiền.", hint: "Phạm vi, mức phí đã thống nhất" },
  consulted: { text: "Chờ người mua chuyển khoản. Chỉ ghi nhận khi tiền đã vào tài khoản.", hint: "Số tiền, ngày nhận, mã giao dịch (bắt buộc)" },
  paid: { text: "Đã nhận tiền. Giao người phụ trách và bắt đầu tìm nhà cung cấp.", hint: "Kế hoạch tìm, hạn trả danh sách" },
  searching: { text: "Tìm và đối chiếu nhà cung cấp. Gửi danh sách cho người mua rồi mới chuyển bước.", hint: "Danh sách đã gửi, ngày gửi" },
  delivered: { text: "Đã gửi danh sách. Đóng yêu cầu khi người mua không cần thêm.", hint: "" },
  closed: { text: "Yêu cầu đã đóng.", hint: "" },
};

const date = (iso: string) => new Date(iso).toLocaleString("vi-VN", { hour12: false, timeZone: "Asia/Ho_Chi_Minh" });

export default async function ManagedRfqPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }>;
}) {
  const session = await requirePagePermission("rfq.view", "/crm/dashboard");
  const { id } = await params;
  const store = getStore();
  const rfq = await store.getRfq(id);
  if (!rfq || rfqChannel(rfq) !== "managed") notFound();
  const manage = hasPermission(session.role, "rfq.manage");
  const [buyer, users, files] = await Promise.all([
    store.getBuyer(rfq.buyer_id).catch(() => null), store.listUsers().catch(() => []), store.listRfqAttachments(rfq.id).catch(() => []),
  ]);
  const stage = managedStage(rfq);
  const at = MANAGED_STEPS.indexOf(stage);
  const next = nextManagedStages(stage);
  const specs = (rfq.specs ?? {}) as Record<string, unknown>;
  const product = rfqProductParts(rfq);
  const owner = users.find((u) => u.id === rfq.assigned_to);
  const notice = NOTICE[(await searchParams).notice ?? ""];
  const notes = typeof specs.notes_internal === "string" ? specs.notes_internal : "";
  const whatsapp = whatsappLink(buyer?.phone, buyer?.country, `Ref ${rfq.code}`);
  const facts: Array<[string, React.ReactNode]> = [
    ["Sản phẩm", product.product],
    ["Số lượng", rfq.quantity && rfq.unit ? `${rfq.quantity} ${rfq.unit}` : "—"],
    ["Quốc gia nhập khẩu", rfq.destination_country ?? "—"],
    ["Cảng đích", typeof specs.destination_port === "string" && specs.destination_port ? specs.destination_port : "—"],
    ["Incoterm", rfq.incoterm ?? "—"],
    ["Điều kiện thanh toán", paymentTermLabel(specs.payment_terms, "vi") ?? "Chưa rõ"],
    ["Tháng giao hàng", typeof specs.shipment_month === "string" ? specs.shipment_month : "—"],
    ["Người mua gửi lúc", date(rfq.created_at)],
    ["Công ty", buyer ? <Link key="b" href={`/crm/buyers/${buyer.id}`} className="text-brand-700 hover:underline">{buyer.company}</Link> : "—"],
    ["Liên hệ", [buyer?.contact_name, buyer?.email, buyer?.phone].filter(Boolean).join(" · ") || "—"],
  ];
  const hidden = <><input type="hidden" name="rfq_id" value={rfq.id} /><input type="hidden" name="from" value={stage} /></>;

  return <div className="min-w-0">
    <Breadcrumbs items={[{ label: "Tổng quan", href: "/crm/dashboard" }, { label: "RFQ qua Vexim", href: "/crm/managed-rfqs" }, { label: rfq.code }]} />
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <h1 className="font-mono text-xl font-bold text-ink-900">{rfq.code}</h1>
      <Badge>{MANAGED_STAGE_LABEL[stage]}</Badge>
      <Badge color="#0f766e">Không công khai</Badge>
    </div>
    {notice && <p role="status" className={`mt-4 rounded-lg border p-3 text-sm ${notice.ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>{notice.text}</p>}

    <section className="card mt-4 p-4 sm:p-5">
      {stage !== "closed" && <ol className="mb-4 grid grid-cols-5 gap-1.5" aria-label="Tiến trình">
        {MANAGED_STEPS.map((step, i) => <li key={step} aria-current={i === at ? "step" : undefined} className="min-w-0">
          <div className={"h-1.5 rounded-full " + (i <= at ? "bg-brand-600" : "bg-ink-100")} />
          <p className={"mt-1.5 text-[11.5px] leading-4 " + (i === at ? "font-semibold text-ink-900" : "text-ink-500")}>{MANAGED_STAGE_LABEL[step]}</p>
        </li>)}
      </ol>}
      <p className="rounded-md bg-amber-50 px-3 py-2.5 text-[13px] text-ink-800">{TODO[stage].text}</p>
      {manage && next.forward && <form action={moveManagedStageAction} className="mt-4 flex flex-wrap items-end gap-3">
        {hidden}<input type="hidden" name="to" value={next.forward} />
        <label className="min-w-0 flex-1 basis-72 text-[12.5px] font-semibold text-ink-700">Ghi chú nội bộ
          <input name="note" maxLength={MANAGED_NOTE_MAX} required={next.forward === "paid"} placeholder={TODO[stage].hint} className="input mt-1 font-normal" />
        </label>
        <FormSubmitButton className="btn btn-primary" pendingLabel="Đang lưu…">Chuyển sang: {MANAGED_STAGE_LABEL[next.forward]}</FormSubmitButton>
      </form>}
      {manage && (next.back || next.close) && <details className="mt-4 text-[13px]">
        <summary className="cursor-pointer font-semibold text-ink-600">Sửa nhầm hoặc đóng yêu cầu</summary>
        <div className="mt-3 flex flex-wrap items-end gap-4">
          {next.back && <form action={moveManagedStageAction}>{hidden}<input type="hidden" name="to" value={next.back} />
            <FormSubmitButton className="btn btn-soft btn-sm" pendingLabel="Đang lưu…">Quay lại: {MANAGED_STAGE_LABEL[next.back]}</FormSubmitButton></form>}
          <form action={moveManagedStageAction} className="flex flex-wrap items-end gap-2">{hidden}<input type="hidden" name="to" value="closed" />
            <label className="text-[12.5px] font-semibold text-ink-700">Lý do đóng
              <input name="note" required maxLength={MANAGED_NOTE_MAX} className="input mt-1 font-normal" /></label>
            <FormSubmitButton className="btn btn-danger btn-sm" pendingLabel="Đang đóng…">Đóng yêu cầu</FormSubmitButton></form>
        </div>
      </details>}
    </section>

    <div className="mt-5 grid items-start gap-5 xl:grid-cols-3">
      <section className="card p-4 sm:p-5 xl:col-span-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-500">Yêu cầu</h2>
        <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">{facts.map(([label, value]) => <div key={label} className="min-w-0">
          <dt className="text-[11px] uppercase tracking-wider text-ink-500">{label}</dt><dd className="mt-0.5 whitespace-pre-line break-words text-[13.5px] text-ink-800">{value}</dd></div>)}</dl>
        {whatsapp ? <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="btn btn-soft btn-sm mt-4">Mở WhatsApp</a>
          : buyer?.phone && <p className="mt-4 text-[12.5px] text-ink-500">Số điện thoại chưa rõ mã nước nên không mở được WhatsApp.</p>}
        {product.requirements && <p className="mt-4 whitespace-pre-line rounded-md bg-ink-50 p-3 text-[13px] text-ink-700">{product.requirements}</p>}
        {files.length > 0 && <ul className="mt-4 space-y-1 text-[13px]">{files.map((f) => <li key={f.id}>
          <a href={`/api/buyer/rfq/${rfq.id}/files/${f.id}`} className="font-semibold text-brand-700 underline">{f.file_name}</a></li>)}</ul>}
        {rfq.spam_flags.length > 0 && <div className="mt-4 rounded-md border border-amber-200 bg-amber-50/60 p-3 text-[12.5px] text-ink-700">
          <p className="font-semibold text-amber-900">Dấu hiệu cần kiểm tra trước khi liên hệ</p>
          <ul className="mt-1 list-disc pl-5">{rfq.spam_flags.map((flag) => <li key={flag}>{spamFlagDetail(flag).label}</li>)}</ul></div>}
      </section>
      <div className="min-w-0 space-y-5">
        <section className="card p-4 sm:p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-500">Người phụ trách</h2>
          {manage ? <form action={assignManagedRfqAction} className="mt-3 flex gap-2">{hidden}
            <select name="to" defaultValue={rfq.assigned_to ?? ""} aria-label="Người phụ trách" className="input min-w-0 flex-1 text-[13px]">
              <option value="">Chưa có</option>{rfqAssigneeOptions(users, rfq.assigned_to).map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}</select>
            <FormSubmitButton className="btn btn-soft btn-sm" pendingLabel="Đang lưu…">Lưu</FormSubmitButton></form>
            : <p className="mt-3 text-[13px]">{owner ? assigneeLabel(owner) : "Chưa có"}</p>}
        </section>
        <section className="card p-4 sm:p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-500">Ghi chú nội bộ</h2>
          <p className={"mt-3 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed " + (notes ? "rounded-md bg-ink-50 p-3 text-ink-700" : "text-ink-500")}>{notes || "Chưa có ghi chú."}</p>
          {manage && <form action={addManagedNoteAction} className="mt-3 space-y-2">{hidden}
            <textarea name="note" rows={2} required maxLength={MANAGED_NOTE_MAX} aria-label="Ghi chú mới" className="input text-[13px]" />
            <FormSubmitButton className="btn btn-soft btn-sm" pendingLabel="Đang lưu…">Thêm ghi chú</FormSubmitButton></form>}
        </section>
      </div>
    </div>
  </div>;
}
