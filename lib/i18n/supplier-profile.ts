/**
 * Chữ giao diện trang hồ sơ nhà cung cấp /suppliers/<slug>, tiếng Anh và tiếng Việt.
 *
 * Ngôn ngữ theo ?lang=vi như các trang công khai khác (bản dựng sẵn riêng, xem
 * lib/public/supplier-route.ts). Chỉ dịch chữ của Vexim: nội dung nhà cung cấp tự viết giữ ngôn
 * ngữ gốc (lib/public/supplier-display.ts). Phía người mua dùng "Hỏi giá", không dùng "RFQ".
 * Câu tiếng Việt không quá 120 ký tự (scripts/check-ui-copy.mjs); câu dài tách thành mảng.
 */
import type { PublicFactoryReview } from "@/lib/verification-status";

export type SupplierLang = "en" | "vi";

export function supplierLang(value: string | null | undefined): SupplierLang {
  return value === "vi" ? "vi" : "en";
}

/** Thêm ?lang=vi cho link khi đang ở tiếng Việt; giữ nguyên link tiếng Anh và #neo. */
export function supplierHref(href: string, lang: SupplierLang): string {
  if (lang !== "vi") return href;
  const [path, hash] = href.split("#");
  const joined = `${path}${path.includes("?") ? "&" : "?"}lang=vi`;
  return hash === undefined ? joined : `${joined}#${hash}`;
}

