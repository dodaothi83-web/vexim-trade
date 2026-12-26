import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CalendarClock,
  Factory,
  Globe2,
  AtSign,
  Link2,
  Mail,
  Pencil,
  Phone,
  MessageSquareQuote,
  Search,
  Tag,
  UserRound,
} from "lucide-react";

import { getBuyerWithSupplier } from "@/lib/queries";
import { requirePagePermission } from "@/lib/auth/session";
import { ownerScopeOf } from "@/lib/auth/scope";
import { hasPermission } from "@/lib/auth/permissions";
import { getStore } from "@/lib/db";
import { LEAD_RATING_STAFF_NOTE, LeadRatingList, leadRatingSummary } from "@/components/crm/lead-ratings";
import { migrationHint } from "@/lib/db/migration-hints";
import { uniqueRfqSuppliers, rfqOutreachStatusLabel } from "@/lib/rfq/buyer-outreach";
import { RFQ_TONE_CLASS, summarizeBuyerRfqs } from "@/lib/crm/buyer-rfq-summary";
import { BUSINESS_VI } from "@/lib/rfq/buyer-labels";
import { buyerOrderSummary, buyerSourceLabel } from "@/lib/buyer/request-summary";
import { Breadcrumbs, Card, EmptyState, cx, formatDate, relativeTime } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { DeleteBuyerButton, MarkContactedButton, NoteBox } from "@/components/buyer-detail-actions";

export const dynamic = "force-dynamic";

