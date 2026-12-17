/**
 * Nội dung trang /about, tiếng Anh và tiếng Việt (17/12/2026, chủ sàn duyệt nội dung).
 *
 * Chỉ ghi điều kiểm chứng được: tiền thân là đơn vị tư vấn tuân thủ cho doanh nghiệp xuất khẩu
 * thực phẩm sang Hoa Kỳ và Trung Quốc, lý do lập sàn, cách sàn vận hành và thông tin pháp nhân
 * (lấy từ COMPANY ở lib/config.ts). Không có số liệu khách hàng, lời chứng thực hay ảnh minh hoạ.
 * Đoạn dài viết thành nhiều câu (mảng) để mỗi câu tiếng Việt không quá 120 ký tự
 * (scripts/check-ui-copy.mjs); trang ghép các câu bằng dấu cách.
 */
export type AboutLang = "en" | "vi";

type Item = { title: string; body: string[] };

export type AboutCopy = {
  metaTitle: string;
  metaDescription: string;
  home: string;
  crumb: string;
  eyebrow: string;
  h1: string;
  intro: string[];
  originTitle: string;
  origin: string[];
  whyTitle: string;
  why: string[];
  howTitle: string;
  how: [Item, Item, Item, Item];
  companyTitle: string;
  companyLabels: { legalName: string; taxCode: string; registered: string; address: string; representative: string; phone: string; email: string };
  lookup: string;
  lookupLink: string;
  ownerLink: string;
  ctaTitle: string;
  ctaSupplier: string;
  ctaBuyer: string;
};

