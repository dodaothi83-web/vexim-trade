/**
 * Nội dung trang bảng giá dịch vụ cho người mua (/pricing), tiếng Anh và tiếng Việt.
 * Nguồn: bảng giá chủ sàn gửi 29/12/2026, hướng trình bày chủ sàn duyệt 01/01/2027. Đổi giá thì sửa ở đây và ở scripts/check-pricing-page.mjs.
 */
export type PricingLang = "en" | "vi";

type Service = { id: string; name: string; from: string; price: string; unit: string; points: string[] };
type Cell = string | null;
type Row = { label: string; cells: [Cell, Cell, Cell, Cell] };
type Package = { id: string; name: string; who: string; price: string; unit: string; save: string; points: string[]; cta: string };
type Copy = {
  metaTitle: string; metaDescription: string; home: string; crumb: string;
  eyebrow: string; h1: string; intro: string; cta: string; whatsapp: string;
  freeTitle: string; freePrice: string; freeIntro: string; free: string[]; freeNote: string; freeBrowse: string; freePost: string;
  /** Mỗi nhu cầu dẫn tới đúng một gói hoặc dịch vụ; tên và giá lấy từ mục đó. */
  needsTitle: string; needs: Array<{ text: string; target: string }>;
  servicesTitle: string; servicesIntro: string; services: Service[];
  groups: Array<{ title: string; ids: string[] }>;
  packagesTitle: string; packagesIntro: string; from: string;
  packages: Package[];
  compareTitle: string; scope: string; rows: Row[]; notIncluded: string; sampleNote: string; reportSample: string;
  upgradeTitle: string; upgrade: string; monthlyTitle: string; monthly: string; monthlyCta: string;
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
    metaDescription: "Free supplier search, and starting fees in USD for supplier selection, sourcing, samples, testing, factory visits, price negotiation, quality inspection and production monitoring in Vietnam.",
    home: "Home",
    crumb: "Pricing",
    eyebrow: "Pricing",
    h1: "Find suppliers for free. Pay only when you need work done.",
    intro: "You pay for the work Vexim does for you, not for information Vexim has already verified. All fees are starting prices in USD. Vexim confirms the scope, schedule and total fee in writing before work begins.",
    cta: "Request a quote",
    whatsapp: "Message on WhatsApp",
    freeTitle: "Free on Vexim Trade",
    freePrice: "$0",
    freeIntro: "No membership fee. You can work directly with any supplier without buying a service.",
    free: [
      "Search and compare products and suppliers",
      "See what Vexim has verified for each supplier",
      "Ask suppliers for prices and chat with them",
      "Post a buying request that up to 8 suppliers can open",
      "Negotiate, choose and sign directly with the supplier",
    ],
    freeNote: "Every supplier has a verified business registration. Export history, factory and certificate checks are available for some suppliers only.",
    freeBrowse: "Browse suppliers",
    freePost: "Post a request",
    needsTitle: "What do you need help with?",
    needs: [
      { text: "I have suppliers but cannot decide which one", target: "choose" },
      { text: "I have not found the right supplier", target: "find" },
      { text: "I want to check a factory before I order", target: "factory" },
      { text: "I want a better price and better terms", target: "negotiation" },
      { text: "I have ordered and need the goods checked", target: "quality" },
      { text: "I need someone to manage my first order", target: "order" },
    ],
    packagesTitle: "Choose a package",
    packagesIntro: "Vexim Global Co., Ltd. does this work for you.",
    from: "From",
    packages: [
      { id: "choose", name: "Help me choose a supplier", who: "You already have suppliers, from Vexim Trade or elsewhere", price: "$299", unit: "per request", save: "", cta: "Message on WhatsApp", points: [
        "Up to 3 suppliers you name are assessed",
        "Their ability to meet your specification and delivery date is checked",
        "Quotes and terms compared",
        "The supplier that fits best on paper, with reasons and risks",
        // Chủ sàn xác nhận thời hạn 01/01/2027.
        "Report within 3 to 5 business days",
      ] },
      { id: "find", name: "Find suppliers for me", who: "You have not found the right supplier", price: "$480", unit: "per product category", save: "", cta: "Request a quote", points: [
        "Suppliers searched on and beyond Vexim Trade",
        "3 to 5 suppliers that meet your criteria",
        "Compared on the same specification, quantity and delivery terms",
        "The supplier that fits best on paper, with reasons and risks",
        "Supplier list delivered within 7 to 10 business days after Vexim receives the fee",
        // Chủ sàn chốt 01/01/2027: dưới 2 nơi thì hoàn toàn bộ phí; đúng 2 nơi thì tìm thêm 7 ngày làm việc, không hoàn phí.
        "Full refund if fewer than 2 suppliers meet the criteria",
        "Only 2 suppliers meet the criteria: 7 more business days of searching for free, with no refund",
      ] },
      { id: "assess", name: "Find suppliers and check the factory", who: "You want the factory checked before you order", price: "$780", unit: "per product category", save: "Save $99 compared with single services", cta: "Request a quote", points: [
        "Everything in Find suppliers for me",
        "One factory assessed on site",
        "Production lines, capacity and quality control reviewed",
        "Photos and a risk assessment",
      ] },
      { id: "order", name: "Manage my first order", who: "You need support from supplier search to inspection", price: "$1,480", unit: "per product category", save: "Save $275 compared with single services", cta: "Request a quote", points: [
        "Everything in Find suppliers and check the factory",
        "Price and terms negotiated",
        "One month of production monitoring",
        "Support for one product test",
        "One inspector-day of goods inspection",
      ] },
    ],
    compareTitle: "Compare the packages in detail",
    scope: "Scope of work",
    rows: [
      { label: "Suppliers assessed", cells: ["Up to 3, named by you", "3 to 5", "3 to 5", "3 to 5"] },
      { label: "Search beyond Vexim Trade", cells: [null, "Included", "Included", "Included"] },
      { label: "Ability to fulfil your order checked", cells: ["Included", "Included", "Included", "Included"] },
      { label: "Quotes compared, best fit named", cells: ["Included", "Included", "Included", "Included"] },
      { label: "Samples for small orders", cells: ["Free*", "Free*", "Free*", "Free*"] },
      { label: "On-site factory assessment", cells: [null, null, "1 factory", "1 factory"] },
      { label: "Price negotiation", cells: [null, null, null, "Included"] },
      { label: "Production monitoring for one order", cells: [null, null, null, "1 month"] },
      { label: "Testing support", cells: [null, null, null, "1 request"] },
      { label: "Product inspection", cells: [null, null, null, "1 inspector-day"] },
    ],
    notIncluded: "Not included",
    sampleNote: "* For small orders, samples and coordination are free. You pay only for shipping.",
    reportSample: "View sample report (PDF)",
    upgradeTitle: "Start small and upgrade later",
    upgrade: "If you upgrade within 30 days for the same order, Vexim deducts the work that can be reused. You see the amount before you agree.",
    monthlyTitle: "Do you buy from Vietnam regularly?",
    monthly: "Vexim can act as your buying office in Vietnam, with a monthly fee based on the work you need.",
    monthlyCta: "Ask for a monthly price",
    servicesTitle: "Single services",
    servicesIntro: "Buy only what you need, even if you found the supplier elsewhere.",
    services: [
      { id: "factory", name: "Factory inspection and assessment", from: "From", price: "$399", unit: "per factory", points: [
        "Company records and facilities reviewed on site",
        "Production lines, supply capacity and quality control reviewed",
        "Done in person for your order, unlike the free video check on Vexim Trade",
        "Photos, a risk assessment and a recommendation on whether to work with the factory",
        "Travel included within 100 km of Vexim's office in Hanoi",
      ] },
      { id: "visit", name: "Factory visits with you", from: "From", price: "$199", unit: "per day", points: [
        "Visit schedule planned and factories booked for you",
        "A Vexim team member goes with you and interprets",
        "Several factories in one day if they are close together",
        "Photos and notes sent to you after the visit",
        "Transport, meals and accommodation billed separately, confirmed with you first",
      ] },
      { id: "negotiation", name: "Price negotiation support", from: "From", price: "$299", unit: "per product category", points: [
        "Vexim negotiates prices with suppliers for you",
        "Minimum order quantity, payment and delivery terms discussed",
        "Updated quotes sent to you to compare",
        "You make the final decision and sign with the supplier",
      ] },
      { id: "production", name: "Production monitoring", from: "From", price: "$299", unit: "per month per order", points: [
        "Production plans and material availability tracked",
        "Expected completion dates tracked",
        "Responses to issues coordinated",
        "Regular progress updates",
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
      { id: "quality", name: "Product quality inspection", from: "From", price: "$199", unit: "per inspector-day", points: [
        "Quantity, appearance and specifications checked",
        "Packaging and labels checked",
        "Compared with the approved sample and your order requirements",
        "Photos and an inspection report",
        "Travel included within 100 km of Vexim's office in Hanoi",
      ] },
    ],
    groups: [
      { title: "See the factory", ids: ["factory", "visit"] },
      { title: "Negotiate and follow your order", ids: ["negotiation", "production"] },
      { title: "Samples and quality", ids: ["samples", "testing", "quality"] },
    ],
    noteTitle: "Technical and regulated products:",
    note: "quoted individually.",
    travelTitle: "Factory assessment and product inspection, including in packages:",
    travel: "the price includes travel within 100 km of Vexim's office in Hanoi. For longer distances, Vexim tells you the travel, accommodation and meal costs first and goes only after you agree.",
    selectionTitle: "How does Vexim choose suppliers?",
    selection: [
      "Vexim selects suppliers against the criteria agreed with you.",
      // Chủ sàn xác nhận 01/01/2027: không nhận hoa hồng, kể cả từ nhà cung cấp ngoài sàn.
      "Vexim takes no commission from suppliers.",
      "Suppliers cannot pay to be on your list.",
      "If a supplier uses a paid Vexim service, your report says so.",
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
      { q: "How is this different from the free verification?", a: "Free verification shows who the supplier is: the registered business and, for some suppliers, export history, factory and certificates. The paid work answers whether that supplier can fulfil your order. You do not pay again for results already shown on Vexim Trade." },
      // Chủ sàn chốt 01/01/2027.
      { q: "What if fewer than 3 suppliers meet my criteria?", a: "Vexim tells you why. If fewer than 2 suppliers meet them, you get a full refund. If 2 do, Vexim searches for 7 more business days for free and the fee is not refunded. Vexim does not add suppliers that miss your criteria just to reach 3." },
      { q: "Are there additional expenses?", a: "Shipping, laboratory testing and certification are billed separately. When Vexim visits factories with you, transport, meals and accommodation are also separate. For factory assessment and product inspection more than 100 km from Vexim's office in Hanoi, travel, accommodation and meals are also billed separately at actual cost. Vexim obtains your written approval before incurring additional costs." },
      { q: "Do prices include VAT?", a: "Prices exclude VAT, where applicable. Vexim confirms the tax amount and total due before payment and issues invoices in accordance with applicable regulations." },
      { q: "When are samples free?", a: "Samples are free for small orders. Vexim confirms whether your order qualifies as small before dispatch. For larger sample requests, you receive a separate quote." },
    ],
    closing: "Tell Vexim what you need and get the total fee in writing.",
  },
  vi: {
    metaTitle: "Bảng giá dịch vụ tìm nguồn hàng tại Việt Nam",
    metaDescription: "Giá khởi điểm bằng USD cho dịch vụ tìm nhà cung cấp, hàng mẫu, kiểm nghiệm, thăm nhà máy, đàm phán giá, kiểm hàng và theo dõi sản xuất tại Việt Nam.", // copy-allow: mô tả SEO
    home: "Trang chủ",
    crumb: "Bảng giá",
    eyebrow: "Bảng giá",
    h1: "Tìm nhà cung cấp miễn phí. Chỉ trả phí khi cần Vexim làm giúp.",
    intro: "Bạn trả phí cho việc Vexim làm riêng cho bạn, không trả cho thông tin Vexim đã xác thực. Giá dưới đây là giá khởi điểm bằng USD. Vexim xác nhận phạm vi, thời gian và tổng phí bằng văn bản trước khi bắt đầu.", // copy-allow: nguyên tắc bảng giá chủ sàn duyệt 01/01/2027
    cta: "Yêu cầu báo giá",
    whatsapp: "Nhắn WhatsApp",
    freeTitle: "Miễn phí trên Vexim Trade",
    freePrice: "$0",
    freeIntro: "Không có phí thành viên. Bạn làm việc trực tiếp với nhà cung cấp mà không cần mua dịch vụ.",
    free: [
      "Tìm và so sánh sản phẩm, nhà cung cấp",
      "Xem những mục Vexim đã xác thực ở từng nhà cung cấp",
      "Hỏi giá và nhắn tin trực tiếp với nhà cung cấp",
      "Đăng yêu cầu mua hàng, tối đa 8 nhà cung cấp mở xem",
      "Tự đàm phán, tự chọn và ký trực tiếp với nhà cung cấp",
    ],
    freeNote: "Nhà cung cấp nào cũng đã được xác thực doanh nghiệp. Chỉ một số nơi có thêm xác thực xuất khẩu, nhà máy và chứng nhận.", // copy-allow: giới hạn xác thực
    freeBrowse: "Xem nhà cung cấp",
    freePost: "Đăng yêu cầu",
    needsTitle: "Bạn cần giúp gì?",
    needs: [
      { text: "Tôi đã có nhà cung cấp, chưa biết chọn nơi nào", target: "choose" },
      { text: "Tôi chưa tìm được nhà cung cấp phù hợp", target: "find" },
      { text: "Tôi muốn kiểm tra nhà máy trước khi đặt hàng", target: "factory" },
      { text: "Tôi muốn có giá và điều khoản tốt hơn", target: "negotiation" },
      { text: "Tôi đã đặt hàng, cần kiểm tra chất lượng", target: "quality" },
      { text: "Tôi cần người lo đơn hàng đầu tiên", target: "order" },
    ],
    packagesTitle: "Chọn gói dịch vụ",
    packagesIntro: "Công ty Vexim Global thực hiện các việc này cho bạn.",
    from: "Từ",
    packages: [
      { id: "choose", name: "Giúp tôi chọn nhà cung cấp", who: "Bạn đã có nhà cung cấp, từ Vexim Trade hoặc nơi khác", price: "$299", unit: "mỗi yêu cầu", save: "", cta: "Nhắn WhatsApp", points: [
        "Đánh giá tối đa 3 nhà cung cấp bạn đưa",
        "Kiểm tra khả năng làm đúng quy cách và lịch giao của bạn",
        "So sánh báo giá và điều khoản",
        "Nêu nhà cung cấp hợp nhất xét trên hồ sơ, kèm lý do và rủi ro",
        // Chủ sàn xác nhận thời hạn 01/01/2027.
        "Gửi báo cáo trong 3 đến 5 ngày làm việc",
      ] },
      { id: "find", name: "Tìm nhà cung cấp cho tôi", who: "Bạn chưa tìm được nhà cung cấp phù hợp", price: "$480", unit: "mỗi nhóm sản phẩm", save: "", cta: "Yêu cầu báo giá", points: [
        "Tìm cả nhà cung cấp chưa có trên Vexim Trade",
        "Chọn 3 đến 5 nhà cung cấp đạt tiêu chí của bạn",
        "So sánh theo cùng quy cách, số lượng và điều kiện giao",
        "Nêu nhà cung cấp hợp nhất xét trên hồ sơ, kèm lý do và rủi ro",
        "Giao danh sách trong 7 đến 10 ngày làm việc từ khi Vexim nhận phí",
        // Chủ sàn chốt 01/01/2027: dưới 2 nơi thì hoàn toàn bộ phí; đúng 2 nơi thì tìm thêm 7 ngày làm việc, không hoàn phí.
        "Hoàn toàn bộ phí nếu không tìm được ít nhất 2 nhà cung cấp đạt tiêu chí",
        "Chỉ có 2 nhà cung cấp đạt tiêu chí: tìm thêm 7 ngày làm việc miễn phí, không hoàn phí",
      ] },
      { id: "assess", name: "Tìm nhà cung cấp và kiểm tra nhà máy", who: "Bạn muốn nhà máy được kiểm tra trước khi đặt hàng", price: "$780", unit: "mỗi nhóm sản phẩm", save: "Tiết kiệm $99 so với mua lẻ", cta: "Yêu cầu báo giá", points: [
        "Mọi việc trong gói Tìm nhà cung cấp cho tôi",
        "Đến tận nơi đánh giá 1 nhà máy",
        "Kiểm tra dây chuyền, năng lực và kiểm soát chất lượng",
        "Ảnh chụp và đánh giá rủi ro",
      ] },
      { id: "order", name: "Lo đơn hàng đầu tiên cho tôi", who: "Bạn cần hỗ trợ từ lúc tìm đến lúc kiểm hàng", price: "$1,480", unit: "mỗi nhóm sản phẩm", save: "Tiết kiệm $275 so với mua lẻ", cta: "Yêu cầu báo giá", points: [
        "Mọi việc trong gói Tìm nhà cung cấp và kiểm tra nhà máy",
        "Đàm phán giá và điều khoản",
        "Theo dõi sản xuất trong 1 tháng",
        "Hỗ trợ 1 yêu cầu kiểm nghiệm",
        "1 ngày công kiểm hàng",
      ] },
    ],
    compareTitle: "So sánh chi tiết các gói",
    scope: "Phạm vi công việc",
    rows: [
      { label: "Nhà cung cấp được đánh giá", cells: ["Tối đa 3, do bạn đưa", "3 đến 5", "3 đến 5", "3 đến 5"] },
      { label: "Tìm ngoài Vexim Trade", cells: [null, "Có", "Có", "Có"] },
      { label: "Kiểm tra khả năng làm đơn hàng của bạn", cells: ["Có", "Có", "Có", "Có"] },
      { label: "So sánh báo giá, nêu nơi hợp nhất", cells: ["Có", "Có", "Có", "Có"] },
      { label: "Hàng mẫu cho đơn nhỏ", cells: ["Miễn phí*", "Miễn phí*", "Miễn phí*", "Miễn phí*"] },
      { label: "Đánh giá nhà máy tại chỗ", cells: [null, null, "1 nhà máy", "1 nhà máy"] },
      { label: "Đàm phán giá", cells: [null, null, null, "Có"] },
      { label: "Theo dõi sản xuất cho một đơn hàng", cells: [null, null, null, "1 tháng"] },
      { label: "Hỗ trợ kiểm nghiệm", cells: [null, null, null, "1 yêu cầu"] },
      { label: "Kiểm hàng", cells: [null, null, null, "1 ngày công"] },
    ],
    notIncluded: "Không gồm",
    sampleNote: "* Với đơn nhỏ, hàng mẫu và công phối hợp được miễn phí. Bạn chỉ trả cước gửi.",
    reportSample: "Xem báo cáo mẫu (PDF, tiếng Anh)",
    upgradeTitle: "Bắt đầu nhỏ, nâng cấp sau",
    upgrade: "Nếu bạn nâng cấp trong 30 ngày cho cùng đơn hàng, Vexim trừ phần việc dùng lại được. Bạn biết số tiền trước khi đồng ý.", // copy-allow: chính sách nâng cấp
    monthlyTitle: "Bạn mua hàng Việt Nam thường xuyên?",
    monthly: "Vexim có thể làm văn phòng thu mua của bạn tại Việt Nam, tính phí theo tháng tùy khối lượng việc.",
    monthlyCta: "Hỏi giá theo tháng",
    servicesTitle: "Dịch vụ lẻ",
    servicesIntro: "Chỉ mua việc bạn cần, kể cả khi bạn tìm được nhà cung cấp ở nơi khác.",
    services: [
      { id: "factory", name: "Kiểm tra và đánh giá nhà máy", from: "Từ", price: "$399", unit: "mỗi nhà máy", points: [
        "Kiểm tra hồ sơ doanh nghiệp và cơ sở vật chất tại chỗ",
        "Kiểm tra dây chuyền, năng lực cung ứng và kiểm soát chất lượng",
        "Đến tận nơi, đánh giá theo đơn hàng của bạn, khác với xác thực qua video miễn phí",
        "Ảnh chụp, đánh giá rủi ro và khuyến nghị có nên hợp tác với nhà máy hay không",
        "Đã gồm đi lại trong 100 km từ văn phòng Vexim tại Hà Nội",
      ] },
      { id: "visit", name: "Đi thăm nhà máy cùng bạn", from: "Từ", price: "$199", unit: "mỗi ngày", points: [
        "Lên lịch và hẹn trước với nhà máy",
        "Nhân viên Vexim đi cùng và phiên dịch",
        "Thăm nhiều nhà máy trong một ngày nếu ở gần nhau",
        "Gửi bạn ảnh và ghi chép sau chuyến đi",
        "Tiền xe, ăn ở tính riêng và báo bạn trước",
      ] },
      { id: "negotiation", name: "Hỗ trợ đàm phán giá", from: "Từ", price: "$299", unit: "mỗi nhóm sản phẩm", points: [
        "Vexim đàm phán giá với nhà cung cấp giúp bạn",
        "Trao đổi số lượng tối thiểu, thanh toán và giao hàng",
        "Gửi bạn báo giá mới để so sánh",
        "Bạn quyết định và ký trực tiếp với nhà cung cấp",
      ] },
      { id: "production", name: "Theo dõi sản xuất", from: "Từ", price: "$299", unit: "mỗi tháng cho mỗi đơn hàng", points: [
        "Theo dõi kế hoạch sản xuất và nguyên liệu",
        "Theo dõi ngày hoàn thành dự kiến",
        "Phối hợp xử lý khi có vấn đề",
        "Cập nhật tiến độ định kỳ",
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
      { id: "quality", name: "Kiểm tra chất lượng hàng", from: "Từ", price: "$199", unit: "mỗi ngày công kiểm hàng", points: [
        "Kiểm tra số lượng, ngoại quan và quy cách",
        "Kiểm tra bao bì và nhãn",
        "Đối chiếu với mẫu đã duyệt và yêu cầu đơn hàng",
        "Ảnh chụp và báo cáo kiểm hàng",
        "Đã gồm đi lại trong 100 km từ văn phòng Vexim tại Hà Nội",
      ] },
    ],
    groups: [
      { title: "Xem nhà máy", ids: ["factory", "visit"] },
      { title: "Đàm phán và theo dõi đơn hàng", ids: ["negotiation", "production"] },
      { title: "Hàng mẫu và chất lượng", ids: ["samples", "testing", "quality"] },
    ],
    noteTitle: "Sản phẩm kỹ thuật hoặc chịu quy định chuyên ngành:",
    note: "Vexim báo giá riêng cho từng sản phẩm.",
    travelTitle: "Kiểm tra nhà máy và kiểm hàng, kể cả trong gói:",
    travel: "giá đã gồm đi lại trong 100 km từ văn phòng Vexim tại Hà Nội. Nếu xa hơn, Vexim báo trước chi phí đi lại, ăn ở và chỉ thực hiện khi bạn đồng ý.", // copy-allow: quy định chi phí đi lại
    selectionTitle: "Vexim chọn nhà cung cấp thế nào?",
    selection: [
      "Vexim chọn theo tiêu chí đã thống nhất với bạn.",
      // Chủ sàn xác nhận 01/01/2027: không nhận hoa hồng, kể cả từ nhà cung cấp ngoài sàn.
      "Vexim không nhận hoa hồng từ nhà cung cấp.",
      "Nhà cung cấp không thể trả tiền để vào danh sách của bạn.",
      "Nếu nhà cung cấp đang dùng dịch vụ trả phí của Vexim, báo cáo sẽ ghi rõ.",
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
      { q: "Dịch vụ trả phí khác gì xác thực miễn phí?", a: "Xác thực miễn phí cho biết nhà cung cấp là ai: doanh nghiệp đã đăng ký và, ở một số nơi, lịch sử xuất khẩu, nhà máy, chứng nhận. Dịch vụ trả phí cho biết họ có làm được đơn hàng của bạn không. Bạn không trả thêm cho kết quả đã có trên Vexim Trade." }, // copy-allow: FAQ công khai
      // Chủ sàn chốt 01/01/2027.
      { q: "Nếu có ít hơn 3 nhà cung cấp đạt tiêu chí thì sao?", a: "Vexim báo bạn lý do. Nếu không tìm được ít nhất 2 nơi, Vexim hoàn toàn bộ phí. Nếu chỉ có 2 nơi, Vexim tìm thêm 7 ngày làm việc miễn phí và không hoàn phí. Vexim không thêm nhà cung cấp chưa đạt tiêu chí cho đủ 3." }, // copy-allow: FAQ công khai
      { q: "Có chi phí phát sinh không?", a: "Cước gửi, phí phòng kiểm nghiệm và chứng nhận được tính riêng. Khi Vexim đi thăm nhà máy cùng bạn, tiền xe và ăn ở cũng tính riêng. Khi kiểm tra nhà máy hoặc kiểm hàng cách văn phòng Vexim tại Hà Nội hơn 100 km, chi phí đi lại, ăn ở cũng tính riêng theo thực tế. Vexim chỉ chi thêm khi bạn đã đồng ý bằng văn bản." }, // copy-allow: FAQ công khai
      { q: "Giá đã gồm VAT chưa?", a: "Giá chưa gồm VAT, nếu thuộc diện chịu thuế. Vexim báo tiền thuế và tổng tiền trước khi bạn thanh toán, và xuất hóa đơn theo quy định." }, // copy-allow: FAQ công khai
      { q: "Khi nào hàng mẫu được miễn phí?", a: "Hàng mẫu miễn phí với đơn nhỏ. Vexim xác nhận đơn của bạn có thuộc diện này không trước khi gửi mẫu. Yêu cầu mẫu lớn hơn có báo giá riêng." }, // copy-allow: FAQ công khai
    ],
    closing: "Gửi yêu cầu để nhận tổng phí bằng văn bản.",
  },
};
