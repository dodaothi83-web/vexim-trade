import { VeximDocumentIcon } from "@/components/brand/vexim-icons";
import { approvedL2Scope } from "@/lib/verification-status";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Anchor,
  Banknote,
  Boxes,
  Building2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Globe2,
  Eye,
  MapPin,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Send,
  ShieldCheck,
  Star,
  UserRound,
  Users,
} from "lucide-react";

import { listBuyersWithSupplier } from "@/lib/queries";
import { getStore } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { roleLabel, supplierTypeLabel, statusMeta } from "@/lib/supplier";
import { CRM_PRODUCTS_PAGE_SIZE, orderCrmProducts, paginateCrmProducts } from "@/lib/crm/product-list";
import { MediaGallery, MediaThumb } from "@/components/media-gallery";
import { Breadcrumbs, Badge, Card, EmptyState, cx, formatDate, formatMoney } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { presenceKey, readPresence } from "@/lib/chat/presence";
import { daysSinceSeen, lastSeenAgo } from "@/lib/supplier-portal/inactivity-core";
import { StageBadge } from "@/components/stage-select";
import { DeleteSupplierButton } from "@/components/supplier-actions";
import { VerifiedAttributeBadge } from "@/components/verified-attribute-badge";
import { VerifiedCoverSeal } from "@/components/verified-badge";
import { isBusinessVerified } from "@/lib/verification-attributes";
import { VerificationPanel } from "./verification-panel";
import { SupplierAccountControls } from "./account-controls";
import { SupplierPlanControls } from "./plan-controls";
import { CrmCompanyAplusReview } from "./company-aplus-review";
import { supplierPlanRules } from "@/lib/supplier-plans";
import { COMPANY_APLUS_ID, readAplusModules } from "@/lib/products/aplus";
import { effectiveSupplierPlan, isSupplierPlan } from "@/lib/supplier-plans";
import { isRenewalNote, requestedPlanOf } from "@/lib/supplier-services";
import { readPlanCatalog } from "@/lib/supplier-plan-catalog";
import { requireSupplierInScope } from "@/lib/auth/supplier-access";
import { canDecideSupplierRole } from "@/lib/auth/supplier-scope";
import { ownerScopeOf } from "@/lib/auth/scope";
import { ownerCandidates } from "@/lib/crm/supplier-owner-rules";
import { SupplierOwnerCard } from "../owner-controls";
import { publicMediaUrl } from "@/lib/media/public-url";

export const dynamic = "force-dynamic";

const RFQ_MATCH_LABELS: Record<string, string> = {
  proposed: "Đã khớp, chờ gửi",
  sent_to_supplier: "Đã gửi nhà cung cấp",
  quoted: "Đã có báo giá",
  declined: "Nhà cung cấp từ chối",
  no_response: "Không phản hồi",
  presented_to_buyer: "Đã trình người mua",
  selected: "Người mua chọn",
  not_selected: "Không được chọn",
};

function SectionHead({ icon: Icon, title, sub, action }: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  sub?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <span>
          <h2 className="text-base font-bold leading-6 text-ink-900">{title}</h2>
          {sub && <p className="mt-0.5 text-[13px] leading-5 text-ink-500">{sub}</p>}
        </span>
      </div>
      {action}
    </div>
  );
}

