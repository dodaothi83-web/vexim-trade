import {
  L2_FACTORY_PHOTO_ITEMS,
  L3_EXPORT_ITEMS,
  type MediaAsset,
  type SupplierType,
  type SupplierSubmission,
  type SupplierSubmissionItem,
  type SupplierVerificationRequest,
  type Verification,
  type Certificate,
} from "@/lib/types";
import { effectiveL2Scope, l2ScopeForSupplier } from "@/lib/l2-scope";
import { COMPANY_DOCUMENT_KEYS } from "./policy";

/**
 * Tiến độ xác thực nhìn từ phía NHÀ CUNG CẤP.
 *
 * Trang tổng quan và “Hồ sơ doanh nghiệp” cùng dùng một mô hình để hai nơi không thể nói
 * khác nhau. Mỗi bước là một kết luận độc lập; ở đây chỉ mô tả đúng những gì
 * hệ thống đã có:
 *  - `approved`     : đã có đợt kiểm được duyệt (nhãn chỉ đến từ bước này);
 *  - `reviewing`    : NCC đã nộp và hồ sơ đang được xét, hoặc đã nhận vào đợt kiểm;
 *  - `action`       : đang chờ NCC làm một việc cụ thể (tải giấy tờ/ảnh/chứng từ);
 *  - `not_started`  : chưa có dữ liệu nào.
 *
 * Không suy ra “đã xác thực” từ việc tải tệp, từ hồ sơ tự gửi hay từ yêu cầu kiểm định.
 */

export type VerificationState = "approved" | "reviewing" | "action" | "not_started";
export type VerificationTone = "emerald" | "amber" | "rose" | "ink";

export interface VerificationProgressStep {
  level: 1 | 2 | 3;
  title: string;
  titleEn: string;
  description: string;
  state: VerificationState;
  /** Nhãn trạng thái ngắn, tiếng Việt. */
  status: string;
  /** Nhãn trạng thái ngắn, tiếng Anh (dùng cho bản xem trước trang buyer). */
  statusEn: string;
  /** Việc NCC nên làm tiếp, hoặc lý do đang chờ. */
  note: string;
  /** Câu đếm ngắn: “Đã tải 3/9 ảnh”. */
  metric: string;
  metricEn: string;
  href: string;
  action: string;
  actionEn: string;
  tone: VerificationTone;
}

/** Dòng "Xác thực chứng nhận": không có mã level, tính từ bảng chứng nhận. */
export type VerificationCertificateRow = Omit<VerificationProgressStep, "level">;

export interface VerificationProgress {
  steps: VerificationProgressStep[];
  /** Null khi trang không truyền danh sách chứng nhận. */
  certificate: VerificationCertificateRow | null;
  /** Số bước (doanh nghiệp, xuất khẩu, nhà máy) đã duyệt. */
  approvedCount: number;
  /** Số mục "Đã xác thực", tính cả chứng nhận khi có dòng chứng nhận. */
  haveCount: number;
  total: number;
  /** Cấp đầu tiên chưa được duyệt, theo thứ tự 1 → 2 → 3. */
  currentLevel: 1 | 2 | 3 | null;
  /** 0-100, tính theo số bước đã duyệt trên 3. */
  percent: number;
  /** Một câu tóm tắt việc tiếp theo. */
  headline: string;
}

export interface VerificationProgressInput {
  supplierId: string;
  supplierType?: SupplierType | null;
  reviews: Verification[];
  submissions?: SupplierSubmission[];
  /** Bằng chứng đã tải của từng hồ sơ tự gửi, theo `submission.id`. */
  submissionItems?: Record<string, SupplierSubmissionItem[]>;
  requests?: SupplierVerificationRequest[];
  /** Tệp gắn với đợt kiểm giấy tờ L1 (owner_type = "verification"). */
  documents?: MediaAsset[];
  /** Chỉ đếm tệp do chính tài khoản NCC này tải lên. */
  userId?: string | null;
  /**
   * Ngôn ngữ của các câu hiển thị. Mặc định tiếng Việt để các trang chưa chuyển (giai đoạn
   * 2) giữ nguyên; trang đã chuyển truyền `"en"`. Các trường `*En` vẫn luôn có, vì bản xem
   * trước trang buyer dùng chúng.
   */
  locale?: "vi" | "en";
  /** Chứng nhận của NCC; truyền vào thì có thêm dòng "Xác thực chứng nhận". */
  certificates?: Certificate[];
  /** yyyy-mm-dd, để kiểm tra hạn chứng nhận (mặc định hôm nay). */
  today?: string;
}

