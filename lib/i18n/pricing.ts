/**
 * Nội dung trang bảng giá dịch vụ cho người mua (/pricing), tiếng Anh và tiếng Việt.
 * Nguồn: bảng giá chủ sàn gửi 29/12/2026. Đổi giá thì sửa ở đây và ở scripts/check-pricing-page.mjs.
 */
export type PricingLang = "en" | "vi";

type Service = { id: string; name: string; from: string; price: string; unit: string; points: string[] };
type Row = { label: string; cells: [string | null, string | null, string | null] };
type Copy = {
  metaTitle: string; metaDescription: string; home: string; crumb: string;
  eyebrow: string; h1: string; intro: string; cta: string; whatsapp: string;
  servicesTitle: string; services: Service[];
  /** Bốn bước theo hành trình người mua, chủ sàn duyệt hướng này 31/12/2026. */
  groups: Array<{ title: string; ids: string[] }>;
  packagesTitle: string; packagesIntro: string; from: string; perPackage: string; choose: string;
  packages: Array<{ id: string; name: string; price: string }>;
  scope: string; rows: Row[]; notIncluded: string; sampleNote: string;
  noteTitle: string; note: string; travelTitle: string; travel: string;
  paymentTitle: string; payment: Array<{ title: string; body: string }>;
  faqTitle: string; faq: Array<{ q: string; a: string }>;
  closing: string;
};

