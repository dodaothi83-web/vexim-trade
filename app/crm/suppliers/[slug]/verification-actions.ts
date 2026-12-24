"use server";

import { revalidatePath } from "next/cache";

import { getStore } from "@/lib/db";
import { getSession, guard } from "@/lib/auth/session";
import { IDENTITY_METHODS, auditHref, auditItems, auditUploadKind, identityCheckComplete, identityVerified, requiredAuditItems } from "@/lib/verification";
import { isPartnerL2, l2ScopeMatchesSupplier, sameVerificationScope } from "@/lib/l2-scope";
import { canSelfApproveVerification } from "@/lib/verification-policy";
import { hasDeliveryAuditEvidence, hasDocumentAuditEvidence } from "@/lib/verification-evidence";
import { verificationMediaEditError } from "@/lib/media/verification-access";
import { refreshCrmBadges } from "@/lib/crm/badges";
import { notifyStaffVerificationSubmission, notifySupplierDecision } from "@/lib/supplier-portal/notify";
import { type AuditEvidenceKey, type IdentityCheck, type Verification, type VerificationStatus } from "@/lib/types";
import { looksVietnamese } from "@/lib/vietnamese-text";
import { revalidateHomePage } from "@/lib/public/revalidate-home";
import { supplierGate } from "@/lib/auth/supplier-access";
import { revalidatePublicCatalog } from "@/lib/public/revalidate-public";
import { notifySupplierPublished } from "@/lib/supplier-portal/lifecycle-mail";
import { revalidateSupplierProfile } from "@/lib/public/revalidate-supplier";

function refreshAudit(v: Verification) {
  revalidatePath(auditHref(v.supplier_id, v.target_level));
  revalidatePath(`/crm/suppliers/${v.supplier_id}`);
  revalidatePath("/crm/verifications");
  refreshCrmBadges();
}

/**
 * Việc phụ chạy SAU khi CSDL đã ghi (email, revalidate, log). Một lỗi ở đây
 * không được biến quyết định đã lưu thành trang lỗi 500: người dùng chỉ cần
 * thấy cảnh báo mềm và tải lại trang.
 */
async function softEffect<T>(label: string, work: () => Promise<T> | T): Promise<T | null> {
  try {
    return await work();
  } catch (error) {
    console.error(`[verification] ${label} thất bại sau khi quyết định đã lưu`, error);
    return null;
  }
}

/** Nguyên nhân ngắn gọn để người dùng đọc lại và báo kỹ thuật, không phải cả stack trace. */
function briefReason(error: unknown): string {
  const text = (error instanceof Error ? error.message : String(error ?? "")).replace(/\s+/g, " ").trim();
  return text.slice(0, 180) || "không rõ nguyên nhân";
}

/** The same publication gate applies during approval and later summary edits. */
function publicSummaryValidationError(summary: string, confirmed: boolean): string | null {
  if (!summary) return "Hãy viết tóm tắt công khai bằng tiếng Anh để người mua hiểu phạm vi đợt kiểm.";
  if (summary.length > 1000) return "Tóm tắt công khai tối đa 1000 ký tự.";
  if (looksVietnamese(summary)) return "Tóm tắt công khai đang viết bằng tiếng Việt. Người mua chỉ xem tiếng Anh, hãy viết lại bằng tiếng Anh.";
  if (!confirmed) return "Hãy xác nhận đã đối chiếu tóm tắt với bằng chứng và loại bỏ thông tin nhạy cảm.";
  if (/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(summary) || /https?:\/\/|www\./i.test(summary) || /(?:\+?\d[\s().-]?){9,15}\d/.test(summary)) {
    return "Tóm tắt chứa email, liên kết hoặc chuỗi số có thể là số điện thoại/mã đơn. Hãy viết lại ở mức khái quát.";
  }
  return null;
}

const PROFILE_FIELD_LABELS: Record<string, string> = {
  name: "tên doanh nghiệp", phone: "số điện thoại", tax_id: "mã số thuế",
  supplier_type: "loại hình", category: "ngành hàng", account: "tài khoản nhà cung cấp đang hoạt động",
};

/** Chỉ nêu mục còn thiếu mà CSDL báo; CSDL chưa cập nhật thì liệt kê đủ điều kiện. */
function incompleteProfileMessage(reason: string): string {
  const keys = /PROFILE_INCOMPLETE:([a-z_,]+)/i.exec(reason)?.[1].split(",") ?? [];
  const missing = keys.map((key) => PROFILE_FIELD_LABELS[key]).filter(Boolean);
  return missing.length
    ? `Chưa xác thực doanh nghiệp: hồ sơ còn thiếu ${missing.join(", ")}. Bổ sung rồi duyệt lại.`
    : "Chưa xác thực doanh nghiệp: hồ sơ cần đủ tên, điện thoại, mã số thuế, loại hình, ngành hàng. Bổ sung rồi duyệt lại.";
}

