/**
 * Nội dung trang bảng giá dịch vụ cho người mua (/pricing), tiếng Anh và tiếng Việt.
 * Nguồn: bảng giá chủ sàn gửi 29/12/2026. Đổi giá thì sửa ở đây và ở scripts/check-pricing-page.mjs.
 */
export type PricingLang = "en" | "vi";

type Service = { id: string; name: string; from: string; price: string; unit: string; points: string[] };
type Row = { label: string; cells: [string | null, string | null, string | null] };
type Way = { id: "self" | "vexim"; name: string; price: string; points: string[]; cta: string };
type Copy = {
  metaTitle: string; metaDescription: string; home: string; crumb: string;
  eyebrow: string; h1: string; intro: string; cta: string; whatsapp: string;
  waysTitle: string; ways: Way[];
  servicesTitle: string; services: Service[];
  packagesTitle: string; packagesIntro: string; from: string; perPackage: string; choose: string;
  packages: Array<{ id: string; name: string; price: string }>;
  scope: string; rows: Row[]; notIncluded: string; sampleNote: string;
  noteTitle: string; note: string; travelTitle: string; travel: string;
  selectionTitle: string; selection: string[]; selectionLink: string;
  stepsTitle: string; steps: Array<{ title: string; body: string }>;
  paymentTitle: string; payment: Array<{ title: string; body: string }>;
  faqTitle: string; faq: Array<{ q: string; a: string }>;
  closing: string;
};