export const ABOUT_COPY: Record<AboutLang, AboutCopy> = {
  en: {
    metaTitle: "About Vexim Trade",
    metaDescription:
      "Vexim Trade is a B2B marketplace for Vietnamese food exporters, built by a team that started as a food export compliance consultancy for the US and China.",
    home: "Home",
    crumb: "About us",
    eyebrow: "About us",
    h1: "A trusted place to source food from Vietnam",
    intro: [
      "Vexim Trade is a B2B marketplace that connects Vietnamese food producers and exporters with buyers worldwide.",
      "It is operated by VEXIM GLOBAL CO., LTD, a company registered in Vietnam.",
    ],
    originTitle: "We started in export compliance",
    origin: [
      "Before Vexim Trade, Vexim was a regulatory compliance consultancy.",
      "We have helped many Vietnamese companies export food to the United States and China.",
      "Food is our main focus, and it still is.",
    ],
    whyTitle: "Why we built Vexim Trade",
    why: [
      "While advising on compliance, we saw that our clients' biggest worry was not paperwork.",
      "It was finding buyers and getting offers in front of them.",
      "Many spent heavily on storefronts on foreign B2B marketplaces, only to compete with countless suppliers from other countries.",
      "Vietnamese products still had no trusted platform of their own.",
      "Vexim Trade is our answer to that gap.",
    ],
    howTitle: "How we run the marketplace",
    how: [
      { title: "Vietnamese suppliers, focused on food", body: ["Every supplier on Vexim Trade is a Vietnamese company, and food is our core category."] },
      { title: "Documents checked before going live", body: [
        "Each supplier submits a business licence and tax number.",
        "Vexim reviews them before the company page is shown to buyers.",
      ] },
      { title: "Buying requests reviewed by Vexim", body: [
        "Every buying request is reviewed by our team before it is posted.",
        "Verification never affects how suppliers are ranked.",
      ] },
      { title: "Free Basic plan for suppliers", body: [
        "Suppliers can list on the Basic plan for free, with no end date.",
        "They only pay if they choose a paid plan or service themselves.",
      ] },
    ],
    companyTitle: "Company details",
    companyLabels: {
      legalName: "Legal name",
      taxCode: "Enterprise and tax code",
      registered: "First registered",
      address: "Address",
      representative: "Legal representative",
      phone: "Hotline",
      email: "Email",
    },
    lookup: "You can check our registration on Vietnam's National Business Registration Portal.",
    lookupLink: "Open the portal",
    ownerLink: "Platform owner information",
    ctaTitle: "Work with us",
    ctaSupplier: "List your company for free",
    ctaBuyer: "Find suppliers",
  },
  vi: {
    metaTitle: "Về Vexim Trade",
    metaDescription:
      "Sàn B2B cho doanh nghiệp thực phẩm Việt Nam, từ đội ngũ tư vấn tuân thủ xuất khẩu sang Hoa Kỳ và Trung Quốc.",
    home: "Trang chủ",
    crumb: "Về chúng tôi",
    eyebrow: "Về chúng tôi",
    h1: "Nơi đáng tin để thực phẩm Việt gặp người mua quốc tế",
    intro: [
      "Vexim Trade là sàn B2B kết nối doanh nghiệp sản xuất và xuất khẩu thực phẩm Việt Nam với người mua toàn cầu.",
      "Sàn do Công ty VEXIM GLOBAL CO., LTD vận hành, đăng ký tại Việt Nam.",
    ],
    originTitle: "Chúng tôi bắt đầu từ tư vấn tuân thủ",
    origin: [
      "Tiền thân của Vexim là đơn vị tư vấn tuân thủ pháp lý.",
      "Chúng tôi đã hỗ trợ nhiều doanh nghiệp xuất khẩu thực phẩm sang Hoa Kỳ và Trung Quốc.",
      "Thực phẩm là ngành chúng tôi tập trung chính, đến nay vẫn vậy.",
    ],
    whyTitle: "Vì sao có Vexim Trade",
    why: [
      "Khi tư vấn tuân thủ, chúng tôi nhận thấy trăn trở lớn nhất của doanh nghiệp không phải là giấy tờ.",
      "Đó là làm sao tìm được khách hàng và chào hàng tới họ.",
      "Nhiều doanh nghiệp đã bỏ rất nhiều chi phí dựng gian hàng trên các sàn B2B nước ngoài.",
      "Ở đó họ phải cạnh tranh với rất nhiều đối thủ đến từ các quốc gia khác.",
      "Trong khi đó, sản phẩm Việt chưa có lấy một nền tảng nào đáng tin cậy.",
      "Vexim Trade ra đời để lấp khoảng trống đó.",
    ],
    howTitle: "Cách chúng tôi vận hành sàn",
    how: [
      { title: "Nhà cung cấp Việt Nam, tập trung thực phẩm", body: ["Mọi nhà cung cấp trên Vexim Trade là doanh nghiệp Việt Nam, thực phẩm là ngành chính."] },
      { title: "Kiểm giấy tờ trước khi lên sàn", body: [
        "Mỗi doanh nghiệp nộp giấy phép kinh doanh và mã số thuế.",
        "Vexim duyệt xong mới hiện trang doanh nghiệp với người mua.",
      ] },
      { title: "Yêu cầu mua hàng do Vexim duyệt", body: [
        "Mỗi yêu cầu mua hàng được đội ngũ Vexim xem trước khi đăng.",
        "Xác thực không bao giờ ảnh hưởng thứ hạng hiển thị.",
      ] },
      { title: "Gói Cơ bản miễn phí lâu dài", body: [
        "Doanh nghiệp dùng gói Cơ bản miễn phí, không giới hạn thời gian.",
        "Bạn chỉ trả phí khi tự chọn gói hoặc dịch vụ thêm.",
      ] },
    ],
    companyTitle: "Thông tin doanh nghiệp",
    companyLabels: {
      legalName: "Tên doanh nghiệp",
      taxCode: "Mã số doanh nghiệp, mã số thuế",
      registered: "Ngày đăng ký lần đầu",
      address: "Địa chỉ",
      representative: "Người đại diện theo pháp luật",
      phone: "Hotline",
      email: "Email",
    },
    lookup: "Bạn có thể tra cứu thông tin đăng ký trên Cổng thông tin quốc gia về đăng ký doanh nghiệp.",
    lookupLink: "Mở cổng tra cứu",
    ownerLink: "Thông tin chủ quản",
    ctaTitle: "Làm việc cùng Vexim",
    ctaSupplier: "Đăng ký gian hàng miễn phí",
    ctaBuyer: "Tìm nhà cung cấp",
  },
};
