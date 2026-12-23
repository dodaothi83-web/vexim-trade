/**
 * Nội dung trang so sánh gói /for-suppliers/plans (tiếng Anh và tiếng Việt).
 *
 * Trang đi ngược từ kết quả nhà cung cấp cần: người mua nhắn tin (reach) ← người mua tin gian hàng
 * (trust) ← người mua nhìn thấy sản phẩm (found). Số liệu, giá và danh sách quyền lợi KHÔNG viết ở đây:
 * trang đọc từ bảng gói trong CRM (/crm/plans). Câu tiếng Việt tối đa 120 ký tự (scripts/check-ui-copy.mjs).
 */
export type PlansPageLang = "en" | "vi";

type Shot = { alt: string; caption: string };

export type PlansPageCopy = {
  metaTitle: string;
  metaDescription: string;
  home: string;
  parent: string;
  crumb: string;
  h1: string;
  intro: string;
  free: string;
  months: string;
  fit: { basic: string; premium: string; pro: string };
  choose: string;
  createAccount: string;
  noAccount: string;
  /** Danh sách quyền lợi soạn trong CRM chỉ có tiếng Việt; trống nếu không cần ghi chú. */
  featureNote: string;
  benefitsTitle: string;
  sampleNote: string;
  benefits: {
    reach: { title: string; body: string; shot: Shot };
    page: { title: string; body: string; basic: Shot; paid: Shot };
    aplus: { title: string; body: string; basic: Shot; paid: Shot };
    found: { title: string; body: string; shot: Shot };
  };
  tableTitle: string;
  tableFeature: string;
  groups: { reach: string; trust: string; found: string };
  rows: {
    rfqOpens: string; instant: string; daily: string; chatStorage: string;
    storefront: string; aplus: string; video: string;
    products: string; weekly: string; featured: string;
  };
  values: {
    yes: string; no: string; unlimited: string; perMonth: string; perDay: string; minutes: string;
    weekly: { basic: string; premium: string; pro: string };
  };
  notesTitle: string;
  notes: string[];
};