/** Gợi ý đúng việc cần làm khi CSDL chưa khớp mã nguồn (lỗi hay gặp ở production). */
function technicalHint(message: string): string {
  if (/schema cache|PGRST204|does not exist|column .* of relation/i.test(message)) {
    return " Chưa đọc được dữ liệu cần thiết. Báo người phụ trách kỹ thuật rồi thử lại.";
  }
  // PostgREST trả lỗi này khi UPDATE khớp 0 dòng, thường vì khoá đang dùng bị RLS chặn ghi.
  if (/PGRST116|JSON object requested|0 rows|no rows/i.test(message)) {
    return " Không dòng nào được cập nhật: khoá Supabase của máy chủ có thể đang bị RLS chặn ghi.";
  }
  return "";
}

async function auditChange(before: Verification, status: VerificationStatus, action: string,
  publication?: { summary: string; publishedAt: string } | null) {
  const session = await getSession();
  await getStore().addAuditLog({
    actor_id: session?.uid ?? null, actor_email: session?.email ?? null,
    entity: "supplier", entity_id: before.supplier_id,
    action: `verification.${action}.l${before.target_level}`,
    before: {
      id: before.id, status: before.status, checklist: before.checklist,
      ...(publication ? {
        public_summary_i18n: before.public_summary_i18n ?? {},
        public_summary_published_at: before.public_summary_published_at ?? null,
      } : {}),
    },
    after: {
      id: before.id, status,
      ...(status === "approved" ? {
        inspector_id: before.inspector_id,
        approved_by: session?.uid ?? null,
        evidence_review_confirmed: true,
        self_approved: before.inspector_id == null || before.inspector_id === session?.uid,
      } : {}),
      ...(publication ? {
        public_summary_i18n: { en: publication.summary },
        public_summary_published_at: publication.publishedAt,
        public_summary_published_by: session?.uid ?? null,
      } : {}),
    },
  }).catch((err) => console.error("[audit] verification write failed", err));
}

/** Save the inspector's work or submit it for a verification decision. */
export async function updateVerificationChecklistAction(fd: FormData) {
  let committed = false;
  try {
    return await saveChecklist(fd, () => { committed = true; });
  } catch (error) {
    console.error("[verification] checklist action failed", error);
    return committed
      ? { ok: true, message: "Đã lưu bản kiểm. Trang chưa tự cập nhật; tải lại trang để thấy nội dung mới." }
      : { ok: false, message: `Chưa lưu được bản kiểm (${briefReason(error)}).${technicalHint(briefReason(error))} Nội dung trên trang vẫn giữ nguyên.` };
  }
}