export const PRICING_COPY: Record<PricingLang, Copy> = {
  en: {
    metaTitle: "Vietnam sourcing services and fees",
    metaDescription: "Starting fees in USD for supplier sourcing, samples, testing, factory visits, price negotiation, quality inspection and production monitoring in Vietnam.",
    home: "Home",
    crumb: "Pricing",
    eyebrow: "Sourcing services in Vietnam",
    h1: "Pricing",
    intro: "All fees are starting prices in USD. Before work begins, Vexim confirms the scope of work, delivery schedule and total fee in writing.",
    cta: "Request a quote",
    whatsapp: "Message on WhatsApp",
    servicesTitle: "Choose a single service",
    services: [
      { id: "sourcing", name: "Supplier selection", from: "From", price: "$480", unit: "per product category", points: [
        "Suppliers searched on and beyond Vexim Trade",
        "Each supplier asked whether they can meet your specification",
        "3 to 5 suppliers compared on the same specification, quantity and delivery terms",
        "A recommendation on which supplier to choose, with reasons and risks",
        "Delivered within 7 business days after Vexim receives the fee",
        "Full refund if Vexim cannot deliver the list",
      ] },
      { id: "samples", name: "Product samples", from: "", price: "Free", unit: "for small orders, you pay only for shipping", points: [
        "Sample preparation coordinated with suppliers",
        "Samples checked, with photos before dispatch",
        "Delivery tracked",
        "Larger sample requests quoted separately",
      ] },
      { id: "factory", name: "Factory inspection and assessment", from: "From", price: "$399", unit: "per factory", points: [
        "Company records and facilities reviewed on site",
        "Production lines, supply capacity and quality control reviewed",
        "Photos and a risk assessment",
        "A recommendation on whether to work with the factory",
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
      { id: "testing", name: "Product testing support", from: "From", price: "$79", unit: "per request", points: [
        "Help with sampling",
        "Connection with a laboratory",
        "Testing monitored",
        "The laboratory's results delivered to you",
      ] },
      { id: "production", name: "Production monitoring", from: "From", price: "$299", unit: "per month per order", points: [
        "Production plans and material availability tracked",
        "Expected completion dates tracked",
        "Responses to issues coordinated",
        "Regular progress updates",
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
      { title: "1. Choose the right supplier", ids: ["sourcing", "samples"] },
      { title: "2. See the factory", ids: ["factory", "visit"] },
      { title: "3. Negotiate the price", ids: ["negotiation"] },
      { title: "4. Control the quality", ids: ["testing", "production", "quality"] },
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
      { label: "3 to 5 suppliers that fit your request", cells: ["Included", "Included", "Included"] },
      { label: "Quotes compared, with a recommendation", cells: ["Included", "Included", "Included"] },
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
    paymentTitle: "How payment works",
    payment: [
      { title: "Confirm your order", body: "Once you approve the quote and scope in writing, Vexim sends an invoice with your order reference, the total due and payment details." },
      { title: "Pay in advance", body: "Unless both parties agree otherwise in writing, 100% of the service or package fee is due in advance. Work begins once Vexim confirms receipt of full payment and all required information." },
      { title: "Bank transfer or PayPal", body: "Transfer USD to Vexim Global's corporate account at MB or use Vexim's PayPal Business payment request. For transfers, please cover sending and intermediary bank fees so Vexim receives the full quoted amount." },
    ],
    faqTitle: "Pricing questions",
    faq: [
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
    eyebrow: "Dịch vụ tìm nguồn hàng tại Việt Nam",
    h1: "Bảng giá",
    intro: "Giá dưới đây là giá khởi điểm bằng USD. Trước khi bắt đầu, Vexim xác nhận bằng văn bản phạm vi công việc, thời gian giao và tổng phí.", // copy-allow: nội dung bảng giá chủ sàn gửi
    cta: "Yêu cầu báo giá",
    whatsapp: "Nhắn WhatsApp",
    servicesTitle: "Chọn từng dịch vụ",
    services: [
      { id: "sourcing", name: "Chọn đúng nhà cung cấp", from: "Từ", price: "$480", unit: "mỗi nhóm sản phẩm", points: [
        "Tìm cả nhà cung cấp chưa có trên Vexim Trade",
        "Hỏi từng nơi xem có làm được đúng quy cách của bạn không",
        "So sánh 3 đến 5 nhà cung cấp theo cùng quy cách, số lượng và điều kiện giao",
        "Khuyến nghị nên chọn nhà cung cấp nào, kèm lý do và rủi ro",
        "Giao trong 7 ngày làm việc từ khi Vexim nhận phí",
        "Hoàn toàn bộ phí nếu Vexim không giao được danh sách",
      ] },
      { id: "samples", name: "Hàng mẫu", from: "", price: "Miễn phí", unit: "với đơn nhỏ, bạn chỉ trả cước gửi", points: [
        "Phối hợp với nhà cung cấp chuẩn bị mẫu",
        "Kiểm tra mẫu và gửi ảnh trước khi gửi hàng",
        "Theo dõi giao hàng",
        "Yêu cầu mẫu lớn hơn được báo giá riêng",
      ] },
      { id: "factory", name: "Kiểm tra và đánh giá nhà máy", from: "Từ", price: "$399", unit: "mỗi nhà máy", points: [
        "Kiểm tra hồ sơ doanh nghiệp và cơ sở vật chất tại chỗ",
        "Kiểm tra dây chuyền, năng lực cung ứng và kiểm soát chất lượng",
        "Ảnh chụp và đánh giá rủi ro",
        "Khuyến nghị có nên hợp tác với nhà máy hay không",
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
      { id: "testing", name: "Hỗ trợ kiểm nghiệm sản phẩm", from: "Từ", price: "$79", unit: "mỗi yêu cầu", points: [
        "Hỗ trợ lấy mẫu",
        "Kết nối bạn với phòng kiểm nghiệm",
        "Theo dõi quá trình kiểm nghiệm",
        "Gửi bạn kết quả của phòng kiểm nghiệm",
      ] },
      { id: "production", name: "Theo dõi sản xuất", from: "Từ", price: "$299", unit: "mỗi tháng cho mỗi đơn hàng", points: [
        "Theo dõi kế hoạch sản xuất và nguyên liệu",
        "Theo dõi ngày hoàn thành dự kiến",
        "Phối hợp xử lý khi có vấn đề",
        "Cập nhật tiến độ định kỳ",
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
      { title: "1. Chọn đúng nhà cung cấp", ids: ["sourcing", "samples"] },
      { title: "2. Xem tận nơi nhà máy", ids: ["factory", "visit"] },
      { title: "3. Đàm phán giá", ids: ["negotiation"] },
      { title: "4. Kiểm soát chất lượng", ids: ["testing", "production", "quality"] },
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
      { label: "3 đến 5 nhà cung cấp phù hợp yêu cầu", cells: ["Có", "Có", "Có"] },
      { label: "So sánh báo giá và khuyến nghị nên chọn ai", cells: ["Có", "Có", "Có"] },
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
    paymentTitle: "Cách thanh toán",
    payment: [
      { title: "Xác nhận đơn", body: "Khi bạn đồng ý báo giá và phạm vi công việc bằng văn bản, Vexim gửi hóa đơn có mã đơn, tổng tiền và thông tin thanh toán." }, // copy-allow: điều khoản thanh toán
      { title: "Thanh toán trước", body: "Bạn trả trước 100% phí dịch vụ hoặc phí gói, trừ khi hai bên có thỏa thuận khác bằng văn bản. Vexim bắt đầu khi đã nhận đủ tiền và đủ thông tin cần thiết." }, // copy-allow: điều khoản thanh toán
      { title: "Chuyển khoản hoặc PayPal", body: "Chuyển USD vào tài khoản doanh nghiệp của Vexim Global tại MB, hoặc trả theo yêu cầu thanh toán PayPal Business của Vexim. Khi chuyển khoản, bạn chịu phí ngân hàng gửi và ngân hàng trung gian để Vexim nhận đủ số tiền đã báo." }, // copy-allow: điều khoản thanh toán
    ],
    faqTitle: "Câu hỏi về giá",
    faq: [
      { q: "Có chi phí phát sinh không?", a: "Cước gửi, phí phòng kiểm nghiệm và chứng nhận được tính riêng. Khi Vexim đi thăm nhà máy cùng bạn, tiền xe và ăn ở cũng tính riêng. Khi kiểm tra nhà máy hoặc kiểm hàng cách văn phòng Vexim tại Hà Nội hơn 100 km, chi phí đi lại, ăn ở cũng tính riêng theo thực tế. Vexim chỉ chi thêm khi bạn đã đồng ý bằng văn bản." }, // copy-allow: FAQ công khai
      { q: "Giá đã gồm VAT chưa?", a: "Giá chưa gồm VAT, nếu thuộc diện chịu thuế. Vexim báo tiền thuế và tổng tiền trước khi bạn thanh toán, và xuất hóa đơn theo quy định." }, // copy-allow: FAQ công khai
      { q: "Khi nào hàng mẫu được miễn phí?", a: "Hàng mẫu miễn phí với đơn nhỏ. Vexim xác nhận đơn của bạn có thuộc diện này không trước khi gửi mẫu. Yêu cầu mẫu lớn hơn có báo giá riêng." }, // copy-allow: FAQ công khai
    ],
    closing: "Gửi yêu cầu để nhận tổng phí bằng văn bản.",
  },
};