export default async function SupplierDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ slug: id }, sp] = await Promise.all([params, searchParams]);
  const requestedPage = Number(sp.page ?? "1");
  const activeTab = sp.tab === "review" ? "review" : "overview";
  const session = await requirePagePermission("suppliers.view", "/crm/dashboard");
  const canManage = hasPermission(session.role, "suppliers.manage");
  const canPublish = hasPermission(session.role, "suppliers.publish");
  const canManageProducts = hasPermission(session.role, "products.manage");
  const canSeeInternal = hasPermission(session.role, "media.internal");
  const canInspect = hasPermission(session.role, "verifications.inspect");
  const canViewReviews = hasPermission(session.role, "verifications.view");
  const canSeeBuyers = hasPermission(session.role, "buyers.view");
  const canSeeRfqs = hasPermission(session.role, "rfq.view");

  const store = getStore();
  const supplier = await store.getSupplier(id);
  if (!supplier) notFound();
  // Kinh doanh chỉ mở được nhà cung cấp mình phụ trách.
  await requireSupplierInScope(session, supplier.id);
  const canAssignOwner = hasPermission(session.role, "suppliers.assign");

  const [buyers, products, staffUsers] = await Promise.all([
    canSeeBuyers ? listBuyersWithSupplier(ownerScopeOf(session)) : Promise.resolve([]),
    store.listProductsBySupplier(id),
    store.listUsers().catch((error) => { console.error("[supplier-owner] cannot load staff", error); return []; }),
  ]);
  const ownerCandidatesList = ownerCandidates(staffUsers).map((u) => ({ id: u.id, name: u.name?.trim() || u.email }));
  const ownerUser = supplier.owner_user_id ? staffUsers.find((u) => u.id === supplier.owner_user_id) ?? null : null;
  const ownerActive = !!ownerUser && ownerCandidatesList.some((u) => u.id === ownerUser.id);
  const [supplierMedia, productMedia, verifications, requests] = await Promise.all([
    store.listMedia("supplier", id),
    store.listMediaForProducts(products.map((p) => p.id)),
    store.listVerifications(id),
    store.listSupplierVerificationRequests(id).catch((error) => { console.error("[supplier-requests] migration/query failed", error); return []; }),
  ]);
  // Ảnh đại diện cho từng sản phẩm (ưu tiên ảnh chia sẻ cho khách mua, chưa hết hạn)
  const thumbByProduct = new Map<string, typeof productMedia[number]>();
  for (const m of productMedia) {
    if (!m.product_id || m.kind !== "image" || m.audience !== "buyer") continue;
    if (!thumbByProduct.has(m.product_id)) thumbByProduct.set(m.product_id, m);
  }
  // Yêu cầu nâng gói còn "Mới": hiện ngay trên ô chọn gói để mở gói trong một bước.
  const upgradeRequest = (await store.listSupplierServiceRequests({ supplierId: supplier.id, status: "submitted", limit: 10 })
    .catch((error) => { console.error("[supplier-plan] cannot read upgrade request", error); return []; }))
    .find((r) => r.service_key === "plan_upgrade") ?? null;
  const accountUser = await store.getUserBySupplierId(id).catch((error) => {
    console.error("[supplier-account] cannot read linked account", error);
    return null;
  });
  const rfqMatches = canSeeRfqs
    ? await store.listRfqMatchesBySupplier(id).catch((error) => {
        console.error("[supplier-rfqs] cannot list matches", error);
        return [];
      })
    : [];
  const rfqRows = (await Promise.all(
    rfqMatches.slice(0, 8).map(async (match) => {
      const rfq = await store.getRfq(match.rfq_id).catch(() => null);
      return rfq ? { match, rfq } : null;
    }),
  )).filter((row): row is { match: (typeof rfqMatches)[number]; rfq: NonNullable<Awaited<ReturnType<typeof store.getRfq>>> } => row !== null);
  const buyerById = new Map(buyers.map((b) => [b.id, b]));
  const attached = buyers.filter((b) => b.supplier_id === id);
  const active = attached.filter((b) => !["completed", "lost"].includes(b.stage));
  const st = statusMeta(supplier.status);
  const approvedLevels = verifications.filter((v) => v.status === "approved").map((v) => v.target_level);
  const displayName = supplier.display_name || supplier.name;
  // profile_image/cover_image lưu đường dẫn trong kho tệp, phải chuyển thành URL công khai mới hiển thị được.
  const supplierImageUrl = (path: string) => (path.startsWith("http") ? path : publicMediaUrl(path));
  const coverUrl = supplier.cover_image ? supplierImageUrl(supplier.cover_image) : null;
  const avatarUrl = supplier.profile_image ? supplierImageUrl(supplier.profile_image) : null;
  // Lần cuối nhà cung cấp mở cổng hoặc chat (để nhân viên biết ai lâu không vào mà liên hệ).
  const seenAt = supplier.onboarding_status === "approved"
    ? (await readPresence(store, [presenceKey.supplier(supplier.id)]))[presenceKey.supplier(supplier.id)] ?? null
    : null;
  const lastSeenLabel = supplier.onboarding_status === "approved" ? `Truy cập gần nhất: ${lastSeenAgo(daysSinceSeen(seenAt))}` : null;
  const typeLabel = supplier.onboarding_status === "not_started" ? "Chưa khai loại hình" : supplier.supplier_type ? supplierTypeLabel(supplier.supplier_type) : roleLabel(supplier.role);
  const orderedProducts = orderCrmProducts(products);
  const {
    visibleRows: visibleProducts,
    currentPage: productPage,
    pageCount: productPageCount,
    firstRow: firstProduct,
    lastRow: lastProduct,
  } = paginateCrmProducts(orderedProducts, requestedPage);
  const productPageHref = (nextPage: number) =>
    `${nextPage > 1 ? `/crm/suppliers/${id}?page=${nextPage}` : `/crm/suppliers/${id}`}#supplier-products`;
  const detailTabs = [
    { key: "overview", label: "Tổng quan", href: `/crm/suppliers/${id}` },
    { key: "review", label: "Xét duyệt nhà cung cấp", href: `/crm/suppliers/${id}?tab=review` },
  ] as const;

  return (
    <>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs
            items={[{ label: "Nhà cung cấp", href: "/crm/suppliers" }, { label: supplier.name }]}
          />
        }
        title={supplier.name}
        sub={[supplier.trade_name, typeLabel, supplier.province, lastSeenLabel]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <>
            {canManage && (
              <>
                <Link href={`/crm/suppliers/${id}/edit`} className="btn btn-ghost">
                  <Pencil className="h-4 w-4" />
                  Sửa
                </Link>
                {hasPermission(session.role, "suppliers.delete") && (
                  <DeleteSupplierButton supplierId={id} name={supplier.name} linked={attached.length} />
                )}
              </>
            )}
          </>
        }
      />

      {/* Không cắt khung ngoài (overflow-hidden) để bảng chi tiết của nhãn Verified mở ra được; chỉ
          phần ảnh bìa bo góc trên và cắt ảnh. */}
      <section className="card mb-4" aria-label="Tổng quan nhà cung cấp">
        <div className="relative h-32 overflow-hidden rounded-t-[var(--radius-card)] bg-gradient-to-r from-ink-900 via-brand-800 to-brand-700 sm:h-40">
          {coverUrl && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-r from-ink-900/50 to-transparent" />
            </>
          )}
          <span className={"absolute left-5 top-5 rounded-full px-3 py-1 text-xs font-semibold " + st.badge}>{st.label}</span>
          <VerifiedCoverSeal levels={approvedLevels} />
        </div>
        <div className="relative px-5 pb-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
            <div className="-mt-9 flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-4 border-white bg-brand-600 text-3xl font-black text-white shadow-sm sm:-mt-11 sm:h-24 sm:w-24">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
              ) : displayName.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1 lg:pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="break-words text-xl font-black tracking-tight text-ink-900 sm:text-2xl">{displayName}</h2>
                {/* Cùng nhãn "Verified ✓" như thẻ sản phẩm (di chuột/chạm xem thuộc tính đã xác thực). Chưa
                    xác thực doanh nghiệp thì thẻ công khai không có nhãn; ở CRM hiện "Chưa xác thực" để nhân viên thấy. */}
                {isBusinessVerified(approvedLevels)
                  ? <VerifiedAttributeBadge levels={approvedLevels} l2Scope={approvedL2Scope(verifications)} align="left" size="header" />
                  : <span className="inline-flex items-center rounded-full bg-ink-50 px-3 py-1 text-[13px] font-semibold text-ink-600 ring-1 ring-ink-200">Chưa xác thực</span>}
              </div>
              <p className="mt-1 text-sm text-ink-600">
                {[supplier.trade_name, typeLabel, supplier.province, supplier.founded_year ? `Thành lập ${supplier.founded_year}` : null, typeof supplier.employees === "number" && supplier.employees > 0 ? `${supplier.employees} nhân viên` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-[13px]">
                {supplier.phone && (
                  <a href={`tel:${supplier.phone}`} className="inline-flex items-center gap-1.5 rounded-full bg-ink-50 px-3 py-1.5 font-medium text-ink-700 ring-1 ring-ink-200 transition hover:bg-brand-50 hover:text-brand-800">
                    <Phone className="h-3.5 w-3.5" /> {supplier.phone}
                  </a>
                )}
                {supplier.email && (
                  <a href={`mailto:${supplier.email}`} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-ink-50 px-3 py-1.5 font-medium text-ink-700 ring-1 ring-ink-200 transition hover:bg-brand-50 hover:text-brand-800">
                    <Mail className="h-3.5 w-3.5" /> <span className="truncate">{supplier.email}</span>
                  </a>
                )}
                {supplier.zalo && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-50 px-3 py-1.5 font-medium text-ink-700 ring-1 ring-ink-200">
                    <MessageCircle className="h-3.5 w-3.5" /> Zalo {supplier.zalo}
                  </span>
                )}
                {supplier.website && (
                  <a href={supplier.website.startsWith("http") ? supplier.website : `https://${supplier.website}`} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-ink-50 px-3 py-1.5 font-medium text-ink-700 ring-1 ring-ink-200 transition hover:bg-brand-50 hover:text-brand-800">
                    <Globe2 className="h-3.5 w-3.5" /> <span className="truncate">{supplier.website}</span>
                  </a>
                )}
              </div>
            </div>
            <dl className="grid shrink-0 grid-cols-2 gap-x-8 gap-y-3 lg:pt-3">
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-500">Sản phẩm</dt>
                <dd className="mt-0.5 text-lg font-black leading-6 text-ink-900">{products.length}</dd>
              </div>
              {canSeeBuyers && (
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-500">Đơn đang chạy</dt>
                  <dd className="mt-0.5 text-lg font-black leading-6 text-ink-900">{active.length}<span className="text-xs font-semibold text-ink-400"> / {attached.length} tổng</span></dd>
                </div>
              )}
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-500">Lead time</dt>
                <dd className="mt-0.5 text-lg font-black leading-6 text-ink-900">{supplier.lead_time_days ? `${supplier.lead_time_days} ngày` : "Chưa khai"}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-500">Đánh giá</dt>
                <dd className="mt-1 flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star
                      key={n}
                      className={cx(
                        "h-4 w-4",
                        n <= (supplier.rating ?? 0) ? "fill-amber-400 text-amber-400" : "text-ink-200",
                      )}
                    />
                  ))}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <div className="mb-4 overflow-x-auto border-b border-ink-200">
        <nav className="flex min-w-max gap-1" aria-label="Phần hồ sơ nhà cung cấp">
          {detailTabs.map((tab) => (
            <Link
              key={tab.key}
              href={tab.href}
              aria-current={activeTab === tab.key ? "page" : undefined}
              className={cx(
                "border-b-2 px-4 py-2.5 text-sm font-semibold transition",
                activeTab === tab.key ? "border-brand-600 text-brand-800" : "border-transparent text-ink-500 hover:border-ink-300 hover:text-ink-800",
              )}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
      </div>

      {activeTab === "review" ? (
        <div id="supplier-review" className="scroll-mt-24">
          {canViewReviews && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm">
              <p className="text-ink-700">
                <Link href={`/crm/suppliers/${id}/audit/documents`} className="font-bold text-brand-800 underline">Xác thực doanh nghiệp & chứng nhận (xét riêng)</Link>
                <span className="mt-0.5 block text-[13px] text-ink-600 sm:inline sm:before:content-['·_']">Chứng nhận được xét riêng; AI quét đơn vị đứng tên và ngày hết hạn, tự nhắc nhà cung cấp trước 60 / 30 / 7 / 1 ngày.</span>
              </p>
            </div>
          )}
          <VerificationPanel
            supplierId={id}
            supplierType={supplier.supplier_type}
            verifications={verifications}
            requests={requests}
            canInspect={canInspect}
            canViewReviews={canViewReviews}
            onboardingStatus={supplier.onboarding_status}
            onboardingNote={supplier.onboarding_note}
            supplierStatus={supplier.status}
            autoPublishL1={!!supplier.auto_publish_after_l1}
            canManage={canManage}
            canDecideOnboarding={canManage && canDecideSupplierRole(session.role)}
            canPublish={canPublish}
          />
        </div>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_330px]">
        <div className="min-w-0 space-y-4">
          {canSeeRfqs && (
            <Card className="p-5">
              <SectionHead icon={Send} title="RFQ đã gửi cho nhà cung cấp này" sub="Các yêu cầu báo giá trong hệ thống RFQ đã khớp với nhà cung cấp này." />
              {rfqRows.length === 0 ? (
                <EmptyState
                  icon={<Send className="h-5 w-5" />}
                  title="Chưa có RFQ nào"
                  sub="Khi một RFQ được khớp với nhà cung cấp này, RFQ sẽ hiện ở đây kèm trạng thái xử lý."
                />
              ) : (
                <ul className="divide-y divide-ink-100">
                  {rfqRows.map(({ match, rfq }) => {
                    const rfqBuyer = buyerById.get(rfq.buyer_id);
                    return (
                      <li key={match.id}>
                        <Link href={`/crm/rfqs/${rfq.id}`} className="block rounded-lg px-2 py-3 transition hover:bg-brand-50/40">
                          <span className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[13.5px] font-bold text-brand-800">{rfq.code}</span>
                            <Badge className="bg-ink-100 text-ink-600">{RFQ_MATCH_LABELS[match.status] ?? match.status}</Badge>
                          </span>
                          <span className="mt-0.5 block truncate text-[13px] font-medium text-ink-800">{rfq.product_text}</span>
                          <span className="mt-0.5 block truncate text-[11.5px] text-ink-500">
                            {[
                              rfqBuyer?.company ?? null, // Staff CRM view, not the supplier portal.
                              rfq.quantity ? `${rfq.quantity} ${rfq.unit ?? ""}`.trim() : null,
                              rfq.destination_country,
                              formatDate(rfq.created_at),
                            ].filter(Boolean).join(" · ")}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
              {rfqMatches.length > 8 && <p className="mt-2 text-xs text-ink-500">Đang hiển thị 8 RFQ gần nhất trong tổng số {rfqMatches.length} RFQ.</p>}
            </Card>
          )}

          {canSeeBuyers && (
            <Card className="p-5">
              <SectionHead
                icon={Users}
                title="Đơn hàng đang giao cho nhà cung cấp này"
                sub={`Tổng giá trị ${formatMoney(attached.reduce((sum, b) => sum + (b.deal_value ?? 0), 0))}`}
              />
              {attached.length === 0 ? (
                <EmptyState
                  icon={<ShieldCheck className="h-5 w-5" />}
                  title="Chưa có đơn nào gắn nhà cung cấp này"
                  sub="Vào trang người mua hoặc pipeline, chọn nhà cung cấp ở cột “Nhà cung cấp” để gắn."
                />
              ) : (
                <ul className="divide-y divide-ink-100">
                  {attached.map((b) => (
                    <li key={b.id}>
                      <Link
                        href={`/crm/buyers/${b.id}`}
                        className="flex flex-wrap items-center gap-3 rounded-lg px-2 py-3 transition hover:bg-brand-50/40"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-semibold text-ink-900">
                            {b.company}
                          </span>
                          <span className="mt-0.5 block truncate text-[11.5px] text-ink-500">
                            {b.product || "Chưa rõ sản phẩm"} · {b.quantity || "chưa rõ số lượng"}
                          </span>
                        </span>
                        <span className="font-mono text-[13px] font-bold tabular-nums text-ink-800">
                          {formatMoney(b.deal_value)}
                        </span>
                        <StageBadge stage={b.stage} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 rounded-xl bg-ink-50 px-3.5 py-2.5 text-[11.5px] leading-5 text-ink-500">
                <ShieldCheck className="mr-1 inline h-3 w-3" />
Chỉ nhân viên CRM thấy danh sách này. Chỉ nhà cung cấp được chọn trong RFQ đích danh mới thấy liên hệ người mua đã đồng ý chia sẻ. RFQ chung chỉ lộ liên hệ khi chính người mua chia sẻ với nhà cung cấp đó.
              </p>
            </Card>
          )}

          <CrmCompanyAplusReview supplierId={supplier.id} canManage={canManage}
            visible={supplierPlanRules(supplier).premiumStorefront}
            modules={readAplusModules(supplier.company_aplus, { supplierId: supplier.id, productId: COMPANY_APLUS_ID })} />

          <section id="supplier-products" className="card scroll-mt-24 p-5">
            <SectionHead
              icon={Boxes}
              title={`Sản phẩm (${products.length})`}
              sub="Chỉ hiển thị thông tin cơ bản. Chọn Xem hoặc Sửa để mở toàn bộ hồ sơ."
              action={canManageProducts ? (
                <Link href={`/crm/suppliers/${id}/products/new`} className="btn btn-primary">
                  <Plus className="h-4 w-4" />
                  Thêm sản phẩm
                </Link>
              ) : undefined}
            />
            {products.length === 0 ? (
              <EmptyState
                icon={<Boxes className="h-5 w-5" />}
                title="Chưa có hồ sơ sản phẩm"
                sub="Thêm hồ sơ sản phẩm để bắt đầu so khớp RFQ."
                action={
                  canManageProducts ? (
                    <Link href={`/crm/suppliers/${id}/products/new`} className="btn btn-primary">
                      Thêm sản phẩm đầu tiên
                    </Link>
                  ) : null
                }
              />
            ) : (
              <>
                <ul className="divide-y divide-ink-100">
                  {visibleProducts.map((pr) => (
                    <li key={pr.id} className="flex flex-wrap items-center gap-3 py-3">
                      <div className="flex min-w-[190px] flex-1 items-center gap-3">
                        <MediaThumb asset={thumbByProduct.get(pr.id) ?? null} size="h-12 w-12" />
                        <div className="min-w-0">
                          <Link
                            href={`/crm/products/${pr.id}/edit`}
                            title={pr.name}
                            className="block truncate text-[14px] font-bold text-ink-900 hover:text-brand-700 hover:underline"
                          >
                            {pr.name}
                          </Link>
                          <p className="mt-0.5 truncate text-[12px] text-ink-500">{pr.category || "Khác"}</p>
                        </div>
                      </div>
                      <div className="ml-auto flex flex-wrap items-center gap-2">
                        {pr.supplier_review_status === "pending" ? (
                          <Badge className="bg-amber-100 text-amber-900">Chờ Vexim kiểm tra</Badge>
                        ) : pr.supplier_review_status === "changes_requested" ? (
                          <Badge className="bg-orange-50 text-orange-800">Chờ nhà cung cấp sửa</Badge>
                        ) : pr.supplier_review_status === "paused" ? (
                          <Badge className="bg-slate-200 text-slate-800">Nhà cung cấp đã tạm ẩn</Badge>
                        ) : pr.ready_for_buyer ? (
                          <Badge className="bg-emerald-50 text-emerald-700">Sẵn sàng gửi người mua</Badge>
                        ) : null}
                        <Link href={`/crm/products/${pr.id}/edit`} className="btn btn-ghost px-2.5 py-1.5 text-[12px]">
                          <Eye className="h-3.5 w-3.5" /> Xem
                        </Link>
                        {canManageProducts && (
                          <Link href={`/crm/products/${pr.id}/edit`} className="btn btn-soft px-2.5 py-1.5 text-[12px]">
                            <Pencil className="h-3.5 w-3.5" /> Review sản phẩm
                          </Link>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 pt-3">
                  <p className="text-[11.5px] text-ink-500">Hiển thị {firstProduct}-{lastProduct} trong {products.length} sản phẩm. Mỗi trang tối đa {CRM_PRODUCTS_PAGE_SIZE} sản phẩm.</p>
                  {productPageCount > 1 && <nav aria-label="Phân trang sản phẩm của nhà cung cấp" className="flex items-center gap-2">
                    {productPage > 1 && <Link href={productPageHref(productPage - 1)} className="btn btn-ghost px-2.5 py-1.5" aria-label="Trang sản phẩm trước">
                      <ChevronLeft className="h-4 w-4" /> Trước
                    </Link>}
                    <span className="min-w-[84px] text-center text-[12px] text-ink-600" aria-current="page">Trang {productPage} / {productPageCount}</span>
                    {productPage < productPageCount && <Link href={productPageHref(productPage + 1)} className="btn btn-ghost px-2.5 py-1.5" aria-label="Trang sản phẩm sau">
                      Sau <ChevronRight className="h-4 w-4" />
                    </Link>}
                  </nav>}
                </div>
              </>
            )}
          </section>

          <MediaGallery
            items={supplierMedia}
            title="Kho ảnh & tài liệu chung của nhà cung cấp"
            scopeHint={"Chỉ tệp lưu trong hồ sơ chung. Bằng chứng kiểm tra giấy tờ, xác thực nhà máy và giao hàng nằm ở từng bước kiểm." + " Tệp ở đây không được AI phân tích."}
            showInternal={canSeeInternal}
            manageHref={canManage ? `/crm/suppliers/${id}/edit` : undefined}
            emptyHint="Chưa có tệp chung. Thêm ở trang Sửa, hoặc vào từng bước kiểm để đính kèm bằng chứng."
          />
        </div>

        <aside className="space-y-4 xl:sticky xl:top-6">
          <SupplierOwnerCard
            supplierId={id}
            ownerId={supplier.owner_user_id ?? null}
            ownerName={ownerUser ? (ownerUser.name?.trim() || ownerUser.email) : null}
            ownerActive={ownerActive}
            assignedAt={ownerActive && supplier.owner_assigned_at ? formatDate(supplier.owner_assigned_at) : ""}
            staff={canAssignOwner ? ownerCandidatesList : []}
            canAssign={canAssignOwner}
          />
          <div id="plan" className="scroll-mt-24"><Card className="p-4">
            <SectionHead icon={UserRound} title="Gói thành viên" />
            <SupplierPlanControls
              supplierId={id}
              storedPlan={isSupplierPlan(supplier.plan) ? supplier.plan : "basic"}
              effectivePlan={effectiveSupplierPlan(supplier)}
              expiresOn={supplier.plan_expires_at ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(supplier.plan_expires_at)) : ""}
              expired={(supplier.plan ?? "basic") !== "basic" && effectiveSupplierPlan(supplier) === "basic"}
              productCount={products.filter((p) => p.supplier_id === id).length}
              canManage={canManage}
              catalog={await readPlanCatalog()}
              request={upgradeRequest ? { plan: requestedPlanOf(upgradeRequest.note), renewal: isRenewalNote(upgradeRequest.note), reference: upgradeRequest.reference, createdAt: upgradeRequest.created_at } : null}
            />
          </Card></div>
          <Card className="p-4">
            <SectionHead icon={UserRound} title="Tài khoản cổng nhà cung cấp" />
            <p className="text-sm leading-6 text-ink-600">{accountUser
              ? "Tài khoản đăng nhập đang gắn với hồ sơ này. Nhà cung cấp dùng tài khoản để vào cổng, bổ sung hồ sơ và quản lý sản phẩm." + " Khi đã có email của doanh nghiệp, bàn giao ở mục bên dưới."
              : "Hồ sơ này chưa có tài khoản đăng nhập. Nhà cung cấp chưa thể tự quản lý hồ sơ và sản phẩm trên cổng." + " Cần cấp tài khoản hoặc để họ tự đăng ký."}</p>
            <SupplierAccountControls
              supplierId={id}
              defaultEmail={supplier.email ?? ""}
              defaultName={supplier.contact_name ?? ""}
              account={accountUser ? {
                email: accountUser.email,
                isActive: accountUser.is_active,
                lastLoginLabel: accountUser.last_login_at ? formatDate(accountUser.last_login_at) : "Chưa đăng nhập lần nào",
                createdLabel: formatDate(accountUser.created_at),
              } : null}
              canProvision={canManage && canDecideSupplierRole(session.role)}
              canHandOver={canManage && canDecideSupplierRole(session.role)}
            />
          </Card>

          <Card className="overflow-hidden">
            <div className="p-4 pb-0">
              <SectionHead icon={VeximDocumentIcon} title="Hồ sơ doanh nghiệp" />
            </div>
            <ul className="divide-y divide-ink-100">
              <Row icon={<UserRound className="h-3.5 w-3.5" />} label="Người liên hệ" value={[supplier.contact_name, supplier.contact_title].filter(Boolean).join(" · ")} />
              <Row icon={<Mail className="h-3.5 w-3.5" />} label="Email" value={supplier.email} />
              <Row icon={<Phone className="h-3.5 w-3.5" />} label="Điện thoại / Zalo" value={[supplier.phone, supplier.zalo].filter(Boolean).join(" · ")} />
              <Row icon={<Globe2 className="h-3.5 w-3.5" />} label="Website" value={supplier.website} />
              <Row icon={<MapPin className="h-3.5 w-3.5" />} label="Địa chỉ" value={[supplier.address, supplier.province, supplier.country].filter(Boolean).join(", ")} />
              <Row icon={<Anchor className="h-3.5 w-3.5" />} label="Thị trường" value={supplier.markets} />
              <Row icon={<FileText className="h-3.5 w-3.5" />} label="Mã số thuế" value={supplier.tax_id} />
              <Row icon={<Banknote className="h-3.5 w-3.5" />} label="Thanh toán" value={supplier.payment_terms} />
              <Row icon={<Clock className="h-3.5 w-3.5" />} label="Mặt hàng" value={supplier.products} />
            </ul>
            {supplier.notes && (
              <div className="border-t border-ink-200 bg-amber-50/50 px-4 py-3">
                <p className="mb-1 text-[11px] font-bold tracking-wide text-amber-700 uppercase">Ghi chú nội bộ</p>
                <p className="text-[13px] leading-relaxed whitespace-pre-wrap text-ink-700">{supplier.notes}</p>
              </div>
            )}
            {!supplier.email && (
              <div className="border-t border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] leading-5 text-amber-900">
                Nhà cung cấp chưa có email nên <strong>không nhận được</strong> thông báo tiến độ tự động. Hãy bổ
                sung email ở nút “Sửa”.
              </div>
            )}
          </Card>
        </aside>
        </div>
      )}
    </>
  );
}

function Row({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | null;
}) {
  return (
    <li className="flex items-start gap-2.5 px-4 py-2.5">
      <span className="mt-0.5 shrink-0 text-ink-400">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-bold tracking-wide text-ink-500 uppercase">
          {label}
        </span>
        <span className="block text-[13px] break-words text-ink-800">
          {value || <span className="text-ink-300">Chưa có</span>}
        </span>
      </span>
    </li>
  );
}