async function saveChecklist(fd: FormData, markCommitted: () => void) {
  const gate = await guard("verifications.inspect");
  if (gate) return { ok: false, message: gate.message ?? "Tài khoản của bạn không có quyền thực hiện thao tác này." };
  const id = String(fd.get("id") || "").trim();
  const store = getStore();
  const before = await store.getVerification(id);
  if (!before) return { ok: false, message: "Không tìm thấy đợt kiểm." };
  const scopeDenied = await supplierGate(before.supplier_id);
  if (scopeDenied) return { ok: false, message: scopeDenied.message };
  if ((await store.listVerifications(before.supplier_id)).some((v) => sameVerificationScope(v, before) && v.status === "approved")) {
    return { ok: false, message: "Bước này đã được duyệt; không thể sửa đợt kiểm cũ." };
  }
  if (!["in_progress", "scheduled", "returned"].includes(before.status)) return { ok: false, message: "Đợt kiểm đã nộp hoặc đã duyệt; không thể sửa." };
  if (before.target_level === 2) {
    const supplier = await store.getSupplier(before.supplier_id);
    if (!supplier || !l2ScopeMatchesSupplier(before, supplier.supplier_type)) return { ok: false, message: "Loại hình chưa rõ hoặc không khớp phạm vi đợt kiểm. Hãy kiểm tra lại loại hình; giữ đợt cũ để đối chiếu." };
  }
  const nextStatus = fd.get("status") === "submitted" ? "submitted" : "in_progress";
  let identityCheck: IdentityCheck | null = before.identity_check ?? null;
  const checklist: Verification["checklist"] = { ...before.checklist };
  const notes: Verification["checklist_notes"] = { ...before.checklist_notes };
  const items = auditItems(before.target_level, before.l2_scope);
  const requiredKeys = new Set<string>(requiredAuditItems(before.target_level).map((it) => it.key));
  for (const it of items) {
    const value = fd.get(`check:${it.key}`);
    const optionalItem = !requiredKeys.has(it.key);
    checklist[it.key] = value === "yes" ? true : value === "no" ? false :
      value === "not_applicable" && optionalItem ? "not_applicable" : null;
    if (fd.has(`note:${it.key}`)) notes[it.key] = String(fd.get(`note:${it.key}`) ?? "").trim().slice(0, 1000) || null;
  }
  // Two identifiers are entered as strings, not scans. Recording a number is not
  // an external validation and never approves the review automatically.
  const taxNumber = String(fd.get("tax_number") ?? before.tax_number ?? "").trim();
  const bankAccountNumber = String(fd.get("bank_account_number") ?? before.bank_account_number ?? "").trim();
  if (before.target_level === 1) {
    if (taxNumber.length > 64) return { ok: false, message: "Mã số thuế tối đa 64 ký tự." };
    if (bankAccountNumber && !/^[0-9]{1,34}$/.test(bankAccountNumber)) return { ok: false, message: "Số tài khoản chỉ được nhập chữ số (tối đa 34 số)." };
    checklist.tax_certificate = taxNumber ? true : null;
    checklist.bank_letter = bankAccountNumber ? true : null;
    if (nextStatus === "submitted" && !taxNumber) {
      return { ok: false, message: "Hãy nhập mã số thuế trước khi nộp duyệt. Số tài khoản ngân hàng là mục tùy chọn." };
    }
    // Căn cứ xác minh pháp nhân: ghi cách, nguồn và kết quả. Lưu lại lúc nào thì ghi nhận lúc đó.
    const method = String(fd.get("identity_method") ?? "").trim();
    if (method && !(IDENTITY_METHODS as readonly string[]).includes(method)) {
      return { ok: false, message: "Cách xác minh không hợp lệ. Chọn lại một trong các cách có sẵn." };
    }
    if (fd.has("identity_method")) {
      identityCheck = method ? {
        method: method as IdentityCheck["method"],
        source: String(fd.get("identity_source") ?? "").trim().slice(0, 200),
        result: String(fd.get("identity_result") ?? "").trim().slice(0, 1000),
        checked_at: new Date().toISOString(),
        checked_by: (await getSession())?.uid ?? null,
      } : null;
    }
    if (checklist.legal_identity === true && !identityCheckComplete(identityCheck)) {
      return { ok: false, message: "Ghi cách xác minh, nguồn và kết quả đối chiếu trước khi đánh dấu Đạt." };
    }
    if (nextStatus === "submitted" && !identityCheckComplete(identityCheck)) {
      return { ok: false, message: "Ghi cách xác minh thông tin pháp nhân (nguồn và kết quả) trước khi nộp duyệt." };
    }
  }
  if (nextStatus === "submitted" && requiredAuditItems(before.target_level).some((it) =>
    checklist[it.key] !== true && checklist[it.key] !== false)) {
    return { ok: false, message: "Hãy ghi kết quả các mục bắt buộc trước khi nộp duyệt." };
  }
  const visitDate = String(fd.get("visit_date") || "").trim();
  const visitAddress = String(fd.get("visit_address") || "").trim();
  const lat = String(fd.get("visit_lat") || "").trim();
  const lng = String(fd.get("visit_lng") || "").trim();
  if (before.target_level === 2 && (lat && !Number.isFinite(Number(lat)) || lng && !Number.isFinite(Number(lng)))) {
    return { ok: false, message: "GPS phải là số hợp lệ." };
  }
  const shipmentRef = String(fd.get("shipment_ref") || "").trim().slice(0, 150);
  const shippedOn = String(fd.get("shipped_on") || "").trim();
  if (before.target_level === 3 && shippedOn && (!/^\d{4}-\d{2}-\d{2}$/.test(shippedOn) ||
    !Number.isFinite(Date.parse(shippedOn)) || shippedOn > new Date().toISOString().slice(0, 10))) {
    return { ok: false, message: "Ngày giao phải hợp lệ và không thể ở tương lai." };
  }
  // Tên nhà máy đối tác: nhân viên đối chiếu hợp đồng rồi xác nhận/sửa lại tên nhà cung cấp khai.
  let partnerFactoryName: string | null = null;
  if (before.target_level === 2 && isPartnerL2(before)) {
    partnerFactoryName = String(fd.get("partner_factory_name") ?? "").trim().slice(0, 200) || null;
    if (partnerFactoryName && partnerFactoryName.length < 2) {
      return { ok: false, message: "Tên nhà máy đối tác quá ngắn; ghi đúng tên như trên hợp đồng." };
    }
    if (nextStatus === "submitted" && !partnerFactoryName) {
      return { ok: false, message: "Ghi tên nhà máy đối tác đúng như trên hợp đồng trước khi nộp duyệt." };
    }
  }
  const patch: Partial<Verification> = {
    checklist, checklist_notes: notes, status: nextStatus, return_reason: null,
    ...(before.target_level === 2 && isPartnerL2(before) ? { partner_factory_name: partnerFactoryName } : {}),
    ...(before.target_level === 1 ? { tax_number: taxNumber || null, bank_account_number: bankAccountNumber || null, identity_check: identityCheck } : {}),
    internal_notes: String(fd.get("internal_notes") || "").trim().slice(0, 5000) || null,
  };
  if (before.target_level === 2 && !isPartnerL2(before)) {
    Object.assign(patch, { visit_date: visitDate || null, visit_address: visitAddress || null,
      visit_lat: lat ? Number(lat) : null, visit_lng: lng ? Number(lng) : null });
  }
  if (before.target_level === 3) {
    Object.assign(patch, { shipment_ref: shipmentRef || null, shipped_on: shippedOn || null,
      shipment_destination: String(fd.get("shipment_destination") || "").trim().slice(0, 200) || null });
  }
  await store.updateVerification(id, patch);
  markCommitted();
  await auditChange(before, nextStatus, nextStatus === "submitted" ? "submit" : "save");
  await softEffect("làm mới trang kiểm tra", () => refreshAudit(before));
  const canFinishOwnReview = nextStatus === "submitted" && canSelfApproveVerification((await getSession())?.role);
  if (nextStatus === "submitted" && !canFinishOwnReview) {
    const mail = await softEffect("email báo người duyệt",
      () => notifyStaffVerificationSubmission(before.supplier_id, before.target_level, before.l2_scope, before.id)) ?? "failed";
    if (mail !== "sent") console.warn("[verification] reviewer notification failed; submission remains queued", mail);
  }
  return { ok: true, message: nextStatus === "submitted"
    ? canFinishOwnReview ? "Đã nộp. Bạn có thể xác nhận đối chiếu và duyệt ngay." : "Đã nộp duyệt; hồ sơ đang chờ tài khoản có quyền duyệt xem bằng chứng."
    : "Đã lưu bản kiểm." };
}

