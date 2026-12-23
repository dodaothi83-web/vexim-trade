/**
 * Nội dung trang /for-suppliers, tiếng Anh và tiếng Việt (16/12/2026). Bản tiếng Việt dịch sát bản tiếng
 * Anh, không thêm cam kết mới. Đoạn dài viết thành nhiều câu (mảng) để mỗi câu tiếng Việt không quá 120 ký tự
 * (scripts/check-ui-copy.mjs); trang ghép các câu bằng dấu cách.
 */
export type ForSuppliersLang = "en" | "vi";

type Item = { title: string; body: string[] };

export type ForSuppliersCopy = {
  metaTitle: string;
  metaDescription: string;
  ogTitle: string;
  home: string;
  crumb: string;
  h1: string;
  intro: string[];
  benefits: [Item, Item, Item];
  howTitle: string;
  steps: [Item, Item, Item, Item];
  plansTitle: string;
  plansText: string;
  plansLink: string;
  needTitle: string;
  needs: string[];
  ctaEyebrow: string;
  ctaTitle: string;
  ctaText: string[];
  ctaCreate: string;
  ctaVerify: string;
  ctaNote: string[];
  haveAccount: string;
  signIn: string;
};

export const FOR_SUPPLIERS_COPY: Record<ForSuppliersLang, ForSuppliersCopy> = {
  en: {
    // Không nhắc lại tên thương hiệu trong câu: pageTitle() ghép đúng một lần.
    metaTitle: "For suppliers – get listed",
    metaDescription:
      "Vietnamese manufacturers and trading companies: register your supplier profile. Document checks, factory review by video call and delivery history reviews are carried out by Vexim staff.",
    ogTitle: "For suppliers – Get listed on Vexim Trade",
    home: "Home",
    crumb: "For suppliers",
    h1: "For Vietnamese suppliers",
    intro: [
      "We work with manufacturers, cooperatives and trading companies in Vietnam. Start with a document review. Factory evidence or a partner-factory contract, and export evidence, can be reviewed separately when relevant.",
    ],
    benefits: [
      { title: "Qualified international buyers",
        body: ["We pre-qualify every RFQ: company check, MX record validation, an invisible anti-bot challenge and internal spam scoring before it reaches you."] },
      { title: "Verified badge & trust",
        body: ["Each approved review earns its own badge. A trading company can submit its partner-factory contract without claiming it owns the factory or that the factory was inspected."] },
      { title: "You control what is public",
        body: ["Pricing and factory video are only shown after you sign a written consent. Default profile hides FOB pricing and contact details."] },
    ],
    howTitle: "How it works",
    steps: [
      { title: "Create your account and add company details",
        body: ["Sign up with email or Google. Your dashboard stays private while you add company details and documents; an account on its own does not publish a supplier page."] },
      { title: "Your documents are checked within 1 working day",
        body: ["Authorised staff review your documents, factory records and delivery history. Each check is marked separately on your profile, and nothing is published or approved automatically when you upload a file."] },
      { title: "Go live and start receiving RFQs",
        body: ["Once your profile and portal are approved, reply to RFQs sent to you directly in your portal. On the buying requests board, open a request (up to 8 suppliers each) to see the buyer's contact details and chat with the buyer. Send your quote right in the chat."] },
      { title: "You decide how far to go",
        body: ["You and the buyer handle every RFQ yourselves: messages, samples and the choice of quote. Contract, payment and shipment are agreed by the two parties."] },
    ],
    plansTitle: "Supplier plans",
    plansText: "Start free with Basic. Premium and Pro add photo and video content and instant request emails.",
    plansLink: "Compare plans and prices",
    needTitle: "What we need from you",
    needs: [
      "Business registration & tax code",
      "Main contact and business address",
      "Main product list, MOQ and lead time",
      "Port(s) and Incoterms you usually ship",
      "Export certificates (HACCP, BRC, organic…) if any",
      "Company overview / English profile (we can help draft)",
    ],
    ctaEyebrow: "Apply to be listed",
    ctaTitle: "Start your supplier application.",
    ctaText: ["We are currently onboarding cashew (and adjacent food) suppliers in Vietnam. Other categories are reviewed on a rolling basis."],
    ctaCreate: "Create supplier account",
    ctaVerify: "How we verify",
    ctaNote: ["Create an account and confirm your email first (or continue with Google). Then complete your company profile in the supplier dashboard; Vexim will review it before enabling portal tools."],
    haveAccount: "Already have an account?",
    signIn: "Sign in",
  },
  vi: {
    metaTitle: "Dành cho nhà cung cấp: đăng hồ sơ lên sàn",
    metaDescription:
      "Đăng hồ sơ nhà cung cấp Việt Nam. Vexim kiểm tra giấy tờ, nhà máy qua video và lịch sử xuất hàng.",
    ogTitle: "Dành cho nhà cung cấp: đăng hồ sơ trên Vexim Trade",
    home: "Trang chủ",
    crumb: "Dành cho nhà cung cấp",
    h1: "Dành cho nhà cung cấp Việt Nam",
    intro: [
      "Vexim làm việc với nhà sản xuất, hợp tác xã và công ty thương mại tại Việt Nam.",
      "Bước đầu là kiểm tra giấy tờ doanh nghiệp.",
      "Bằng chứng nhà máy hoặc hợp đồng nhà máy đối tác, và bằng chứng xuất khẩu được xét riêng khi cần.",
    ],
    benefits: [
      { title: "Người mua quốc tế đã được sàng lọc",
        body: ["Mọi RFQ đều được kiểm tra trước khi tới bạn: thông tin công ty, bản ghi MX của email,",
          "lớp chống bot chạy ngầm và chấm điểm spam nội bộ."] },
      { title: "Nhãn xác thực và độ tin cậy",
        body: ["Mỗi hạng mục được duyệt có nhãn riêng.",
          "Công ty thương mại có thể nộp hợp đồng nhà máy đối tác mà không phải nhận là chủ nhà máy,",
          "cũng không ngụ ý nhà máy đã được kiểm tra."] },
      { title: "Bạn quyết định điều gì được công khai",
        body: ["Giá và video nhà máy chỉ hiện sau khi bạn ký đồng ý bằng văn bản.",
          "Mặc định hồ sơ ẩn giá FOB và thông tin liên hệ."] },
    ],
    howTitle: "Cách hoạt động",
    steps: [
      { title: "Tạo tài khoản và thêm thông tin công ty",
        body: ["Đăng ký bằng email hoặc Google. Trang quản lý của bạn được giữ riêng tư khi bạn bổ sung thông tin và giấy tờ.",
          "Chỉ tạo tài khoản thì chưa đăng trang nhà cung cấp."] },
      { title: "Giấy tờ được kiểm tra trong 1 ngày làm việc",
        body: ["Nhân viên có thẩm quyền xem giấy tờ, hồ sơ nhà máy và lịch sử xuất hàng của bạn.",
          "Mỗi hạng mục được đánh dấu riêng trên hồ sơ. Tải tệp lên không tự động đăng hay duyệt điều gì."] },
      { title: "Lên sàn và bắt đầu nhận RFQ",
        body: ["Khi hồ sơ và cổng được duyệt, bạn trả lời trong cổng các RFQ người mua gửi riêng cho bạn.",
          "Trên bảng yêu cầu mua hàng, bạn mở RFQ (tối đa 8 nhà cung cấp mỗi yêu cầu) để xem liên hệ và chat với người mua.",
          "Gửi báo giá ngay trong ô chat."] },
      { title: "Bạn quyết định làm tới đâu",
        body: ["Bạn và người mua tự xử lý mọi RFQ: trao đổi, gửi mẫu và chọn báo giá.",
          "Hợp đồng, thanh toán và giao hàng do hai bên tự thỏa thuận."] },
    ],
    plansTitle: "Gói nhà cung cấp",
    plansText: "Bắt đầu miễn phí với Basic. Premium và Pro có thêm nội dung ảnh, video và email báo yêu cầu mới ngay.",
    plansLink: "So sánh gói và giá",
    needTitle: "Bạn cần chuẩn bị",
    needs: [
      "Giấy phép kinh doanh và mã số thuế",
      "Người liên hệ chính và địa chỉ kinh doanh",
      "Danh sách sản phẩm chính, MOQ và thời gian giao hàng",
      "Cảng và Incoterm bạn thường dùng",
      "Chứng nhận xuất khẩu (HACCP, BRC, hữu cơ…) nếu có",
      "Giới thiệu công ty hoặc hồ sơ tiếng Anh (Vexim có thể hỗ trợ soạn)",
    ],
    ctaEyebrow: "Đăng ký lên sàn",
    ctaTitle: "Bắt đầu hồ sơ nhà cung cấp.",
    ctaText: ["Vexim đang nhận nhà cung cấp hạt điều (và thực phẩm liên quan) tại Việt Nam.",
      "Các ngành hàng khác được xét dần."],
    ctaCreate: "Tạo tài khoản nhà cung cấp",
    ctaVerify: "Cách Vexim xác thực",
    ctaNote: ["Trước hết, tạo tài khoản và xác minh email (hoặc dùng Google).",
      "Sau đó hoàn thiện hồ sơ công ty trong trang quản lý; Vexim duyệt hồ sơ trước khi mở các công cụ của cổng."],
    haveAccount: "Đã có tài khoản?",
    signIn: "Đăng nhập",
  },
};
