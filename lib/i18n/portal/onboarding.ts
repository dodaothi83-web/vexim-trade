/**
 * Chuỗi biểu mẫu hoàn thiện hồ sơ doanh nghiệp (cụm 2 của giai đoạn 2).
 *
 * Đây là biểu mẫu ba bước mà nhà cung cấp mới thấy trên trang tổng quan, cộng cột hướng dẫn
 * bên phải. `en` là bản gốc; `vi` khai theo kiểu suy ra từ nó.
 */
const en = {
  steps: ["Company information", "Documents", "Public page and submit"],
  progressSteps: ["Company information", "Documents", "Submit"],
  unlock: [
    "Publish products and photos to your storefront.",
    "Receive purchase requests and send quotes.",
    "A public company page that shows the Verified label once approved.",
    "Add quality certificates to your profile.",
  ],
  docs: {
    business_license: "Business registration certificate",
    food_safety: "Food safety certificate",
    haccp_or_brc: "HACCP / ISO / FSSC / Halal",
    product_certs: "Product certificates (if any)",
    export_license: "Export licence (if applicable)",
  },
  fileHint: "PDF, JPG, PNG or WEBP, up to 15 MB",
  company: {
    title: "Company information",
    intro: "Enter it exactly as it appears on your documents.",
    introLocked: "The supplier type you already sent cannot be changed here.",
    introOpen:
      "Choose the type that matches your business.",
    labels: {
      name: "Legal company name *",
      tradeName: "Trade name (if any)",
      supplierType: "Supplier type *",
      products: "Main products *",
      taxNumber: "Tax number (digits only) *",
      bankAccount: "Bank account number",
      province: "Province / city",
      address: "Address",
    },
    placeholders: {
      name: "e.g. Saigon Brick Co., Ltd",
      tradeName: "e.g. Saigon Brick",
      products: "e.g. W320 cashew kernels, black pepper",
      taxNumber: "e.g. 0103884103",
      bankAccount: "e.g. 0123456789",
      province: "e.g. Hanoi",
      address: "e.g. 25/6 Alley 51 Ngoa Long, Tay Tuu",
    },
    typeUnset: "Not set",
    typeLockedHint: "If it is wrong or missing, contact us to check and update it.",
    typeSelectPlaceholder: "Choose factory / trader / cooperative",
  },
  contact: {
    title: "Contact person",
    intro:
      "We contact this person to check the profile. Contact details are shared with buyers only after an introduction.",
    labels: {
      contactName: "Contact person *",
      phone: "Phone *",
      email: "Sign-in email",
    },
    placeholders: { contactName: "e.g. Nguyen Van An", phone: "e.g. 0987 654 321" },
    emailHint: "Review results and every notice go to this email.",
  },
  documents: {
    title: "Company documents",
    intro: [
      "Upload the business registration certificate in the name of the company you entered in step 1.",
      "Upload quality certificates (HACCP, ISO, BRC, Halal) after your account is approved.",
    ],
    extraTitle: "More verification (optional)",
    extraIntro:
      "Tick what you want. We will contact you to book it. Each one shows on your profile only after it passes.",
    factoryTitle: "Factory verification",
    partnerTitle: "Partner factory verification",
    factoryHint:
      "Vexim reviews your factory with you on a video call. You do not need to take or upload photos.",
    partnerHint: "For trading companies. Prepare your contract with the partner factory. The video call takes place at that factory.",
    exportTitle: "Export history verification",
    exportHint:
      "Prepare documents from shipments you exported: customs declaration, bill of lading or commercial invoice.",
  },
  publicPage: {
    title: "What shows on your company page",
    intro: [
      "Shown on your company page once the profile is approved.",
      "Write in Vietnamese if you like; we translate it into English for buyers.",
    ],
    labels: {
      displayName: "Display name on the page",
      website: "Website",
      websitePlaceholder: "https://...",
      country: "Country",
      contactTitle: "Contact person's role",
      zalo: "Zalo",
      foundedYear: "Year founded",
      employees: "Employees",
      annualOutput: "Annual revenue",
      annualOutputPlaceholder: "e.g. US$10-50 million",
      moq: "MOQ",
      leadTime: "Lead time (days)",
      markets: "Markets served",
      exportMarkets: "Export markets",
      exportMarketsPlaceholder: "Comma separated, e.g. USA, Germany, Japan",
      ports: "Export ports",
      portsPlaceholder: "Comma separated, e.g. Cat Lai, Hai Phong",
      incoterms: "Incoterms",
      incotermsPlaceholder: "Comma separated, e.g. FOB, CIF",
      paymentTerms: "Payment terms",
    },
    introLabel: "Introduction",
    introPlaceholder: "Describe what makes your company or products different.",
    privateLabel: "Private label / OEM available",
  },
  commitments: {
    title: "Confirm before sending",
    termsBefore: "I agree to the",
    termsLink: "Terms of Service",
    termsAfter:
      "and allow the information and documents I sent to be used for internal checks. The account opens once the profile is approved.",
    accuracyBefore: "I am responsible for the accuracy of the information provided.",
    accuracyAfter:
      "This covers product names, prices and delivery times; I commit to delivering as stated.",
  },
  categories: {
    title: "Business categories",
    intro: [
      "Choose from the categories that are open.",
      "Once the account is approved, products can only be filed under these, and still need review before they go public.",
    ],
    none: "No categories are open yet. Enter your industry under Add an industry, then send your profile for review.",
  },
  picker: {
    aria: "Choose an open category",
    atLimit: "5 categories already chosen",
    choose: "Choose a category…",
    allChosen: "All open categories chosen",
    remove: "Remove {slug}",
    counter: "{count}/5 chosen.",
    hint: "Select a category to add it. Press × to remove it.",
    note: "Only open categories are listed, and your products must sit inside one of them.",
    otherLabel: "Add an industry",
    otherPlaceholder: "For example: coconut, bamboo",
    otherHint: "If your industry is not listed, enter up to 2 industries, separated by commas.",
    otherPromise: "You receive an email response within 3 working days. Your profile can still be approved; products can be listed once the industry opens.",
    requestsTitle: "Industries you asked us to open",
    requestStatus: { pending: "Being reviewed", opened: "Opened", rejected: "Not opened yet" },
    requestNote: "Reason: {note}",
    requestOpenedIn: "Open as category: {category}",
  },
  form: {
    header: "Complete your company profile",
    stepOf: "Step {step}/3",
    stepOfTitle: "Step {step}/3 · {title}",
    progressAria: "Step {step} of 3",
    back: "Back",
    next: "Continue",
    submitting: "Sending the profile...",
    submit: "Send for review",
    errors: {
      requiredInStep: "A required field in this step is empty or malformed. Please check it again.",
      noCategory: "Choose at least one business category, or write the industry you sell in.",
      noCategorySubmit: "Choose at least one business category, or write the industry you sell in before sending.",
      noCoreDoc: "You have not uploaded the business registration certificate. Upload it to continue.",
      consent: "Please tick the box agreeing to the Terms of Service before sending.",
      accuracy:
        "Please tick the box accepting responsibility for the truthfulness of product names, prices and delivery times.",
      requiredInStepShort: "A required field is empty or malformed. Please check this step again.",
      generic: "Could not connect to the server. Please try again.",
    },
    noNotification: "The internal notification email may not have been sent; the profile is still in the review queue.",
  },
  aside: {
    aria: "Guide to completing the profile",
    progressTitle: "Profile progress",
    done: "Done",
    current: "Filling in",
    todo: "Not yet",
    clickDone: "Press a finished step to edit it again.",
    prepareTitle: "What to prepare",
    prepare: [
      "Your company tax number.",
      "A photo or PDF of the business registration certificate.",
      "Phone number and Zalo of the contact person.",
      "The category names you want to sell on Vexim.",
    ],
    prepareHint: "The documents must be in the name of the company you entered in step 1.",
    afterTitle: "Once the profile is approved",
    afterHint: "Approval does not mean factory verification, and your documents are not made public.",
    timingTitle: "Review time and support",
    timing: "Your profile is reviewed within 1 working day.",
    timingEmail: "The result goes to the sign-in email.",
    hotline: "Hotline:",
    email: "Email:",
  },
};