async function getReviewable(id: string) {
  const session = await getSession();
  const store = getStore();
  const before = await store.getVerification(id);
  if (!before || before.status !== "submitted") return { ok: false as const, message: "Chỉ xét duyệt đợt đã nộp." };
  const scopeDenied = await supplierGate(before.supplier_id);
  if (scopeDenied) return { ok: false as const, message: scopeDenied.message };
  if ((await store.listVerifications(before.supplier_id)).some((v) => sameVerificationScope(v, before) && v.status === "approved")) {
    return { ok: false as const, message: "Bước này đã được duyệt ở đợt kiểm khác." };
  }
  // A staff member with both inspect and approve permissions can finish their
  // own review. Other approvers can still make an independent decision.
  if (before.inspector_id && before.inspector_id === session?.uid &&
      !canSelfApproveVerification(session?.role)) {
    return { ok: false as const, message: "Bạn là người kiểm của đợt này; cần người khác duyệt." };
  }
  return { ok: true as const, before, store, session };
}

export async function approveVerificationAction(fd: FormData): Promise<{ ok: boolean; message: string }> {
  // A server action that throws becomes HTTP 500 in production and the browser
  // only shows a minified React digest. Every expected failure returns a
  // message instead; only a bug reaches the catch below, and even then the
  // page stays usable.
  let committed = false;
  try {
    // Phiên đăng nhập cũng có thể lỗi (CSDL, cookie hỏng). Đặt trong try để
    // không nhánh nào biến quyết định thành trang lỗi 500 với mã React lạ.
    const gate = await guard("verifications.approve");
    if (gate) return { ok: false, message: gate.message ?? "Tài khoản của bạn không có quyền thực hiện thao tác này." };
    return await approveReview(fd, () => { committed = true; });
  } catch (error) {
    console.error("[verification] approve action failed", error);
    const reason = briefReason(error);
    if (!committed && /L1_AUTO_PUBLICATION_PORTAL_NOT_APPROVED/i.test(reason)) return { ok: false, message: "Chưa duyệt xác thực doanh nghiệp: cần mở quyền cổng nhà cung cấp trước khi công khai hồ sơ mới. Sau đó duyệt lại." };
    if (!committed && /L1_AUTO_PUBLICATION_PROFILE_INCOMPLETE/i.test(reason)) return { ok: false, message: incompleteProfileMessage(reason) };
    // CSDL chặn duyệt L1 khi chưa ghi căn cứ xác minh pháp nhân (trigger guard_l1_identity_before_approval).
    if (!committed && /L1 approval requires a recorded legal identity check|verifications_identity_check_ck/i.test(reason)) {
      return { ok: false, message: "Chưa duyệt: chưa ghi căn cứ xác minh pháp nhân. Ở mục \"Đã xác minh thông tin pháp nhân\", chọn Đạt, chọn cách xác minh, ghi nguồn và kết quả, bấm \"Lưu bản kiểm\", rồi duyệt lại. Bản kiểm vẫn đang chờ duyệt." };
    }
    if (!committed && /L1_AUTO_PUBLICATION_TEST_PROFILE/i.test(reason)) return { ok: false, message: "Chưa duyệt xác thực doanh nghiệp: hồ sơ demo hoặc thử nghiệm không được tự công khai. Hãy kiểm tra lại hồ sơ." };
    return committed
      ? { ok: true, message: "Đã duyệt bước kiểm tra. Trang chưa tự cập nhật; tải lại trang để thấy kết quả và mở bước tiếp theo." }
      : { ok: false, message: `Chưa lưu được quyết định duyệt (${briefReason(error)}).${technicalHint(briefReason(error))} Bản kiểm vẫn đang chờ duyệt.` };
  }
}

