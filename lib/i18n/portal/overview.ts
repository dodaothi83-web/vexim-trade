/**
 * Chuỗi trang tổng quan cổng nhà cung cấp (cụm 1 của giai đoạn 2).
 *
 * Các chuỗi có ngoặc nhọn là mẫu; `fill()` trong `lib/i18n/format.ts` thay giá trị vào.
 * Số và ngày do trang định dạng theo `intlLocale(locale)`, không nhét sẵn vào chuỗi.
 */
const en = {
  eyebrow: "Supplier portal · private",
  title: "Overview",
  onboardingTitle: "Complete your company profile",
  actions: {
    addProduct: "Add product",
  },
  changesRequested: {
    title: "Your profile needs more information. Update it and resubmit for review.",
    note: "What to add: {note}",
  },
  pending: {
    boardPreview: {
      title: "Buying requests open on Vexim",
      sub: "Open buying requests and contact buyers once your profile is approved.",
      empty: "No open requests right now. New requests will show here.",
      viewAll: "See all requests",
    },
    title: "Profile awaiting review",
    body: "Your profile for {company} has been sent and is waiting for review. The result goes to {email}.",
    timing: "Usually within 1 working day",
    disclaimer:
      "This page updates on its own. Approval opens the portal; business, export history and factory are verified separately later.",
    afterTitle: "Once approved, you can",
    helpTitle: "Need to change something or ask a question?",
    helpBody: "Contact our support team:",
    steps: {
      submit: { label: "Profile sent", note: "Done" },
      review: { label: "Profile review", note: "In progress" },
      open: { label: "Portal opens", note: "After approval" },
      products: { label: "Products and RFQs", note: "After the portal opens" },
    },
  },
  degraded: {
    title: "Some portal data did not load",
    body:
      "Everything else still works. If this keeps happening, contact support so they can check the configuration.",
    labels: {
      products: "products",
      invites: "the list of assigned RFQs",
      certificates: "certificates",
      submissions: "self-submitted profiles",
      requests: "verification requests",
      documents: "documents in the check",
      items: "submitted evidence",
    },
  },
  status: {
    aria: "Storefront status",
    published: "Profile is public",
    unpublished: "Profile is not public",
    portalOpen: "Storefront active",
    checks: {
      business: "Business verification",
      l2Partner: "Partner factory verification",
      l2Factory: "Factory verification",
      l2Unknown: "Supplier type needed",
      l3: "Export history verification",
    },
    products: "{count} products",
    certificates: "{count} certificates",
    viewPublic: "View public page",
    publicNote: "The public page only opens once the content is approved and the profile is published.",
  },
  kpi: {
    aria: "Storefront numbers",
    approved: { label: "Approved products", note: "Out of {total} products" },
    pending: { label: "Awaiting review", note: "{draft} drafts · {changes} need changes · {paused} hidden" },
    rfqs: {
      label: "RFQs waiting for your reply",
      nextDue: "Nearest deadline {date}",
      overdue: "An RFQ is overdue since {date}",
      none: "No open deadlines",
    },
    received: { label: "RFQs received in 30 days", note: "{count} invitations answered" },
  },
  work: {
    title: "Waiting for you",
    empty: "Nothing needs your attention.",
    rows: {
      changes: "Products needing changes from feedback",
      rfqs: "RFQs waiting for your reply",
      expiring: "Certificates expiring within 60 days",
    },
  },
  boardFeed: {
    title: "New buying requests in your categories",
    sub: "Requests Vexim has reviewed in the last 7 days. Open one to see the buyer's contact details and chat.",
    empty: "No new requests in your categories this week. Turn on category emails to hear first.",
    viewAll: "Open buying requests",
    posted: "Posted {date}",
  },
  verificationLine: {
    title: "Build buyer trust",
    body: "Buyers trust verified suppliers more and can filter to find them. Each badge shows on your profile.",
    count: "{done} of {total} badges",
    add: "Add a badge",
    link: "Verification centre",
  },
  activity: {
    title: "Your activity label",
    body: "Buyers see when you were last active next to your company name: \"Online now\" while you have the portal open, \"Active today\" within 24 hours, then the number of days since your last visit, for example \"Active 3 days ago\". After 30 days without a visit the label is hidden.",
    tip: "Opening the portal once a day keeps the \"Active today\" label. A quick check of messages and new RFQs is enough.",
    views: "Your profile and products had {count} views in the last 7 days.",
    viewsLink: "See traffic",
  },
  footer: "Direct RFQs show buyer contact to the supplier the buyer chose. Open RFQs show it only when the buyer shares it with you.",
  levelChip: { approved: "Verified", pending: "In review", off: "Not verified" },
  pendingRefresh: "The status refreshes on its own while this page stays open.",
};

type DeepStrings<T> = {
  [K in keyof T]: T[K] extends string
    ? string
    : T[K] extends readonly string[]
      ? readonly string[]
      : DeepStrings<T[K]>;
};

export type OverviewMessages = DeepStrings<typeof en>;