type DeepStrings<T> = {
  [K in keyof T]: T[K] extends string
    ? string
    : T[K] extends readonly string[]
      ? readonly string[]
      : DeepStrings<T[K]>;
};

export type OnboardingMessages = DeepStrings<typeof en>;

const vi: OnboardingMessages = {
  steps: ["Thông tin doanh nghiệp", "Giấy tờ", "Hiển thị cho người mua & gửi hồ sơ"],
  progressSteps: ["Thông tin doanh nghiệp", "Giấy tờ", "Gửi duyệt"],
  unlock: [
    "Đăng sản phẩm và ảnh lên gian hàng của bạn.",
    "Nhận yêu cầu mua hàng và gửi báo giá.",
    "Trang doanh nghiệp công khai, hiện nhãn Verified sau khi được duyệt.",
    "Tải chứng nhận chất lượng cho hồ sơ.",
  ],
  docs: {
    business_license: "Giấy chứng nhận đăng ký kinh doanh",
    food_safety: "Giấy ATTP",
    haccp_or_brc: "HACCP / ISO / FSSC / Halal",
    product_certs: "Chứng chỉ sản phẩm (nếu có)",
    export_license: "Giấy phép xuất khẩu (nếu áp dụng)",
  },
  fileHint: "PDF, JPG, PNG hoặc WEBP, tối đa 15 MB",
  company: {
    title: "Thông tin doanh nghiệp",
    intro: "Khai đúng như trên giấy tờ.",
    introLocked: "Loại hình đã gửi không tự sửa tại đây.",
    introOpen:
      "Chọn loại hình phù hợp với doanh nghiệp của bạn.",
    labels: {
      name: "Tên doanh nghiệp trên giấy đăng ký *",
      tradeName: "Tên thương mại (nếu có)",
      supplierType: "Loại hình doanh nghiệp *",
      products: "Mặt hàng chính *",
      taxNumber: "Mã số thuế (chỉ nhập số) *",
      bankAccount: "Số tài khoản ngân hàng",
      province: "Tỉnh / thành",
      address: "Địa chỉ",
    },
    placeholders: {
      name: "vd: Công ty TNHH Gạch Sài Gòn",
      tradeName: "vd: Gạch Sài Gòn",
      products: "vd: Hạt điều W320, hồ tiêu đen",
      taxNumber: "vd: 0103884103",
      bankAccount: "vd: 0123456789",
      province: "vd: Hà Nội",
      address: "vd: 25/6 Ngõ 51 Ngoạ Long, Tây Tựu",
    },
    typeUnset: "Chưa khai",
    typeLockedHint: "Nếu sai hoặc chưa khai, liên hệ hỗ trợ để kiểm tra và cập nhật.",
    typeSelectPlaceholder: "Chọn loại hình doanh nghiệp",
  },
  contact: {
    title: "Người liên hệ",
    intro:
      "Người này sẽ được liên hệ để kiểm tra hồ sơ. Người mua chỉ nhận thông tin liên hệ sau khi được giới thiệu.",
    labels: {
      contactName: "Người liên hệ *",
      phone: "Điện thoại *",
      email: "Email đăng nhập",
    },
    placeholders: { contactName: "vd: Nguyễn Văn An", phone: "vd: 0987 654 321" },
    emailHint: "Bạn nhận kết quả duyệt và thông báo qua email này.",
  },
  documents: {
    title: "Giấy tờ doanh nghiệp",
    intro: [
      "Tải Giấy chứng nhận đăng ký kinh doanh đứng tên doanh nghiệp bạn đã khai ở bước 1.",
      "Chứng nhận chất lượng (HACCP, ISO, BRC, Halal) tải sau khi tài khoản được duyệt.",
    ],
    extraTitle: "Xác thực thêm (không bắt buộc)",
    extraIntro:
      "Chọn mục bạn muốn. Chúng tôi sẽ liên hệ để hẹn lịch. Mỗi mục chỉ hiện trên hồ sơ khi kiểm tra đạt.",
    factoryTitle: "Xác thực nhà máy",
    partnerTitle: "Xác thực nhà máy đối tác",
    factoryHint:
      "Vexim cùng bạn xem nhà máy qua cuộc gọi video. Bạn không cần tự chụp hay tải ảnh.",
    partnerHint: "Dành cho công ty thương mại. Bạn chuẩn bị hợp đồng với nhà máy đối tác. Cuộc gọi video diễn ra tại chính nhà máy đó.",
    exportTitle: "Xác thực lịch sử xuất khẩu",
    exportHint:
      "Bạn chuẩn bị chứng từ lô hàng đã xuất: tờ khai hải quan, vận đơn hoặc hóa đơn thương mại.",
  },
  publicPage: {
    title: "Thông tin hiển thị trên trang doanh nghiệp",
    intro: [
      "Hiển thị trên trang doanh nghiệp sau khi hồ sơ được duyệt.",
      "Cứ nhập bằng tiếng Việt, hệ thống sẽ dịch sang tiếng Anh cho người mua.",
    ],
    labels: {
      displayName: "Tên hiển thị trên trang",
      website: "Website",
      websitePlaceholder: "https://...",
      country: "Quốc gia",
      contactTitle: "Chức vụ người liên hệ",
      zalo: "Zalo",
      foundedYear: "Năm thành lập",
      employees: "Số nhân viên",
      annualOutput: "Doanh thu hàng năm",
      annualOutputPlaceholder: "VD: 10-50 triệu USD",
      moq: "MOQ",
      leadTime: "Lead time (ngày)",
      markets: "Thị trường đã phục vụ",
      exportMarkets: "Thị trường xuất khẩu",
      exportMarketsPlaceholder: "Ngăn cách bằng dấu phẩy, VD: Mỹ, Đức, Nhật Bản",
      ports: "Cảng xuất",
      portsPlaceholder: "Ngăn cách bằng dấu phẩy, VD: Cát Lái, Hải Phòng",
      incoterms: "Incoterms",
      incotermsPlaceholder: "Ngăn cách bằng dấu phẩy, VD: FOB, CIF",
      paymentTerms: "Điều khoản thanh toán",
    },
    introLabel: "Giới thiệu",
    introPlaceholder: "Mô tả về điểm khác biệt của công ty hay sản phẩm của bạn.",
    privateLabel: "Nhận làm nhãn riêng / OEM",
  },
  commitments: {
    title: "Xác nhận trước khi gửi hồ sơ",
    termsBefore: "Tôi đồng ý với",
    termsLink: "Điều khoản sử dụng",
    termsAfter:
      "và cho phép dùng thông tin, tài liệu đã gửi để kiểm tra nội bộ. Tài khoản mở sau khi hồ sơ được chấp thuận.",
    accuracyBefore: "Tôi chịu trách nhiệm về tính trung thực của thông tin đã cung cấp.",
    accuracyAfter:
      "Thông tin gồm tên sản phẩm, giá và thời gian giao hàng; tôi cam kết thực hiện đúng.",
  },
  categories: {
    title: "Danh mục kinh doanh",
    intro: [
      "Chọn tối đa 5 danh mục đang mở.",
      "Sản phẩm thuộc các danh mục đã chọn và cần được duyệt trước khi hiển thị cho người mua.",
    ],
    none: "Chưa có danh mục đang mở. Điền ô Bổ sung ngành hàng rồi gửi hồ sơ duyệt.",
  },
  picker: {
    aria: "Chọn danh mục đang mở",
    atLimit: "Đã chọn đủ 5 danh mục",
    choose: "Chọn danh mục…",
    allChosen: "Đã chọn hết danh mục đang mở",
    remove: "Bỏ {slug}",
    counter: "Đã chọn {count}/5.",
    hint: "Chọn danh mục để thêm, bấm × để bỏ.",
    note: "Sản phẩm cần thuộc danh mục đã chọn.",
    otherLabel: "Bổ sung ngành hàng",
    otherPlaceholder: "Ví dụ: dừa, tre",
    otherHint: "Nếu chưa có danh mục phù hợp, ghi tối đa 2 ngành, cách nhau bằng dấu phẩy.",
    otherPromise: "Bạn nhận phản hồi qua email trong 3 ngày làm việc. Hồ sơ vẫn được duyệt; sản phẩm chỉ đăng khi ngành đã mở.",
    requestsTitle: "Ngành hàng đã đề nghị bổ sung",
    requestStatus: { pending: "Đang xem xét", opened: "Đã mở", rejected: "Chưa mở" },
    requestNote: "Lý do: {note}",
    requestOpenedIn: "Mở thành danh mục: {category}",
  },
  form: {
    header: "Hoàn thành hồ sơ doanh nghiệp",
    stepOf: "Bước {step}/3",
    stepOfTitle: "Bước {step}/3 · {title}",
    progressAria: "Bước {step} trên 3",
    back: "Quay lại",
    next: "Tiếp tục",
    submitting: "Đang gửi duyệt...",
    submit: "Gửi duyệt",
    errors: {
      requiredInStep: "Còn trường bắt buộc chưa điền hoặc chưa đúng định dạng ở bước này. Vui lòng kiểm tra lại.",
      noCategory: "Chọn ít nhất một danh mục kinh doanh, hoặc ghi ngành bạn bán ở ô phía trên.",
      noCategorySubmit: "Chọn ít nhất một danh mục kinh doanh, hoặc ghi ngành bạn bán trước khi gửi hồ sơ.",
      noCoreDoc: "Bạn chưa tải Giấy chứng nhận đăng ký kinh doanh. Tải giấy để tiếp tục.",
      consent: "Vui lòng tích ô đồng ý với Điều khoản sử dụng trước khi gửi hồ sơ.",
      accuracy:
        "Vui lòng tích ô chịu trách nhiệm về tính trung thực của tên, giá sản phẩm và thời gian giao hàng.",
      requiredInStepShort: "Còn trường bắt buộc chưa điền hoặc chưa đúng định dạng. Vui lòng kiểm tra lại bước này.",
      generic: "Không kết nối được máy chủ. Vui lòng thử lại.",
    },
    noNotification: "Email thông báo nội bộ có thể chưa gửi; hồ sơ vẫn nằm trong hàng chờ duyệt.",
  },
  aside: {
    aria: "Hướng dẫn hoàn thành hồ sơ",
    progressTitle: "Tiến trình hồ sơ",
    done: "Đã xong",
    current: "Đang điền",
    todo: "Chưa tới",
    clickDone: "Bấm vào bước đã xong để sửa lại.",
    prepareTitle: "Cần chuẩn bị gì",
    prepare: [
      "Mã số thuế của doanh nghiệp.",
      "Ảnh hoặc PDF Giấy chứng nhận đăng ký kinh doanh.",
      "Số điện thoại và Zalo của người liên hệ.",
      "Tên ngành hàng bạn muốn bán.",
    ],
    prepareHint: "Giấy tờ cần đứng tên doanh nghiệp đã khai.",
    afterTitle: "Sau khi hồ sơ được duyệt",
    afterHint: "Xác thực nhà máy được xét riêng. Giấy tờ không hiển thị công khai.",
    timingTitle: "Thời gian duyệt và hỗ trợ",
    timing: "Hồ sơ được duyệt trong 1 ngày làm việc.",
    timingEmail: "Kết quả duyệt gửi về email đăng nhập.",
    hotline: "Hotline:",
    email: "Email:",
  },
};

export const onboardingMessages = { en, vi } as const;