async function approveReview(fd: FormData, markCommitted: () => void) {
  const reviewable = await getReviewable(String(fd.get("id") || ""));
  if (!reviewable.ok) return reviewable;
  const { before, store, session } = reviewable;
  if (fd.get("confirm_evidence_review") !== "yes") {
    return { ok: false, message: "Hãy xác nhận đã đối chiếu bằng chứng trước khi duyệt." };
  }
  const bankNumber = (before.bank_account_number ?? "").trim();
  if (before.target_level === 1 && (!(before.tax_number ?? "").trim() ||
      (bankNumber && !/^[0-9]{1,34}$/.test(bankNumber)))) {
    return { ok: false, message: "Cần nhập mã số thuế; số tài khoản ngân hàng là mục tùy chọn nhưng nếu có phải là chữ số." + " Không cần tải ảnh cho hai mục này. Trả lại để bổ sung nếu bản kiểm đã nộp." };
  }
  const selfApproval = Boolean(before.inspector_id && before.inspector_id === session?.uid &&
    canSelfApproveVerification(session?.role));
  const singlePersonDecision = !before.inspector_id || selfApproval;
  if (selfApproval && fd.get("confirm_self_review") !== "yes") {
    return { ok: false, message: "Bạn đang duyệt bản kiểm do chính mình thực hiện. Hãy xác nhận đã tự đối chiếu lại bằng chứng." + " Hệ thống sẽ ghi rõ đây là quyết định kiểm và duyệt bởi một người." };
  }
  if (!before.inspector_id && fd.get("confirm_self_review") !== "yes") {
    return { ok: false, message: "Đợt này do nhà cung cấp tự tải lên nên chưa có người kiểm tách biệt." + " Đánh dấu xác nhận đã tự đối chiếu từng giấy tờ rồi duyệt lần nữa; hệ thống ghi rõ một người vừa kiểm vừa duyệt." };
  }
  if (requiredAuditItems(before.target_level).some((it) => before.checklist[it.key] !== true && before.checklist[it.key] !== false)) {
    return { ok: false, message: "Còn mục chưa kiểm; trả lại để bổ sung." };
  }
  // Never fall back to supplier-wide media: only this verification's attachments qualify.
  const media = await store.listMedia("verification", before.id);
  if (before.target_level === 1) {
    if (requiredAuditItems(1).some((it) => before.checklist[it.key] !== true)) return { ok: false, message: "Còn mục bắt buộc chưa đạt: mã số thuế hoặc xác minh thông tin pháp nhân. Hoàn tất trước khi duyệt." };
    if (!identityVerified(before)) {
      return { ok: false, message: "Cần ghi cách xác minh pháp nhân (nguồn và kết quả) và đánh dấu Đạt trước khi duyệt." };
    }
    // Đối chiếu bằng bản scan thì phải có đúng tệp ĐKKD trong đợt này; tra cứu cổng thì không cần tệp.
    if (before.identity_check?.method === "document_copy") {
      const businessLicenseEvidence = media.filter((asset) => asset.checklist_key === "business_license");
      if (!hasDocumentAuditEvidence(businessLicenseEvidence)) {
        return { ok: false, message: "Cách đối chiếu bản scan cần ảnh hoặc PDF Giấy ĐKKD trong mục này. Hoặc chọn cách tra cứu khác." };
      }
    }
  } else if (before.target_level === 2) {
    const supplier = await store.getSupplier(before.supplier_id);
    if (!supplier || !l2ScopeMatchesSupplier(before, supplier.supplier_type)) return { ok: false, message: "Loại hình doanh nghiệp chưa rõ hoặc không khớp phạm vi đợt kiểm. Hãy kiểm tra lại trước khi duyệt." };
    if (isPartnerL2(before)) {
      if (!media.some((m) => m.owner_type === "verification" && m.verification_id === before.id && m.supplier_id === before.supplier_id && m.checklist_key === "partner_factory_contract" && ["image", "document"].includes(m.kind) && m.audience === "internal" && m.status === "checked" && m.storage_path?.trim())) {
        return { ok: false, message: "Cần hợp đồng với nhà máy đối tác trong đúng đợt kiểm; mở và đánh dấu đã kiểm trước khi duyệt." };
      }
      if (before.checklist.partner_identity_confirmed !== true || before.checklist.partner_scope_confirmed !== true) {
        return { ok: false, message: "Hãy xác nhận đúng hai bên hợp đồng và phạm vi đối tác; không suy ra sở hữu hay kiểm thực địa." };
      }
    } else if (!media.some((m) => m.kind === "image" && m.storage_path && (m.checklist_key as string | null) !== "documents_original")) {
      return { ok: false, message: "Cần ít nhất một ảnh nhà máy trong đúng đợt xác thực trước khi duyệt. Các mục và ô thông tin khác có thể để trống." };
    }
  } else {
    // Giữ điều kiện cũ; chứng từ nhà cung cấp tự gửi phải được nhân viên đánh dấu đã kiểm.
    if (!hasDeliveryAuditEvidence(media)) {
      return { ok: false, message: "Cần chứng từ phù hợp trong đúng đợt kiểm." + " Hãy đánh dấu chứng từ nhà cung cấp tự gửi đã kiểm, hoặc gắn vào mục vận chuyển/giao nhận." };
    }
  }
  const publicSummary = before.target_level > 1 ? String(fd.get("public_summary") || "").trim() : "";
  if (before.target_level > 1) {
    const summaryError = publicSummaryValidationError(publicSummary, fd.get("confirm_public_summary") === "yes");
    if (summaryError) return { ok: false, message: summaryError };
  }
  // Hồ sơ mới tự công khai khi duyệt L1: nhớ trạng thái trước để báo "đã lên sàn" đúng lần đầu.
  const wasPublished = before.target_level === 1
    ? (await store.getSupplier(before.supplier_id).catch(() => null))?.status === "published"
    : true;
  const approvedAt = new Date().toISOString();
  const publication = before.target_level > 1 ? { summary: publicSummary, publishedAt: approvedAt } : null;
  const decision = { status: "approved" as const, approved_by: session?.uid ?? null, approved_at: approvedAt,
    evidence_confirmed_by: session?.uid ?? null, evidence_confirmed_at: approvedAt };
  const approvalPatch = {
    ...decision,
    ...(publication ? {
      public_summary_i18n: { en: publication.summary },
      public_summary_published_at: publication.publishedAt,
      public_summary_published_by: session?.uid ?? null,
    } : {}),
  };
  // Preserve an explicit single-person marker and the corresponding audit entry.
  const patch = { ...approvalPatch, self_approved: singlePersonDecision };
  try {
    await store.updateVerification(before.id, patch);
    markCommitted();
  } catch (error) {
    if (error instanceof Error && /verifications_four_eyes|check_verification_self_approval|Only an active admin/i.test(error.message)) {
      console.error("[verification] database rejected the verification approval");
      if (singlePersonDecision) {
        return { ok: false, message: "Chưa mở được quy trình kiểm và duyệt bởi một người. Báo người phụ trách kỹ thuật; bản kiểm vẫn chờ duyệt." };
      }
      return { ok: false, message: "CSDL yêu cầu người duyệt khác người kiểm. Nhờ tài khoản khác xét duyệt; bản kiểm vẫn đang chờ duyệt." };
    }
    throw error;
  }
  await auditChange(before, "approved", "approve", publication);
  const name = before.target_level === 1 ? "Kiểm tra giấy tờ" : before.target_level === 2 ? isPartnerL2(before) ? "Nhà máy đối tác" : "Xác thực nhà máy" : "Lịch sử giao hàng";
  const mail = await softEffect("email duyệt gửi nhà cung cấp",
    () => notifySupplierDecision({ supplierId: before.supplier_id, decision: "verification_approved", name })) ?? "failed";
  if (mail !== "sent") console.warn("[verification] supplier approval email not sent; decision saved", mail);
  await softEffect("làm mới trang kiểm tra", () => refreshAudit(before));
  const supplier = (publication || before.target_level === 1)
    ? await softEffect("đọc hồ sơ nhà cung cấp", () => store.getSupplier(before.supplier_id)) : null;
  if (!wasPublished && supplier?.status === "published") {
    await softEffect("email hồ sơ đã lên sàn", () => notifySupplierPublished(before.supplier_id));
  }
  if (supplier?.status === "published") await softEffect("làm mới trang nhà cung cấp công khai", () => {
    revalidatePublicCatalog();
    revalidateSupplierProfile(supplier.slug || supplier.id);
    revalidatePath("/suppliers");
    revalidateHomePage();
  });
  const message = publication ? "Đã duyệt bước kiểm tra và công khai tóm tắt cho người mua."
    : before.target_level === 1 ? supplier?.status === "published"
      ? "Đã xác thực doanh nghiệp. Hồ sơ đang công khai. Sản phẩm vẫn cần xét duyệt riêng."
      : supplier ? "Đã xác thực doanh nghiệp. Hồ sơ chưa công khai: hồ sơ cũ hoặc đã ẩn cần người có quyền quyết định công khai."
      : "Đã xác thực doanh nghiệp. Chưa đọc lại được trạng thái công khai, hãy tải lại hồ sơ để kiểm tra."
    : "Đã duyệt bước kiểm tra.";
  return { ok: true, message: message + (mail === "sent" ? "" : " Email nhà cung cấp chưa gửi được; kết quả vẫn lưu trên cổng.") };
}