export const PLANS_PAGE_COPY: Record<PlansPageLang, PlansPageCopy> = {
  en: {
    metaTitle: "Compare supplier plans: Basic, Premium and Pro",
    metaDescription: "Prices and benefits of the Vexim Trade supplier plans, with screenshots of what buyers see on each plan.",
    home: "Home",
    parent: "For suppliers",
    crumb: "Compare plans",
    h1: "Compare Basic, Premium and Pro",
    intro: "Each plan changes three things: how soon you hear about new requests, how your page looks to buyers, and how often they see your products.",
    free: "Free",
    months: "{n} months",
    fit: {
      basic: "For a first listing with a small product range.",
      premium: "For suppliers who want to show their factory, process and quality.",
      pro: "For a large range, and to be introduced to buyers every week.",
    },
    choose: "Choose {plan}",
    createAccount: "Create an account",
    noAccount: "No account yet?",
    featureNote: "Plan details are published in Vietnamese.",
    benefitsTitle: "What changes when you upgrade",
    sampleNote: "Real screens from Vexim Trade, using a sample company.",
    benefits: {
      reach: {
        title: "Hear about new requests right away",
        body: "When Vexim publishes a buying request in your category, you get an email immediately. Each request can be opened by up to 8 suppliers.",
        shot: { alt: "Email to a supplier about a new buying request for cashew kernels", caption: "Instant request email" },
      },
      page: {
        title: "A company page that shows your strengths first",
        body: "Buyers see your cover photo, introduction and key figures as soon as the page opens. You choose the colour and which figures to show.",
        basic: { alt: "Standard supplier page on the Basic plan", caption: "Basic" },
        paid: { alt: "Premium supplier page with a large cover photo and four key figures", caption: "Premium and Pro" },
      },
      aplus: {
        title: "Product descriptions with photos and video",
        body: "A+ content lets you present your process, packing and common questions with images. Basic descriptions are text only.",
        basic: { alt: "Text-only product description on the Basic plan", caption: "Basic" },
        paid: { alt: "A+ product description with factory photo, highlights and grading details", caption: "Premium and Pro" },
      },
      found: {
        title: "Introduced in the weekly buyer email",
        body: "Pro suppliers take turns in the featured section, sent to buyers who follow their category. The section is labelled Sponsored.",
        shot: { alt: "Weekly buyer email with a featured supplier section above new products", caption: "Weekly email, Pro supplier featured" },
      },
    },
    tableTitle: "Side by side",
    tableFeature: "Benefit",
    groups: { reach: "Receive requests and talk with buyers", trust: "Earn buyers' trust", found: "Be seen by buyers" },
    rows: {
      rfqOpens: "Buying requests you can open",
      instant: "Instant email for new requests",
      daily: "Daily summary of new requests",
      chatStorage: "Storage for chat files",
      storefront: "Premium company page",
      aplus: "A+ content (photos, video)",
      video: "Total video length",
      products: "Products",
      weekly: "New products in the weekly buyer email",
      featured: "Featured supplier in the weekly buyer email",
    },
    values: {
      yes: "Included", no: "Not included", unlimited: "Unlimited", perMonth: "{n} a month", perDay: "Up to {n} a day", minutes: "{n} minutes",
      weekly: { basic: "After Premium", premium: "After Pro", pro: "Shown first" },
    },
    notesTitle: "Before you choose",
    notes: [
      "Plans do not affect verification badges or your position in search results.",
      "Nothing is charged online. Send a request in the supplier portal and Vexim contacts you to confirm.",
      "When a paid plan ends you return to Basic. Published products stay visible; A+ content and the premium page are hidden.",
    ],
  },
  vi: {
    metaTitle: "So sánh gói nhà cung cấp: Basic, Premium và Pro",
    metaDescription: "Giá và quyền lợi các gói nhà cung cấp trên Vexim Trade, kèm ảnh chụp trang người mua nhìn thấy ở từng gói.",
    home: "Trang chủ",
    parent: "Dành cho nhà cung cấp",
    crumb: "So sánh các gói",
    h1: "So sánh gói Basic, Premium và Pro",
    intro: "Gói quyết định bạn biết yêu cầu mới sớm đến đâu, trang của bạn trông thế nào và người mua thấy bạn ở đâu.",
    free: "Miễn phí",
    months: "{n} tháng",
    fit: {
      basic: "Phù hợp khi mới lên sàn, có ít sản phẩm.",
      premium: "Phù hợp khi muốn cho người mua thấy rõ nhà máy, quy trình và chất lượng.",
      pro: "Phù hợp khi có nhiều sản phẩm và muốn được giới thiệu trong thư tuần.",
    },
    choose: "Chọn gói {plan}",
    createAccount: "Tạo tài khoản",
    noAccount: "Chưa có tài khoản?",
    featureNote: "",
    benefitsTitle: "Nâng gói thì khác gì",
    sampleNote: "Ảnh chụp từ Vexim Trade, dùng doanh nghiệp mẫu. Người mua xem trang bằng tiếng Anh.",
    benefits: {
      reach: {
        title: "Biết yêu cầu mua hàng mới ngay khi đăng",
        body: "Vexim gửi email ngay khi có yêu cầu đúng ngành hàng. Mỗi yêu cầu chỉ có tối đa 8 nhà cung cấp mở.",
        shot: { alt: "Email báo nhà cung cấp có yêu cầu mua hạt điều mới", caption: "Email báo yêu cầu mới" },
      },
      page: {
        title: "Trang doanh nghiệp nêu thế mạnh trước tiên",
        body: "Vừa mở trang, người mua thấy ảnh bìa, lời giới thiệu và số liệu chính. Bạn tự chọn màu và số liệu.",
        basic: { alt: "Trang nhà cung cấp tiêu chuẩn ở gói Basic", caption: "Basic" },
        paid: { alt: "Trang nhà cung cấp cao cấp có ảnh bìa lớn và bốn số liệu chính", caption: "Premium và Pro" },
      },
      aplus: {
        title: "Mô tả sản phẩm có ảnh và video",
        body: "Nội dung A+ trình bày quy trình, đóng gói và câu hỏi thường gặp bằng hình ảnh. Gói Basic chỉ có chữ.",
        basic: { alt: "Mô tả sản phẩm chỉ có chữ ở gói Basic", caption: "Basic" },
        paid: { alt: "Mô tả sản phẩm A+ có ảnh nhà máy, điểm nổi bật và cách phân loại", caption: "Premium và Pro" },
      },
      found: {
        title: "Được giới thiệu trong thư tuần gửi người mua",
        body: "Nhà cung cấp Pro luân phiên ở mục nổi bật, gửi người mua theo dõi đúng ngành. Mục này ghi rõ là tài trợ.",
        shot: { alt: "Thư tuần gửi người mua, mục nhà cung cấp nổi bật nằm trên sản phẩm mới", caption: "Thư tuần, nhà cung cấp Pro ở mục nổi bật" },
      },
    },
    tableTitle: "Bảng so sánh",
    tableFeature: "Quyền lợi",
    groups: { reach: "Nhận yêu cầu và trao đổi", trust: "Tạo niềm tin với người mua", found: "Được người mua nhìn thấy" },
    rows: {
      rfqOpens: "Số yêu cầu mua hàng được mở",
      instant: "Email ngay khi có yêu cầu mới",
      daily: "Email tổng hợp yêu cầu mới hằng ngày",
      chatStorage: "Dung lượng tệp gửi trong chat",
      storefront: "Trang doanh nghiệp cao cấp",
      aplus: "Nội dung A+ (ảnh, video)",
      video: "Tổng thời lượng video",
      products: "Số sản phẩm",
      weekly: "Sản phẩm mới trong thư tuần gửi người mua",
      featured: "Mục nổi bật trong thư tuần gửi người mua",
    },
    values: {
      yes: "Có", no: "Không có", unlimited: "Không giới hạn", perMonth: "{n} mỗi tháng", perDay: "Tối đa {n} mỗi ngày", minutes: "{n} phút",
      weekly: { basic: "Xếp sau Premium", premium: "Xếp sau Pro", pro: "Xếp đầu" },
    },
    notesTitle: "Trước khi chọn gói",
    notes: [
      "Gói không ảnh hưởng nhãn xác thực và thứ tự trong kết quả tìm kiếm.",
      "Không thu phí trên trang. Bạn gửi yêu cầu trong cổng nhà cung cấp, Vexim liên hệ để xác nhận.",
      "Hết hạn gói, tài khoản về Basic. Sản phẩm đã đăng vẫn hiện; nội dung A+ và trang cao cấp được ẩn.",
    ],
  },
};