/** Thay {key} trong chuỗi bằng giá trị tương ứng. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

const en = {
  home: "Home",
  vietnam: "Vietnam",
  notFound: "Supplier not found",
  metaTitle: "{name} | {type} in {province}",
  metaFallback: "Explore {name}'s buyer-ready products and request a quote through Vexim Trade.",
  testProfile: "Test profile · Not a commercial supplier offer. Do not use these details to place an order.",
  pdf: "Company profile (PDF)",
  chat: "Chat",
  chatWithSupplier: "Chat with supplier",
  requestQuote: "Request a quote",
  askSamples: "Ask about samples",
  related: "Explore other suppliers",
  onRequest: "On request",
  days: "{n} days",
  day: "1 day",
  weeks: "{n} weeks",
  week: "1 week",
  privateLabel: "Private label stated",
  founded: "Founded {year}",
  employees: "{n} employees",
  supplierType: "Supplier type",
  coverAlt: "{name}, company cover photo",
  logoAlt: "{name} logo",
  sections: "Supplier sections",
  nav: { products: "Products", showcase: "Showcase", about: "About", capabilities: "Capabilities", verification: "Verification", certificates: "Certificates", details: "Company details" },
  catalogue: "Supplier catalogue",
  productsTitle: "Products",
  testEntries: "Test entries on this profile are not commercial offers.",
  listingsNote: "Listings ready to share with buyers. Prices, where shown, are references; request a quote for current terms.",
  noListings: "No individual product listings are available yet. See the main products below or ask Vexim about specifications and availability.",
  noProducts: "No buyer-ready products are available on this profile yet. Products appear here only after the listing and shareable media meet publication requirements.",
  aboutTitle: "About this supplier",
  noIntro: "This supplier has not added an introduction yet. See the business details below or ask Vexim for more information.",
  noInfo: "Supplier information has not been provided yet. Ask Vexim for details before making a sourcing decision.",
  businessDetails: "Business details",
  providedConfirmDetails: "Provided by the supplier. Confirm details when requesting a quote.",
  mainProducts: "Main products",
  marketsServed: "Markets served or targeted",
  insideCompany: "Inside the company",
  aplusNote: "Content provided by the supplier. It is not evidence of a Vexim check; see Supplier checks for what has been reviewed.",
  certificatesTitle: "Certificates on file",
  certificatesNote: "Images are the document copies shared by the supplier. Holder names and expiry dates come from these copies. Issuer authentication is a separate check.",
  galleryTitle: "Supplier gallery",
  galleryNote: "Shared supplier images; not evidence of factory verification.",
  galleryAlt: "{name} gallery",
  tradeAside: "Trade details and enquiry",
  tradeTitle: "Trade overview",
  providedConfirmTerms: "Provided by the supplier. Confirm terms when requesting a quote.",
  minimumOrder: "Minimum order",
  portsIncoterms: "Export ports / Incoterms",
  leadTime: "Lead time",
  monthlyCapacity: "Monthly capacity",
  annualRevenue: "Annual revenue",
  annualOutput: "Annual output",
  paymentTerms: "Payment terms",
  exportMarkets: "Export markets",
  enquiriesNote: "Enquiries go through Vexim Trade. Supplier email and phone are not displayed publicly.",
  detailsTitle: "Company details",
  legalName: "Legal name",
  tradeName: "Trade name",
  registeredAddress: "Registered address",
  askAddress: "Ask Vexim for the registered address before contracting.",
  contact: "Contact",
  introduction: "Request an introduction through Vexim",
  detailsNote: "Legal name and registered address come from the supplier record held by Vexim. The company website is supplier-provided, not verified by Vexim. Email, phone and internal verification documents are not published.",
  report: "Report this supplier",
  verification: {
    title: "Verification details",
    intro: "What Vexim has checked for this supplier, and what is not verified yet.",
    checked: "Checked {date}",
    verified: "Verified",
    notYet: "Not yet verified",
    reviewedBy: "Reviewed by {name}",
    certificateRow: "Certificate Verified · {name}",
    certificate: "Certificate Verified",
    validTo: "Valid to {date}",
    partnerHolder: "Issued to the supplier's partner factory.",
    ownHolder: "Issued to this company.",
    holderChecked: "Holder, validity and scope checked by Vexim.",
    noCertificate: "No certificate checked by Vexim is published yet.",
    footer: "Verification shows what Vexim checked. It does not affect search ranking. Confirm product requirements before ordering.",
    howWeVerify: "How we verify",
    scope: {
      export_history: "Applies only to the evidence reviewed; it does not by itself prove an end buyer received the goods.",
      factory: "Applies only to the reviewed facility.",
      partner_factory: "The contract review does not establish ownership or a factory inspection.",
    } as Record<string, string>,
  },
  chips: { label: "Verified by Vexim", certificateTitle: "Certificate verified by Vexim", details: "View verification details" },
  premium: {
    stats: { capacity: "Capacity", founded: "Founded", employees: "Employees", markets: "Export markets", lead_time: "Lead time", moq: "Minimum order", incoterms: "Incoterms" } as Record<string, string>,
    markets: "{n} markets",
    notEvidence: "Images and text shared by the supplier. They are not evidence of a Vexim check.",
    showcase: "Company showcase",
    inside: "Inside {name}",
    video: "{name} factory video",
  },
  rail: { label: "Supplier products", previous: "Show previous products", next: "Show next products", scroll: "Scroll to see all {n} products." },
  grid: { browse: "Browse by category", more: "More products", filter: "Filter products by category", featured: "Featured products", all: "All", page: "Show featured products {from}–{to}" },
  certRail: {
    swipe: "Swipe to see every certificate · tap one to open it",
    select: "Select a certificate to open the full image.",
    previous: "Previous certificates",
    next: "Next certificates",
    list: "Certificates on file ({n})",
    close: "Close certificate preview",
    view: "View {name} certificate",
    pdfOnFile: "PDF on file",
    askCopy: "Ask Vexim for a copy",
    validUntil: "Valid until",
    thirdParty: "Third-party holder · {name}",
    issuer: "Issuer: {name}",
    alt: "{name} certificate",
    altIssuer: "{name} certificate issued by {issuer}",
  },
  website: { label: "Website", aria: "Company website: {domain} (opens in a new tab)" },
  download: { preparing: "Preparing PDF…", failed: "Could not create the PDF. Please try again.", reportFailed: "Could not load the report.", report: "Download factory review (PDF)", signIn: "· sign in" },
  chatAria: "Chat with {name}",
  aplus: { highlights: "Highlights", faq: "Questions buyers ask" },
  supplierTypes: { manufacturer: "Manufacturer", trading: "Trading company", cooperative: "Cooperative", none: "Supplier" } as Record<string, string>,
};

export type SupplierProfileCopy = typeof en;

const vi: SupplierProfileCopy = {
  home: "Trang chủ",
  vietnam: "Việt Nam",
  notFound: "Không tìm thấy nhà cung cấp",
  metaTitle: "{name} | {type} tại {province}",
  metaFallback: "Xem sản phẩm của {name} và hỏi giá qua Vexim Trade.",
  testProfile: "Hồ sơ thử nghiệm · Không phải chào hàng thật. Không dùng thông tin này để đặt hàng.",
  pdf: "Hồ sơ công ty (PDF)",
  chat: "Chat",
  chatWithSupplier: "Chat với nhà cung cấp",
  requestQuote: "Hỏi giá",
  askSamples: "Hỏi về mẫu thử",
  related: "Nhà cung cấp khác",
  onRequest: "Theo yêu cầu",
  days: "{n} ngày",
  day: "1 ngày",
  weeks: "{n} tuần",
  week: "1 tuần",
  privateLabel: "Có nhận làm nhãn riêng",
  founded: "Thành lập năm {year}",
  employees: "{n} nhân sự",
  supplierType: "Loại hình nhà cung cấp",
  coverAlt: "Ảnh bìa của {name}",
  logoAlt: "Logo {name}",
  sections: "Các mục trên trang",
  nav: { products: "Sản phẩm", showcase: "Trưng bày", about: "Giới thiệu", capabilities: "Năng lực", verification: "Xác thực", certificates: "Chứng nhận", details: "Thông tin công ty" },
  catalogue: "Danh mục sản phẩm",
  productsTitle: "Sản phẩm",
  testEntries: "Sản phẩm trên hồ sơ thử nghiệm không phải chào hàng thật.",
  listingsNote: "Giá hiển thị (nếu có) chỉ để tham khảo. Hãy hỏi giá để biết điều kiện hiện tại.",
  noListings: "Chưa có sản phẩm nào được đăng riêng. Xem sản phẩm chính bên dưới hoặc hỏi Vexim về quy cách và nguồn hàng.",
  noProducts: "Hồ sơ này chưa có sản phẩm hiển thị. Sản phẩm chỉ hiện khi tin đăng và ảnh đạt yêu cầu công bố.",
  aboutTitle: "Giới thiệu nhà cung cấp",
  noIntro: "Nhà cung cấp chưa viết giới thiệu. Xem thông tin kinh doanh bên dưới hoặc hỏi Vexim thêm.",
  noInfo: "Nhà cung cấp chưa cập nhật thông tin. Hãy hỏi Vexim trước khi quyết định mua hàng.",
  businessDetails: "Thông tin kinh doanh",
  providedConfirmDetails: "Do nhà cung cấp tự khai. Hãy xác nhận lại khi hỏi giá.",
  mainProducts: "Sản phẩm chính",
  marketsServed: "Thị trường đang bán hoặc hướng tới",
  insideCompany: "Bên trong công ty",
  aplusNote: "Nội dung do nhà cung cấp đăng, không phải kết quả Vexim kiểm tra. Xem mục Xác thực để biết Vexim đã kiểm tra gì.",
  certificatesTitle: "Chứng nhận đã nộp",
  certificatesNote: "Ảnh là bản sao nhà cung cấp nộp, tên đơn vị và hạn lấy từ bản sao này. Xác minh với nơi cấp là bước riêng.",
  galleryTitle: "Thư viện ảnh",
  galleryNote: "Ảnh do nhà cung cấp chia sẻ, không phải bằng chứng đã xác thực nhà máy.",
  galleryAlt: "Ảnh của {name}",
  tradeAside: "Điều kiện giao dịch và hỏi giá",
  tradeTitle: "Điều kiện giao dịch",
  providedConfirmTerms: "Do nhà cung cấp tự khai. Hãy xác nhận lại khi hỏi giá.",
  minimumOrder: "Đơn tối thiểu",
  portsIncoterms: "Cảng xuất / Incoterms",
  leadTime: "Thời gian giao hàng",
  monthlyCapacity: "Công suất mỗi tháng",
  annualRevenue: "Doanh thu năm",
  annualOutput: "Sản lượng năm",
  paymentTerms: "Điều khoản thanh toán",
  exportMarkets: "Thị trường xuất khẩu",
  enquiriesNote: "Mọi yêu cầu đi qua Vexim Trade. Email và điện thoại của nhà cung cấp không hiện công khai.",
  detailsTitle: "Thông tin công ty",
  legalName: "Tên pháp lý",
  tradeName: "Tên thương mại",
  registeredAddress: "Địa chỉ đăng ký",
  askAddress: "Hãy hỏi Vexim địa chỉ đăng ký trước khi ký hợp đồng.",
  contact: "Liên hệ",
  introduction: "Nhờ Vexim giới thiệu",
  detailsNote: "Tên pháp lý và địa chỉ lấy từ hồ sơ Vexim lưu. Website do nhà cung cấp tự khai. Email, điện thoại không công bố.",
  report: "Báo cáo nhà cung cấp này",
  verification: {
    title: "Chi tiết xác thực",
    intro: "Những gì Vexim đã kiểm tra với nhà cung cấp này, và những gì chưa xác thực.",
    checked: "Kiểm tra {date}",
    verified: "Đã xác thực",
    notYet: "Chưa xác thực",
    reviewedBy: "Người kiểm tra: {name}",
    certificateRow: "Xác thực chứng nhận · {name}",
    certificate: "Xác thực chứng nhận",
    validTo: "Hiệu lực đến {date}",
    partnerHolder: "Cấp cho nhà máy đối tác của nhà cung cấp.",
    ownHolder: "Cấp cho chính công ty này.",
    holderChecked: "Vexim đã kiểm tra đơn vị được cấp, hiệu lực và phạm vi.",
    noCertificate: "Chưa có chứng nhận nào được Vexim kiểm tra và công bố.",
    footer: "Xác thực cho biết Vexim đã kiểm tra gì, không ảnh hưởng thứ hạng. Hãy xác nhận yêu cầu sản phẩm trước khi đặt hàng.",
    howWeVerify: "Cách Vexim xác thực",
    scope: {
      export_history: "Chỉ áp dụng cho chứng từ đã kiểm tra, tự nó không chứng minh người mua cuối đã nhận hàng.",
      factory: "Chỉ áp dụng cho cơ sở đã được kiểm tra.",
      partner_factory: "Kiểm tra hợp đồng không xác nhận quyền sở hữu hay kiểm tra nhà máy.",
    },
  },
  chips: { label: "Vexim đã xác thực", certificateTitle: "Chứng nhận đã được Vexim xác thực", details: "Xem chi tiết xác thực" },
  premium: {
    stats: { capacity: "Công suất", founded: "Thành lập", employees: "Nhân sự", markets: "Thị trường xuất khẩu", lead_time: "Thời gian giao hàng", moq: "Đơn tối thiểu", incoterms: "Incoterms" },
    markets: "{n} thị trường",
    notEvidence: "Ảnh và nội dung do nhà cung cấp chia sẻ, không phải kết quả Vexim kiểm tra.",
    showcase: "Trưng bày",
    inside: "Bên trong {name}",
    video: "Video nhà máy {name}",
  },
  rail: { label: "Sản phẩm của nhà cung cấp", previous: "Xem sản phẩm trước", next: "Xem sản phẩm tiếp theo", scroll: "Kéo ngang để xem đủ {n} sản phẩm." },
  grid: { browse: "Xem theo ngành hàng", more: "Sản phẩm khác", filter: "Lọc sản phẩm theo ngành hàng", featured: "Sản phẩm nổi bật", all: "Tất cả", page: "Xem sản phẩm nổi bật {from}–{to}" },
  certRail: {
    swipe: "Vuốt để xem mọi chứng nhận · chạm để mở",
    select: "Chọn một chứng nhận để xem ảnh đầy đủ.",
    previous: "Chứng nhận trước",
    next: "Chứng nhận tiếp theo",
    list: "Chứng nhận đã nộp ({n})",
    close: "Đóng ảnh chứng nhận",
    view: "Xem chứng nhận {name}",
    pdfOnFile: "Có bản PDF",
    askCopy: "Hỏi Vexim để nhận bản sao",
    validUntil: "Hiệu lực đến",
    thirdParty: "Cấp cho bên khác · {name}",
    issuer: "Đơn vị cấp: {name}",
    alt: "Chứng nhận {name}",
    altIssuer: "Chứng nhận {name} do {issuer} cấp",
  },
  website: { label: "Website", aria: "Website công ty: {domain} (mở trong thẻ mới)" },
  download: { preparing: "Đang tạo PDF…", failed: "Chưa tạo được PDF. Vui lòng thử lại.", reportFailed: "Chưa tải được báo cáo.", report: "Tải báo cáo kiểm tra nhà máy (PDF)", signIn: "· đăng nhập" },
  chatAria: "Chat với {name}",
  aplus: { highlights: "Điểm nổi bật", faq: "Câu hỏi người mua hay hỏi" },
  supplierTypes: { manufacturer: "Nhà sản xuất", trading: "Công ty thương mại", cooperative: "Hợp tác xã", none: "Nhà cung cấp" },
};

export const supplierProfileCopy: Record<SupplierLang, SupplierProfileCopy> = { en, vi };

export function supplierTypeName(type: string | null | undefined, lang: SupplierLang): string {
  const names = supplierProfileCopy[lang].supplierTypes;
  return names[type ?? "none"] ?? names.none;
}

/** Nhãn thuộc tính xác thực tiếng Việt (AGENTS.md: "Xác thực doanh nghiệp / lịch sử xuất khẩu / ..."). */
const ATTRIBUTE_LABELS_VI: Record<string, string> = {
  "Business Verified": "Xác thực doanh nghiệp",
  "Export History Verified": "Xác thực lịch sử xuất khẩu",
  "Factory Video Verified": "Xác thực nhà máy qua video",
  "On-site Factory Verified": "Xác thực nhà máy tại chỗ",
  "Partner Factory Verified": "Xác thực nhà máy đối tác",
  "Certificate Verified": "Xác thực chứng nhận",
};