/** Later summary edits remain a separate, explicit reviewer decision. */
export async function updateVerificationPublicSummaryAction(fd: FormData) {
  try {
    return await savePublicSummary(fd);
  } catch (error) {
    console.error("[verification] public summary action failed", error);
    return { ok: false, message: `Chưa lưu được tóm tắt (${briefReason(error)}). Bản đang công khai vẫn giữ nguyên.` };
  }
}

async function savePublicSummary(fd: FormData) {
  const gate = await guard("verifications.approve");
  if (gate) return { ok: false, message: gate.message ?? "Tài khoản của bạn không có quyền thực hiện thao tác này." };
  const store = getStore();
  const before = await store.getVerification(String(fd.get("id") || ""));
  if (!before || before.status !== "approved" || ![2, 3].includes(before.target_level)) {
    return { ok: false, message: "Chỉ bản kiểm nhà máy hoặc giao hàng đã duyệt mới có thể công khai tóm tắt." };
  }
  const scopeDenied = await supplierGate(before.supplier_id);
  if (scopeDenied) return { ok: false, message: scopeDenied.message };
  const mode = String(fd.get("mode") || "");
  if (!["draft", "publish", "hide"].includes(mode)) return { ok: false, message: "Thao tác không hợp lệ." };
  const summary = String(fd.get("summary") || "").trim();
  if (mode !== "hide" && summary.length > 1000) return { ok: false, message: "Tóm tắt tối đa 1000 ký tự." };
  if (mode === "publish") {
    // A human checks scope and sensitive commercial terms; reject obvious contact leaks too.
    const summaryError = publicSummaryValidationError(summary, fd.get("confirmed") === "yes");
    if (summaryError) return { ok: false, message: summaryError };
  }
  const session = await getSession();
  const publishedAt = mode === "publish" ? new Date().toISOString() : null;
  await store.updateVerification(before.id, {
    ...(mode === "hide" ? {} : { public_summary_i18n: { en: summary } }),
    public_summary_published_at: publishedAt,
    public_summary_published_by: mode === "publish" ? session?.uid ?? null : null,
  });
  await store.addAuditLog({
    actor_id: session?.uid ?? null, actor_email: session?.email ?? null,
    entity: "supplier", entity_id: before.supplier_id, action: `verification.summary.${mode}`,
    before: { verification_id: before.id, published_at: before.public_summary_published_at ?? null, summary: before.public_summary_i18n?.en ?? "" },
    after: { verification_id: before.id, published_at: publishedAt, summary: mode === "hide" ? before.public_summary_i18n?.en ?? "" : summary },
  }).catch((err) => console.error("[audit] summary publication log failed", err));
  await softEffect("làm mới trang kiểm tra", () => refreshAudit(before));
  const supplier = await softEffect("đọc hồ sơ nhà cung cấp",
    () => store.getSupplier(before.supplier_id));
  if (supplier?.status === "published") await softEffect("làm mới trang công khai",
    () => { revalidatePublicCatalog(); revalidateSupplierProfile(supplier.slug || supplier.id); });
  return { ok: true, message: mode === "publish" ? "Đã duyệt và công khai tóm tắt." : mode === "hide" ? "Đã ẩn tóm tắt." : "Đã lưu nháp; chưa công khai." };
}

