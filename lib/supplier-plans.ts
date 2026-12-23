/**
 * Gói nhà cung cấp: Basic, Premium, Pro. Nội dung, giá và giới hạn chỉnh ở CRM (/crm/plans,
 * bảng supplier_plan_catalog); các hằng số dưới đây là giá trị mặc định.
 *
 * Nhân viên bật gói và ngày hết hạn trong CRM (thanh toán ngoài hệ thống). Gói trả phí hết
 * hạn được tính là Basic. Số sản phẩm phải khớp hàm supplier_product_limit trong migration
 * 20261124_supplier_plans.sql, nơi trigger chặn tạo sản phẩm vượt mức.
 *
 * Video sản phẩm (trong dãy ảnh) và nội dung A+ là quyền của Premium/Pro, bật tắt chung bằng
 * `rich_content` trong CRM. Trang nhà cung cấp sang trọng làm ở giai đoạn sau và đọc quyền từ đây.
 *
 * Tệp không import gì để script kiểm tra nạp thẳng bằng Node.
 */
export const SUPPLIER_PLANS = ["basic", "premium", "pro"] as const;
export type SupplierPlan = (typeof SUPPLIER_PLANS)[number];

export interface SupplierPlanRules {
  /** null là không giới hạn. */
  maxProducts: number | null;
  /** Video sản phẩm trong dãy ảnh; luôn đi cùng `richContent`. */
  video: boolean;
  premiumStorefront: boolean;
  /**
   * Nội dung A+ trong mô tả chi tiết (khối ảnh, ảnh + chữ, lưới ảnh, video). Basic chỉ có mô tả
   * bằng chữ; ảnh sản phẩm chính thì mọi gói đều có.
   */
  richContent: boolean;
}

/** Giá trị mặc định khi chưa đọc được bảng gói trong CSDL; khớp migration 20270102 (Basic 10, Premium 50, Pro không giới hạn). */
export const SUPPLIER_PLAN_RULES: Record<SupplierPlan, SupplierPlanRules> = {
  basic: { maxProducts: 10, video: false, premiumStorefront: false, richContent: false },
  premium: { maxProducts: 50, video: true, premiumStorefront: true, richContent: true },
  pro: { maxProducts: null, video: true, premiumStorefront: true, richContent: true },
};

export interface SupplierPlanPrice { months: number; price_vnd: number }

/** Nội dung một gói chỉnh trong CRM (/crm/plans). */
export interface SupplierPlanCatalogEntry {
  plan: SupplierPlan;
  name: string;
  summary: string;
  features: string[];
  prices: SupplierPlanPrice[];
  maxProducts: number | null;
  /** Mở video sản phẩm (trong dãy ảnh) và nội dung A+ (ảnh, video) trong mô tả chi tiết. */
  richContent: boolean;
  /** Tổng số phút video được lưu (mọi loại video của nhà cung cấp); null là không giới hạn. */
  videoMinutes: number | null;
  /** Lượt giữ chỗ báo giá RFQ chung mỗi tháng (lib/rfq/slots.ts); null là không giới hạn. Chủ sàn nhập ở CRM. */
  quoteSlotsPerMonth?: number | null;
  /** Số email "RFQ chung mới" gửi ngay mỗi ngày (giờ Việt Nam) cho nhà cung cấp gói này. 0 là không nhận ngay. */
  instantAlertsPerDay: number;
  updatedAt?: string | null;
}
export type SupplierPlanCatalog = Record<SupplierPlan, SupplierPlanCatalogEntry>;

/**
 * Điều kiện chung cho bài giới thiệu doanh nghiệp (chủ sàn chốt 25/11/2026). Đổi từ "N bài mỗi tháng"
 * sang "tối đa N bài mỗi kỳ 6 tháng, khi có nội dung mới": doanh nghiệp không đủ chuyện mới cho mỗi
 * tháng, bài lặp lại giữa các nhà cung cấp cùng ngành, và viết hàng loạt có rủi ro SEO cho cả tên miền.
 * Bài trên website riêng của doanh nghiệp không còn nằm trong gói (là dịch vụ mua thêm).
 */