export default async function BuyerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await requirePagePermission("buyers.view", "/crm/dashboard");
  const canManage = hasPermission(session.role, "buyers.manage");
  const canSendMail = hasPermission(session.role, "mail.send");

  const buyer = await getBuyerWithSupplier(id, ownerScopeOf(session));
  if (!buyer) notFound();

  const store = getStore();
  const canViewRfqs = hasPermission(session.role, "rfq.view");
  const [suppliers, activities, emails, outreach, leadRatings] = await Promise.all([
    store.listSuppliers(),
    store.listActivities(id),
    store.listMessages(400),
    canViewRfqs ? store.listBuyerRfqOutreach([buyer.id]) : [],
    canViewRfqs ? store.listRfqLeadRatings({ buyerId: buyer.id }).catch((error) => {
      console.error("[rfq-lead-rating] could not load", migrationHint(error) ?? error);
      return [];
    }) : [],
  ]);
  // RFQ của người mua: dùng cho danh sách RFQ trong khối yêu cầu và mã RFQ của đánh giá lead.
  const buyerRfqs = canViewRfqs ? await store.listRfqs({ buyerId: buyer.id }).catch(() => []) : [];
  const ratedRfqs = leadRatings.length ? buyerRfqs : [];
  const buyerUser = buyer.email ? await store.getBuyerUserByEmail(buyer.email.trim().toLowerCase()).catch(() => null) : null;
  const [rfqPosts, rfqMatches] = await Promise.all([
    Promise.all(buyerRfqs.map((r) => store.getRfqBoardPostByRfq(r.id).catch(() => null))),
    Promise.all(buyerRfqs.map((r) => store.listRfqMatches(r.id).catch(() => []))),
  ]);
  const rfqSummary = summarizeBuyerRfqs(buyerRfqs.map((rfq, i) => ({ rfq, post: rfqPosts[i], matches: rfqMatches[i] })));
  const buyerEmails = emails.filter((e) => e.buyer_id === id && e.status !== "draft").slice(0, 15);
  const distinctSuppliers = uniqueRfqSuppliers(outreach);

  // "Mặt hàng" cũ có thể là cả lá thư người mua gõ vào form RFQ chung: hiện tên hàng ngắn gọn,
  // nguyên văn lá thư chuyển sang khối "Yêu cầu của người mua". Không sửa dữ liệu đã lưu.
  const { title: productTitle, request: buyerRequest } = buyerOrderSummary(buyer);
  const latestRfq = [...buyerRfqs].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  // Nơi nhận: cảng staff đã ghi, không có thì quốc gia nhập khẩu người mua chọn trong RFQ gần nhất.
  const destination = buyer.port?.trim() || latestRfq?.destination_country?.trim() || null;
  const payment = [buyer.payment_method, buyer.payment_terms].filter(Boolean).join(" · ") || null;

  return (
    <>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs
            items={[{ label: "Buyer", href: "/crm/buyers" }, { label: buyer.company }]}
          />
        }
        title={buyer.company}
        sub={[buyer.contact_name, buyer.country, buyerSourceLabel(buyer.source)].filter(Boolean).join(" · ")}
        actions={
          <>
            {canSendMail && (
              <Link href={`/crm/mail/compose?to=${buyer.id}&dir=buyer`} className="btn btn-primary">
                <Mail className="h-4 w-4" />
                Soạn email
              </Link>
            )}
            {canManage && (
              <>
                <Link href={`/crm/buyers/${buyer.id}/edit`} className="btn btn-ghost">
                  <Pencil className="h-4 w-4" />
                  Sửa
                </Link>
                {(buyer.stage ?? "lead") === "lead" && <MarkContactedButton buyerId={buyer.id} />}
                <DeleteBuyerButton buyerId={buyer.id} company={buyer.company} />
              </>
            )}
          </>
        }
      />

      {/* Dải tóm tắt */}
      <Card className="mb-5 grid grid-cols-2 divide-ink-200 sm:grid-cols-4 sm:divide-x">
        <SummaryCell
          label="RFQ"
          value={canViewRfqs ? <span className="font-bold tabular-nums">{rfqSummary.rfqs.length}</span> : "Không có quyền xem"}
          sub={rfqSummary.rfqs[0] ? `Gần nhất: ${rfqSummary.rfqs[0].statusText}` : canViewRfqs ? "Chưa gửi RFQ" : undefined}
        />
        <SummaryCell
          label="Báo giá đã nhận"
          value={<span className="font-bold tabular-nums">{rfqSummary.quotes}</span>}
          sub={distinctSuppliers.length ? `${distinctSuppliers.length} nhà cung cấp nhận RFQ` : undefined}
        />
        <SummaryCell
          label="Hoạt động gần nhất"
          value={rfqSummary.lastActivityAt ? relativeTime(rfqSummary.lastActivityAt) : "Chưa có"}
          sub={rfqSummary.lastActivityAt ? formatDate(rfqSummary.lastActivityAt) : undefined}
        />
        <SummaryCell
          label="Tài khoản người mua"
          value={!buyerUser ? "Chưa có tài khoản" : buyerUser.verified_at ? "Đã xác minh email" : "Chưa xác minh email"}
          sub={buyerUser ? (buyerUser.marketing_opt_in ? "Đồng ý nhận giới thiệu nhà cung cấp" : "Chưa đồng ý nhận giới thiệu") : undefined}
        />
      </Card>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          {/* Yêu cầu mua hàng: tên hàng nổi bật, thông số dạng ô, nguyên văn yêu cầu tách riêng. */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-200 px-4 py-3">
              <h2 className="text-[15px] font-bold text-ink-900">Đơn hàng</h2>
              <Link href={`/crm/products?buyer=${buyer.id}`} className="btn btn-ghost">
                <Search className="h-3.5 w-3.5" />
                Tìm nhà cung cấp phù hợp
              </Link>
            </div>
            <div className="px-4 pt-4 pb-3">
              <p className="text-[11px] font-bold tracking-wide text-ink-500 uppercase">Mặt hàng</p>
              <p className="mt-1 text-[17px] leading-6 font-bold break-words text-ink-900" title={buyer.product ?? undefined}>
                {productTitle || <span className="font-medium text-ink-400">Người mua chưa ghi mặt hàng</span>}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-px border-y border-ink-100 bg-ink-100 sm:grid-cols-4">
              <Fact label="Số lượng" value={buyer.quantity} />
              <Fact label="Giá mục tiêu" value={buyer.target_price} />
              <Fact label="Điều kiện giao hàng" value={buyer.incoterm} />
              <Fact label="Cảng đích / quốc gia" value={destination} />
              <Fact label="Ngày giao dự kiến" value={buyer.expected_ship_date ? formatDate(buyer.expected_ship_date) : null} className="col-span-2 sm:col-span-1" />
              <Fact label="Thanh toán" value={payment} className="col-span-2 sm:col-span-3" />
            </dl>
            <div className="px-4 py-4">
              <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-ink-500 uppercase">
                <MessageSquareQuote className="h-3.5 w-3.5" aria-hidden="true" />
                Quy cách / yêu cầu
              </p>
              {buyerRequest ? (
                <blockquote className="mt-2 space-y-2 rounded-lg border-l-4 border-brand-300 bg-ink-50 px-4 py-3 text-[13px] leading-6 break-words text-ink-800">
                  {/* Đoạn cách nhau bằng dòng trống thành từng khối, khỏi khoảng trắng dài; giữ xuống dòng trong đoạn. */}
                  {buyerRequest.split(/\n\s*\n/).map((part, i) => (
                    <p key={i} className="whitespace-pre-wrap">{part.trim()}</p>
                  ))}
                </blockquote>
              ) : (
                <p className="mt-1 text-[13px] text-ink-400">Người mua chưa ghi quy cách hay yêu cầu thêm.</p>
              )}
            </div>
            {buyerRfqs.length > 0 && (
              <div className="border-t border-ink-200 px-4 py-3">
                <p className="text-[11px] font-bold tracking-wide text-ink-500 uppercase">RFQ của người mua</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {rfqSummary.rfqs.map((r) => (
                    <li key={r.id}>
                      <Link href={`/crm/rfqs/${r.id}`} className="inline-flex items-center gap-2 rounded-lg border border-ink-200 px-2.5 py-1.5 text-[12px] hover:border-brand-300 hover:bg-brand-50">
                        <span className="font-mono font-semibold text-brand-700">{r.code}</span>
                        <span className={cx("rounded px-1.5 py-px text-[11px] font-semibold", RFQ_TONE_CLASS[r.tone])}>{r.statusText}</span>
                        {r.quotes > 0 && <span className="text-ink-600">{r.quotes} báo giá</span>}
                        <span className="text-ink-500">{formatDate(r.created_at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {buyer.notes && (
              <div className="border-t border-ink-200 bg-amber-50/50 px-4 py-3">
                <p className="mb-1 text-[11px] font-bold tracking-wide text-amber-700 uppercase">
                  Ghi chú nội bộ, không gửi ra ngoài
                </p>
                <p className="text-[13px] leading-relaxed whitespace-pre-wrap text-ink-700">
                  {buyer.notes}
                </p>
              </div>
            )}
            {buyer.next_action && (
              <div className="flex items-start gap-2 border-t border-ink-200 px-4 py-3">
                <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                <div>
                  <p className="text-[11px] font-bold tracking-wide text-ink-500 uppercase">
                    Việc tiếp theo
                  </p>
                  <p className="text-[13px] text-ink-800">{buyer.next_action}</p>
                  {buyer.next_action_date && (
                    <p className="text-[11.5px] text-ink-500">
                      Hạn: {formatDate(buyer.next_action_date)}
                    </p>
                  )}
                </div>
              </div>
            )}
          </Card>

          {/* Nhà cung cấp đã nhận RFQ của người mua (chỉ đọc). */}
          {outreach.length > 0 && (
            <Card>
              <div className="flex items-center gap-2 border-b border-ink-200 px-4 py-3">
                <Factory className="h-4 w-4 text-brand-700" />
                <h2 className="text-[15px] font-bold text-ink-900">Nhà cung cấp nhận RFQ</h2>
              </div>
              <ul className="space-y-2 p-4">
                {outreach.map((item) => (
                  <li key={`${item.rfq_id}-${item.supplier_id}`} className="rounded-lg border border-ink-200 p-3">
                    <Link href={`/crm/suppliers/${item.supplier_id}`} className="text-[13px] font-semibold text-brand-700 hover:underline">
                      {item.supplier_name}
                    </Link>
                    <p className="mt-1 text-[11.5px] text-ink-500">
                      <Link href={`/crm/rfqs/${item.rfq_id}`} className="font-mono text-brand-700 hover:underline">
                        {item.rfq_code}
                      </Link>
                      {` · ${rfqOutreachStatusLabel(item.status)} · ${formatDate(item.sent_to_supplier_at)}`}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        {/* Cột phải */}
        <div className="space-y-5">
          {/* Liên hệ người mua: bấm để gửi email / gọi; mạng xã hội chỉ hiện khi có. */}
          <Card>
            <div className="flex items-center gap-3 border-b border-ink-200 px-4 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                <UserRound className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-[15px] font-bold text-ink-900">{buyer.contact_name || "Người mua"}</h2>
                <p className="truncate text-[12px] text-ink-500">{buyer.company}</p>
              </div>
            </div>
            <dl className="divide-y divide-ink-100">
              <ContactRow icon={<Mail className="h-3.5 w-3.5" />} label="Email"
                value={buyer.email ? <a href={`mailto:${buyer.email}`} className="text-brand-700 hover:underline">{buyer.email}</a> : null} />
              <ContactRow icon={<Phone className="h-3.5 w-3.5" />} label="Điện thoại"
                value={buyer.phone ? <a href={`tel:${buyer.phone.replace(/[^\d+]/g, "")}`} className="text-brand-700 hover:underline">{buyer.phone}</a> : null} />
              <ContactRow icon={<Globe2 className="h-3.5 w-3.5" />} label="Quốc gia" value={buyer.country} />
              <ContactRow icon={<UserRound className="h-3.5 w-3.5" />} label="Sale phụ trách khách"
                value={buyer.owner} empty={<span className="font-semibold text-amber-700">Chưa có sale phụ trách</span>} />
              <ContactRow icon={<Tag className="h-3.5 w-3.5" />} label="Nguồn" value={buyerSourceLabel(buyer.source)} />
              <ContactRow icon={<Factory className="h-3.5 w-3.5" />} label="Loại hình"
                value={buyer.business_type ? BUSINESS_VI[buyer.business_type] ?? (buyer.business_type === "Other" ? "Khác" : buyer.business_type) : null} />
              <ContactRow icon={<Globe2 className="h-3.5 w-3.5" />} label="Website"
                value={buyer.website ? <a href={/^https?:\/\//i.test(buyer.website) ? buyer.website : `https://${buyer.website}`} target="_blank" rel="noreferrer" className="text-brand-700 hover:underline">{buyer.website}</a> : null} />
              {buyer.linkedin && <ContactRow icon={<Link2 className="h-3.5 w-3.5" />} label="LinkedIn" value={buyer.linkedin} />}
              {buyer.instagram && <ContactRow icon={<AtSign className="h-3.5 w-3.5" />} label="Instagram" value={buyer.instagram} />}
              <ContactRow icon={<CalendarClock className="h-3.5 w-3.5" />} label="Cập nhật" value={relativeTime(buyer.updated_at)} />
            </dl>
          </Card>

          {leadRatings.length > 0 && <Card>
            <div className="border-b border-ink-200 px-4 py-3">
              <h2 className="text-[15px] font-bold text-ink-900">Đánh giá lead từ nhà cung cấp</h2>
              <p className="mt-1 text-[12.5px] font-semibold text-ink-800">{leadRatingSummary(leadRatings)}</p>
              <p className="mt-1 text-[12px] leading-5 text-ink-600">{LEAD_RATING_STAFF_NOTE}</p>
            </div>
            <div className="max-h-[380px] overflow-y-auto p-3">
              <LeadRatingList ratings={leadRatings}
                supplierNames={new Map(suppliers.map((s) => [s.id, s.display_name ?? s.trade_name ?? s.name]))}
                rfqCodes={new Map(ratedRfqs.map((r) => [r.id, r.code]))} />
            </div>
          </Card>}

          {/* Nhật ký */}
          <Card>
            <div className="border-b border-ink-200 px-4 py-3">
              <h2 className="text-[15px] font-bold text-ink-900">Lịch sử &amp; ghi chú</h2>
            </div>
            <NoteBox buyerId={buyer.id} owner={buyer.owner} canManage={canManage} />
            {activities.length === 0 ? (
              <EmptyState icon={<Tag className="h-5 w-5" />} title="Chưa có hoạt động" />
            ) : (
              <ul className="max-h-[380px] divide-y divide-ink-100 overflow-y-auto">
                {activities.map((a) => (
                  <li key={a.id} className="px-4 py-2.5">
                    <p className="text-[12.5px] leading-snug text-ink-800">{a.message}</p>
                    <p className="mt-0.5 text-[11px] text-ink-400">
                      {relativeTime(a.created_at)}
                      {a.created_by ? ` · ${a.created_by}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Email đã gửi */}
          <Card>
            <div className="flex items-center justify-between border-b border-ink-200 px-4 py-3">
              <h2 className="text-[15px] font-bold text-ink-900">Email đã gửi</h2>
              <Link href="/crm/mail" className="text-[12px] font-semibold text-brand-700 hover:underline">
                Xem tất cả
              </Link>
            </div>
            {buyerEmails.length === 0 ? (
              <EmptyState
                icon={<Mail className="h-5 w-5" />}
                title="Chưa gửi email nào"
                sub="Thư nhân viên soạn cho người mua sẽ hiện ở đây."
              />
            ) : (
              <ul className="max-h-[380px] divide-y divide-ink-100 overflow-y-auto">
                {buyerEmails.map((e) => (
                  <li key={e.id} className="px-4 py-2.5">
                    <p className="truncate text-[12.5px] font-medium text-ink-800">{e.subject}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-400">
                      <span
                        className={cx(
                          "rounded px-1.5 py-px font-semibold",
                          e.status === "sent"
                            ? "bg-emerald-50 text-emerald-700"
                            : e.status === "failed"
                              ? "bg-red-50 text-red-700"
                              : "bg-amber-50 text-amber-700",
                        )}
                      >
                        {e.status === "sent" ? "đã gửi" : e.status === "failed" ? "lỗi" : "demo"}
                      </span>
                      <span>{e.direction === "buyer" ? "→ người mua" : "→ nhà cung cấp"}</span>
                      <span>· {relativeTime(e.created_at)}</span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

    </>
  );
}

function SummaryCell({
  label,
  value,
  sub,
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
}) {
  return (
    <div className="px-4 py-3">
      <p className="text-[11px] font-bold tracking-wide text-ink-500 uppercase">{label}</p>
      <div className="mt-1 text-[13.5px] text-ink-900">{value}</div>
      {sub && <p className="mt-0.5 truncate text-[11px] text-ink-400">{sub}</p>}
    </div>
  );
}

/** Một ô thông số đơn hàng: nhãn nhỏ, giá trị rõ; chưa có thì ghi chữ mờ thay vì gạch ngang. */
function Fact({
  label,
  value,
  className,
}: {
  label: string;
  value: string | null;
  className?: string;
}) {
  return (
    <div className={cx("bg-white px-4 py-3", className)}>
      <dt className="text-[11px] font-bold tracking-wide text-ink-500 uppercase">{label}</dt>
      <dd className={cx("mt-0.5 text-[13.5px] break-words", value ? "font-semibold text-ink-900" : "text-ink-400")}>
        {value || "Chưa có"}
      </dd>
    </div>
  );
}

function ContactRow({
  icon,
  label,
  value,
  empty,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  empty?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 px-4 py-2.5">
      <dt className="flex w-32 shrink-0 items-center gap-1.5 text-[12px] text-ink-500">
        <span className="text-ink-400" aria-hidden="true">{icon}</span>
        {label}
      </dt>
      <dd className="min-w-0 flex-1 text-[13px] break-words text-ink-800">
        {value || empty || <span className="text-ink-400">Chưa có</span>}
      </dd>
    </div>
  );
}