const STEP_COPY = {
  1: {
    title: "Xác thực doanh nghiệp",
    titleEn: "Business verification",
    description: "Vexim kiểm tra thông tin pháp nhân của doanh nghiệp. Khi xong, hồ sơ hiện nhãn Verified.",
    descriptionEn: "Vexim verifies your company's legal identity. Once done, your profile shows the Verified label.",
    href: "/supplier/portal/documents#xac-thuc-doanh-nghiep",
  },
  /** Mã level 2 = nhà máy (hiển thị cuối). */
  2: {
    title: "Xác thực nhà máy",
    titleEn: "Factory verification",
    description: "Gọi video để cùng xem nhà máy của bạn.",
    descriptionEn: "A video call where we walk through your factory with you.",
    href: "/supplier/portal/verification/factory",
  },
  /** Mã level 3 = lịch sử xuất khẩu (hiển thị thứ hai). */
  3: {
    title: "Xác thực lịch sử xuất khẩu",
    titleEn: "Export history verification",
    description: "Đối chiếu chứng từ của một lô hàng bạn đã xuất.",
    descriptionEn: "We check the documents of one batch you have shipped.",
    href: "/supplier/portal/verification/export",
  },
} as const;

/**
 * Nhãn trạng thái dùng chung cho mọi mục. Không dùng "Còn thiếu": các mục xác thực đều tự
 * nguyện (trừ doanh nghiệp để mở nhãn Verified), nên chưa làm là "Chưa gửi hồ sơ" hoặc
 * "Chưa đăng ký xác thực"; đã bắt đầu nhưng chưa duyệt là "Chưa xác thực".
 */
const STATUS = {
  approved: ["Đã xác thực", "Verified"],
  reviewing: ["Đang kiểm tra", "In review"],
  returned: ["Cần bổ sung", "Needs changes"],
  missing: ["Chưa xác thực", "Not verified"],
  notSubmitted: ["Chưa gửi hồ sơ", "Not submitted"],
  notRegistered: ["Chưa đăng ký xác thực", "Not registered"],
  requested: ["Đã gửi yêu cầu", "Request sent"],
  contacted: ["Đã liên hệ", "We contacted you"],
} as const;

const STATUS_EN: Record<VerificationState, string> = {
  approved: STATUS.approved[1],
  reviewing: STATUS.reviewing[1],
  action: STATUS.missing[1],
  not_started: STATUS.notSubmitted[1],
};

const L2_TOTAL = L2_FACTORY_PHOTO_ITEMS.length;
const L3_KEYS = L3_EXPORT_ITEMS.map((item) => item.key);

const isCompanyDocumentKey = (key: string | null | undefined): boolean =>
  !!key && (COMPANY_DOCUMENT_KEYS as readonly string[]).includes(key);

/** Đợt kiểm mới nhất của một cấp; ưu tiên bản đã duyệt khi có nhiều đợt. */
function latestReview(reviews: Verification[], supplierId: string, level: 1 | 2 | 3) {
  const mine = reviews
    .filter((v) => v.supplier_id === supplierId && v.target_level === level)
    .sort((a, b) => (b.updated_at || b.created_at || "").localeCompare(a.updated_at || a.created_at || ""));
  return mine.find((v) => v.status === "approved") ?? mine[0] ?? null;
}

function latestSubmission(submissions: SupplierSubmission[], supplierId: string, level: 2 | 3) {
  return submissions
    .filter((s) => s.supplier_id === supplierId && s.target_level === level)
    .sort((a, b) => (b.updated_at || b.created_at || "").localeCompare(a.updated_at || a.created_at || ""))[0] ?? null;
}

function countUploaded(items: SupplierSubmissionItem[] | undefined, keys: readonly string[]) {
  const have = new Set((items ?? [])
    .filter((item) => !!item.media_id || !!item.storage_path)
    .map((item) => item.checklist_key as string));
  return keys.filter((key) => have.has(key)).length;
}

