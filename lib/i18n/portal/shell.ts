/**
 * Chuỗi khung cổng nhà cung cấp: menu trái, thanh trên và các nhãn dùng ở layout.
 *
 * `en` là bản gốc; `vi` được khai báo theo kiểu suy ra từ nó nên thiếu khoá là lỗi biên dịch.
 */
const en = {
  brand: "VEXIM TRADE",
  portalName: "Supplier portal",
  nav: {
    overview: "Overview",
    storefront: "Business profile",
    products: "Products",
    categories: "Business categories",
    traffic: "Statistics",
    board: "Buying requests",
    boardNew: "New buying requests in your categories",
    messages: "Messages",
    verificationCenter: "Verification center",
    profile: "Company details",
    services: "Vexim services",
    boost: "Boost products",
    guides: "Guides",
  },
  /** Hai tab của mục Yêu cầu mua hàng: bảng yêu cầu chung và RFQ của nhà cung cấp. */
  requestTabs: {
    label: "Buying requests",
    board: "Request board",
    mine: "My RFQs",
  },
  groups: {
    shop: "STOREFRONT",
    work: "WORK",
    grow: "GROW",
    account: "HELP",
  },
  sidebar: {
    openMenu: "Open menu",
    closeMenu: "Close menu",
  },
  /** Thanh trên: doanh nghiệp đang quản lý (trái) và tài khoản (phải). */
  header: {
    viewPublicPage: "View public page",
    status: {
      noProfile: "No company profile yet",
      notStarted: "Profile not submitted",
      pending: "Profile awaiting review",
      changesRequested: "Profile needs updates",
      live: "Storefront active",
      notPublic: "Storefront not public yet",
      suspended: "Storefront paused",
    },
  },
  account: {
    open: "Account menu",
    signOut: "Sign out",
  },
  topbar: {
    language: "Language",
    website: "Buying requests on the website",
    notifications: "Notifications",
    notificationsUnread: "Notifications, {count} unread",
    loading: "Loading",
    readsUnknown: "Read receipts unavailable",
    rfqsUnknown: "Quote requests could not be loaded",
    unreadCount: "{count} unread",
    allRead: "All read",
    saving: "Saving",
    markAllRead: "Mark all read",
    markRead: "Mark as read",
    empty: "No notifications yet.",
    loadingNotifications: "Loading notifications.",
    footerHint: "Pick a title to open the page that needs action.",
  },
  layout: {
    noCompany: "No company profile yet",
  },
} as const;

type DeepStrings<T> = {
  [K in keyof T]: T[K] extends string
    ? string
    : T[K] extends readonly string[]
      ? readonly string[]
      : DeepStrings<T[K]>;
};

export type ShellMessages = DeepStrings<typeof en>;

const vi: ShellMessages = {
  brand: "VEXIM TRADE",
  portalName: "Cổng nhà cung cấp",
  nav: {
    overview: "Tổng quan",
    storefront: "Hồ sơ doanh nghiệp",
    products: "Sản phẩm",
    categories: "Danh mục kinh doanh",
    traffic: "Thống kê",
    board: "Yêu cầu mua hàng",
    boardNew: "Yêu cầu mua hàng mới trong ngành của bạn",
    messages: "Tin nhắn",
    verificationCenter: "Trung tâm xác thực",
    profile: "Thông tin doanh nghiệp",
    services: "Dịch vụ Vexim",
    boost: "Đẩy sản phẩm",
    guides: "Hướng dẫn",
  },
  requestTabs: {
    label: "Yêu cầu mua hàng",
    board: "Bảng yêu cầu",
    mine: "RFQ của tôi",
  },
  groups: {
    shop: "GIAN HÀNG",
    work: "CÔNG VIỆC",
    grow: "PHÁT TRIỂN",
    account: "HỖ TRỢ",
  },
  sidebar: {
    openMenu: "Mở menu",
    closeMenu: "Đóng menu",
  },
  header: {
    viewPublicPage: "Xem trang công khai",
    status: {
      noProfile: "Chưa có hồ sơ doanh nghiệp",
      notStarted: "Chưa gửi hồ sơ",
      pending: "Hồ sơ đang chờ duyệt",
      changesRequested: "Hồ sơ cần cập nhật",
      live: "Gian hàng đang hoạt động",
      notPublic: "Gian hàng chưa công khai",
      suspended: "Gian hàng tạm ngừng công khai",
    },
  },
  account: {
    open: "Menu tài khoản",
    signOut: "Đăng xuất",
  },
  topbar: {
    language: "Ngôn ngữ",
    website: "Yêu cầu mua trên website",
    notifications: "Thông báo",
    notificationsUnread: "Thông báo, {count} chưa đọc",
    loading: "Đang tải",
    readsUnknown: "Chưa đọc được dấu đã đọc",
    rfqsUnknown: "Chưa tải được yêu cầu báo giá",
    unreadCount: "{count} chưa đọc",
    allRead: "Đã đọc hết",
    saving: "Đang lưu",
    markAllRead: "Đã đọc hết",
    markRead: "Đánh dấu đã đọc",
    empty: "Chưa có thông báo nào.",
    loadingNotifications: "Đang tải thông báo.",
    footerHint: "Chọn tiêu đề để mở trang cần xử lý.",
  },
  layout: {
    noCompany: "Chưa có hồ sơ doanh nghiệp",
  },
};

export const shellMessages = { en, vi };