const vi: OverviewMessages = {
  eyebrow: "Cổng nhà cung cấp · riêng tư",
  title: "Tổng quan",
  onboardingTitle: "Hoàn thiện hồ sơ doanh nghiệp",
  actions: {
    addProduct: "Thêm sản phẩm",
  },
  changesRequested: {
    title: "Hồ sơ cần bổ sung thông tin. Cập nhật và gửi lại để được xét duyệt.",
    note: "Nội dung cần bổ sung: {note}",
  },
  pending: {
    boardPreview: {
      title: "Yêu cầu mua hàng đang mở trên sàn",
      sub: "Mở yêu cầu mua hàng và liên hệ người mua sau khi hồ sơ được duyệt.",
      empty: "Hiện chưa có yêu cầu đang mở. Yêu cầu mới sẽ hiện ở đây.",
      viewAll: "Xem tất cả yêu cầu",
    },
    title: "Hồ sơ đang chờ duyệt",
    body: "Hồ sơ {company} đã gửi và đang chờ duyệt. Kết quả sẽ gửi về {email}.",
    timing: "Thường có kết quả trong 1 ngày làm việc",
    disclaimer:
      "Trang tự cập nhật khi có kết quả. Duyệt hồ sơ để mở cổng; doanh nghiệp, xuất khẩu, nhà máy được xác thực riêng sau.",
    afterTitle: "Khi hồ sơ được duyệt, bạn có thể",
    helpTitle: "Cần sửa thông tin hoặc hỏi thêm?",
    helpBody: "Liên hệ bộ phận hỗ trợ:",
    steps: {
      submit: { label: "Gửi hồ sơ", note: "Đã xong" },
      review: { label: "Duyệt hồ sơ", note: "Đang xử lý" },
      open: { label: "Mở cổng", note: "Sau khi duyệt" },
      products: { label: "Sản phẩm và RFQ", note: "Sau khi mở cổng" },
    },
  },
  degraded: {
    title: "Một phần dữ liệu cổng chưa tải được",
    body:
      "Phần còn lại vẫn dùng bình thường. Nếu tình trạng này kéo dài, liên hệ bộ phận hỗ trợ để kiểm tra cấu hình.",
    labels: {
      products: "sản phẩm",
      invites: "danh sách RFQ được chuyển",
      certificates: "chứng nhận",
      submissions: "hồ sơ tự gửi",
      requests: "yêu cầu kiểm định",
      documents: "giấy tờ đợt kiểm",
      items: "bằng chứng đã nộp",
    },
  },
  status: {
    aria: "Trạng thái gian hàng",
    published: "Hồ sơ đang công khai",
    unpublished: "Hồ sơ chưa công khai",
    portalOpen: "Gian hàng đang hoạt động",
    checks: {
      business: "Xác thực doanh nghiệp",
      l2Partner: "Xác thực nhà máy đối tác",
      l2Factory: "Xác thực nhà máy",
      l2Unknown: "Chưa rõ loại hình",
      l3: "Xác thực lịch sử xuất khẩu",
    },
    products: "{count} sản phẩm",
    certificates: "{count} chứng nhận",
    viewPublic: "Xem trang công khai",
    publicNote: "Trang công khai chỉ mở sau khi nội dung được duyệt và hồ sơ được xuất bản.",
  },
  kpi: {
    aria: "Số liệu gian hàng",
    approved: { label: "Sản phẩm đã duyệt", note: "Trên {total} sản phẩm" },
    pending: { label: "Đang chờ duyệt", note: "{draft} bản nháp · {changes} cần chỉnh sửa · {paused} tạm ẩn" },
    rfqs: {
      label: "RFQ cần bạn phản hồi",
      nextDue: "Hạn gần nhất {date}",
      overdue: "Có RFQ quá hạn từ {date}",
      none: "Không có hạn nào đang mở",
    },
    received: { label: "RFQ nhận trong 30 ngày", note: "{count} lời mời đã có phản hồi" },
  },
  work: {
    title: "Việc đang chờ bạn",
    empty: "Không có việc cần xử lý.",
    rows: {
      changes: "Sản phẩm cần chỉnh sửa theo góp ý",
      rfqs: "RFQ đang chờ bạn phản hồi",
      expiring: "Chứng nhận sắp hết hạn trong 60 ngày",
    },
  },
  boardFeed: {
    title: "Yêu cầu mua hàng mới trong ngành của bạn",
    sub: "Yêu cầu Vexim đã duyệt trong 7 ngày qua. Mở RFQ để xem liên hệ và chat với người mua.",
    empty: "Tuần này chưa có yêu cầu mới trong ngành của bạn. Bật email theo ngành để biết sớm nhất.",
    viewAll: "Mở bảng yêu cầu",
    posted: "Đăng {date}",
  },
  verificationLine: {
    title: "Tăng uy tín với người mua",
    body: "Người mua tin nhà cung cấp đã xác thực hơn và có thể lọc để tìm họ. Mỗi dấu hiện ngay trên hồ sơ của bạn.",
    count: "Đã có {done}/{total} dấu",
    add: "Thêm dấu xác thực",
    link: "Trung tâm xác thực",
  },
  activity: {
    title: "Nhãn hoạt động của bạn",
    body: "Người mua thấy lần cuối bạn hoạt động ngay cạnh tên doanh nghiệp: \"Online now\" khi bạn đang mở cổng, \"Active today\" nếu vào trong 24 giờ, sau đó ghi số ngày từ lần cuối bạn vào, ví dụ \"Active 3 days ago\". Quá 30 ngày không vào thì nhãn ẩn.",
    tip: "Mỗi ngày mở cổng một lần là giữ được nhãn \"Active today\". Chỉ cần xem tin nhắn và RFQ mới là đủ.",
    views: "Hồ sơ và sản phẩm của bạn có {count} lượt xem trong 7 ngày qua.",
    viewsLink: "Xem lượt truy cập",
  },
  footer: "RFQ đích danh hiện liên hệ người mua cho nhà cung cấp được chọn. RFQ chung chỉ hiện liên hệ khi người mua chia sẻ.",
  levelChip: { approved: "Đã xác thực", pending: "Đang kiểm tra", off: "Chưa xác thực" },
  pendingRefresh: "Trạng thái tự cập nhật khi trang đang mở.",
};

export const overviewMessages = { en, vi } as const;

/** Nhãn trạng thái chip xác thực, dùng cho `LevelChip` ở portal-ui. */
export type LevelChipMessages = OverviewMessages["levelChip"];