/** Dòng mô tả của từng thuộc tính (lib/verification-attributes.ts), bản tiếng Việt theo đúng câu tiếng Anh. */
const ATTRIBUTE_DETAILS_VI: Record<string, string> = {
  "Vexim has verified the company's legal identity.": "Vexim đã xác minh thông tin pháp nhân của doanh nghiệp.",
  "Vexim has not verified the company's legal identity yet.": "Vexim chưa xác minh thông tin pháp nhân của doanh nghiệp.",
  "Export shipment documents checked for a stated scope.": "Vexim đã kiểm tra chứng từ xuất khẩu trong phạm vi đã nêu.",
  "Vexim has not checked export shipment documents yet.": "Vexim chưa kiểm tra chứng từ xuất khẩu.",
  "A facility review was approved. Ask the supplier for its scope.": "Đã duyệt kiểm tra một cơ sở. Hãy hỏi nhà cung cấp về phạm vi.",
  "A specific facility was reviewed by Vexim.": "Vexim đã kiểm tra một cơ sở cụ thể.",
  "Vexim has not reviewed a factory for this supplier yet.": "Vexim chưa kiểm tra nhà máy của nhà cung cấp này.",
  "Contract with a partner factory reviewed. Not an ownership check.": "Đã kiểm tra hợp đồng với nhà máy đối tác, không phải kiểm tra quyền sở hữu.",
  "Vexim has not reviewed a partner factory contract yet.": "Vexim chưa kiểm tra hợp đồng với nhà máy đối tác.",
  "No certificate checked by Vexim is published yet.": "Chưa có chứng nhận nào được Vexim kiểm tra và công bố.",
};