const ARTICLE_TERMS = "Bài viết dựa trên nội dung mới có thật (sản phẩm, chứng nhận, nhà máy, mùa vụ, đơn hàng đã xuất); "
  + "không cộng dồn sang kỳ sau; Vexim biên tập và có thể từ chối nội dung trùng lặp hoặc chưa kiểm chứng";

export const DEFAULT_PLAN_CATALOG: SupplierPlanCatalog = {
  basic: { plan: "basic", name: "Basic", summary: "Miễn phí", maxProducts: 10, richContent: false, videoMinutes: 0, instantAlertsPerDay: 0, prices: [],
    features: ["Đăng tối đa 10 sản phẩm", "Ảnh sản phẩm và mô tả bằng chữ; không có video và nội dung A+", "Hồ sơ nhà cung cấp cơ bản trên nền tảng",
      "Sản phẩm mới hoặc vừa cập nhật có thể xuất hiện trong thư tuần gửi người mua cùng ngành hàng"] },
  premium: { plan: "premium", name: "Premium", summary: "", maxProducts: 50, richContent: true, videoMinutes: 60, instantAlertsPerDay: 3,
    prices: [{ months: 3, price_vnd: 1_399_000 }, { months: 6, price_vnd: 2_499_000 }],
    features: ["Đăng tối đa 50 sản phẩm, có video sản phẩm và nội dung A+ (ảnh, video)",
      "Tối đa 1 bài giới thiệu doanh nghiệp bằng tiếng Anh trên website Vexim Trade trong mỗi kỳ 6 tháng, viết từ tư liệu doanh nghiệp cung cấp",
      "Được nêu tên trong các bài hướng dẫn theo ngành hàng do Vexim Trade biên soạn, khi doanh nghiệp có sản phẩm phù hợp",
      "Nhận email ngay khi Vexim duyệt RFQ chung đúng ngành (số email mỗi ngày theo gói)",
      "Sản phẩm mới hoặc vừa cập nhật được ưu tiên trong thư tuần gửi người mua (sau gói Pro)",
      "Nhân viên Vexim tư vấn tối ưu gian hàng và hồ sơ năng lực",
      "Dùng thử 15 ngày cho khách hàng đã dùng dịch vụ FDA/GACC của Vexim Global",
      ARTICLE_TERMS] },
  pro: { plan: "pro", name: "Pro", summary: "", maxProducts: null, richContent: true, videoMinutes: 180, instantAlertsPerDay: 10,
    prices: [{ months: 3, price_vnd: 1_999_000 }, { months: 6, price_vnd: 3_499_000 }],
    features: ["Đăng không giới hạn sản phẩm, có video sản phẩm và nội dung A+ (ảnh, video)",
      "Tối đa 3 bài giới thiệu doanh nghiệp bằng tiếng Anh trên website Vexim Trade trong mỗi kỳ 6 tháng, viết từ tư liệu doanh nghiệp cung cấp",
      "Được giới thiệu nổi bật (ảnh, tên, đường dẫn gian hàng) trong các bài hướng dẫn theo ngành hàng do Vexim Trade biên soạn",
      "Giới thiệu nổi bật trong thư tuần Vexim Trade gửi người mua quốc tế đã xác minh, quan tâm đúng ngành hàng của doanh nghiệp (luân phiên giữa các nhà cung cấp gói Pro)",
      "Nhận email ngay khi Vexim duyệt RFQ chung đúng ngành (số email mỗi ngày theo gói)",
      "Sản phẩm mới hoặc vừa cập nhật được xếp đầu trong thư tuần gửi người mua",
      "Ưu tiên xếp lịch viết bài trước gói Premium",
      "Nhân viên Vexim tư vấn tối ưu gian hàng và hồ sơ năng lực",
      "Tặng Gói 1 · Website Health Check (khám website tổng thể) khi mua gói 6 tháng",
      ARTICLE_TERMS] },
};

/** Dòng CRM ghi điều gói KHÔNG có ("Không bao gồm …"): hiện dấu gạch thay vì dấu tích. */
export function isExcludedPlanFeature(line: string): boolean {
  return /^không bao gồm/i.test(line.trim());
}