/** Ngày duyệt dạng dd/mm/yyyy, không phụ thuộc locale của máy chủ. */
function shortDate(value: string | null | undefined): string | null {
  const [year, month, day] = (value ?? "").slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : null;
}

/** Chứng nhận đang có hiệu lực với người mua: đã duyệt, đang công khai, còn hạn, chưa bị thay. */
function isCertificateLive(c: Certificate, today: string): boolean {
  return c.review_status === "approved" && c.publicly_visible === true && c.staff_hidden !== true
    && !c.superseded_by_certificate_id && !!c.valid_until && c.valid_until >= today;
}

function buildCertificateRow(input: VerificationProgressInput, pick: (vi: string, en: string) => string): VerificationCertificateRow | null {
  if (!input.certificates) return null;
  const today = input.today ?? new Date().toISOString().slice(0, 10);
  const mine = input.certificates.filter((c) => c.supplier_id === input.supplierId && !c.superseded_by_certificate_id);
  const live = mine.filter((c) => isCertificateLive(c, today));
  const names = [...new Set(live.map((c) => c.name.trim()).filter(Boolean))];
  const pending = mine.filter((c) => c.review_status === "pending" || c.review_status === "unreviewed").length;
  const returned = mine.filter((c) => c.review_status === "changes_requested").length;
  const base = {
    title: pick("Xác thực chứng nhận", "Certificate verification"),
    titleEn: "Certificate verification",
    description: pick(
      "Kiểm tra HACCP, ISO, FSSC và các chứng nhận khác: đúng tên doanh nghiệp, còn hạn, đúng sản phẩm.",
      "We check HACCP, ISO, FSSC and other certificates: right company name, still valid, right products.",
    ),
    href: "/supplier/portal/documents?view=certificates#chung-nhan",
  };
  const shown = names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3}` : "");
  if (names.length) return { ...base, state: "approved", tone: "emerald",
    status: pick(...STATUS.approved), statusEn: STATUS.approved[1],
    metric: shown, metricEn: shown,
    note: pending ? pick(`${pending} chứng nhận khác đang kiểm tra.`, `${pending} more in review.`) : pick("Tải thêm khi có chứng nhận mới.", "Upload more when you get a new one."),
    action: pick("Thêm chứng nhận", "Add certificate"), actionEn: "Add certificate" };
  if (returned) return { ...base, state: "action", tone: "rose",
    status: pick(...STATUS.returned), statusEn: STATUS.returned[1],
    metric: pick(`${returned} chứng nhận cần sửa`, `${returned} to fix`), metricEn: `${returned} to fix`,
    note: pick("Mở trang Giấy tờ để xem lý do và tải lại.", "Open Documents to see why and upload again."),
    action: pick("Tải lại chứng nhận", "Upload again"), actionEn: "Upload again" };
  if (pending) return { ...base, state: "reviewing", tone: "amber",
    status: pick(...STATUS.reviewing), statusEn: STATUS.reviewing[1],
    metric: pick(`${pending} chứng nhận đang kiểm tra`, `${pending} in review`), metricEn: `${pending} in review`,
    note: pick("Không cần gửi lại. Kết quả sẽ hiện ở đây.", "No need to resend. The result will show here."),
    action: pick("Xem chứng nhận", "View certificates"), actionEn: "View certificates" };
  return { ...base, state: "not_started", tone: "ink",
    status: pick(...STATUS.notSubmitted), statusEn: STATUS.notSubmitted[1],
    metric: "", metricEn: "",
    note: pick("Tải bản scan hoặc ảnh chụp rõ của chứng nhận còn hạn.", "Upload a clear scan or photo of a valid certificate."),
    action: pick("Tải chứng nhận", "Upload certificate"), actionEn: "Upload certificate" };
}

export function buildVerificationProgress(input: VerificationProgressInput): VerificationProgress {
  /** Chọn câu theo ngôn ngữ; cả hai bản nằm cạnh nhau để sửa một chỗ là sửa cả hai. */
  const pick = (vi: string, en: string) => (input.locale === "en" ? en : vi);
  const submissions = input.submissions ?? [];
  const requests = input.requests ?? [];
  const items = input.submissionItems ?? {};

  /* --------------------------- Xác thực doanh nghiệp --------------------------- */
  const l1 = latestReview(input.reviews, input.supplierId, 1);
  const docs = (input.documents ?? []).filter((m) =>
    !!m.storage_path && isCompanyDocumentKey(m.checklist_key) && (!input.userId || m.created_by === input.userId));
  const hasBusinessLicense = docs.length > 0;
  const l1Approved = input.reviews.some((v) => v.supplier_id === input.supplierId && v.target_level === 1 && v.status === "approved");

  const step1: VerificationProgressStep = {
    level: 1,
    ...STEP_COPY[1],
    title: pick(STEP_COPY[1].title, STEP_COPY[1].titleEn),
    description: pick(STEP_COPY[1].description, STEP_COPY[1].descriptionEn),
    state: "not_started",
    status: pick(...STATUS.missing),
    statusEn: STATUS.missing[1],
    note: pick(
      "Không cần giấy tờ để bắt đầu. Có thể tải thêm giấy đăng ký kinh doanh để Vexim đối chiếu nhanh hơn.",
      "No documents are needed to start. You may also upload your business registration to speed up the check.",
    ),
    metric: hasBusinessLicense ? pick("Đã tải giấy ĐKKD", "Business registration uploaded") : "",
    metricEn: hasBusinessLicense ? "Business registration uploaded" : "",
    action: pick("Tải giấy tờ", "Upload documents"),
    actionEn: "Upload documents",
    tone: "ink",
  };

  if (l1Approved) {
    const approvedOn = shortDate(l1?.approved_at);
    Object.assign(step1, {
      state: "approved", status: pick(...STATUS.approved), statusEn: STATUS.approved[1],
      note: pick("Hồ sơ và thẻ sản phẩm đang hiện nhãn Verified.", "Your profile and product cards show the Verified label."),
      metric: approvedOn ? pick(`Duyệt ngày ${approvedOn}`, `Approved ${approvedOn}`) : pick("Đã duyệt", "Approved"),
      metricEn: approvedOn ? `Approved ${approvedOn}` : "Approved",
      action: pick("Xem giấy tờ", "View documents"), actionEn: "View documents", tone: "emerald",
    } satisfies Partial<VerificationProgressStep>);
  } else if (l1?.status === "returned") {
    Object.assign(step1, {
      state: "action", status: pick(...STATUS.returned), statusEn: STATUS.returned[1], tone: "rose",
      note: l1.return_reason
        ? pick(`Cần bổ sung: ${l1.return_reason}`, `Needs changes: ${l1.return_reason}`)
        : pick("Tải lại bản đúng trên trang Giấy tờ.", "Upload the correct copy on the Documents page."),
      action: pick("Tải lại giấy tờ", "Upload again"), actionEn: "Upload again",
    } satisfies Partial<VerificationProgressStep>);
  } else if (l1?.status === "submitted") {
    Object.assign(step1, {
      state: "reviewing", status: pick(...STATUS.reviewing), statusEn: STATUS.reviewing[1], tone: "amber",
      note: pick("Không cần gửi lại. Kết quả sẽ hiện ở đây.", "No need to resend. The result will show here."),
      action: pick("Xem giấy tờ", "View documents"), actionEn: "View documents",
    } satisfies Partial<VerificationProgressStep>);
  } else if (l1) {
    Object.assign(step1, {
      state: "action", tone: "amber",
      note: pick("Đã nhận hồ sơ. Chúng tôi sẽ kiểm tra, bạn không cần làm thêm.", "We have your profile and will start the check. Nothing else to do."),
    } satisfies Partial<VerificationProgressStep>);
  }

  /* ------------------ Mã level 2: nhà máy hoặc nhà máy đối tác ------------------ */
  // The profile may have changed since an older review. Match the saved scope,
  // never present an old factory approval as an approved partner contract.
  const scope = "supplierType" in input ? l2ScopeForSupplier(input.supplierType) : "factory";
  const partner = scope === "partner_contract";
  const l2 = latestReview(input.reviews.filter((v) => v.target_level !== 2 || (scope !== null && effectiveL2Scope(v.l2_scope) === scope)), input.supplierId, 2);
  const sub2 = latestSubmission(submissions.filter((s) => s.target_level !== 2 || (scope !== null && effectiveL2Scope(s.l2_scope) === scope)), input.supplierId, 2);
  const done2 = countUploaded(sub2 ? items[sub2.id] : undefined, partner ? ["partner_factory_contract"] : L2_FACTORY_PHOTO_ITEMS.map((item) => item.key));
  const request2 = requests.find((r) => r.supplier_id === input.supplierId && r.target_level === 2) ?? null;
  const bookAction = partner ? pick("Tải hợp đồng", "Upload contract") : pick("Đặt lịch gọi video", "Book a video call");
  const bookActionEn = partner ? "Upload contract" : "Book a video call";

  const step2: VerificationProgressStep = {
    level: 2,
    ...STEP_COPY[2],
    title: pick(STEP_COPY[2].title, STEP_COPY[2].titleEn),
    description: pick(STEP_COPY[2].description, STEP_COPY[2].descriptionEn),
    state: "not_started",
    status: pick(...STATUS.missing),
    statusEn: STATUS.missing[1],
    note: pick("Chọn giờ gọi video. Chúng tôi sẽ gọi lại để chốt giờ.", "Pick a time for the video call. We will call back to confirm."),
    metric: "",
    metricEn: "",
    action: bookAction,
    actionEn: bookActionEn,
    tone: "ink",
  };

  if (partner) Object.assign(step2, {
    title: pick("Xác thực nhà máy đối tác", "Partner factory verification"), titleEn: "Partner factory verification",
    description: pick(
      "Đối chiếu hợp đồng với nhà máy đối tác và gọi video tại nhà máy đó.",
      "We check your contract with the partner factory and hold a video call at that factory.",
    ),
    note: pick("Tải hợp đồng với nhà máy đối tác rồi chọn giờ gọi video.", "Upload the partner factory contract, then pick a time for the video call."),
    metric: done2 ? pick("Đã tải hợp đồng", "Contract uploaded") : "",
    metricEn: done2 ? "Contract uploaded" : "",
  } satisfies Partial<VerificationProgressStep>);
  if (!scope) Object.assign(step2, {
    title: pick("Xác thực nhà máy", "Factory verification"), titleEn: "Factory verification",
    description: pick("Cần cập nhật loại hình nhà cung cấp trước.", "Your supplier type must be set first."),
    note: pick("Hồ sơ chưa có loại hình nhà cung cấp. Liên hệ hỗ trợ để cập nhật.", "Your supplier type is not set. Contact us to update it."),
    metric: pick("Chưa rõ loại hình", "Supplier type needed"), metricEn: "Supplier type needed",
    action: pick("Xem hướng dẫn", "View guidance"), actionEn: "View guidance",
  } satisfies Partial<VerificationProgressStep>);

  // 11/2026: xác thực nhà máy là lịch hẹn gọi video/thực địa, không còn đếm ảnh.
  void L2_TOTAL;
  if (l2?.status === "approved") {
    const approvedOn = shortDate(l2.approved_at);
    Object.assign(step2, {
      state: "approved", status: pick(...STATUS.approved), statusEn: STATUS.approved[1], tone: "emerald",
      note: partner
        ? pick("Đã đối chiếu hợp đồng. Mục này không xác nhận bạn sở hữu nhà máy.", "Contract checked. This does not confirm you own the factory.")
        : pick("Người mua đã đăng nhập tải được báo cáo.", "Signed-in buyers can download the report."),
      metric: approvedOn ? pick(`Duyệt ngày ${approvedOn}`, `Approved ${approvedOn}`) : pick("Đã duyệt", "Approved"),
      metricEn: approvedOn ? `Approved ${approvedOn}` : "Approved",
      action: pick("Xem báo cáo", "View report"), actionEn: "View report",
    } satisfies Partial<VerificationProgressStep>);
  } else if (sub2?.status === "pending_review" || sub2?.status === "accepted") {
    Object.assign(step2, {
      state: "reviewing", status: pick(...STATUS.reviewing), statusEn: STATUS.reviewing[1], tone: "amber",
      note: sub2.status === "accepted"
        ? pick("Đã chốt lịch gọi. Kết quả sẽ hiện ở đây sau cuộc gọi.", "The call is scheduled. The result will show here afterwards.")
        : pick("Đã nhận lịch hẹn. Chúng tôi sẽ liên hệ để chốt giờ.", "Booking received. We will contact you to confirm the time."),
      action: pick("Xem lịch hẹn", "View booking"), actionEn: "View booking",
    } satisfies Partial<VerificationProgressStep>);
  } else if (sub2?.status === "returned") {
    Object.assign(step2, {
      state: "action", status: pick(...STATUS.returned), statusEn: STATUS.returned[1], tone: "rose",
      note: sub2.review_note || pick("Cần đổi giờ hoặc bổ sung thông tin.", "Please change the time or add details."),
      action: pick("Sửa lịch hẹn", "Update booking"), actionEn: "Update booking",
    } satisfies Partial<VerificationProgressStep>);
  } else if (sub2) {
    Object.assign(step2, {
      state: "action", tone: "amber",
      note: partner
        ? pick("Tải hợp đồng và chọn giờ gọi video để gửi lịch hẹn.", "Upload the contract and pick a call time to send the booking.")
        : pick("Chọn giờ gọi video hoặc đến nhà máy rồi gửi lịch hẹn.", "Pick a time for a video call or a visit, then send the booking."),
      action: pick("Gửi lịch hẹn", "Send booking"), actionEn: "Send booking",
    } satisfies Partial<VerificationProgressStep>);
  } else if (scope && request2) {
    const contacted = request2.status === "contacted";
    Object.assign(step2, {
      state: "action", tone: "amber",
      status: contacted ? pick(...STATUS.contacted) : pick(...STATUS.requested), statusEn: (contacted ? STATUS.contacted : STATUS.requested)[1],
      note: contacted
        ? pick("Chúng tôi sẽ gọi để lên kế hoạch. Bạn cũng có thể tự đặt lịch ngay.", "We will call to plan it. You can also book now.")
        : pick("Bạn có thể tự đặt lịch để làm nhanh hơn.", "You can book a call yourself to speed it up."),
    } satisfies Partial<VerificationProgressStep>);
  }

  /* --------------------- Mã level 3: lịch sử xuất khẩu --------------------- */
  const l3 = latestReview(input.reviews, input.supplierId, 3);
  const sub3 = latestSubmission(submissions, input.supplierId, 3);
  const done3 = countUploaded(sub3 ? items[sub3.id] : undefined, L3_KEYS);
  const request3 = requests.find((r) => r.supplier_id === input.supplierId && r.target_level === 3) ?? null;

  const step3: VerificationProgressStep = {
    level: 3,
    ...STEP_COPY[3],
    title: pick(STEP_COPY[3].title, STEP_COPY[3].titleEn),
    description: pick(STEP_COPY[3].description, STEP_COPY[3].descriptionEn),
    state: "not_started",
    status: pick(...STATUS.missing),
    statusEn: STATUS.missing[1],
    note: pick(
      "Tải chứng từ của một lô đã xuất. Không bắt buộc vận đơn. Có thể che thông tin nhạy cảm.",
      "Upload documents for one shipped batch. A bill of lading is optional. You can hide sensitive details.",
    ),
    metric: done3 ? pick(`Đã tải ${done3} loại chứng từ`, `${done3} document types uploaded`) : "",
    metricEn: done3 ? `${done3} document type${done3 === 1 ? "" : "s"} uploaded` : "",
    action: pick("Tải chứng từ", "Upload documents"),
    actionEn: "Upload documents",
    tone: "ink",
  };

  if (l3?.status === "approved") {
    const approvedOn = shortDate(l3.approved_at);
    Object.assign(step3, {
      state: "approved", status: pick(...STATUS.approved), statusEn: STATUS.approved[1], tone: "emerald",
      note: pick("Hồ sơ đang hiện mục Export History Verified.", "Your profile shows Export History Verified."),
      metric: approvedOn ? pick(`Duyệt ngày ${approvedOn}`, `Approved ${approvedOn}`) : pick("Đã duyệt", "Approved"),
      metricEn: approvedOn ? `Approved ${approvedOn}` : "Approved",
      action: pick("Xem chứng từ", "View documents"), actionEn: "View documents",
    } satisfies Partial<VerificationProgressStep>);
  } else if (sub3?.status === "pending_review" || sub3?.status === "accepted") {
    Object.assign(step3, {
      state: "reviewing", status: pick(...STATUS.reviewing), statusEn: STATUS.reviewing[1], tone: "amber",
      note: pick("Không cần gửi lại. Chứng từ tạm khóa trong lúc kiểm tra.", "No need to resend. Documents are locked during the check."),
      action: pick("Xem hồ sơ đã gửi", "View submission"), actionEn: "View submission",
    } satisfies Partial<VerificationProgressStep>);
  } else if (sub3?.status === "returned") {
    Object.assign(step3, {
      state: "action", status: pick(...STATUS.returned), statusEn: STATUS.returned[1], tone: "rose",
      note: sub3.ai_scanned_at && !sub3.reviewed_by
        ? pick(
            `${sub3.review_note ? `Ghi chú trước: ${sub3.review_note} ` : ""}Bạn có thể gửi lại để kiểm tra.`,
            `${sub3.review_note ? `Previous note: ${sub3.review_note} ` : ""}You can send it again for a check.`,
          )
        : sub3.review_note || pick("Mở trang xác thực lịch sử xuất khẩu để xem lý do.", "Open export history verification to see why."),
      action: pick("Bổ sung chứng từ", "Add documents"), actionEn: "Add documents",
    } satisfies Partial<VerificationProgressStep>);
  } else if (sub3) {
    Object.assign(step3, {
      state: "action", tone: "amber",
      note: done3 === 0
        ? pick("Tải ít nhất một chứng từ của lô hàng.", "Upload at least one document for the batch.")
        : pick("Đã có chứng từ. Bấm gửi để được kiểm tra.", "Documents are in. Send them for a check."),
      action: done3 === 0 ? pick("Tải chứng từ", "Upload documents") : pick("Gửi chứng từ", "Send documents"),
      actionEn: done3 === 0 ? "Upload documents" : "Send documents",
    } satisfies Partial<VerificationProgressStep>);
  } else if (request3) {
    const contacted = request3.status === "contacted";
    Object.assign(step3, {
      state: "action", tone: "amber",
      status: contacted ? pick(...STATUS.contacted) : pick(...STATUS.requested), statusEn: (contacted ? STATUS.contacted : STATUS.requested)[1],
      note: contacted
        ? pick("Chúng tôi sẽ gọi để lên kế hoạch. Bạn cũng có thể tải chứng từ ngay.", "We will call to plan it. You can also upload documents now.")
        : pick("Bạn có thể tự tải chứng từ để làm nhanh hơn.", "You can upload the documents yourself to speed it up."),
    } satisfies Partial<VerificationProgressStep>);
  }

  // Thứ tự hiển thị: doanh nghiệp, lịch sử xuất khẩu, nhà máy. Mã level giữ nguyên.
  const steps = [step1, step3, step2];
  const certificate = buildCertificateRow(input, pick);
  const approvedCount = steps.filter((step) => step.state === "approved").length;
  const current = steps.find((step) => step.state !== "approved") ?? null;
  const percent = Math.round((approvedCount / steps.length) * 100);
  // Mục chưa bắt đầu: một nhãn duy nhất, không kèm câu đếm.
  for (const step of steps) {
    if (step.state !== "not_started" || (step.level === 2 && !scope)) continue;
    const label = step.level === 2 && !partner ? STATUS.notRegistered : STATUS.notSubmitted;
    Object.assign(step, { status: pick(label[0], label[1]), statusEn: label[1], metric: "", metricEn: "" });
  }
  const haveCount = approvedCount + (certificate?.state === "approved" ? 1 : 0);
  const total = steps.length + (certificate ? 1 : 0);

  const headline = !current
    ? pick("Bạn đã có đủ các mục xác thực.", "All verifications are done.")
    : current.state === "reviewing"
      ? pick(`${current.title}: đang kiểm tra. Kết quả sẽ hiện ở đây.`, `${current.title} is in review. The result will show here.`)
      : current.state === "action"
        ? pick(`${current.title}: chờ bạn làm tiếp.`, `${current.title} is waiting for you.`)
        : pick(`Việc tiếp theo: ${current.title}.`, `Next: ${current.title}.`);

  return { steps, certificate, approvedCount, haveCount, total, currentLevel: current?.level ?? null, percent, headline };
}
