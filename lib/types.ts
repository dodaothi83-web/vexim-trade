import type { CertificateScheme } from "./certificate-scheme";

export type Priority = "low" | "normal" | "high";

export type SupplierRole = "manufacturer" | "trader" | "agent" | "exporter";
export type SupplierType = "manufacturer" | "trading" | "cooperative";
/**
 * Trạng thái hồ sơ nhà cung cấp theo luồng GĐ1:
 *   draft            – sale vừa tạo / seller tự đăng ký, chưa nộp đủ
 *   submitted        – đã nộp đủ hồ sơ, chờ bộ phận kiểm tra
 *   in_verification  – bộ phận kiểm tra đang xem
 *   published        – đã xác thực, hiện trang công khai
 *   suspended        – tạm ngừng công khai
 *   archived         – đã xoá khỏi danh sách hoạt động
 *
 * new / verifying / verified / paused giữ lại để tương thích với dữ liệu cũ;
 * code mới vui lòng dùng các trạng thái mới.
 */
export type SupplierStatus =
  | "new"
  | "verifying"
  | "verified"
  | "paused"
  | "draft"
  | "submitted"
  | "in_verification"
  | "published"
  | "suspended"
  | "archived";

/** Chuỗi dịch JSON theo mã ngôn ngữ: {"en": "...", "ja": "..."}. MVP chỉ có en. */
export type I18nString = Record<string, string>;
/** Danh sách ngắn theo ngôn ngữ, ví dụ tên thị trường xuất khẩu: { en: ["United States", "Japan"] } */
export type I18nList = Record<string, string[]>;

/** Bản dịch phái sinh của các trường hồ sơ chưa có cột i18n riêng. */
export type SupplierProfileEnglishFields = {
  /** English rendering for buyers; the registered supplier.name remains unchanged. */
  legal_name?: string;
  province?: string;
  address?: string;
  products?: string;
  markets?: string;
  capacity_per_month?: string;
  annual_output?: string;
  payment_terms?: string;
  ports?: string[];
  incoterms?: string[];
};

export interface Supplier {
  /** Nhân viên phụ trách (app_users.id). Vai trò kinh doanh chỉ thấy và thao tác NCC của mình. NULL = chưa giao. */
  owner_user_id?: string | null;
  owner_assigned_at?: string | null;
  /** Gói nhà cung cấp (basic | premium | pro). Thiếu cột (chưa chạy migration) là basic. */
  plan?: "basic" | "premium" | "pro" | null;
  /** Ngày hết hạn gói trả phí; hết hạn thì tính là basic. */
  plan_expires_at?: string | null;
  plan_updated_at?: string | null;
  plan_updated_by?: string | null;
  /** Khối nội dung hình ảnh (Premium/Pro), xem lib/supplier-showcase.ts. */
  showcase_blocks?: { id: string; image_path: string; title: string; body: string }[] | null;
  /** Khối nội dung A+ doanh nghiệp (lib/products/aplus.ts), gói có trang cao cấp. */
  company_aplus?: unknown;
  /** Giao diện Premium/Pro (mẫu, tông màu, câu giới thiệu, số liệu), xem lib/storefront-theme.ts. */
  storefront_theme?: Record<string, unknown> | null;
  id: string;
  /** Tên pháp nhân */
  name: string;
  /** Tên thương mại (nếu khác pháp nhân) */
  trade_name: string | null;
  /** Tên hiển thị công khai (nếu null thì fallback trade_name → name) */
  display_name?: string | null;
  /** URL slug trên trang công khai */
  slug?: string | null;
  contact_name: string | null;
  /** Chức vụ người liên hệ */
  contact_title: string | null;
  email: string | null;
  phone: string | null;
  zalo: string | null;
  website: string | null;
  country: string | null;
  address: string | null;
  province: string | null;
  /**
   * Vai trò cũ (manufacturer/trader/agent/exporter) — giữ lại để code cũ không vỡ
   * khi di chuyển; code mới đọc `supplier_type`.
   */
  role: SupplierRole;
  /** Loại hình theo đặc tả mới: nhà máy / thương mại / HTX */
  supplier_type?: SupplierType | null;
  /** Thị trường đang phục vụ hoặc muốn bán */
  markets: string | null;
  /** Tóm tắt ngành hàng chính – hồ sơ chi tiết nằm ở từng sản phẩm */
  products: string | null;
  /** Danh mục NCC tự đề xuất lúc đăng ký, KHÔNG phải liên kết/ngành đã được Vexim xác nhận. */
  requested_category_slugs?: string[];
  /** Nhà cung cấp tự tắt email RFQ chung ngay (bản tổng hợp không đổi). */
  rfq_instant_alerts_off?: boolean;
  requested_category_other?: string | null;
  /** Đánh dấu lần staff chủ động chốt danh mục NCC; không đồng nghĩa công khai NCC. */
  categories_reviewed_at?: string | null;
  tax_id: string | null;
  payment_terms: string | null;
  lead_time_days: number | null;
  rating: number | null;
  notes: string | null;
  status: SupplierStatus;
  /** Quyền dùng cổng NCC; độc lập với status công khai và các kết quả xác minh. */
  onboarding_status?: "not_started" | "pending" | "approved" | "changes_requested";
  onboarding_note?: string | null;
  /** Only a newly self-registered, never-public profile may auto-publish after L1. */
  auto_publish_after_l1?: boolean;
  /** Năm thành lập */
  founded_year?: number | null;
  /** Số nhân sự */
  employees?: number | null;
  /** Tóm tắt giới thiệu công khai theo ngôn ngữ */
  summary_i18n?: I18nString;
  /** Câu chuyện, điểm khác biệt do nhà cung cấp tự viết bằng ngôn ngữ gốc; là nguồn để AI dịch thành summary_i18n.en cho trang buyer. */
  intro_source?: string | null;
  /** MOQ mô tả dạng text (vd "1 MT for W320") */
  moq_text?: string | null;
  /** Bản tiếng Anh của MOQ dạng text, hiển thị trên trang buyer thay cho nội dung gốc */
  moq_text_i18n?: I18nString;
  /** Thị trường xuất khẩu theo ngôn ngữ, hiển thị trên trang buyer */
  export_markets_i18n?: I18nList;
  /** Dấu vết dịch tự động hồ sơ: hash toàn bộ nội dung gốc cần dịch tại thời điểm dịch để phát hiện bản dịch đã cũ. */
  profile_translation_meta?: {
    /** Lần gần nhất hệ thống tự dịch lại, để hồ sơ lỗi không bị gọi AI liên tục. */
    refresh_attempted_at?: string;
    /** Phiên bản parser dịch; cache thiếu phiên bản được xem là cần kiểm tra lại. */
    version?: number;
    source_hash: string;
    /** Source snapshot for annual-output cache freshness during asynchronous translation. */
    annual_output_source?: string;
    translated_at: string;
    origin: "ai" | "staff";
    model?: string | null;
    /** True khi phần giới thiệu tiếng Anh do AI soạn từ dữ kiện hồ sơ vì NCC không viết phần giới thiệu. */
    summary_generated?: boolean;
    /** Hash phần giới thiệu gốc tại thời điểm dịch, để dịch lại khi NCC sửa câu chuyện của họ. */
    summary_source_hash?: string;
    /** Cache bản tiếng Anh của các trường hồ sơ khác, nằm trong JSONB hiện có để không cần thêm cột. */
    fields?: SupplierProfileEnglishFields;
  } | null;
  /** Supplier-declared annual output, with its stated unit. Never inferred from monthly capacity. */
  annual_output?: string | null;
  /** Legacy monthly capacity, retained without annual conversion. */
  capacity_per_month?: string | null;
  /** Cảng xuất (mảng) */
  ports?: string[];
  /** Điều kiện Incoterm hỗ trợ */
  incoterms?: string[];
  /** Thị trường xuất khẩu */
  export_markets?: string[];
  /** Nhận làm nhãn riêng / OEM */
  private_label?: boolean;
  /** Ảnh đại diện công khai (logo hoặc ảnh nhà máy), storage_path trong media hoặc URL công khai */
  profile_image?: string | null;
  /** Ảnh bìa trang chi tiết NCC */
  cover_image?: string | null;
  /** Gốc khoá bản chép CDN của ảnh đại diện cũ (`s/<id>/<32 hex>`), xem lib/media/public-image-path.ts. */
  profile_image_cdn_key?: string | null;
  /** Gốc khoá bản chép CDN của ảnh bìa cũ. */
  cover_image_cdn_key?: string | null;
  /** Cấp xác minh 0–3, 0 = chưa xác minh */
  verification_level?: number;
  verified_at?: string | null;
  next_reverify_at?: string | null;
  /** Điểm đánh giá trung bình (chỉ hiện khi có ≥ 3 đánh giá) */
  rating_avg?: number | null;
  rating_count?: number;
  /** Giá FOB chung cũ: chỉ lưu tương thích, không nhập/hiển thị công khai nữa. */
  fob_min?: number | null;
  fob_max?: number | null;
  fob_unit?: string | null;
  fob_currency?: string | null;
  /** Lần NCC xác nhận quyền chia sẻ giá từng sản phẩm, không phải ngày cập nhật giá. */
  fob_updated_at?: string | null;
  /** NCC đã chấp thuận bằng văn bản để công khai giá từng sản phẩm. */
  fob_publicly_visible?: boolean;
  /**
   * Hồ sơ demo dùng cho preview nội bộ / cho seller xem tại sự kiện.
   * Luôn được lọc khỏi public list trừ khi VEXIM_SHOW_DEMO=true hoặc staff đăng nhập.
   * Không dùng tên công ty thật, không xuất hiện trong sitemap/thống kê.
   */
  is_demo?: boolean;
  created_at: string;
  updated_at: string;
}

/** English renderings for product trade fields stored inside translation_meta. */
export type ProductEnglishFields = {
  moq?: string;
  monthly_capacity?: string;
  payment_terms?: string;
  incoterm_place?: string;
  export_port?: string;
  raw_material_region?: string;
  input_material_origin?: string;
};

/** Hồ sơ sản phẩm riêng của NCC – dùng để so khớp với nhu cầu mua của buyer */
export type SupplierProductReviewStatus = "draft" | "pending" | "approved" | "changes_requested" | "paused";

export interface SupplierProduct {
  id: string;
  supplier_id: string;
  name: string;
  /** URL slug */
  slug?: string | null;
  /** Tên theo ngôn ngữ */
  name_i18n?: I18nString;
  /**
   * Tên soạn sẵn cho buyer (mặt hàng, quy cách, tỉnh, tối đa hai chỉ tiêu phụ).
   * Tên gốc ở trường `name` vẫn là chứng từ của nhà cung cấp và không bị ghi đè.
   * Để trống thì trang buyer dùng tên gốc.
   */
  display_name?: string | null;
  /** Nhóm ngành: Nông sản, Thủy sản, Gỗ... — giữ text để tương thích code cũ, ưu tiên qua categories */
  category: string | null;
  description: string | null;
  /** Bản tiếng Anh của mô tả, do AI dịch tự động hoặc nhân viên Vexim chốt; trang buyer ưu tiên bản này. */
  description_i18n?: I18nString;
  /** Optional long-form buyer-facing product information (plain text, no HTML). */
  description_detail?: string | null;
  description_detail_i18n?: I18nString;
  /** Khối nội dung A+ (xem lib/products/aplus.ts); chỉ hiện khi gói có nội dung A+. */
  aplus_content?: unknown;
  /** Nội dung hiển thị: mô tả chữ ("basic", mặc định) hay nội dung A+ ("aplus", cần gói có A+). */
  content_mode?: "basic" | "aplus" | null;
  /** Video sản phẩm trong dãy ảnh (xem readGalleryVideo); chỉ hiện khi gói có quyền video. */
  gallery_video?: unknown;
  spec: string | null;
  spec_i18n?: I18nString;
  /** Dấu vết bản dịch tiếng Anh: hash nội dung gốc tại thời điểm dịch để phát hiện bản dịch đã cũ khi NCC sửa nội dung. */
  translation_meta?: {
    source_hash: string;
    translated_at: string;
    origin: "ai" | "staff";
    model?: string | null;
    /** English renderings for trade fields without separate i18n columns. */
    fields?: ProductEnglishFields;
    /**
     * Source text of each trade field at translation time. A field whose source is
     * unchanged keeps its translation even when another field (for example MOQ) changed.
     * Missing on translations saved before this was added.
     */
    field_sources?: ProductEnglishFields;
  } | null;
  /** Thông số theo ngành (JSON linh hoạt) */
  specs?: Record<string, unknown>;
  unit: string | null;
  moq: string | null;
  moq_qty?: number | null;
  moq_unit?: string | null;
  monthly_capacity: string | null;
  /** Vùng nguyên liệu của riêng sản phẩm; NCC tự khai, không phải kết quả xác minh. */
  raw_material_region?: string | null;
  /** Xuất xứ nguyên liệu đầu vào của riêng sản phẩm; có thể trong nước, nhập khẩu hoặc kết hợp. */
  input_material_origin?: string | null;
  lead_time_days: number | null;
  /** Bao bì / đóng gói */
  packaging: string | null;
  packaging_i18n?: I18nString;
  /** Phase 2: tối đa 3 từ khoá tiếng Anh để người mua tìm thấy sản phẩm. */
  keywords?: string[];
  /** Phase 2: giá một mẫu hàng tính bằng USD; null khi không bán mẫu. */
  sample_price_usd?: number | null;
  /** Phase 2: kiện đóng gói (bao, thùng, hộp…) và kích thước đo được. */
  package_type?: string | null;
  package_weight_kg?: number | null;
  package_size?: string | null;
  units_per_carton?: number | null;
  /** Nhận làm nhãn riêng */
  oem: boolean;
  /** Thiết kế và sản xuất theo yêu cầu; NCC tự khai, không phải xác minh. */
  odm?: boolean;
  certifications: string | null;
  certifications_i18n?: I18nString;
  export_port: string | null;
  /** Giá tham khảo từ (hoặc giá đơn nếu không có giá đến) – không phải báo giá RFQ. */
  ref_price: number | null;
  /** Giá tham khảo đến, tùy chọn; chỉ công khai cùng giá từ hợp lệ và consent. */
  ref_price_max?: number | null;
  /** Explicit per-product opt-in, separate from time-limited supplier consent. */
  price_publicly_visible?: boolean;
  currency: string | null;
  price_valid_until: string | null;
  incoterm: string | null;
  /** Địa điểm Incoterm, VD: Cát Lái */
  incoterm_place: string | null;
  payment_terms: string | null;
  /** Có thể gửi mẫu */
  samples: boolean;
  /**
   * Cờ kỹ thuật cho phép sản phẩm hiện với buyer; Vexim bật khi xác nhận đẩy sản phẩm lên sàn.
   * Luôn cần ít nhất một ảnh/catalogue buyer hợp lệ (xem lib/media/readiness.ts).
   */
  ready_for_buyer: boolean;
  /** `paused`: NCC tạm ẩn sản phẩm đã duyệt; muốn đăng lại phải gửi Vexim xét. */
  supplier_review_status?: SupplierProductReviewStatus;
  supplier_review_note?: string | null;
  /** Bản do NCC tạo: cần Vexim xác nhận lần đầu; sau đó NCC quản lý nội dung/ảnh. Legacy/staff cũ = false. */
  supplier_originated?: boolean;
  /** Danh mục NCC đề xuất, không được dùng trực tiếp để phân loại public. */
  supplier_category_proposal?: string | null;
  /** Danh mục staff chọn khi duyệt; ưu tiên hơn suy đoán tên khi xuất bản. */
  reviewed_category_slug?: string | null;
  /** Staff-selected buyer-shareable product image; null means first eligible image. */
  featured_media_id?: string | null;
  /** Mảng media_assets.id cho ảnh sản phẩm */
  images?: string[];
  created_at: string;
  updated_at: string;
}