export function attributeLabel(label: string, lang: SupplierLang): string {
  return lang === "vi" ? ATTRIBUTE_LABELS_VI[label] ?? label : label;
}

export function attributeDetail(detail: string, lang: SupplierLang): string {
  if (lang !== "vi") return detail;
  if (ATTRIBUTE_DETAILS_VI[detail]) return ATTRIBUTE_DETAILS_VI[detail];
  return detail.replace(/ · valid, scope checked$/, " · còn hiệu lực, đã kiểm tra phạm vi");
}

/** Ngày dạng tháng/năm theo giờ Việt Nam ("11/2026"). */
export function monthYear(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", month: "2-digit", year: "numeric" }).format(date);
}

/** Nhãn một lần kiểm tra nhà máy; bản tiếng Anh giữ đúng factoryReviewLabel ở lib/verification-status.ts. */
export function factoryReviewLabelVi(review: Pick<PublicFactoryReview, "partner" | "method" | "reviewedOn">): string {
  const month = review.reviewedOn ? `tháng ${monthYear(review.reviewedOn)}` : "";
  return [review.partner ? "Vexim đã kiểm tra nhà máy đối tác" : "Vexim đã kiểm tra nhà máy",
    review.method === "on_site" ? "tại chỗ" : "qua video trực tiếp", month].filter(Boolean).join(" · ");
}