/** Associate old/unassigned evidence with a row of the same verification. */
export async function assignVerificationEvidenceAction(mediaId: string, key: AuditEvidenceKey | null) {
  try {
    return await assignEvidence(mediaId, key);
  } catch (error) {
    console.error("[verification] evidence assignment failed", error);
    return { ok: false, message: `Chưa gắn được tệp (${briefReason(error)}). Tệp giữ nguyên như trước.` };
  }
}

async function assignEvidence(mediaId: string, key: AuditEvidenceKey | null) {
  const gate = await guard("media.manage");
  if (gate) return { ok: false, message: gate.message ?? "Tài khoản của bạn không có quyền thực hiện thao tác này." };
  const store = getStore();
  const asset = await store.getMedia(mediaId);
  if (!asset || asset.owner_type !== "verification" || !asset.verification_id) {
    return { ok: false, message: "Tệp không thuộc đợt kiểm." };
  }
  const v = await store.getVerification(asset.verification_id);
  const scopeDenied = await supplierGate(v?.supplier_id);
  if (scopeDenied) return { ok: false, message: scopeDenied.message };
  if (!v || asset.supplier_id !== v.supplier_id || (key && !auditUploadKind(v.target_level, key, v.l2_scope))) {
    return { ok: false, message: "Mục bằng chứng không thuộc bước kiểm này." };
  }
  const blocked = await verificationMediaEditError(v);
  if (blocked) return { ok: false, message: blocked };
  if (key && (!asset.storage_path || !["image", "document", "certificate"].includes(asset.kind) ||
    (auditUploadKind(v.target_level, key, v.l2_scope) === "image" && asset.kind !== "image"))) {
    return { ok: false, message: "Mục ảnh chỉ nhận ảnh; mục chứng từ nhận ảnh hoặc PDF trong đúng đợt kiểm." };
  }
  if ((asset.checklist_key ?? null) === key) return { ok: true, message: "Tệp đã gắn với mục này." };
  const previousKey = asset.checklist_key ?? null;
  try {
    await store.updateMedia(mediaId, { checklist_key: key });
  } catch (error) {
    if (error instanceof Error && /media_checklist_key_ck/.test(error.message)) {
      console.error("[verification] missing migration: 20261017_factory_delivery_inline_evidence.sql / 20261020_supplier_self_verification_submissions.sql");
      return { ok: false, message: "Chưa gắn được tệp vào mục bằng chứng. Báo người phụ trách kỹ thuật rồi thử lại." };
    }
    throw error;
  }
  const session = await getSession();
  await store.addAuditLog({
    actor_id: session?.uid ?? null, actor_email: session?.email ?? null,
    entity: "supplier", entity_id: v.supplier_id,
    action: "verification.media.assign",
    before: { verification_id: v.id, media_id: mediaId, checklist_key: previousKey },
    after: { verification_id: v.id, media_id: mediaId, checklist_key: key },
  }).catch((err) => console.error("[audit] evidence assignment failed", err));
  await softEffect("làm mới trang kiểm tra", () => refreshAudit(v));
  return { ok: true, message: key ? "Đã gắn tệp vào mục kiểm." : "Đã chuyển tệp về bằng chứng chưa gắn mục." };
}