/** "1.399.000₫" */
export function formatVnd(value: number): string {
  return `${Math.round(value).toLocaleString("vi-VN")}₫`;
}

export const SUPPLIER_PLAN_LABELS: Record<SupplierPlan, string> = {
  basic: "Basic",
  premium: "Premium",
  pro: "Pro",
};

export function isSupplierPlan(value: unknown): value is SupplierPlan {
  return typeof value === "string" && (SUPPLIER_PLANS as readonly string[]).includes(value);
}

/** Gói đang có hiệu lực: giá trị lạ hoặc gói trả phí đã hết hạn đều là Basic. */
export function effectiveSupplierPlan(
  supplier: { plan?: string | null; plan_expires_at?: string | null },
  now: Date = new Date(),
): SupplierPlan {
  const plan = isSupplierPlan(supplier.plan) ? supplier.plan : "basic";
  if (plan === "basic") return "basic";
  const expires = supplier.plan_expires_at ? new Date(supplier.plan_expires_at) : null;
  if (expires && Number.isFinite(expires.getTime()) && expires.getTime() <= now.getTime()) return "basic";
  return plan;
}

/**
 * Quyền của gói đang có hiệu lực. Truyền `catalog` (đọc từ CRM) để số sản phẩm và quyền
 * nội dung A+ theo đúng bảng gói hiện hành; thiếu thì dùng giá trị mặc định.
 */
export function supplierPlanRules(
  supplier: { plan?: string | null; plan_expires_at?: string | null },
  now: Date = new Date(),
  catalog?: SupplierPlanCatalog | null,
): SupplierPlanRules & { plan: SupplierPlan } {
  const plan = effectiveSupplierPlan(supplier, now);
  const entry = catalog?.[plan];
  return { plan, ...SUPPLIER_PLAN_RULES[plan], ...(entry ? { maxProducts: entry.maxProducts, richContent: entry.richContent, video: entry.richContent } : {}) };
}

/** Còn thêm được sản phẩm mới không (đếm mọi sản phẩm của nhà cung cấp, kể cả bản nháp). */
export function canAddSupplierProduct(
  supplier: { plan?: string | null; plan_expires_at?: string | null },
  productCount: number,
  now: Date = new Date(),
  catalog?: SupplierPlanCatalog | null,
): boolean {
  const max = supplierPlanRules(supplier, now, catalog).maxProducts;
  return max === null || productCount < max;
}

/** Lỗi do trigger CSDL trả về khi vượt giới hạn gói. */
export function isProductLimitError(error: unknown): boolean {
  const text = error instanceof Error ? error.message : typeof error === "string" ? error : JSON.stringify(error ?? "");
  return /supplier_product_limit_reached/.test(text);
}

/** Hạn mức lượt giữ chỗ báo giá trong tháng theo gói đang hiệu lực; null là không giới hạn. */
export function monthlyQuoteSlotLimit(
  supplier: { plan?: string | null; plan_expires_at?: string | null },
  catalog: SupplierPlanCatalog | null | undefined,
  now: Date = new Date(),
): number | null {
  const limit = catalog?.[effectiveSupplierPlan(supplier, now)]?.quoteSlotsPerMonth;
  return typeof limit === "number" && Number.isInteger(limit) && limit >= 0 ? limit : null;
}

/**
 * Số email RFQ chung gửi ngay mỗi ngày cho nhà cung cấp này, theo gói đang hiệu lực (gói hết hạn là Basic → 0).
 * Thiếu bảng gói thì dùng giá trị mặc định của gói đó.
 */
export function instantAlertsPerDayFor(
  supplier: { plan?: string | null; plan_expires_at?: string | null },
  catalog: SupplierPlanCatalog | null | undefined,
  now: Date = new Date(),
): number {
  const plan = effectiveSupplierPlan(supplier, now);
  const value = catalog?.[plan]?.instantAlertsPerDay ?? DEFAULT_PLAN_CATALOG[plan].instantAlertsPerDay;
  return Number.isInteger(value) && value >= 0 ? value : 0;
}
