import { supportHasUnread } from "@/lib/chat/support-core";
import { countPaidPlansExpiring } from "@/lib/supplier-portal/plan-expiry-server";
import { sourcingStore } from "@/lib/sourcing/store";
import { rfqChannel, UNCLAIMED_RFQ_STATUSES } from "@/lib/rfq/channel";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";

import { dataStatus, getStore } from "@/lib/db";
import { supabaseProbe } from "@/lib/db";
import { emailMode } from "@/lib/config";
import { requireSession } from "@/lib/auth/session";
import { hasPermission, permissionsFor } from "@/lib/auth/permissions";
import { isOwnedBy, ownerScopeOf } from "@/lib/auth/scope";
import { loadMailboxData } from "@/lib/mail/mailbox-access";
import { Sidebar } from "@/components/sidebar";
import { sponsoredRequestStore } from "@/lib/sponsored/requests";
import { CrmTopbar } from "@/components/crm-topbar";
import { filterOwnedSuppliers, isSupplierScopedRole } from "@/lib/auth/supplier-scope";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  // Chưa đăng nhập thì đưa về /login (mọi trang trong nhóm này đều được bảo vệ)
  const session = await requireSession();
  if (session.role === "supplier") redirect("/supplier/portal");

  // Thử Supabase một lần thật nhẹ để biết có kết nối được hay không
  try {
    await supabaseProbe();
  } catch {
    /* bỏ qua */
  }

  // Badge chưa đọc ở menu Hộp thư. Phải đếm trên ĐÚNG tập thư mà trang /mail hiển thị
  // (loadMailboxData), nếu không nhân viên nhận thông báo "có thư mới" rồi mở ra thấy
  // danh sách trống — lỗi từng xảy ra vì badge đếm thư của cả đội, còn danh sách thì lọc theo người phụ trách.
  const canViewMail = permissionsFor(session.role).includes("mail.view");
  const mailbox = canViewMail ? await loadMailboxData(session).catch(() => null) : null;
  // Chỉ đếm thư của liên hệ đã biết; thư người gửi lạ nằm ở mục "Chưa xác định" và báo cáo hằng ngày.
  const unreadMail = mailbox ? mailbox.unreadKnown : 0;

  // Buyer mới (giai đoạn lead) trong phạm vi của người dùng — badge ở menu Buyer
  let newBuyers = 0;
  if (permissionsFor(session.role).includes("buyers.view")) {
    const scope = ownerScopeOf(session);
    const buyers = mailbox?.buyers ?? (await getStore().listBuyers().catch(() => []));
    newBuyers = buyers.filter((b) => (b.stage ?? "lead") === "lead" && isOwnedBy(b.owner, scope)).length;
  }

  // Badge việc đang chờ ở các khu vực chính. Đếm bằng truy vấn head-count, không tải cả bảng.
  const store = getStore();
  const canSuppliers = hasPermission(session.role, "suppliers.view");
  const canProducts = hasPermission(session.role, "products.view");
  const canReviews = hasPermission(session.role, "verifications.view");
  // Đếm hỏng thì vẫn chạy trang, nhưng phải để lại dấu vết: trước đây lỗi bị nuốt
  // thành 0 nên huy hiệu im lặng biến mất mà không ai biết vì sao.
  const countOrZero = async (label: string, work: () => Promise<number>) => {
    try {
      return await work();
    } catch (error) {
      console.error(`[crm] đếm việc chờ cho huy hiệu "${label}" thất bại`, error);
      return 0;
    }
  };
  const canViewSponsored = hasPermission(session.role, "sponsored.view");
  const requestStore = canViewSponsored ? sponsoredRequestStore() : null;
  const countSponsoredRequests = async (): Promise<number | null> => {
    if (!canViewSponsored) return 0;
    if (!requestStore) return null;
    try {
      const actor = await requestStore.getUser(session.uid);
      if (!actor?.is_active || actor.role !== session.role || actor.email.trim().toLowerCase() !== session.email.trim().toLowerCase() ||
          !hasPermission(actor.role, "sponsored.view")) return null;
      return await requestStore.countNewSponsoredRequests();
    } catch (error) {
      console.error("[crm] không đếm được yêu cầu đẩy sản phẩm", error);
      return null; // unknown is not zero; the menu shows a warning instead
    }
  };
  // Kinh doanh chỉ đếm việc của nhà cung cấp mình phụ trách, khớp với danh sách họ thấy.
  const scopedSuppliers = isSupplierScopedRole(session.role)
    ? filterOwnedSuppliers(session, await store.listSuppliers().catch((error) => {
        console.error("[crm] không đọc được nhà cung cấp để đếm huy hiệu", error);
        return [];
      }))
    : null;
  const badgeScope = scopedSuppliers ? scopedSuppliers.map((s) => s.id) : null;
  const [pendingSuppliers, pendingProductContent, pendingReviews, pendingSubmissions, pendingCertificates, pendingSponsoredRequests] = await Promise.all([
    canSuppliers ? countOrZero("nhà cung cấp", () => store.countSupplierAccountsPending(badgeScope)) : 0,
    canProducts ? countOrZero("sản phẩm", () => store.countProductsPendingReview(badgeScope)) : 0,
    canReviews ? countOrZero("đợt kiểm", () => store.countReviewsAwaitingApproval(badgeScope)) : 0,
    canReviews ? countOrZero("hồ sơ tự gửi", () => store.countSubmissionsPendingReview(badgeScope)) : 0,
    canReviews ? countOrZero("giấy chứng nhận", () => store.countCertificatesPendingReview(badgeScope)) : 0,
    countSponsoredRequests(),
  ]);
  const pendingProducts = pendingProductContent;
  // Tài khoản đăng ký mà chưa nộp hồ sơ là việc đang chờ phía nhà cung cấp, đếm riêng, chỉ người
  // xem được mọi nhà cung cấp mới thấy (chưa có người phụ trách).
  const waitingSupplierSignups = canSuppliers && !badgeScope
    ? await countOrZero("tài khoản chưa nộp hồ sơ", () => store.countSupplierLoginsWithoutProfile()) : 0;

  // RFQ chung (không chọn nhà cung cấp) cần Vexim ghép nên đếm ở Tìm nguồn, không ở RFQ.
  const pendingRouting = hasPermission(session.role, "rfq.view")
    ? await store.listPendingRfqRouting().catch((error) => { console.error("[crm] đếm việc chờ yêu cầu người mua lỗi", error); return null; })
    : [];
  const sourcingRfqs = pendingRouting?.filter((r) => rfqChannel(r) === "sourcing" && UNCLAIMED_RFQ_STATUSES.includes(r.status)).length ?? 0;
  const pendingSourcing = hasPermission(session.role, "rfq.view") && pendingRouting ? await (async () => {
    try { return (await sourcingStore().countNewSourcingRequests()) + sourcingRfqs; }
    catch (error) { console.error("[crm] sourcing count unavailable", error); return null; }
  })() : hasPermission(session.role, "rfq.view") ? null : 0;
  // RFQ trực tiếp chỉ để xem, câu hỏi cũ chỉ là lịch sử: không tạo việc CRM.

  // Người mua nhắn Vexim mà nhân viên chưa đọc. Lỗi đếm không được làm hỏng CRM.
  const pendingSupport = hasPermission(session.role, "support.view")
    ? await store.listSupportConversations({ limit: 500 })
      .then((rows) => rows.filter((c) => supportHasUnread(c, "staff")).length)
      .catch((error) => { console.error("[crm] đếm chat người mua lỗi", error); return 0; })
    : 0;

  // Yêu cầu nhà cung cấp gửi mà Vexim chưa nhận xử lý (trạng thái "submitted").
  // Nâng gói tách riêng vì đó là doanh thu, cần thấy ngay ở menu Gói thành viên.
  const newServiceRequests = canSuppliers
    ? await store.listSupplierServiceRequests({ status: "submitted", limit: 500 })
      .then((rows) => badgeScope ? rows.filter((r) => badgeScope.includes(r.supplier_id)) : rows)
      .catch((error) => { console.error("[crm] đếm yêu cầu dịch vụ lỗi", error); return []; })
    : [];
  const pendingPlanUpgrades = newServiceRequests.filter((r) => r.service_key === "plan_upgrade").length;
  const pendingServiceRequests = newServiceRequests.length - pendingPlanUpgrades;
  const expiringPlans = canSuppliers ? await countOrZero("gói sắp hết hạn", () => countPaidPlansExpiring(Date.now(), badgeScope)) : 0;

  // Chuông thông báo của CRM: cùng nguồn số với huy hiệu sidebar, nên hai nơi
  // không bao giờ lệch nhau. Chỉ đưa vào chuông hàng đang có việc.
  const queues = [
    { href: "/crm/suppliers?plan=upgrade", label: "Nhà cung cấp xin nâng gói", count: pendingPlanUpgrades },
    { href: "/crm/service-requests", label: "Yêu cầu dịch vụ mới", count: pendingServiceRequests },
    { href: "/crm/suppliers?plan=expiring", label: "Gói trả phí hết hạn trong 30 ngày", count: expiringPlans },
    { href: "/crm/sourcing", label: "Yêu cầu tìm nguồn chờ tiếp nhận", count: pendingSourcing ?? 0 },
    { href: "/crm/support", label: "Người mua đang chờ trả lời chat", count: pendingSupport },
    { href: "/crm/suppliers", label: "Nhà cung cấp chờ xác nhận quyền cổng", count: pendingSuppliers },
    { href: "/crm/settings/users", label: "Tài khoản nhà cung cấp đã đăng ký, chờ họ nộp hồ sơ", count: waitingSupplierSignups },
    { href: "/crm/products?view=pending", label: "Sản phẩm nhà cung cấp chờ kiểm nội dung", count: pendingProductContent },
    { href: "/crm/verifications", label: "Đợt kiểm chờ duyệt", count: pendingReviews },
    { href: "/crm/verifications/submissions", label: "Hồ sơ nhà cung cấp tự gửi chờ đối chiếu", count: pendingSubmissions },
    { href: "/crm/certificates", label: "Giấy chứng nhận chờ duyệt", count: pendingCertificates },
    { href: "/crm/sponsored#yeu-cau-ncc", label: "Yêu cầu đẩy sản phẩm mới", count: pendingSponsoredRequests ?? 0 },
    { href: "/crm/mail", label: "Thư chưa đọc", count: unreadMail },
    { href: "/crm/buyers", label: "Người mua mới chưa xử lý", count: newBuyers },
  ].filter((queue) => queue.count > 0);

  let dbMode: "supabase" | "local" = "local";
  let dbDegraded = false;
  try {
    const status = dataStatus();
    dbMode = status.mode;
    dbDegraded = status.degraded;
  } catch {
    dbMode = "local";
  }

  return (
    <>
      <Sidebar
        dataMode={dbMode}
        dataDegraded={dbDegraded}
        emailMode={emailMode()}
        session={{
          name: session.name,
          email: session.email,
          role: session.role,
        }}
        permissions={permissionsFor(session.role)}
        unreadMail={unreadMail}
        newBuyers={newBuyers}
        pendingSuppliers={pendingSuppliers}
        waitingSupplierSignups={waitingSupplierSignups}
        pendingProducts={pendingProducts}
        pendingReviews={pendingReviews}
        pendingSubmissions={pendingSubmissions}
        pendingCertificates={pendingCertificates}
        pendingSponsoredRequests={pendingSponsoredRequests}
        pendingSourcing={pendingSourcing}
        pendingSupport={pendingSupport}
        pendingPlanUpgrades={pendingPlanUpgrades}
        pendingServiceRequests={pendingServiceRequests}
      />
      <div className="lg:pl-60">
        <CrmTopbar queues={queues} />
        <main className="mx-auto min-h-screen w-full max-w-[1500px] px-4 pt-2 pb-16 sm:px-6 lg:px-8 lg:pt-4">
          {children}
        </main>
      </div>
    </>
  );
}