export type SupplierProductInput = Omit<SupplierProduct, "id" | "created_at" | "updated_at">;

/* ----------------- RFQ FOUNDATION — CATEGORIES / SUPPLIER ----------------- */

/** Category-specific product fields configured by Vexim, separate from editorial reference tables. */
export interface ProductAttributeField {
  key: string;
  /** true = do nhà cung cấp tự thêm, chưa được Vexim nâng thành trường chính thức của danh mục. */
  supplier_added?: boolean;
  label: string;
  type: "select" | "text";
  options: string[];
  filterable?: boolean;
  showWhen?: { key: string; value: string };
}

export interface Category {
  id: string;
  slug: string;
  parent_id: string | null;
  name_i18n: I18nString;
  intro_i18n: I18nString;
  /** Hero H1 override — nếu để trống thì dùng "{Name} suppliers in Vietnam". */
  h1_i18n?: I18nString | null;
  /** Khối mô tả dài, đặt sau danh sách NCC (hoặc sau form lead khi chưa có NCC). */
  body_i18n?: I18nString | null;
  /** Các cột bảng thông số (xem CategoryColumn). Bảng hiển thị khi có ≥1 cột. */
  spec_columns?: CategoryColumn[];
  product_fields?: ProductAttributeField[];
  /**
   * Thông số do nhà cung cấp tự thêm cho nhóm hàng này (không phải cấu hình CMS).
   * Chỉ dùng để gợi ý/điền sẵn cho nhà cung cấp khác trong cùng nhóm hàng và để
   * Vexim xem khi duyệt; không tham gia bộ lọc buyer. Vexim có thể nâng một mục ở
   * đây thành `product_fields` chính thức khi muốn công bố cho buyer.
   */
  supplier_product_fields?: ProductAttributeField[];
  /**
   * Grade do nhà cung cấp tự thêm cho nhóm hàng này (không phải danh sách chuẩn của Vexim).
   * Lưu ở cấp danh mục để mọi sản phẩm cùng nhóm hàng dùng lại; Vexim thấy trong CRM
   * và có thể chuyển thành grade chuẩn khi muốn công bố rộng hơn.
   */
  supplier_grade_options?: string[];
  /** Các hàng trong bảng thông số. */
  spec_rows?: CategoryRow[];
  /** Các mục trong khối "thông tin mua hàng" (xem CategoryFact). */
  buying_facts?: CategoryFact[];
  /** FAQ — tự render thành accordion và tự sinh schema FAQPage JSON-LD. */
  faq_i18n: { q: string; a: string }[] | I18nString[] | unknown[];
  /** Mẫu thuộc tính lọc (verification, type, FOB, grade chips, certifications). */
  filters?: CategoryFilter[];
  /** Lịch mùa vụ hiển thị trên trang danh mục. Xem HarvestCalendar. */
  harvest?: HarvestCalendar | null;
  /**
   * Đơn vị hiển thị giá của danh mục: kg, lb hoặc mt (tấn), theo quy ước thị trường.
   * Để trống thì lấy quy ước mặc định của ngành trong MARKET_PRICE_UNITS.
   */
  price_unit?: string | null;
  /**
   * Danh sách đơn vị MOQ cho phép NCC chọn trong danh mục (kg, mt, bag, carton, cont_20ft, cont_40ft).
   * Để trống/null thì bật đầy đủ 6 đơn vị chuẩn.
   */
  moq_units?: string[] | null;
  seo_title_i18n: I18nString;
  seo_desc_i18n: I18nString;
  /** Ảnh hero cho trang public + thẻ trang chủ. Đường dẫn trong kho public media (/public-media/categories/xxx.jpg). */
  hero_image?: string | null;
  /** Alt text cho ảnh hero (cho SEO + screen readers). */
  hero_alt_i18n?: I18nString | null;
  /** Kicker/hàng phụ hiển thị dưới ảnh trên thẻ trang chủ. */
  homepage_kicker_i18n?: I18nString | null;
  /** Hiện thẻ category này ở khối "What we source" trang chủ. */
  active_on_homepage?: boolean;
  /**
   * Cờ "đã có hồ sơ NCC công khai" — được tính khi load DB (từ suppliers[]).
   * Giữ lại để các thành phần cũ (thẻ trang chủ) không phải query riêng.
   */
  public_page_ready?: boolean;
  /**
   * Trạng thái biên tập: draft | published | archived (cột categories.status, không có CHECK ở DB).
   * Chỉ published + is_published mới hiện cho buyer. archived: đã lưu trữ (chưa có thao tác trong UI).
   */
  status?: "draft" | "published" | "archived";
  /** Cho Google index trang này. Mặc định false trong giai đoạn đầu. */
  seo_indexable?: boolean;
  /** Slug cũ dùng để tự 301 redirect (khi đổi slug). */
  previous_slugs?: string[];
  /** ID người tạo / cập nhật cuối (cho audit). */
  created_by?: string | null;
  updated_by?: string | null;
  is_published: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

/** Một cột trong bảng thông số (grade reference). */
export interface CategoryColumn {
  key: string;          // khóa duy nhất không đổi
  label: string;        // tiêu đề cột
  width?: string;       // class Tailwind (vd: "w-20")
  emphasis?: boolean;   // in đậm (dùng cho mã grade như W240)
}

/** Một hàng trong bảng thông số. values map theo column.key; supports [placeholders]. */
/**
 * Một cửa sổ mùa vụ của danh mục.
 *
 * Tháng tính từ 1 đến 12. Nếu end_month nhỏ hơn start_month thì cửa sổ vắt qua
 * năm mới, ví dụ cà phê robusta từ tháng 11 đến tháng 1.
 */
export interface HarvestWindow {
  /** Khóa ổn định cho React, sinh ở trình sửa; không cần duy nhất toàn hệ thống. */
  id?: string;
  /** Tên vụ, ví dụ "Main crop" hay "Second crop". */
  label: string;
  start_month: number;
  end_month: number;
  /** Vùng trồng, hiển thị dạng chú thích dưới biểu đồ. */
  regions?: string[];
  /** Vụ chính: biểu đồ tô đậm hơn. */
  peak?: boolean;
  note?: string;
}

/**
 * Lịch mùa vụ của một danh mục.
 *
 * Lưu dạng danh sách cửa sổ chứ không phải mảng 12 tháng, vì gạo có ba vụ rời
 * nhau và thủy sản cao điểm theo loài. Thanh 12 tháng chỉ là cách vẽ ra từ đây.
 */
export interface HarvestCalendar {
  windows: HarvestWindow[];
  /** Câu giải thích chung dưới biểu đồ. */
  note_i18n?: I18nString;
  /** Ngày rà soát gần nhất (YYYY-MM-DD). Để trống thì giao diện nói rõ là chưa rà soát. */
  reviewed_on?: string | null;
  /** Nguồn đã được hệ thống đọc và dùng cho lần cập nhật này. */
  sources?: HarvestSource[];
  /** Phân biệt lần rà soát tự động với nội dung nhân sự nhập tay. */
  review_origin?: "ai" | "staff";
}

export interface HarvestSource {
  title: string;
  url: string;
}

export interface CategoryRow {
  key: string;
  values: Record<string, string>;
}

/** Một mục trong khối "Buying from X" (icon + label + paragraph). */
export interface CategoryFact {
  key: string;
  icon: "scale" | "package" | "ship" | "anchor" | "calendar" | "users" | "shield" | "tag" | "factory" | "check";
  label: string;
  value: string;
}

/** Một chip/bộ lọc trên đầu trang (hiện tại chips grade cho cashew). */
export interface CategoryFilter {
  key: string;           // vd: "grade"
  label: string;         // "Grades"
  options: { value: string; label: string }[];
}


export interface SupplierCategory {
  supplier_id: string;
  category_id: string;
  is_primary: boolean;
  created_at: string;
}

export type CertificateCheckStatus = "on_file" | "original_seen" | "checked_with_issuer";
export type CertificateHolderMatch = "owner" | "partner" | "unclear";
export type CertificateAiConfidence = "low" | "medium" | "high";
export type CertificateSource = "manual" | "l1-supplier" | "l1-staff";

/** AI proposal only; never an applied certificate scope until a staff member confirms it. */
export interface CertificateCategorySuggestion {
  category_id: string;
  confidence: CertificateAiConfidence;
  reason: string;
}

export interface Certificate {
  /** Dedicated review/publication flow + L1 AI-scanned certificate columns. */
  holder_name?: string | null;
  holder_match?: CertificateHolderMatch | null;
  ai_scanned_at?: string | null;
  ai_summary?: string | null;
  ai_confidence?: CertificateAiConfidence | null;
  /** Suggestions from the certificate scan; staff must explicitly apply any scope. */
  ai_category_suggestions?: CertificateCategorySuggestion[];
  source?: CertificateSource;
  checklist_key?: string | null;
  verification_id?: string | null;
  staff_hidden?: boolean;
  expiry_notified?: Record<string, string>;
  scope_text?: string | null;
  requested_product_ids?: string[];
  approved_product_ids?: string[];
  /**
   * Loại chứng nhận thật (HACCP, Halal, ISO 22000…) đọc từ tên/tổ chức cấp trên giấy,
   * nhân viên sửa lại được. NULL = chưa phân loại; khác hẳn ô checklist L1 vốn gộp
   * nhiều chuẩn vào một mục.
   */
  certificate_scheme?: CertificateScheme | null;
  /** Bản gia hạn: giấy này thay cho giấy nào, và bị giấy nào thay thế. */
  supersedes_certificate_id?: string | null;
  superseded_by_certificate_id?: string | null;
  review_status?: "unreviewed" | "pending" | "changes_requested" | "approved" | "rejected";
  review_note?: string | null;
  /** Lý do từ chối gửi nhà cung cấp (lib/certificate-rejection.ts); khác review_note nội bộ. */
  rejection_reason?: string | null;
  publicly_visible?: boolean;
  id: string;
  supplier_id: string;
  name: string;
  issuer: string | null;
  number: string | null;
  valid_until: string | null;
  file_media_id: string | null;
  check_status: CertificateCheckStatus;
  checked_at: string | null;
  checked_by: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Phạm vi một chứng nhận: hoặc một danh mục, hoặc một sản phẩm (không bao giờ cả hai).
 * Chỉ dòng đã có `verified_at` mới có hiệu lực với người mua.
 */
export interface CertificateScope {
  id: string;
  certificate_id: string;
  category_id: string | null;
  product_id: string | null;
  verified_by: string | null;
  verified_at: string | null;
  created_at: string;
}

/** Nhà cung cấp bỏ tick một chứng nhận thừa hưởng từ danh mục cho một sản phẩm. */
export interface ProductCertificateOptout {
  id: string;
  supplier_id: string;
  product_id: string;
  certificate_id: string;
  created_at: string;
}

export type VerificationStatus = "scheduled" | "in_progress" | "submitted" | "approved" | "returned";

export type VerificationLevel = 1 | 2 | 3;

/**
 * Số cấp HIỂN THỊ cho người dùng (chủ dự án quyết định 11/2026): lịch sử xuất khẩu là cấp 2,
 * xác minh nhà máy là cấp 3. Mã lưu trữ `target_level` KHÔNG đổi (1 giấy tờ, 2 nhà máy, 3 xuất khẩu);
 * chỉ dùng hai hằng dưới đây khi in số cấp hoặc xếp thứ tự trên giao diện.
 */
export const VERIFICATION_DISPLAY_LEVEL: Record<VerificationLevel, 1 | 2 | 3> = { 1: 1, 2: 3, 3: 2 };
/** Thứ tự hiển thị theo số cấp mới: giấy tờ, xuất khẩu, nhà máy. */
export const VERIFICATION_DISPLAY_ORDER = [1, 3, 2] as const satisfies readonly VerificationLevel[];
export function displayLevel(level: number): number {
  return level === 2 ? 3 : level === 3 ? 2 : level;
}

/** L2 scope is recorded per submission and review; null is the legacy factory flow. */
export type L2VerificationScope = "factory" | "partner_contract";

/**
 * Từ điển giấy tờ và chứng nhận L1, giữ key cũ để đọc dữ liệu lịch sử.
 * Checklist xác thực doanh nghiệp hiện chỉ dùng ĐKKD và hai trường số; chứng nhận
 * chất lượng được xử lý riêng trong kho certificates, không thay thế giấy ĐKKD.
 */
export const L1_DOC_ITEMS = [
  { key: "business_license", label: "Giấy chứng nhận đăng ký kinh doanh", required: false, core: true },
  { key: "tax_certificate", label: "Mã số thuế", required: true, core: false },
  { key: "bank_letter", label: "Số tài khoản ngân hàng", required: false, core: false },
  { key: "food_safety", label: "Giấy chứng nhận an toàn thực phẩm", required: false, core: false },
  { key: "haccp_or_brc", label: "HACCP / ISO 22000 / FSSC / BRC / Halal", required: false, core: false },
  { key: "product_certs", label: "Chứng chỉ sản phẩm đã công bố", required: false, core: false },
  { key: "export_license", label: "Giấy phép xuất khẩu (nếu áp dụng)", required: false, core: false }
] as const;

/**
 * Danh mục L2 CŨ (trước 20/10/2026) — CHỈ dùng để hiển thị dữ liệu lịch sử của các
 * đợt kiểm cũ (kết quả checklist + tệp đã gắn theo key cũ). Đợt kiểm mới dùng chung
 * chuẩn 9 ảnh nhà máy với cổng NCC tự gửi — xem L2_VISIT_ITEMS bên dưới.
 */
export const LEGACY_L2_VISIT_ITEMS = [
  { key: "factory_address_confirmed", label: "Đối chiếu địa chỉ và GPS tại cơ sở" },
  { key: "production_line_seen", label: "Quan sát dây chuyền sản xuất" },
  { key: "warehouse_seen", label: "Kiểm tra kho thành phẩm" },
  { key: "qc_lab_seen", label: "Kiểm tra thiết bị kiểm soát chất lượng" },
  { key: "documents_original", label: "Đối chiếu chứng chỉ gốc với bản tải lên" },
  { key: "capacity_verified", label: "Đối chiếu công suất với máy móc và nhân sự" },
  { key: "worker_interview", label: "Trao đổi với công nhân / nhân viên QC" },
  { key: "management_interview", label: "Trao đổi với quản lý về tiến độ và MOQ" },
  { key: "photos_taken", label: "Ảnh hiện trường: cổng, dây chuyền, kho" }
] as const;

export const LEGACY_L2_VISIT_KEYS: readonly string[] = LEGACY_L2_VISIT_ITEMS.map((item) => item.key);

export const DELIVERY_ITEMS = [
  { key: "order_matched", label: "Đối chiếu mã đơn hàng thực tế của Vexim" },
  { key: "shipping_proof", label: "Đối chiếu vận đơn / chứng từ xuất hàng" },
  { key: "delivery_proof", label: "Đối chiếu xác nhận giao nhận hoàn tất" },
] as const;

export type L1DocKey = typeof L1_DOC_ITEMS[number]["key"];
export type L2VisitKey = typeof L2_VISIT_ITEMS[number]["key"];
export type DeliveryKey = typeof DELIVERY_ITEMS[number]["key"];

/* --------- CỔNG TỰ XÁC THỰC CỦA NHÀ CUNG CẤP (L2 nhà máy / L3 xuất khẩu) --------- */

/**
 * 9 ảnh bắt buộc của L2 — áp dụng cho MỌI ngành hàng. Danh mục này là chuẩn DUY NHẤT:
 * cổng NCC tự gửi dùng để nộp ảnh, người kiểm Vexim dùng làm checklist đối chiếu (L2_VISIT_ITEMS).
 * `requires_code`: ảnh phải có tờ mã xác minh Vexim phát hành (🔖). NCC tải/in tờ mã rồi
 * chụp cùng cảnh. Đây là điều kiện bắt buộc duy nhất của ảnh — EXIF, GPS, giờ chụp chỉ là ghi chú.
 */
export const L2_FACTORY_PHOTO_ITEMS = [
  { key: "factory_gate", label: "Cổng nhà máy", labelEn: "Factory gate", requirement: "Thấy rõ biển tên công ty", requirementEn: "Company sign clearly visible", requires_code: true, order: 1 },
  { key: "raw_material_warehouse", label: "Kho nguyên liệu", labelEn: "Raw material warehouse", requirement: "Chụp rộng, thấy quy mô kho", requirementEn: "Wide shot showing the size of the warehouse", requires_code: false, order: 2 },
  { key: "production_line_running", label: "Dây chuyền chính đang chạy", labelEn: "Main production line running", requirement: "Có công nhân đang làm việc", requirementEn: "Workers at work", requires_code: true, order: 3 },
  { key: "packing_area", label: "Khu đóng gói", labelEn: "Packing area", requirement: "Thấy khu vực đóng gói đang hoạt động", requirementEn: "Packing area in operation", requires_code: false, order: 4 },
  { key: "finished_goods_warehouse", label: "Kho thành phẩm", labelEn: "Finished goods warehouse", requirement: "Hàng đã đóng thùng", requirementEn: "Goods packed in cartons", requires_code: true, order: 5 },
  { key: "open_carton_lot_label", label: "Một thùng hàng mở ra", labelEn: "One carton opened", requirement: "Thấy sản phẩm và nhãn có mã lô", requirementEn: "Product and lot label visible", requires_code: false, order: 6 },
  { key: "hygiene_station", label: "Khu rửa tay, thay đồ bảo hộ", labelEn: "Handwashing and PPE station", requirement: "Trước khi vào xưởng", requirementEn: "At the entrance to the plant", requires_code: false, order: 7 },
  { key: "worker_ppe", label: "Công nhân mặc bảo hộ", labelEn: "Workers in protective gear", requirement: "Mũ, khẩu trang, găng tay, áo bảo hộ", requirementEn: "Hairnet, mask, gloves, protective clothing", requires_code: false, order: 8 },
  { key: "pest_control", label: "Bẫy / trạm kiểm soát côn trùng, chuột", labelEn: "Pest control traps and stations", requirement: "Thấy bẫy hoặc trạm đang đặt tại xưởng", requirementEn: "Trap or station installed in the plant", requires_code: false, order: 9 },
] as const;

export type FactoryPhotoKey = typeof L2_FACTORY_PHOTO_ITEMS[number]["key"];

/** Commercial suppliers: contract with a partner factory is required; photos are optional. */
export const L2_PARTNER_ITEMS = [
  { key: "partner_factory_contract", label: "Hợp đồng với nhà máy đối tác", labelEn: "Contract with the partner factory", requirement: "Thể hiện doanh nghiệp của bạn và nhà máy đối tác", requirementEn: "Names your company and the partner factory", required: true, order: 1 },
  { key: "partner_factory_photos", label: "Ảnh nhà máy đối tác (nếu có)", labelEn: "Partner factory photos (if any)", requirement: "Ảnh bổ sung, không bắt buộc", requirementEn: "Extra photos, optional", required: false, order: 2 },
] as const;
export type PartnerEvidenceKey = typeof L2_PARTNER_ITEMS[number]["key"];

/** Staff record these after inspecting the contract; they are not supplier claims. */
export const L2_PARTNER_REVIEW_ITEMS = [
  ...L2_PARTNER_ITEMS,
  { key: "partner_identity_confirmed", label: "Đối chiếu đúng doanh nghiệp và nhà máy đối tác" },
  { key: "partner_scope_confirmed", label: "Xác nhận phạm vi hợp đồng, không suy ra sở hữu hoặc kiểm thực địa" },
] as const;


/**
 * Danh mục L2 của người kiểm và cổng NCC có cùng 9 dòng ảnh.
 * Điều kiện nộp/duyệt hai luồng khác nhau; ảnh NCC được sao vào đúng dòng cùng key.
 */
export const L2_VISIT_ITEMS = L2_FACTORY_PHOTO_ITEMS;

/* ------------- L2 XÁC MINH QUA CUỘC GỌI VIDEO / THỰC ĐỊA (từ 11/2026) ------------- */

export type L2ReviewMethod = "video_call" | "on_site";

export const L2_REVIEW_METHOD_LABELS: Record<L2ReviewMethod, { vi: string; en: string }> = {
  video_call: { vi: "Gọi video trực tiếp", en: "Live video call" },
  on_site: { vi: "Đến thực địa", en: "On-site visit" },
};

/**
 * Checklist trưởng kiểm duyệt ghi trong cuộc gọi. Dùng lại key ảnh cũ ở các mục cùng
 * nghĩa để không phải đổi ràng buộc dữ liệu; chỉ ba mục mới có key riêng.
 *  - `required`: phải là "Đã thấy" mới duyệt được.
 *  - `photo`: mục bắt buộc phải có ít nhất một ảnh chụp màn hình/ảnh thực địa.
 *  - `foodOnly`: được chọn "Không áp dụng" (kèm lý do) khi không phải ngành thực phẩm.
 */
export const L2_CALL_ITEMS = [
  { key: "participant_identity", group: "A", label: "Người tham gia cuộc gọi", labelEn: "Call participant identity", hint: "Họ tên, chức vụ; khớp với người đại diện hoặc người liên hệ đã đăng ký", hintEn: "Name and role match the registered representative or contact", required: true, photo: false },
  { key: "factory_gate", group: "A", label: "Cổng / biển tên nhà máy", labelEn: "Factory gate and sign", hint: "Tên trên biển khớp tên pháp nhân hoặc tên thương mại", hintEn: "Sign matches the legal or trading name", required: true, photo: true },
  { key: "location_match", group: "A", label: "Vị trí nhà máy", labelEn: "Factory location", hint: "Quay cảnh đường xung quanh hoặc chia sẻ vị trí trực tiếp; khớp địa chỉ đã khai", hintEn: "Surroundings or live location match the declared address", required: true, photo: true },
  { key: "raw_material_warehouse", group: "B", label: "Kho nguyên liệu", labelEn: "Raw material storage", hint: "Thấy quy mô kho", hintEn: "Storage size visible", required: false, photo: false },
  { key: "production_line_running", group: "B", label: "Dây chuyền chính đang chạy", labelEn: "Main production line running", hint: "Có công nhân đang làm việc", hintEn: "Workers at work", required: true, photo: true },
  { key: "packing_area", group: "B", label: "Khu đóng gói", labelEn: "Packing area", hint: "Khu đóng gói đang hoạt động", hintEn: "Packing area in operation", required: false, photo: false },
  { key: "finished_goods_warehouse", group: "B", label: "Kho thành phẩm", labelEn: "Finished goods storage", hint: "Hàng đã đóng thùng", hintEn: "Packed goods visible", required: true, photo: true },
  { key: "open_carton_lot_label", group: "B", label: "Mở một thùng hàng", labelEn: "One carton opened", hint: "Thấy sản phẩm và nhãn hoặc mã lô", hintEn: "Product and label or lot code visible", required: false, photo: false },
  { key: "hygiene_station", group: "C", label: "Khu rửa tay / thay đồ bảo hộ", labelEn: "Handwashing and changing station", hint: "Trước khi vào xưởng", hintEn: "At the entrance to production", required: false, photo: false, foodOnly: true },
  { key: "worker_ppe", group: "C", label: "Công nhân mặc đồ bảo hộ", labelEn: "Workers in protective gear", hint: "Mũ, khẩu trang, găng tay, áo bảo hộ", hintEn: "Hairnet, mask, gloves, protective clothing", required: false, photo: false, foodOnly: true },
  { key: "pest_control", group: "C", label: "Kiểm soát dịch hại", labelEn: "Pest control", hint: "Bẫy hoặc trạm kiểm soát côn trùng, chuột", hintEn: "Traps or stations in place", required: false, photo: false, foodOnly: true },
  { key: "live_random_request", group: "D", label: "Yêu cầu ngẫu nhiên tại chỗ", labelEn: "Live random request", hint: "Ghi lại đã yêu cầu quay gì và kết quả, để chắc chắn không phải video quay sẵn", hintEn: "A spontaneous request made during the call and its outcome", required: true, photo: true },
] as const;

/** Mục thêm cho nhà máy đối tác: đối chiếu hợp đồng ngay trong cuộc gọi. Hai key đầu giữ nguyên để ràng buộc duyệt cũ vẫn áp dụng. */
export const L2_CALL_PARTNER_ITEMS = [
  { key: "partner_identity_confirmed", group: "E", label: "Hai bên ký hợp đồng", labelEn: "Contract parties", hint: "Đúng doanh nghiệp đăng ký và đúng nhà máy đối tác", hintEn: "The registered company and the partner factory", required: true, photo: false },
  { key: "partner_scope_confirmed", group: "E", label: "Phạm vi sản phẩm trong hợp đồng", labelEn: "Products covered by the contract", hint: "Không suy ra sở hữu nhà máy", hintEn: "Does not imply ownership of the factory", required: true, photo: false },
  { key: "partner_contract_validity", group: "E", label: "Thời hạn hợp đồng", labelEn: "Contract validity", hint: "Hợp đồng còn hiệu lực tại ngày gọi", hintEn: "Contract in force on the call date", required: true, photo: false },
  { key: "partner_factory_match", group: "E", label: "Tên nhà máy khớp biển tên", labelEn: "Factory name matches the sign", hint: "Tên nhà máy trên hợp đồng khớp biển tên thấy trong cuộc gọi", hintEn: "Factory named in the contract matches the sign seen on the call", required: true, photo: false },
] as const;

export const L2_CALL_GROUPS: Record<string, { vi: string; en: string }> = {
  A: { vi: "Danh tính và địa điểm", en: "Identity and location" },
  B: { vi: "Sản xuất", en: "Production" },
  C: { vi: "Vệ sinh và an toàn", en: "Hygiene and safety" },
  D: { vi: "Chống quay sẵn", en: "Live check" },
  E: { vi: "Hợp đồng nhà máy đối tác", en: "Partner factory contract" },
};

export type L2CallKey = typeof L2_CALL_ITEMS[number]["key"] | typeof L2_CALL_PARTNER_ITEMS[number]["key"];

/** Số ảnh tối thiểu / tối đa người mua thấy trong báo cáo PDF. */
export const L2_PUBLIC_PHOTOS_MIN = 2;
export const L2_PUBLIC_PHOTOS_MAX = 6;

/** Các loại chứng từ L3. Cần ít nhất một tệp, không bắt buộc loại cụ thể. */
export const L3_EXPORT_ITEMS = [
  { key: "bill_of_lading", label: "Vận đơn đường biển / hàng không (B/L, AWB)", labelEn: "Sea or air waybill (B/L, AWB)", required: false },
  { key: "customs_declaration", label: "Tờ khai hải quan xuất khẩu", labelEn: "Export customs declaration", required: false },
  { key: "commercial_invoice", label: "Hóa đơn thương mại", labelEn: "Commercial invoice", required: false },
  { key: "packing_list", label: "Phiếu đóng gói", labelEn: "Packing list", required: false },
  { key: "certificate_of_origin", label: "C/O (giấy chứng nhận xuất xứ)", labelEn: "Certificate of origin (C/O)", required: false },
  { key: "phytosanitary_or_health", label: "Kiểm dịch / y tế / hun trùng", labelEn: "Phytosanitary / health / fumigation", required: false },
  { key: "other_export_evidence", label: "Chứng từ xuất khẩu khác", labelEn: "Other export evidence", required: false },
] as const;

export type ExportDocKey = typeof L3_EXPORT_ITEMS[number]["key"];

/**
 * Loại cờ liêm chính/đối chiếu mà hệ thống tự tính từ EXIF + GPS + AI.
 * Cờ KHÔNG phải kết luận: người duyệt của Vexim vẫn là người quyết định.
 */
export const SUBMISSION_FLAG_LABELS: Record<string, string> = {
  no_exif: "Ảnh không còn dữ liệu gốc (thường do gửi qua Zalo/Facebook), vẫn nhận",
  edited_software: "Dữ liệu ảnh ghi phần mềm chỉnh sửa, chỉ để lưu ý",
  shared_via_app: "Ảnh từng đi qua ứng dụng chat/mạng xã hội, vẫn nhận",
  no_gps: "Ảnh không kèm toạ độ, không bắt buộc",
  gps_outside_vn: "Toạ độ trong ảnh nằm ngoài Việt Nam",
  gps_mismatch: "Toạ độ trong ảnh lệch xa vị trí trình duyệt báo",
  not_daylight: "Ảnh chụp ngoài khung 06:00-18:00 (giờ VN), chỉ để lưu ý",
  no_capture_time: "Ảnh không cho biết thời điểm chụp, không bắt buộc",
  capture_before_code: "Dữ liệu ảnh cho thấy chụp trước khi phát hành mã",
  code_missing: "Không thấy tờ giấy viết tay mã xác thực trong ảnh bắt buộc",
  code_mismatch: "Mã viết tay trong ảnh không khớp mã hệ thống phát hành",
  content_mismatch: "Nội dung ảnh không đúng với mục yêu cầu (AI)",
  resolution_low: "Độ phân giải ảnh thấp bất thường",
};

/** Nhãn tiếng Anh của cùng bộ cờ; chi tiết cờ vẫn là dữ liệu đã lưu lúc tải ảnh. */
export const SUBMISSION_FLAG_LABELS_EN: Record<string, string> = {
  no_exif: "The file has no original photo data (often because it was sent through Zalo or Facebook); still accepted",
  edited_software: "Photo data names editing software; for the checker to note only",
  shared_via_app: "The photo passed through a chat or social app; still accepted",
  no_gps: "The photo carries no coordinates; not required",
  gps_outside_vn: "The coordinates in the photo are outside Vietnam",
  gps_mismatch: "The photo coordinates are far from the location the browser reported",
  not_daylight: "Taken outside 06:00-18:00 Vietnam time; for the checker to note only",
  no_capture_time: "The photo does not say when it was taken; not required",
  capture_before_code: "Photo data suggests it was taken before the verification code was issued",
  code_missing: "No handwritten verification code sheet found in a photo that requires one",
  code_mismatch: "The handwritten code in the photo does not match the code the system issued",
  content_mismatch: "The photo content does not match the required item (AI)",
  resolution_low: "Unusually low photo resolution",
};

export type SubmissionFlag = keyof typeof SUBMISSION_FLAG_LABELS;

/** Nguồn gốc của cờ: máy tự suy ra hay AI đọc ảnh. */
export type SubmissionFlagSource = "exif" | "gps" | "time" | "ai" | "system";

export interface SubmissionIntegrityFlag {
  flag: SubmissionFlag;
  /** Mức gợi ý hiển thị. Cờ AI, kể cả `hard` trong dữ liệu cũ, không quyết định nộp hay duyệt. */
  severity: "hard" | "warning";
  source: SubmissionFlagSource;
  /** Câu giải thích tiếng Việt; cờ cũ trong dữ liệu có thể chỉ có trường này. */
  detail: string | null;
  /** Cùng câu ở tiếng Anh, để cổng NCC hiện đúng ngôn ngữ đang chọn. */
  detailEn?: string | null;
}

/** Kết quả AI đọc MỘT ảnh/chứng từ. Không bao giờ là quyết định duyệt. */
export interface AiSubmissionItemReview {
  verdict: "pass" | "fail" | "uncertain";
  reason: string | null;
  /** Chữ AI đọc được trong ảnh (biển tên, nhãn mã lô, tờ giấy viết tay…). */
  detected_text: string | null;
  /** AI có thấy mã xác minh viết tay và đọc ra được không. */
  code_visible: boolean | null;
  code_read: string | null;
  flags: SubmissionFlag[];
}

export interface AiSubmissionReview {
  model: string;
  scanned_at: string;
  summary: string | null;
  /** true khi AI thấy ảnh có dấu hiệu dàn dựng/chỉnh sửa nội dung. */
  manipulation_suspected: boolean | null;
  items: Record<string, AiSubmissionItemReview>;
  /** Identity of the evidence and code read by this scan; absent on older records. */
  evidence_snapshot?: string;
  /** Exact item IDs sent to AI; historical reviews may not include this. */
  scanned_item_ids?: string[];
  /** Additional photos for already-scanned categories that were not sent. */
  unscanned_extra_count?: number;
}

/** Hồ sơ bằng chứng do NHÀ CUNG CẤP tự gửi — không phải đợt kiểm của nhân viên Vexim. */
export type SubmissionStatus = "draft" | "pending_review" | "returned" | "accepted";

export interface SupplierSubmission {
  id: string;
  supplier_id: string;
  target_level: 2 | 3;
  /** Saved scope, never inferred later from the supplier’s current type. */
  l2_scope?: L2VerificationScope | null;
  /**
   * Tên nhà máy đối tác đúng như trên hợp đồng. Bắt buộc với L2 `partner_contract`;
   * dùng để đối chiếu tên trên giấy chứng nhận, không phải xác nhận sở hữu nhà máy.
   */
  partner_factory_name?: string | null;
  status: SubmissionStatus;
  /** Người gửi (tài khoản supplier). */
  created_by: string | null;
  /** Mã xác minh viết tay cho các ảnh 🔖; null khi chưa bấm “Tạo mã xác minh”. */
  verification_code: string | null;
  code_issued_at: string | null;
  /** Vị trí trình duyệt báo lúc chụp/tải ảnh (đối chiếu với GPS EXIF). */
  device_lat: number | null;
  device_lng: number | null;
  device_accuracy_m: number | null;
  device_captured_at: string | null;
  /** NCC tự khai về lô hàng (L3) — luôn là supplier-stated, không phải dữ liệu Hải quan. */
  shipment_ref: string | null;
  shipped_on: string | null;
  shipment_destination: string | null;
  supplier_note: string | null;
  /** Cờ hệ thống + AI, đã khử trùng lặp. */
  flags: SubmissionIntegrityFlag[];
  ai_review: AiSubmissionReview | null;
  ai_scanned_at: string | null;
  submitted_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  /** Đợt kiểm của nhân viên Vexim được tạo khi chấp thuận hồ sơ (nhân sự đủ quyền có thể kiểm và duyệt tại đó). */
  verification_id: string | null;
  /**
   * L2 từ 11/2026: hồ sơ là LỊCH HẸN xác minh qua cuộc gọi video hoặc thực địa,
   * không còn là bộ ảnh tự chụp. Các trường dưới đây do nhà cung cấp khai khi đặt lịch.
   */
  booking_method?: L2ReviewMethod | null;
  /** Tối đa 3 khung giờ đề xuất, dạng `YYYY-MM-DDTHH:mm` theo giờ Việt Nam. */
  booking_slots?: string[];
  booking_contact_name?: string | null;
  booking_contact_role?: string | null;
  booking_contact_phone?: string | null;
  booking_factory_address?: string | null;
  /** Đồng ý cho chụp màn hình trong cuộc gọi và công khai bản tóm tắt kèm ảnh đã chọn. */
  booking_consent_at?: string | null;
  /** Giờ gọi do Vexim chốt khi nhận lịch. */
  booking_scheduled_at?: string | null;
  created_at: string;
  updated_at: string;
}

/** Link nguồn công khai NCC khai cho lịch sử xuất khẩu (L3). */
export interface SupplierSubmissionLink {
  id: string;
  submission_id: string;
  url: string;
  label: string | null;
  /** Domain có nằm trong danh sách nguồn công khai Vexim cho phép quét hay không. */
  allowed_source: boolean;
  /** Chỉ quét domain công khai; không bao giờ truy cập link nội bộ/địa chỉ riêng. */
  fetched_at: string | null;
  fetch_status: "pending" | "fetched" | "blocked" | "failed" | "manual";
  fetch_note: string | null;
  created_by: string | null;
  created_at: string;
}

/** Một ảnh/chứng từ của hồ sơ tự gửi, gắn đúng mục bắt buộc. */
export interface SupplierSubmissionItem {
  id: string;
  submission_id: string;
  supplier_id: string;
  checklist_key: FactoryPhotoKey | PartnerEvidenceKey | ExportDocKey;
  media_id: string | null;
  storage_path: string | null;
  thumb_path: string | null;
  /** GPS đọc từ EXIF của ảnh gốc. */
  exif_lat: number | null;
  exif_lng: number | null;
  exif_captured_at: string | null;
  exif_camera_make: string | null;
  exif_camera_model: string | null;
  exif_software: string | null;
  /** false khi ảnh không còn EXIF (đã bị nén/đăng lại). */
  has_exif: boolean;
  mime: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  /** Vị trí trình duyệt báo đúng lúc chụp ảnh này. */
  capture_lat: number | null;
  capture_lng: number | null;
  capture_accuracy_m: number | null;
  captured_at: string | null;
  flags: SubmissionIntegrityFlag[];
  ai_verdict: "pass" | "fail" | "uncertain" | null;
  ai_reason: string | null;
  ai_detected_text: string | null;
  ai_code_visible: boolean | null;
  ai_code_read: string | null;
  uploaded_at: string;
}

export type SubmissionKey = FactoryPhotoKey | PartnerEvidenceKey | ExportDocKey;

export type AuditEvidenceKey = L1DocKey | L2VisitKey | DeliveryKey | FactoryPhotoKey | PartnerEvidenceKey | ExportDocKey | "partner_identity_confirmed" | "partner_scope_confirmed" | L2CallKey;

/** Yêu cầu Vexim liên hệ để kiểm tra nhà máy / lịch sử giao hàng; không phải kết quả xác minh. */
/** Người gửi bị đánh dấu rác trong Hộp thư CRM (xem lib/mail/sender-trust.ts). */
export interface MailBlockedSender {
  pattern: string;
  sample_from: string | null;
  blocked_by: string | null;
  blocked_at: string;
}

export interface SupplierVerificationRequest {
  supplier_id: string;
  target_level: 2 | 3;
  status: "requested" | "contacted";
  requested_at: string;
  contacted_at: string | null;
  contacted_by: string | null;
  /** Ghi chú cuộc gọi khi đánh dấu "Đã liên hệ"; có thể chưa có cột ở CSDL cũ. */
  contact_note?: string | null;
}

/** Căn cứ nhân viên dùng để xác minh thông tin pháp nhân (L1), ghi cùng nguồn và kết quả. */
export interface IdentityCheck {
  method: "registry_lookup" | "document_copy" | "other_basis";
  /** Nguồn đã tra cứu hoặc tài liệu đã đối chiếu, ví dụ tên cổng và ngày tra. */
  source: string;
  /** Kết quả đối chiếu: tên, địa chỉ, tình trạng hoạt động khớp hay không. */
  result: string;
  checked_at: string;
  checked_by: string | null;
}

export interface Verification {
  id: string;
  supplier_id: string;
  target_level: VerificationLevel;
  /** Scope of this individual L2 review, unchanged if the supplier type changes. */
  l2_scope?: L2VerificationScope | null;
  /** Tên nhà máy đối tác đã đối chiếu với hợp đồng; chỉ dùng cho L2 `partner_contract`. */
  partner_factory_name?: string | null;
  status: VerificationStatus;
  inspector_id: string | null;
  /** L1: ngày nhận đủ tài liệu; L2: ngày xác thực nhà máy */
  visit_date: string | null;
  /** GPS latitude khi xác thực nhà máy (L2) */
  visit_lat: number | null;
  /** GPS longitude khi xác thực nhà máy (L2) */
  visit_lng: number | null;
  /** Địa chỉ ghi nhận lúc xác thực nhà máy */
  visit_address: string | null;
  /** Một lần kiểm lịch sử giao hàng phải gắn với một lô hàng đã hoàn tất. */
  shipment_ref: string | null;
  shipped_on: string | null;
  shipment_destination: string | null;
  /** Checklist kết quả — null = chưa kiểm; not_applicable chỉ dành cho mục tùy chọn. */
  checklist: Record<string, boolean | null | "not_applicable">;
  /** Ghi chú từng mục (key → text) */
  checklist_notes: Record<string, string | null>;
  /** Số được nhập thủ công, nội bộ; giữ dạng chuỗi để không mất số 0 đầu. Không phải kết quả xác minh tự động. */
  tax_number?: string | null;
  /** Cách nhân viên đã xác minh thông tin pháp nhân (L1). Null = chưa xác minh. Không tự suy ra từ mã số thuế. */
  identity_check?: IdentityCheck | null;
  bank_account_number?: string | null;
  /** Lý do trả hồ sơ (khi status=returned) */
  return_reason: string | null;
  /** Bản tóm tắt do người có quyền duyệt soạn; chỉ công khai khi được duyệt riêng. */
  public_summary_i18n: I18nString;
  public_summary_published_at?: string | null;
  public_summary_published_by?: string | null;
  /** Ghi chú nội bộ */
  internal_notes: string | null;
  /** Người duyệt (nhân sự có quyền xét duyệt xác minh) */
  approved_by: string | null;
  approved_at: string | null;
  /** Nhân sự xác nhận đã đối chiếu bằng chứng trước khi duyệt. */
  evidence_confirmed_at?: string | null;
  evidence_confirmed_by?: string | null;
  /**
   * Quyết định một nhân sự: đợt NCC tự tải giấy tờ hoặc nhân sự đủ quyền
   * tự đối chiếu và duyệt chính bản kiểm của mình. Cờ này để hồ sơ nói thật
   * điều đó, không phải để hợp thức hoá việc bỏ bước kiểm.
   */
  self_approved?: boolean;
  /**
   * L2 xác minh qua cuộc gọi (từ 11/2026). null = đợt L2 lập theo luồng ảnh cũ.
   * Các trường còn lại chỉ có nghĩa khi `review_method` khác null.
   */
  review_method?: L2ReviewMethod | null;
  call_started_at?: string | null;
  call_ended_at?: string | null;
  /** Họ tên người kiểm lấy từ hồ sơ nhân sự, lưu cố định lúc duyệt. */
  inspector_name?: string | null;
  /** Người phía nhà cung cấp/nhà máy tham gia cuộc gọi (họ tên, chức vụ). */
  supplier_participants?: string | null;
  /** Quy mô quan sát được (số dây chuyền, số công nhân ước lượng), để đối chiếu công suất tự khai. */
  observed_scale?: string | null;
  /** Mã báo cáo in trên PDF và dùng cho trang xác thực công khai. */
  report_code?: string | null;
  /** Ảnh của đúng đợt kiểm được chọn đưa vào báo cáo người mua tải về (2–6 ảnh). */
  public_photo_ids?: string[];
  public_photos_confirmed_at?: string | null;
  created_at: string;
  updated_at: string;
}

/* ----------------------------- RFQs --------------------------------------- */

export type RfqStatus =
  | "new"             // vừa vào hộp, chưa chạm
  | "needs_review"    // cần kiểm tra / qualify thêm (thiếu thông tin, cần hỏi lại buyer)
  | "in_progress"     // đang xử lý, chưa đủ NCC để báo giá
  | "matching"        // đang chọn NCC phù hợp để ghép
  | "quoted"          // đã gửi báo giá cho buyer
  | "sampling"        // đang gửi/nhận mẫu
  | "won"             // chốt đơn
  | "lost"            // không đi tiếp — BẮT BUỘC có lost_reason
  | "spam";           // spam/không nghiêm túc, loại ra khỏi hộp chính

export type RfqMatchStatus =
  | "proposed"
  | "sent_to_supplier"
  | "quoted"
  | "declined"
  | "no_response"
  | "presented_to_buyer"
  | "selected"
  | "not_selected";

export interface RfqAttachment {
  id: string;
  rfq_id: string;
  bucket: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: string | null;
  created_at: string;
}

/** Bài trên bảng "Yêu cầu mua hàng": bản sao ẩn danh do Vexim duyệt từ một RFQ chung. */
export type RfqBoardStatus = "draft" | "published" | "rejected" | "closed";
/** Bản dịch tự động của bài trên bảng. `source` là bản gốc lúc dịch: bài đổi thì bản dịch cũ không hiện. */
export interface BoardPostTranslation {
  lang: "vi" | "en";
  source: string;
  title: string;
  description: string;
  clarification: string | null;
}
export interface RfqBoardPost {
  id: string;
  rfq_id: string;
  status: RfqBoardStatus;
  buyer_label: string;
  title: string;
  description: string;
  category_slug: string | null;
  quantity_label: string | null;
  destination_country: string | null;
  incoterm: string | null;
  shipment_month: string | null;
  target_price_label: string | null;
  certifications: string | null;
  frequency: string | null;
  /** Cảng đến người mua cho biết; trống thì thẻ ẩn ô này. */
  destination_port?: string | null;
  clarification: string | null;
  translated?: BoardPostTranslation | null;
  published_at: string | null;
  expires_at: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
}
export interface SupplierBoardFollow {
  supplier_id: string;
  category_slug: string;
  enabled: boolean;
  updated_at: string;
}

export interface Rfq {
  id: string;
  code: string;
  buyer_id: string;
  category_id: string | null;
  product_text: string;
  specs: Record<string, unknown>;
  quantity: number | null;
  unit: string | null;
  frequency: string | null;
  destination_country: string | null;
  incoterm: string | null;
  needed_by: string | null;
  target_price: number | null;
  target_price_currency: string | null;
  wants_samples: boolean;
  wants_inspection: boolean;
  wants_video_call: boolean;
  preferred_supplier_ids: string[];
  source_page: string | null;
  utm: Record<string, unknown>;
  referrer: string | null;
  spam_score: number;
  spam_flags: string[];
  status: RfqStatus;
  assigned_to: string | null;
  first_response_at: string | null;
  /** Lý do mất đơn — BẮT BUỘC khi status === "lost". Danh sách gợi ý: price, moq, lead_time, spec, certification, no_response, other */
  lost_reason: string | null;
  /** Ghi chú thêm khi đóng/thua đơn. */
  closed_reason: string | null;
  access_token: string;
  /** Canonical product detail which opened the RFQ; null for generic / legacy RFQs. */
  source_product_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface RfqMatch {
  id: string;
  rfq_id: string;
  supplier_id: string;
  status: RfqMatchStatus;
  sent_to_supplier_at: string | null;
  /** Actual outreach deadline, never inferred from RFQ creation time. */
  response_due_at?: string | null;
  /** First matched supplier reply from verified Resend inbound; not a quote by itself. */
  supplier_replied_at?: string | null;
  quote_price: number | null;
  quote_currency: string | null;
  quote_unit: string | null;
  quote_incoterm: string | null;
  quote_lead_time_days: number | null;
  quote_valid_until: string | null;
  quote_file_id: string | null;
  /** Public only after publication; never use internal_note or CRM email body as buyer copy. */
  quote_buyer_note?: string | null;
  quote_terms?: QuoteTerms | null;
  /** Publication timestamp. It does not certify that an email reached an inbox. */
  sent_to_buyer_at: string | null;
  /** Pre-portal delivery timestamp for an unrecoverable legacy draft; staff audit only. */
  legacy_sent_to_buyer_at?: string | null;
  buyer_last_read_at?: string | null;
  supplier_last_read_at?: string | null;
  last_thread_message_at?: string | null;
  last_thread_sender?: "buyer" | "supplier" | null;
  /** Last event from each side, so replying to an unread message does not erase its badge. */
  last_buyer_message_at?: string | null;
  last_supplier_message_at?: string | null;
  internal_note: string | null;
  /** RFQ chung (chính sách mở): lúc nhà cung cấp giữ chỗ báo giá; null với lượt do Vexim mời. Xem lib/rfq/slots.ts. */
  slot_claimed_at?: string | null;
  /** Lúc chỗ được trả (quá hạn, người mua từ chối, Vexim gỡ, RFQ đóng). */
  slot_released_at?: string | null;
  slot_release_reason?: "expired" | "rejected" | "rfq_closed" | null;
  /** Lượt báo giá của tháng được hoàn (không tính vào hạn mức). */
  slot_refunded_at?: string | null;
  /**
   * Nhà cung cấp bật "Nhận tin từ người mua này" khi gửi báo giá: mỗi tin người mua gửi trong cuộc
   * chat của RFQ này được báo ngay qua email và chuông. null = tắt (tin chỉ báo theo đợt như thường).
   */
  supplier_follows_buyer_at?: string | null;
  created_at: string;
  updated_at: string;
}

/** Immutable, buyer-visible snapshot. Draft revisions stay on the match until published. */
/** Điều kiện thương mại kèm báo giá (cột jsonb quote_terms). Mọi trường tùy chọn; bản cũ là {}. */
export interface QuoteTerms {
  /** Cảng hoặc nơi giao theo Incoterm đã chọn (FOB: cảng xếp hàng, CIF: cảng đến). */
  delivery_place?: string;
  /** "full": cung cấp đủ số lượng người mua cần (requested chép lại lúc gửi); "partial": value do NCC ghi. */
  quantity?: { mode: "full" | "partial"; value?: string; requested?: string };
  /** Mức đáp ứng quy cách người mua yêu cầu; note bắt buộc khi không phải "full". */
  spec_match?: { level: "full" | "partial" | "alternative"; note?: string };
  /** Mức giá khác (tối đa 5), cùng tiền tệ và đơn vị với giá chính, ví dụ "CIF Hamburg" hoặc "Từ 40 MT". */
  price_options?: Array<{ label: string; price: number }>;
  /** Lượng đặt tối thiểu nhà cung cấp chào (chữ tự do, ví dụ "1 x 20ft" hoặc "5 MT"). */
  moq?: string;
  /** Điều kiện thanh toán nhà cung cấp chấp nhận (mã ở lib/rfq/payment-terms.ts). */
  payment?: string;
}

export interface RfqQuoteVersion {
  id: string;
  match_id: string;
  version: number;
  quote_price: number;
  quote_currency: string;
  quote_unit: string;
  quote_incoterm: string | null;
  quote_lead_time_days: number | null;
  quote_valid_until: string | null;
  buyer_note: string | null;
  quote_terms?: QuoteTerms | null;
  published_at: string;
}

export interface RfqThreadMessage {
  id: string;
  match_id: string;
  sender: "buyer" | "supplier";
  /** Stored for CRM audit, never projected to the opposite party. */
  sender_email: string;
  body: string;
  created_at: string;
}

export type RfqLeadRatingLevel = "good" | "normal" | "poor";
export type RfqLeadRatingReason = "no_reply" | "incomplete" | "unrealistic" | "fake_identity" | "spam" | "abusive";

/** A supplier's optional, private assessment of one direct RFQ. Staff and the rating
 * supplier only: never project it to a buyer page, buyer email or another supplier. */
export interface RfqLeadRating {
  id: string;
  match_id: string;
  rfq_id: string;
  supplier_id: string;
  buyer_id: string;
  rating: RfqLeadRatingLevel;
  /** Required for "poor", empty otherwise. */
  reasons: RfqLeadRatingReason[];
  /** Free text for Vexim staff. */
  note: string | null;
  rated_by_email: string | null;
  created_at: string;
  updated_at: string;
}

/** Delivery attempts for a quote or message; the in-app update already exists. */
export interface RfqPortalAlert {
  id: string;
  match_id: string;
  version_id: string | null;
  message_id: string | null;
  recipient: "buyer" | "supplier";
  event_at: string;
  not_before: string;
  status: "pending" | "sending" | "sent" | "failed" | "skipped";
  attempts: number;
  claimed_at: string | null;
  sent_at: string | null;
  last_error: string | null;
  created_at: string;
}

/** CRM-only view of RFQs actually dispatched to suppliers, not a buyers.supplier_id assignment.
 * Never include RFQ access tokens, buyer contact details or quote contents in this client prop.
 */
export interface BuyerRfqOutreach {
  buyer_id: string;
  rfq_id: string;
  rfq_code: string;
  supplier_id: string;
  supplier_name: string;
  status: RfqMatchStatus;
  sent_to_supplier_at: string;
}

/** Server-side projection: scoped match joined only to supplier-safe RFQ fields (never CRM buyers/access tokens). */
export type SupplierRfqInvitation = Pick<RfqMatch,
  "id" | "rfq_id" | "supplier_id" | "status" | "sent_to_supplier_at" | "response_due_at" | "supplier_replied_at" |
  "quote_price" | "quote_currency" | "quote_unit" | "created_at" | "updated_at"> &
  Partial<Pick<RfqMatch, "quote_incoterm" | "quote_lead_time_days" | "quote_valid_until" | "sent_to_buyer_at" |
    "quote_buyer_note" | "buyer_last_read_at" | "supplier_last_read_at" | "last_thread_message_at" | "last_thread_sender" |
    "last_buyer_message_at" | "last_supplier_message_at" | "slot_claimed_at" | "slot_released_at" | "slot_release_reason" |
    "quote_terms" | "supplier_follows_buyer_at">> & {
  rfq: Pick<Rfq, "code" | "product_text" | "quantity" | "unit" | "frequency" | "destination_country" |
    "incoterm" | "needed_by" | "wants_samples" | "wants_inspection" | "wants_video_call" |
    "source_product_id" | "source_page"> & Partial<Pick<Rfq, "status" | "preferred_supplier_ids" | "target_price" | "target_price_currency">> & {
      /** Whitelisted request fields from specs; never select the whole JSON object or desk-only notes. */
      grade?: unknown;
      packaging?: unknown;
      certifications?: unknown;
      destination_port?: unknown;
      shipment_month?: unknown;
      shipping_method?: unknown;
      payment_terms?: unknown;
      target_price_unit?: unknown;
      /** Target price is shown to the supplier only when this is true (the public form always sets it). */
      share_target_price?: unknown;
      /** Khoá các ô hệ thống tách từ thư của người mua (specs.ai_extract.filled), không kèm tóm tắt nội bộ. */
      ai_filled?: unknown;
      /** Whitelisted contact snapshot; the board only uses it after verifying RFQ-specific consent. */
      buyer_contact?: unknown;
      buyer_contact_policy_version?: unknown;
      buyer_contact_consent_at?: unknown;
      buyer_contact_consent_source?: unknown;
      /** Chỉ thời điểm Vexim kiểm tra công ty người mua; không chép người kiểm tra. */
      buyer_company_checked_at?: unknown;
      buyer_contact_supplier_ids?: unknown;
      /** RFQ chung theo chính sách mở: danh sách nhà cung cấp người mua đã chia sẻ liên hệ. */
      buyer_contact_shares?: unknown;
    };
};

export interface SupplierNoticeRead {
  supplier_id: string;
  notice_key: string;
  read_at: string;
}

export interface Introduction {
  id: string;
  buyer_id: string;
  supplier_id: string;
  first_rfq_id: string;
  introduced_at: string;
  protected_until: string;
  created_at: string;
}

export interface AuditLogEntry {
  id: number;
  actor_id: string | null;
  actor_email: string | null;
  entity: string;
  entity_id: string;
  action: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
}

/* ---------------- BUYER mở rộng ---------------- */
export type BuyerConsent = {
  consent_at: string;
  version: string;
};

// Các field bổ sung cho Buyer đã khai báo trong interface Buyer bên dưới;
// giữ export type BuyerInput ở cuối file để tự đồng bộ.

/* --------------------------------- MEDIA --------------------------------- */

/**
 * product      – tệp của một sản phẩm
 * supplier     – tệp của doanh nghiệp (chứng nhận, catalogue…)
 * verification – ảnh/giấy tờ của một ĐỢT KIỂM do nhân viên Vexim lập
 * submission   – bằng chứng NCC tự tải lên cho HỒ SƠ TỰ GỬI (L2/L3), trước khi
 *                nhân viên chấp thuận. Hai không gian id tách biệt: `submission_id`
 *                không bao giờ được ghi vào `verification_id`.
 */
export type MediaOwnerType = "product" | "supplier" | "verification" | "submission";

/**
 * image       – ảnh sản phẩm / ảnh nhà máy, chia sẻ được cho buyer
 * catalogue   – PDF catalogue / bảng thông số
 * certificate – chứng nhận (PDF hoặc ảnh), có thể có ngày hết hạn
 * document    – giấy tờ xác minh NCC (mặc định chỉ nội bộ)
 * video       – chỉ lưu link (YouTube/Drive), không tải tệp lên
 */
export type MediaKind = "image" | "catalogue" | "certificate" | "document" | "video";

/** Chia sẻ cho buyer hay chỉ dùng nội bộ */
export type MediaAudience = "buyer" | "internal";

/** Mỗi tệp có trạng thái riêng, không mặc nhiên coi nội dung là đúng */
export type MediaStatus = "unverified" | "checked" | "expired";

export interface MediaAsset {
  id: string;
  owner_type: MediaOwnerType;
  product_id: string | null;
  supplier_id: string | null;
  /** Khi owner_type === "verification" — ảnh/giấy tờ đính kèm cho một lần xác minh cụ thể */
  verification_id?: string | null;
  /**
   * Khi owner_type === "submission" — bằng chứng NCC tự gửi, gắn với
   * `supplier_submissions(id)`. Chỉ nhân viên chấp thuận hồ sơ mới sao chép
   * sang đợt kiểm thật (khi đó verification_id mới được điền).
   */
  submission_id?: string | null;
  /** Mục bảng kiểm giấy tờ gắn với tệp; null cho bằng chứng chung/tệp cũ. */
  checklist_key?: AuditEvidenceKey | null;
  kind: MediaKind;
  audience: MediaAudience;
  status: MediaStatus;
  /** Ngày hết hạn (chứng nhận / giá…) */
  expires_on: string | null;
  caption: string | null;
  /** Đường dẫn tệp trong kho media (ảnh/PDF) */
  storage_path: string | null;
  /** Đường dẫn ảnh xem trước cỡ nhỏ */
  thumb_path: string | null;
  /**
   * Gốc khoá ảnh trên CDN công khai (bucket R2 `veximtrade-media`), dạng `p/<productId>/<32 hex>`
   * hoặc `s/<supplierId>/<32 hex>`; các cỡ nằm ở `<gốc>/400.webp`, `/1024.webp`, `/1600.webp`.
   * null: ảnh chưa chép lên CDN, trang vẫn dùng storage_path/thumb_path qua /public-media.
   */
  cdn_key?: string | null;
  /** Link ngoài (video) */
  external_url: string | null;
  mime: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  sort_order: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type MediaInput = Omit<MediaAsset, "id" | "created_at" | "updated_at">;

/* ------------------------------------------------------------------ */
/* TÀI KHOẢN NGƯỜI MUA                                                  */
/*                                                                     */
/* Người mua đăng nhập bằng magic link để gửi yêu cầu, xem lại yêu cầu  */
/* của mình và lưu sản phẩm. Họ KHÔNG nằm trong `app_users` (bảng nhân  */
/* viên, có vai trò và quyền nội bộ) và KHÔNG nằm trong `buyers` (bảng  */
/* hồ sơ kinh doanh do nhân viên đọc). Tách ba nơi để không phải thêm   */
/* nhánh người mua vào đúng chỗ phân quyền nhạy cảm nhất.              */
/* ------------------------------------------------------------------ */

/** Một món đã lưu trên lưới sản phẩm — đủ để vẽ lại thẻ mà không truy vấn thêm. */
export interface BuyerSavedProduct {
  id: string;
  name: string;
  /** Đường dẫn trang sản phẩm tại thời điểm lưu. */
  href: string;
  imagePath: string | null;
  categorySlug: string;
  supplierName?: string;
}

/** Một bộ so sánh đã lưu; mở lại bằng `/compare?products=…`. */
export interface BuyerSavedComparison {
  id: string;
  productIds: string[];
  /** Nhãn ngắn do người mua nhìn thấy, sinh từ tên sản phẩm đầu tiên. */
  label: string;
  created_at: string;
}

/** Ảnh chụp danh sách đã lưu, gộp từ localStorage khi đăng nhập lần đầu. */
export interface BuyerSavedList {
  products: BuyerSavedProduct[];
  comparisons: BuyerSavedComparison[];
}

export interface BuyerUser {
  id: string;
  /** Luôn lưu chữ thường; đây là khoá nhận diện duy nhất của người mua. */
  email: string;
  company_name: string | null;
  /** null = chưa bấm link/mã trong thư; chỉ khi có mốc này mới mở phiên được. */
  verified_at: string | null;
  /** Mặc định TẮT: chỉ nhận thư khi tự bật. */
  marketing_opt_in: boolean;
  /** Ngành hàng quan tâm và trạng thái đồng ý nhận giới thiệu (lib/buyer/introductions.ts). */
  introductions?: BuyerIntroductions;
  saved: BuyerSavedList;
  created_at: string;
  last_seen_at: string | null;
}

export type BuyerUserInput = Pick<BuyerUser, "email"> &
  Partial<Pick<BuyerUser, "company_name" | "verified_at" | "marketing_opt_in" | "introductions" | "saved" | "last_seen_at">>;

/**
 * Người mua đồng ý nhận giới thiệu nhà cung cấp: ngành hàng tự chọn (mã ngành) và các mốc thời gian.
 * Công tắc bật/tắt là `marketing_opt_in`. Không chứa hành vi xem trang.
 */
export interface BuyerIntroductions {
  categories?: string[];
  /** Mức nhận thư: "weekly" (chỉ thư sản phẩm thứ Ba), "twice" (thêm thư thị trường thứ Sáu, mặc định). */
  frequency?: "weekly" | "twice";
  /** Lần gần nhất người mua bấm đồng ý, và từ đâu (thư mời, tài khoản, sau báo giá...). */
  consent_at?: string;
  consent_source?: "invite" | "welcome" | "account" | "onboarding" | "rfq" | "saved";
  invite_sent_at?: string;
  invite_reminded_at?: string;
  /** Người mua bấm "Don't ask me again": không gửi lời mời nữa. */
  invite_declined_at?: string;
  welcome_sent_at?: string;
  /** Bước chọn ngành sau khi đăng ký đã xong hoặc bấm Skip. */
  onboarding_done_at?: string;
  /** Bấm "No" ở lời mời đúng lúc: 30 ngày không hỏi lại. */
  prompt_dismissed_at?: string;
}

/**
 * Một lần phát thư đăng nhập: link và mã 6 số nằm cùng dòng nên cả hai
 * cùng hết hạn và cùng bị tiêu một lần.
 *
 * Chỉ lưu HASH của link và mã — không lưu bản rõ, để đọc được bảng này
 * cũng không đăng nhập được.
 */
export interface BuyerSignInToken {
  id: string;
  email: string;
  link_hash: string;
  code_hash: string;
  /** Số lần nhập mã sai; chạm trần thì token chết, phải xin thư mới. */
  attempts: number;
  expires_at: string;
  consumed_at: string | null;
  created_at: string;
}

export interface Buyer {
  id: string;
  company: string;
  contact_name: string | null;
  email: string | null;
  /** Phần domain của email, tính tự động khi lưu */
  email_domain?: string | null;
  cc_emails: string | null;
  phone: string | null;
  country: string | null;
  website: string | null;
  linkedin: string | null;
  instagram: string | null;
  product: string | null;
  spec: string | null;
  quantity: string | null;
  target_price: string | null;
  /** Phương thức thanh toán: T/T, L/C at sight, D/P... */
  payment_method: string | null;
  /** Điều khoản thanh toán: tỷ lệ cọc, thời điểm thanh toán phần còn lại */
  payment_terms: string | null;
  incoterm: string | null;
  port: string | null;
  expected_ship_date: string | null;
  deal_value: number | null;
  /** null khi chưa chọn NCC – điều hoàn toàn bình thường ở giai đoạn đầu */
  supplier_id: string | null;
  /** Ẩn danh buyer khi email cho supplier (mặc định: ẩn) */
  hide_buyer_from_supplier: boolean;
  stage: string;
  owner: string | null;
  source: string | null;
  priority: Priority;
  next_action: string | null;
  next_action_date: string | null;
  notes: string | null;
  /** Loại hình doanh nghiệp (importer/distributor/brand…) */
  business_type?: string | null;
  /** Thời điểm buyer đồng ý chia sẻ yêu cầu với seller */
  consent_at?: string | null;
  consent_policy_version?: string | null;
  /** Chặn nhận RFQ từ buyer này (spam/lạm dụng) */
  is_blocked?: boolean;
  created_at: string;
  updated_at: string;
}

export type ActivityType =
  | "created"
  | "updated"
  | "stage_change"
  | "supplier_change"
  | "note"
  | "email";

export interface Activity {
  id: string;
  buyer_id: string;
  type: ActivityType;
  from_stage: string | null;
  to_stage: string | null;
  message: string;
  created_by: string | null;
  created_at: string;
}

/**
 * `supplier_reminder` = thư nhắc việc dịch vụ cho tài khoản nhà cung cấp
 * (hồ sơ xác minh còn bước dở). Không phải email quảng cáo; xem
 * docs/email-lifecycle-plan.md.
 */
export type MessageKind = "auto" | "manual" | "inbound" | "rfq_outreach" | "rfq_followup" | "shortlist_buyer" | "buyer_status_update" | "supplier_reminder";
export type MessageStatus = "draft" | "sent" | "failed" | "simulated" | "received";
export type MessageDirection = "buyer" | "supplier";

/**
 * Tệp đính kèm email: nội dung nằm trong Supabase Storage (bucket riêng, private),
 * cơ sở dữ liệu chỉ giữ metadata. Không lưu base64/binary trong DB.
 */
export type AttachmentStatus = "pending" | "uploaded" | "attached" | "failed" | "deleted";

export interface EmailAttachment {
  id: string;
  /** Gắn vào email khi gửi; null = tệp vừa tải lên, chưa thuộc email nào */
  message_id: string | null;
  bucket: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  status: AttachmentStatus;
  last_error: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Tham chiếu rút gọn để gắn vào email và hiển thị ở giao diện */
export interface AttachmentRef {
  id: string;
  name: string;
  size: number;
  type: string;
  status?: AttachmentStatus;
}

/** Một email trong hộp thư: có thể là email tự động theo giai đoạn hoặc do đội ngũ tự soạn */
export interface EmailMessage {
  id: string;
  buyer_id: string | null;
  supplier_id: string | null;
  /** Contact prospect cold (nếu thư được gửi/nhận trước khi có Buyer thật). */
  prospect_id?: string | null;
  /** Liên kết với RFQ (để hiện timeline ở trang chi tiết RFQ). */
  rfq_id?: string | null;
  /** Liên kết với 1 RfqMatch cụ thể (thư cho NCC / hồi âm của NCC). */
  rfq_match_id?: string | null;
  kind: MessageKind;
  /** chỉ có với email tự động theo giai đoạn */
  stage: string | null;
  direction: MessageDirection;
  /** nhóm hội thoại: buyer|supplier + địa chỉ chính */
  thread_id: string;
  subject: string;
  to_emails: string[];
  cc_emails: string[];
  bcc_emails: string[];
  body_html: string;
  body_text: string;
  attachments: AttachmentRef[];
  /** Thư đến: id email trong Resend Receiving (kiêm khoá chống trùng webhook) */
  rfc_message_id?: string | null;
  /** Thư đến: thời điểm đánh dấu đã đọc trong app; chưa có = chưa đọc */
  read_at?: string | null;
  status: MessageStatus;
  provider: "resend" | "local";
  error: string | null;
  created_by: string | null;
  created_at: string;
  sent_at: string | null;
}

export interface BuyerWithSupplier extends Buyer {
  supplier: Pick<Supplier, "id" | "name" | "email" | "phone" | "contact_name"> | null;
}

export type BuyerInput = Omit<Buyer, "id" | "created_at" | "updated_at">;
/**
 * Ngành NCC tự khai mà Vexim CHƯA mở danh mục, chờ nhân viên quyết định.
 *
 * Đây là yêu cầu, không phải quyền: `category_slug` chỉ được điền khi nhân viên đã mở danh
 * mục, và ngay cả khi đó phạm vi bán hàng vẫn là `suppliers.requested_category_slugs`.
 */
export interface SupplierCategoryRequest {
  id: string;
  supplier_id: string;
  /** Chữ NCC gõ, đã chuẩn hoá khoảng trắng. */
  label: string;
  /** Bỏ dấu + viết thường, dùng để gom "Dừa"/"dua"/"cơm dừa sấy". */
  normalized: string;
  status: "pending" | "opened" | "rejected";
  /** Danh mục nhân viên chọn khi mở ngành (slug), để NCC biết sản phẩm sẽ nằm ở đâu. */
  category_slug: string | null;
  /** Lý do từ chối; bắt buộc khi `status = "rejected"`. */
  note: string | null;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Dòng NCC gửi lên khi khai ngành chưa có trong danh mục. */
export interface SupplierCategoryRequestInput {
  label: string;
  normalized: string;
}

export type SupplierInput = Omit<Supplier, "id" | "created_at" | "updated_at">;

export type ProspectStatus =
  | "new"
  | "researched"
  | "ready"
  | "contacted"
  | "replied"
  | "meeting"
  | "qualified"
  | "converted"
  | "disqualified"
  | "unsubscribed";

export interface ProspectCompanySource {
  title: string;
  url: string;
}

/** Người liên hệ tiềm năng từ Apollo hoặc nguồn outbound khác, chưa phải Buyer có nhu cầu. */
export interface Prospect {
  id: string;
  company: string;
  contact_name: string | null;
  contact_title: string | null;
  email: string | null;
  email_status: string | null;
  phone: string | null;
  country: string | null;
  city: string | null;
  website: string | null;
  linkedin_url: string | null;
  company_linkedin_url: string | null;
  industry: string | null;
  employee_range: string | null;
  apollo_id: string | null;
  data_source: string;
  source_list: string | null;
  target_product: string | null;
  status: ProspectStatus;
  owner: string | null;
  next_action: string | null;
  next_action_at: string | null;
  notes: string | null;
  converted_buyer_id: string | null;
  ai_company_summary: string | null;
  ai_company_sources: ProspectCompanySource[];
  ai_company_analyzed_at: string | null;
  /**
   * Sản phẩm AI đọc được trên website của đầu mối (tối đa 6 tên) + nhóm hàng suy ra.
   * Là căn cứ duy nhất để thư tiếp cận dám viết "I understand that X supplies Y".
   */
  ai_products: ProspectProductScan | null;
  created_at: string;
  updated_at: string;
}

/** Kết quả quét danh mục sản phẩm trên website đầu mối (xem lib/ai/company-products.ts) */
export interface ProspectProductScan {
  products: string[];
  group: string | null;
  /** "finished" = thành phẩm có nhãn; "raw" = nông sản thô/chưa chín; "mixed"; "unknown" */
  form: "finished" | "raw" | "mixed" | "unknown";
  /** Model nói nó dựa vào gì (kèm ảnh) — để nhân viên tự kiểm tra nhanh */
  evidence: string | null;
  note: string | null;
  /** Số ảnh sản phẩm thực sự đọc được từ website */
  images_seen: number;
  sources: ProspectCompanySource[];
  /** ISO timestamp — thư chỉ dùng khi bản quét còn "tươi" */
  scanned_at: string;
}

export type ProspectInput = Omit<
  Prospect,
  "id" | "created_at" | "updated_at" | "ai_company_summary" | "ai_company_sources" | "ai_company_analyzed_at" | "ai_products"
>;

export type ProspectActivityChannel = "email" | "linkedin" | "phone" | "meeting" | "note";

export interface ProspectActivity {
  id: string;
  prospect_id: string;
  channel: ProspectActivityChannel;
  summary: string;
  created_by: string | null;
  created_at: string;
}

/* ------------------------------- NGƯỜI DÙNG ------------------------------ */

export type UserRole = "admin" | "sale" | "sourcing" | "reviewer" | "editor" | "viewer" | "supplier";

/** Cách tài khoản được xác thực */
export type AuthProvider = "supabase" | "local";

export interface AppUser {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  /** Chỉ tài khoản doanh nghiệp được liên kết hồ sơ NCC này. */
  supplier_id?: string | null;
  /** Tài khoản được tạo bên Supabase Auth (đăng nhập qua Supabase khi có mạng) */
  auth_provider: AuthProvider;
  /** Có mật khẩu nội bộ (dùng khi không kết nối được Supabase) */
  has_local_password: boolean;
  /** Chữ ký cá nhân (HTML) dùng cho email tự soạn; null = dùng chữ ký tự động */
  signature_html: string | null;
  /**
   * Địa chỉ gửi riêng của người này (dung@veximtrade.com). null = hệ thống tự sinh
   * từ họ tên (xem lib/email/sender.ts) — đổi tên thì địa chỉ đổi theo.
   */
  sender_email: string | null;
  /** Số điện thoại cá nhân hiển thị trong chữ ký; null = không hiển thị */
  phone: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Bản ghi đầy đủ chỉ dùng ở server (có hash mật khẩu) */
export interface AppUserRecord extends Omit<AppUser, "has_local_password"> {
  password_hash: string | null;
}

export type AppUserInput = Omit<
  AppUserRecord,
  | "id"
  | "created_at"
  | "updated_at"
  | "last_login_at"
  | "signature_html"
  | "phone"
  | "sender_email"
>;

/** Bản ghi ghi đè nội dung email theo giai đoạn (trang Templates) */
export interface TemplateOverride {
  stage: string;
  dir: "buyer" | "supplier";
  subject: string;
  /** Các đoạn văn ngăn cách bằng một dòng trống */
  body: string;
  /** buyer: bước kế tiếp / điều cần ở buyer */
  action: string | null;
  /** supplier: mỗi việc một dòng (checklist trong email) */
  tasks: string | null;
  /** supplier: thời hạn phản hồi */
  deadline: string | null;
  updated_at: string;
}

/** Mẫu tiếp cận Prospect, lưu riêng khỏi email theo giai đoạn Buyer */
export interface ProspectOutreachTemplate {
  id: string;
  label: string;
  subject: string;
  body: string;
  updated_at?: string;
}

/* ------------------------------ Bài viết blog ------------------------------ */

export type PostStatus = "draft" | "published";

export interface Post {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  /** JSON các khối nội dung (xem components/block-editor/types.ts) */
  content: string;
  category: string;
  featured_image: string | null;
  featured_image_alt: string | null;
  meta_title: string | null;
  meta_description: string | null;
  focus_keyword: string | null;
  /** Tác giả hiển thị cho người đọc; null thì hiển thị Vexim Trade */
  author_name: string | null;
  /** Người kiểm duyệt nội dung chuyên môn (tùy chọn) */
  reviewer_name: string | null;
  /** Mã ngành hàng (categories.id) bài viết liên quan, dùng cho thư Market Brief gửi người mua. */
  related_categories?: string[];
  status: PostStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  /** Nguồn tạo bài: thủ công (mặc định, bài cũ) hoặc do AI soạn nháp. AI không tự đăng. */
  origin?: PostOrigin;
  /** Tên người tạo / sửa / đăng gần nhất (ghi ở máy chủ, không nhận từ form). */
  created_by?: string | null;
  updated_by?: string | null;
  published_by?: string | null;
  /** Kết quả kiểm tra biên tập do AI đưa ra (nếu có). Không thay thế người duyệt. */
  ai_review?: Record<string, unknown> | null;
  /** Khóa thao tác viết bản nháp AI (duy nhất khi có). Chống hai yêu cầu đồng thời tạo cùng một bản. */
  ai_operation_key?: string | null;
}

export type PostOrigin = "manual" | "ai";

/** Cấu hình Content Studio: một dòng duy nhất (id = 'default'). */
export interface SeoAgentSettings {
  id: string;
  /** Tạm dừng tác vụ theo lịch. Yêu cầu đang chạy vẫn hoàn tất. */
  automation_paused: boolean;
  /** Dừng khẩn cấp: chặn mọi yêu cầu AI của Content Studio, kể cả thao tác thủ công. */
  emergency_stopped: boolean;
  emergency_stopped_at: string | null;
  emergency_stopped_by: string | null;
  /** Tự viết bản nháp theo lộ trình. Mặc định tắt, bật trong Cài đặt nội dung. */
  auto_generate_enabled: boolean;
  /** Không bao giờ bật: AI không tự xuất bản. Ràng buộc bằng CHECK trong CSDL. */
  auto_publish_enabled: boolean;
  /** Luôn true: bắt buộc người duyệt trước khi đăng. */
  review_required: boolean;
  /** Model AI đã chọn trong Cài đặt nâng cao. Chỉ model đã xác minh. */
  ai_model: string;
  /** Số bài mỗi tuần, 1 đến 7. */
  weekly_post_target: number;
  /** Ngày trong tuần theo ISO: 1 = Thứ Hai … 7 = Chủ Nhật. Mỗi ngày tối đa một bài. */
  publish_weekdays: number[];
  /** Giờ tạo bài (0–23), theo múi giờ Asia/Ho_Chi_Minh. */
  run_hour: number;
  timezone: string;
  /** Ngôn ngữ nội dung, hiện chỉ tiếng Anh. */
  content_language: string;
  monthly_budget_usd: number;
  updated_at: string;
  updated_by: string | null;
}

export type AiUsageStatus = "reserved" | "ok" | "error" | "blocked";
export type AiFeature = "research" | "writing" | "review" | "test" | "knowledge";

/** Đề xuất kiến thức ngành hàng bằng AI: phạm vi yêu cầu. */
export type KnowledgeAiScope = "overall" | "missing" | "group";
/** Trạng thái job. `blocked` = không gọi được AI (dừng khẩn cấp, thiếu quyền, ngân sách...). */
export type KnowledgeAiJobStatus = "queued" | "running" | "succeeded" | "failed" | "blocked";

/** Một lần gọi AI của Content Studio, dùng để tính chi phí và làm nhật ký. */
export interface AiUsageLog {
  id: string;
  created_at: string;
  feature: AiFeature;
  model: string;
  status: AiUsageStatus;
  error_code: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  reserved_usd: number | null;
  cost_usd: number | null;
  price_version: string | null;
  prompt_version: string | null;
  duration_ms: number | null;
  post_id: string | null;
  actor_name: string | null;
}

/** Ảnh chụp bài viết sau mỗi lần lưu, để xem lại lịch sử chỉnh sửa. */
export interface PostRevision {
  id: string;
  post_id: string;
  created_at: string;
  created_by: string | null;
  reason: "create" | "update" | "publish";
  status: PostStatus;
  title: string;
  excerpt: string | null;
  content: string;
  category: string | null;
}

/**
 * Bài hướng dẫn sử dụng cho nhà cung cấp (giai đoạn 1, 27/11/2026). Bảng riêng, tách khỏi blog:
 * không công khai, không vào sitemap hay thư gửi người mua; chỉ hiện trong cổng nhà cung cấp.
 */
export interface SupplierGuide {
  id: string;
  title: string;
  slug: string;
  /** Mã chủ đề trong lib/guides/topics.ts */
  topic: string;
  /** Một hai câu tóm tắt hiện trên thẻ danh sách */
  summary: string | null;
  /** JSON các khối nội dung (cùng định dạng trình soạn thảo blog, thêm khối video và lưu ý) */
  content: string;
  /** Thứ tự trong chủ đề; số nhỏ đứng trước */
  sort_order: number;
  status: PostStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export type SupplierGuideInput = Omit<SupplierGuide, "id" | "created_at" | "updated_at">;

/** Dịch vụ làm thêm cho người mua, quản trị sửa ở /crm/buyer-services (bảng buyer_services) */
export interface BuyerService {
  id: string;
  name_en: string;
  name_vi: string;
  description_en: string;
  description_vi: string;
  /** Rỗng thì trang người mua hiện "Báo giá riêng" */
  price_en: string;
  price_vi: string;
  /** Số nhỏ đứng trước */
  sort_order: number;
  /** Chỉ dịch vụ bật mới hiện với người mua */
  is_visible: boolean;
  created_at: string;
  updated_at: string;
}

export type BuyerServiceInput = Omit<BuyerService, "id" | "created_at" | "updated_at">;

/** Dữ liệu ghi vào bảng posts (đã qua whitelist ở lib/blog/post-payload.ts) */
export type PostInput = Omit<Post, "id" | "created_at" | "updated_at">;

/**
 * Gói đẩy sản phẩm (xem docs/sponsored-listing-spec.md).
 *
 * Một gói là một sản phẩm trong đúng 168 giờ. Bảng này chỉ chứa dữ liệu bán và
 * duyệt; việc chọn thẻ nào hiện ở vùng đẩy nằm ở lib/sponsored/rotation.ts.
 */
export type SponsoredPushSurface = "category" | "home";

export interface SponsoredPush {
  id: string;
  surface: SponsoredPushSurface;
  category_slug: string;
  supplier_id: string;
  product_id: string;
  status: "draft" | "approved" | "paused";
  starts_at: string;
  ends_at: string;
  price_amount?: number | null;
  price_currency?: string | null;
  note?: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
  created_at: string;
}

/** Yêu cầu báo giá riêng, không phải gói quảng cáo hay giao dịch thanh toán. */
export type SponsoredRequestStatus = "new" | "contacted" | "closed";
export interface SponsoredRequest {
  id: string;
  supplier_id: string | null;
  product_id: string | null;
  requested_by: string | null;
  supplier_name: string;
  product_name: string;
  category_slug: string;
  category_name: string;
  requester_email: string;
  note: string | null;
  status: SponsoredRequestStatus;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}
export type SponsoredRequestInput = Pick<SponsoredRequest,
  "supplier_id" | "product_id" | "requested_by" | "supplier_name" | "product_name" |
  "category_slug" | "category_name" | "requester_email" | "note">;

/** Dòng đếm theo ngày UTC của một gói: lượt hiển thị và lượt mở thẻ. */
export interface SponsoredPushDaily {
  push_id: string;
  /** Ngày theo UTC, dạng yyyy-mm-dd. Không cắt theo ngày Việt Nam. */
  day: string;
  event_type: "impression" | "click";
  events: number;
}

/** Dữ liệu tối thiểu để tạo một gói. Thời hạn luôn đúng 168 giờ, tính ở nơi gọi. */
export interface SponsoredPushInput {
  surface: SponsoredPushSurface;
  category_slug: string;
  supplier_id: string;
  product_id: string;
  status?: "draft" | "approved" | "paused";
  starts_at: string;
  ends_at: string;
  price_amount?: number | null;
  price_currency?: string | null;
  note?: string | null;
}


/* --------- CHAT NGƯỜI MUA ↔ NHÀ CUNG CẤP (thay luồng email của "Ask supplier") --------- */

export type ChatSender = "buyer" | "supplier";

export interface ChatConversation {
  id: string;
  /** Email người mua đã xác minh, chữ thường. Không hiện cho nhà cung cấp. */
  buyer_email: string;
  supplier_id: string;
  product_id: string | null;
  product_name: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  last_sender: ChatSender | null;
  buyer_last_read_at: string | null;
  supplier_last_read_at: string | null;
  buyer_notified_at: string | null;
  supplier_notified_at: string | null;
  /** Lần nhắc lại (một lần) khi email đầu đã quá 24 giờ mà vẫn chưa đọc. */
  buyer_reminded_at?: string | null;
  supplier_reminded_at?: string | null;
  /** Người mua chờ quá 48 giờ không được trả lời: mốc chuyển cho đội Vexim theo dõi. */
  unanswered_escalated_at?: string | null;
  /** Nhân viên đã liên hệ nhà cung cấp cho lần chuyển gần nhất. */
  unanswered_handled_at?: string | null;
  unanswered_handled_by?: string | null;
  /**
   * RFQ chung (chính sách mở) mà cuộc trò chuyện được mở từ đó. Khi người mua chưa chia sẻ liên hệ
   * với nhà cung cấp này, nhà cung cấp chỉ thấy nhãn ẩn danh và tin có liên hệ bị chặn hai chiều.
   */
  rfq_id?: string | null;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender: ChatSender;
  sender_email: string;
  body: string;
  product_id: string | null;
  product_name: string | null;
  created_at: string;
  /** Dịch tự động (27/11/2026): ngôn ngữ đoán được của bản gốc ("vi" | "other"). */
  body_lang?: string | null;
  /** Bản dịch sang ngôn ngữ bên nhận; bản gốc vẫn ở `body`. */
  translation?: string | null;
  /** "vi" (cho nhà cung cấp) hoặc "en" (cho người mua). */
  translation_lang?: string | null;
}

/**
 * Tệp đính kèm một tin chat (lib/chat/attachments-core.ts). Một dòng cho mỗi lần đính kèm; nhiều
 * dòng của cùng một bên có thể trỏ cùng một tệp trên kho (`storage_key`) khi nội dung giống hệt.
 */
export interface ChatAttachment {
  id: string;
  conversation_id: string;
  /** null khi đã tải lên nhưng chưa gửi kèm tin nào. */
  message_id: string | null;
  uploader: ChatSender;
  /** "supplier:<id>" hoặc "buyer:<email>": tính hạn mức và gộp tệp trùng theo bên tải lên. */
  uploader_key: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  sha256: string;
  storage_key: string;
  status: "pending" | "ready" | "deleted";
  created_at: string;
  uploaded_at: string | null;
  /** Gửi kèm tin lúc nào thì hết hạn sau 6 tháng tính từ lúc đó. */
  expires_at: string | null;
  deleted_at: string | null;
}

/* --------- CHAT NGƯỜI MUA ↔ ĐỘI VEXIM (thay nút WhatsApp "Chat with us") --------- */

export type SupportSender = "buyer" | "staff";

export interface SupportConversation {
  id: string;
  /** Email người mua đã xác minh, chữ thường. Mỗi người mua một cuộc. */
  buyer_email: string;
  /** Nhân viên đang phụ trách; null là chưa ai nhận. */
  assigned_to: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  last_sender: SupportSender | null;
  buyer_last_read_at: string | null;
  staff_last_read_at: string | null;
  buyer_notified_at: string | null;
  staff_notified_at: string | null;
  buyer_reminded_at?: string | null;
  staff_reminded_at?: string | null;
  created_at: string;
}

/** Dịch vụ nhà cung cấp yêu cầu tư vấn trong cổng (mục "Dịch vụ Vexim"). */
export type SupplierServiceKey = "international_website" | "featured_ads" | "fda_compliance" | "plan_upgrade";
export type SupplierServiceRequestStatus = "submitted" | "active" | "cancelled" | "expired";

export interface SupplierServiceRequest {
  id: string;
  supplier_id: string;
  service_key: SupplierServiceKey;
  note: string | null;
  status: SupplierServiceRequestStatus;
  reference: string;
  requested_by: string | null;
  requested_email: string;
  handled_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupportMessage {
  id: string;
  conversation_id: string;
  sender: SupportSender;
  sender_email: string;
  staff_user_id: string | null;
  staff_name: string | null;
  body: string;
  page_path: string | null;
  created_at: string;
}

/* ------------------------- Content Studio giai đoạn 3 ------------------------- */

export type SeoTopicOrigin = "kb" | "manual" | "discovery";
export type SeoTopicStatus = "candidate" | "approved" | "archived";
export type SeoTopicPriority = "high" | "medium" | "low";
export type SeoTopicFormat = "guide" | "compare" | "update";
export type SeoDuplicateDecision = "RESEARCH" | "UPDATE" | "HOLD";

/** Chủ đề và từ khóa: một dòng là một chủ đề với từ khóa chính và các truy vấn liên quan. */
export interface SeoTopic {
  id: string;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
  origin: SeoTopicOrigin;
  source_key: string | null;
  kb_version: string | null;
  query: string;
  normalized_key: string;
  related_queries: string[];
  buyer_question: string | null;
  required_evidence: string | null;
  cta_label: string | null;
  reference_url: string | null;
  category_id: string | null;
  intent: import("@/lib/content-opportunities/intent").SearchIntent | null;
  format: SeoTopicFormat | null;
  target_country: string | null;
  language: "en";
  status: SeoTopicStatus;
  priority_score: number | null;
  priority: SeoTopicPriority;
  priority_reason: string | null;
  priority_adjusted: boolean;
  reasons: string[];
  parent_topic_id: string | null;
  existing_url: string | null;
  duplicate_decision: SeoDuplicateDecision | null;
}

export type SeoTopicInput = Omit<SeoTopic, "id" | "created_at" | "updated_at">;

export type SeoBriefStatus = "DRAFT" | "PENDING_REVIEW" | "APPROVED" | "REJECTED" | "ARCHIVED";

/** Đề cương: đối tượng theo 05-Brief.schema.json nằm trong payload; phần còn lại là thông tin vận hành. */
export interface SeoBrief {
  id: string;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
  topic_id: string;
  revision: number;
  status: SeoBriefStatus;
  research_decision: SeoDuplicateDecision | "READY" | null;
  existing_url: string | null;
  payload: Record<string, unknown>;
  meta: Record<string, unknown>;
  blockers: string[];
  fingerprint: string | null;
  kb_version: string | null;
  prompt_version: string | null;
  prompt_hash: string | null;
  model: string | null;
  usage_id: string | null;
  reject_reason: string | null;
  approved_by: string | null;
  approved_at: string | null;
  approved_revision: number | null;
  approved_kb_version: string | null;
  approved_fingerprint: string | null;
}

export type SeoBriefInput = Omit<SeoBrief, "id" | "created_at" | "updated_at">;

export interface SeoBriefRevision {
  id: string;
  brief_id: string;
  revision: number;
  created_at: string;
  created_by: string | null;
  reason: "generated" | "researched_again" | "edited" | "approved" | "rejected" | "archived";
  status: SeoBriefStatus;
  research_decision: string | null;
  payload: Record<string, unknown>;
}

export type SeoJobStatus = "queued" | "running" | "succeeded" | "failed";

export interface SeoJob {
  id: string;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  created_by: string | null;
  topic_id: string;
  brief_id: string | null;
  kind: "research_brief";
  status: SeoJobStatus;
  idempotency_key: string;
  attempts: number;
  error_code: string | null;
  usage_id: string | null;
}