export async function returnVerificationAction(fd: FormData): Promise<{ ok: boolean; message: string }> {
  let committed = false;
  try {
    // Phiên đăng nhập cũng có thể lỗi (CSDL, cookie hỏng). Đặt trong try để
    // không nhánh nào biến quyết định thành trang lỗi 500 với mã React lạ.
    const gate = await guard("verifications.approve");
    if (gate) return { ok: false, message: gate.message ?? "Tài khoản của bạn không có quyền thực hiện thao tác này." };
    return await returnReview(fd, () => { committed = true; });
  } catch (error) {
    console.error("[verification] return action failed", error);
    return committed
      ? { ok: true, message: "Đã trả về để bổ sung. Trang chưa tự cập nhật; tải lại trang để thấy trạng thái mới." }
      : { ok: false, message: `Chưa trả về được (${briefReason(error)}). Bản kiểm vẫn đang chờ duyệt.` };
  }
}

async function returnReview(fd: FormData, markCommitted: () => void) {
  const reviewable = await getReviewable(String(fd.get("id") || ""));
  if (!reviewable.ok) return reviewable;
  const { before, store } = reviewable;
  const reason = String(fd.get("reason") || "").trim();
  if (!reason) return { ok: false, message: "Cần ghi lý do trả về bổ sung." };
  await store.updateVerification(before.id, { status: "returned", return_reason: reason.slice(0, 1000) });
  markCommitted();
  await auditChange(before, "returned", "return");
  const name = before.target_level === 1 ? "Kiểm tra giấy tờ" : before.target_level === 2 ? isPartnerL2(before) ? "Nhà máy đối tác" : "Xác thực nhà máy" : "Lịch sử giao hàng";
  const mail = await softEffect("email trả về gửi nhà cung cấp",
    () => notifySupplierDecision({ supplierId: before.supplier_id, decision: "verification_returned", name, note: reason })) ?? "failed";
  if (mail !== "sent") console.warn("[verification] supplier return email not sent; decision saved", mail);
  await softEffect("làm mới trang kiểm tra", () => refreshAudit(before));
  return { ok: true, message: "Đã trả về để bổ sung." + (mail === "sent" ? "" : " Email nhà cung cấp chưa gửi được; kết quả vẫn lưu trên cổng.") };
}