export const PRICING_COPY: Record<PricingLang, Copy> = {
  en: {
    metaTitle: "Vietnam sourcing services and fees",
    metaDescription: "Starting fees in USD for supplier sourcing, samples, testing, factory assessment, quality inspection and production monitoring in Vietnam.",
    home: "Home",
    crumb: "Pricing",
    eyebrow: "Sourcing services in Vietnam",
    h1: "Pricing",
    intro: "All fees are starting prices in USD. Before work begins, Vexim confirms the scope of work, delivery schedule and total fee in writing.",
    cta: "Request a quote",
    whatsapp: "Message on WhatsApp",
    waysTitle: "Two ways to find suppliers",
    ways: [
      { id: "self", name: "Search on your own", price: "Free", cta: "Post a request", points: [
        "Ask suppliers for prices, or post a buying request",
        "Up to 8 suppliers can open your request and contact you",
        "You check and compare the suppliers",
      ] },
      { id: "vexim", name: "Vexim finds suppliers for you", price: "From $480", cta: "Request a quote", points: [
        "Vexim finds, verifies and compares suppliers",
        "Supplier list delivered within 7 to 10 business days after Vexim receives the fee",
        "Your request is not public, and only Vexim sees your contact details",
      ] },
    ],
    servicesTitle: "Choose a single service",
    services: [
      { id: "sourcing", name: "Supplier sourcing and verification", from: "From", price: "$480", unit: "per product category", points: [
        "3 to 5 suppliers in Vietnam, identified and screened",
        "Company details and supply capacity verified",
        "Supplier contacts handed to you",
        "Products, minimum order quantities (MOQs) and quotes compared",
        "Supplier list delivered within 7 to 10 business days after Vexim receives the fee",
        "Full refund if Vexim cannot deliver the list",
        // Chủ sàn chốt 01/01/2027: ít hơn 3 nhà cung cấp thì không hoàn phí. CHỜ XÁC NHẬN: tìm thêm 7 ngày làm việc.
        "If fewer than 3 suppliers meet the criteria, Vexim can search for 7 more business days, with no refund",
      ] },
      { id: "samples", name: "Product samples", from: "", price: "Free", unit: "for small orders, you pay only for shipping", points: [
        "Sample preparation coordinated with suppliers",
        "Samples checked, with photos before dispatch",
        "Delivery tracked",
        "Larger sample requests quoted separately",
      ] },
      { id: "testing", name: "Product testing support", from: "From", price: "$79", unit: "per request", points: [
        "Help with sampling",
        "Connection with a laboratory",
        "Testing monitored",
        "The laboratory's results delivered to you",
      ] },
      { id: "factory", name: "Factory inspection and assessment", from: "From", price: "$399", unit: "per factory", points: [
        "Company records and facilities reviewed on site",
        "Production lines, supply capacity and quality control reviewed",
        "Photos and a risk assessment",
        "A recommendation on whether to work with the factory",
        "Travel included within 100 km of Vexim's office in Hanoi",
      ] },
      { id: "quality", name: "Product quality inspection", from: "From", price: "$199", unit: "per inspector-day", points: [
        "Quantity, appearance and specifications checked",
        "Packaging and labels checked",
        "Compared with the approved sample and your order requirements",
        "Photos and an inspection report",
        "Travel included within 100 km of Vexim's office in Hanoi",
      ] },
      { id: "production", name: "Production monitoring", from: "From", price: "$299", unit: "per month per order", points: [
        "Production plans and material availability tracked",
        "Expected completion dates tracked",
        "Responses to issues coordinated",
        "Regular progress updates",
      ] },
      { id: "negotiation", name: "Price negotiation support", from: "From", price: "$299", unit: "per product category", points: [
        "Vexim negotiates prices with suppliers for you",
        "Minimum order quantity, payment and delivery terms discussed",
        "Updated quotes sent to you to compare",
        "You make the final decision and sign with the supplier",
      ] },
    ],
    packagesTitle: "Or choose a package",
    packagesIntro: "Each package covers one product category.",
    from: "From",
    perPackage: "per product category",
    choose: "Request a quote",
    packages: [
      { id: "basic", name: "Basic", price: "$480" },
      { id: "professional", name: "Professional", price: "$780" },
      { id: "premium", name: "Premium", price: "$1,480" },
    ],
    scope: "Scope of work",
    rows: [
      { label: "Identify and verify 3 to 5 suppliers", cells: ["Included", "Included", "Included"] },
      { label: "Compare quotes and share supplier contacts", cells: ["Included", "Included", "Included"] },
      { label: "Samples for small orders", cells: ["Free*", "Free*", "Free*"] },
      { label: "Factory assessment", cells: [null, "1 factory", "1 factory"] },
      { label: "Production monitoring for one order", cells: [null, null, "1 request"] },
      { label: "Product inspection", cells: [null, null, "1 inspector-day"] },
      { label: "Testing support", cells: [null, null, "1 request"] },
      { label: "Price negotiation support", cells: [null, null, "Included"] },
    ],
    notIncluded: "Not included",
    sampleNote: "* For small orders, samples and coordination are free. You pay only for shipping.",
    noteTitle: "Technical and regulated products:",
    note: "quoted individually.",
    travelTitle: "Factory assessment and product inspection, including in packages:",
    travel: "the price includes travel within 100 km of Vexim's office in Hanoi. For longer distances, Vexim tells you the travel, accommodation and meal costs first and goes only after you agree.",
    selectionTitle: "How does Vexim choose suppliers?",
    selection: [
      "Vexim selects suppliers against the criteria agreed with you.",
      // Chủ sàn xác nhận 01/01/2027: không nhận hoa hồng, kể cả ngoài sàn.
      "Vexim takes no commission from suppliers.",
      "Suppliers cannot pay to be on your list.",
      "If a supplier uses a paid Vexim service, your list says so.",
    ],
    selectionLink: "How Vexim handles conflicts of interest",
    stepsTitle: "From request to payment",
    steps: [
      { title: "Send your request", body: "Tell Vexim the product, specification, quantity and destination. Sending a request is free." },
      { title: "Get an answer", body: "Vexim tells you whether it can take on the work. If not, you pay nothing." },
      { title: "Agree in writing", body: "You and Vexim agree on the criteria, scope and total fee. Vexim then sends an invoice with your order reference, the total due and payment details." },
      { title: "Pay", body: "Work begins once Vexim confirms receipt of full payment and all required information." },
    ],
    paymentTitle: "How payment works",
    payment: [
      { title: "Pay in advance", body: "Unless both parties agree otherwise in writing, 100% of the service or package fee is due in advance." },
      { title: "Bank transfer or PayPal", body: "Transfer USD to Vexim Global's corporate account at MB or use Vexim's PayPal Business payment request. For transfers, please cover sending and intermediary bank fees so Vexim receives the full quoted amount." },
    ],
    faqTitle: "Pricing questions",
    faq: [
      // Không hoàn phí: chủ sàn chốt 01/01/2027. CHỜ XÁC NHẬN: tìm thêm 7 ngày làm việc.
      { q: "What if fewer than 3 suppliers meet my criteria?", a: "Vexim tells you why. If you want, Vexim searches for 7 more business days. The fee is not refunded in this case. Vexim does not add suppliers that miss your criteria just to reach 3." },
      { q: "Are there additional expenses?", a: "Shipping, laboratory testing and certification are billed separately. For factory assessment and product inspection more than 100 km from Vexim's office in Hanoi, travel, accommodation and meals are also billed separately at actual cost. Vexim obtains your written approval before incurring additional costs." },
      { q: "Do prices include VAT?", a: "Prices exclude VAT, where applicable. Vexim confirms the tax amount and total due before payment and issues invoices in accordance with applicable regulations." },
      { q: "When are samples free?", a: "Samples are free for small orders. Vexim confirms whether your order qualifies as small before dispatch. For larger sample requests, you receive a separate quote." },
    ],
    closing: "Tell Vexim what you need and get the total fee in writing.",
  },
  vi: {
    metaTitle: "Bảng giá dịch vụ tìm nguồn hàng tại Việt Nam",
    metaDescription: "Giá khởi điểm bằng USD cho dịch vụ tìm nhà cung cấp, hàng mẫu, kiểm nghiệm, đánh giá nhà máy, kiểm hàng và theo dõi sản xuất tại Việt Nam.", // copy-allow: mô tả SEO
    home: "Trang chủ",
    crumb: "Bảng giá",
    eyebrow: "Dịch vụ tìm nguồn hàng tại Việt Nam",
    h1: "Bảng giá",
    intro: "Giá dưới đây là giá khởi điểm bằng USD. Trước khi bắt đầu, Vexim xác nhận bằng văn bản phạm vi công việc, thời gian giao và tổng phí.", // copy-allow: nội dung bảng giá chủ sàn gửi
    cta: "Yêu cầu báo giá",
    whatsapp: "Nhắn WhatsApp",
    waysTitle: "Hai cách tìm nhà cung cấp",
    ways: [
      { id: "self", name: "Tự tìm", price: "Miễn phí", cta: "Đăng yêu cầu", points: [
        "Hỏi giá nhà cung cấp hoặc đăng yêu cầu mua hàng",
        "Tối đa 8 nhà cung cấp mở yêu cầu và liên hệ với bạn",
        "Bạn tự kiểm tra và so sánh nhà cung cấp",
      ] },
      { id: "vexim", name: "Vexim tìm giúp bạn", price: "Từ $480", cta: "Yêu cầu báo giá", points: [
        "Vexim tìm, xác thực và so sánh nhà cung cấp",
        "Giao danh sách trong 7 đến 10 ngày làm việc từ khi Vexim nhận phí",
        "Yêu cầu không đăng công khai, chỉ Vexim thấy thông tin liên hệ của bạn",
      ] },
    ],
    servicesTitle: "Chọn từng dịch vụ",
    services: [
      { id: "sourcing", name: "Tìm và xác thực nhà cung cấp", from: "Từ", price: "$480", unit: "mỗi nhóm sản phẩm", points: [
        "Tìm và sàng lọc 3 đến 5 nhà cung cấp tại Việt Nam",
        "Xác thực thông tin doanh nghiệp và năng lực cung ứng",
        "Gửi bạn thông tin liên hệ của nhà cung cấp",
        "So sánh sản phẩm, số lượng đặt tối thiểu (MOQ) và báo giá",
        "Giao danh sách trong 7 đến 10 ngày làm việc từ khi Vexim nhận phí",
        "Hoàn toàn bộ phí nếu Vexim không giao được danh sách",
        // Chủ sàn chốt 01/01/2027: ít hơn 3 nhà cung cấp thì không hoàn phí. CHỜ XÁC NHẬN: tìm thêm 7 ngày làm việc.
        "Nếu có ít hơn 3 nhà cung cấp đạt tiêu chí, Vexim có thể tìm thêm 7 ngày làm việc, không hoàn phí",
      ] },
      { id: "samples", name: "Hàng mẫu", from: "", price: "Miễn phí", unit: "với đơn nhỏ, bạn chỉ trả cước gửi", points: [
        "Phối hợp với nhà cung cấp chuẩn bị mẫu",
        "Kiểm tra mẫu và gửi ảnh trước khi gửi hàng",
        "Theo dõi giao hàng",
        "Yêu cầu mẫu lớn hơn được báo giá riêng",
      ] },
      { id: "testing", name: "Hỗ trợ kiểm nghiệm sản phẩm", from: "Từ", price: "$79", unit: "mỗi yêu cầu", points: [
        "Hỗ trợ lấy mẫu",
        "Kết nối bạn với phòng kiểm nghiệm",
        "Theo dõi quá trình kiểm nghiệm",
        "Gửi bạn kết quả của phòng kiểm nghiệm",
      ] },
      { id: "factory", name: "Kiểm tra và đánh giá nhà máy", from: "Từ", price: "$399", unit: "mỗi nhà máy", points: [
        "Kiểm tra hồ sơ doanh nghiệp và cơ sở vật chất tại chỗ",
        "Kiểm tra dây chuyền, năng lực cung ứng và kiểm soát chất lượng",
        "Ảnh chụp và đánh giá rủi ro",
        "Khuyến nghị có nên hợp tác với nhà máy hay không",
        "Đã gồm đi lại trong 100 km từ văn phòng Vexim tại Hà Nội",
      ] },
      { id: "quality", name: "Kiểm tra chất lượng hàng", from: "Từ", price: "$199", unit: "mỗi ngày công kiểm hàng", points: [
        "Kiểm tra số lượng, ngoại quan và quy cách",
        "Kiểm tra bao bì và nhãn",
        "Đối chiếu với mẫu đã duyệt và yêu cầu đơn hàng",
        "Ảnh chụp và báo cáo kiểm hàng",
        "Đã gồm đi lại trong 100 km từ văn phòng Vexim tại Hà Nội",
      ] },
      { id: "production", name: "Theo dõi sản xuất", from: "Từ", price: "$299", unit: "mỗi tháng cho mỗi đơn hàng", points: [
        "Theo dõi kế hoạch sản xuất và nguyên liệu",
        "Theo dõi ngày hoàn thành dự kiến",
        "Phối hợp xử lý khi có vấn đề",
        "Cập nhật tiến độ định kỳ",
      ] },
      { id: "negotiation", name: "Hỗ trợ đàm phán giá", from: "Từ", price: "$299", unit: "mỗi nhóm sản phẩm", points: [
        "Vexim đàm phán giá với nhà cung cấp giúp bạn",
        "Trao đổi số lượng tối thiểu, thanh toán và giao hàng",
        "Gửi bạn báo giá mới để so sánh",
        "Bạn quyết định và ký trực tiếp với nhà cung cấp",
      ] },
    ],
    packagesTitle: "Hoặc chọn gói dịch vụ",
    packagesIntro: "Mỗi gói áp dụng cho một nhóm sản phẩm.",
    from: "Từ",
    perPackage: "mỗi nhóm sản phẩm",
    choose: "Yêu cầu báo giá",
    packages: [
      { id: "basic", name: "Basic", price: "$480" },
      { id: "professional", name: "Professional", price: "$780" },
      { id: "premium", name: "Premium", price: "$1,480" },
    ],
    scope: "Phạm vi công việc",
    rows: [
      { label: "Tìm và xác thực 3 đến 5 nhà cung cấp", cells: ["Có", "Có", "Có"] },
      { label: "So sánh báo giá, gửi liên hệ nhà cung cấp", cells: ["Có", "Có", "Có"] },
      { label: "Hàng mẫu cho đơn nhỏ", cells: ["Miễn phí*", "Miễn phí*", "Miễn phí*"] },
      { label: "Đánh giá nhà máy", cells: [null, "1 nhà máy", "1 nhà máy"] },
      { label: "Theo dõi sản xuất cho một đơn hàng", cells: [null, null, "1 yêu cầu"] },
      { label: "Kiểm hàng", cells: [null, null, "1 ngày công"] },
      { label: "Hỗ trợ kiểm nghiệm", cells: [null, null, "1 yêu cầu"] },
      { label: "Hỗ trợ đàm phán giá", cells: [null, null, "Có"] },
    ],
    notIncluded: "Không gồm",
    sampleNote: "* Với đơn nhỏ, hàng mẫu và công phối hợp được miễn phí. Bạn chỉ trả cước gửi.",
    noteTitle: "Sản phẩm kỹ thuật hoặc chịu quy định chuyên ngành:",
    note: "Vexim báo giá riêng cho từng sản phẩm.",
    travelTitle: "Kiểm tra nhà máy và kiểm hàng, kể cả trong gói:",
    travel: "giá đã gồm đi lại trong 100 km từ văn phòng Vexim tại Hà Nội. Nếu xa hơn, Vexim báo trước chi phí đi lại, ăn ở và chỉ thực hiện khi bạn đồng ý.", // copy-allow: quy định chi phí đi lại
    selectionTitle: "Vexim chọn nhà cung cấp thế nào?",
    selection: [
      "Vexim chọn theo tiêu chí đã thống nhất với bạn.",
      // Chủ sàn xác nhận 01/01/2027: không nhận hoa hồng, kể cả ngoài sàn.
      "Vexim không nhận hoa hồng từ nhà cung cấp.",
      "Nhà cung cấp không thể trả tiền để vào danh sách của bạn.",
      "Nếu nhà cung cấp đang dùng dịch vụ trả phí của Vexim, danh sách sẽ ghi rõ.",
    ],
    selectionLink: "Cách Vexim xử lý xung đột lợi ích",
    stepsTitle: "Từ gửi yêu cầu đến thanh toán",
    steps: [
      { title: "Gửi yêu cầu", body: "Cho Vexim biết sản phẩm, quy cách, số lượng và nơi nhận hàng. Gửi yêu cầu không mất phí." },
      { title: "Nhận phản hồi", body: "Vexim báo có nhận được việc này không. Nếu không, bạn không phải trả phí." },
      { title: "Thống nhất bằng văn bản", body: "Hai bên chốt tiêu chí, phạm vi công việc và tổng phí. Sau đó Vexim gửi hóa đơn có mã đơn, tổng tiền và thông tin thanh toán." }, // copy-allow: điều khoản thanh toán
      { title: "Thanh toán", body: "Vexim bắt đầu khi đã nhận đủ tiền và đủ thông tin cần thiết." },
    ],
    paymentTitle: "Cách thanh toán",
    payment: [
      { title: "Thanh toán trước", body: "Bạn trả trước 100% phí dịch vụ hoặc phí gói, trừ khi hai bên có thỏa thuận khác bằng văn bản." }, // copy-allow: điều khoản thanh toán
      { title: "Chuyển khoản hoặc PayPal", body: "Chuyển USD vào tài khoản doanh nghiệp của Vexim Global tại MB, hoặc trả theo yêu cầu thanh toán PayPal Business của Vexim. Khi chuyển khoản, bạn chịu phí ngân hàng gửi và ngân hàng trung gian để Vexim nhận đủ số tiền đã báo." }, // copy-allow: điều khoản thanh toán
    ],
    faqTitle: "Câu hỏi về giá",
    faq: [
      // Không hoàn phí: chủ sàn chốt 01/01/2027. CHỜ XÁC NHẬN: tìm thêm 7 ngày làm việc.
      { q: "Nếu có ít hơn 3 nhà cung cấp đạt tiêu chí thì sao?", a: "Vexim báo bạn lý do. Nếu bạn muốn, Vexim tìm thêm 7 ngày làm việc. Trường hợp này không hoàn phí. Vexim không thêm nhà cung cấp chưa đạt tiêu chí cho đủ 3." }, // copy-allow: FAQ công khai
      { q: "Có chi phí phát sinh không?", a: "Cước gửi, phí phòng kiểm nghiệm và chứng nhận được tính riêng. Khi kiểm tra nhà máy hoặc kiểm hàng cách văn phòng Vexim tại Hà Nội hơn 100 km, chi phí đi lại, ăn ở cũng tính riêng theo thực tế. Vexim chỉ chi thêm khi bạn đã đồng ý bằng văn bản." }, // copy-allow: FAQ công khai
      { q: "Giá đã gồm VAT chưa?", a: "Giá chưa gồm VAT, nếu thuộc diện chịu thuế. Vexim báo tiền thuế và tổng tiền trước khi bạn thanh toán, và xuất hóa đơn theo quy định." }, // copy-allow: FAQ công khai
      { q: "Khi nào hàng mẫu được miễn phí?", a: "Hàng mẫu miễn phí với đơn nhỏ. Vexim xác nhận đơn của bạn có thuộc diện này không trước khi gửi mẫu. Yêu cầu mẫu lớn hơn có báo giá riêng." }, // copy-allow: FAQ công khai
    ],
    closing: "Gửi yêu cầu để nhận tổng phí bằng văn bản.",
  },
};
