/**
 * Chủ đề bài hướng dẫn nhà cung cấp (nguồn duy nhất). Thêm chủ đề mới ở đây; mã lưu trong
 * cột `supplier_guides.topic`, không đổi mã cũ để bài đã đăng không mất chủ đề.
 */
import type { VeximIconName } from "@/components/brand/vexim-icons";

export interface GuideTopic {
  slug: string;
  /** Biểu tượng nghiệp vụ đã duyệt (hướng 02, docs/brand-identity.md) cho bìa thẻ và lộ trình. */
  icon: VeximIconName;
  label: { vi: string; en: string };
  description: { vi: string; en: string };
}

export const GUIDE_TOPICS: GuideTopic[] = [
  { slug: "bat-dau", icon: "account", label: { vi: "Bắt đầu", en: "Getting started" },
    description: { vi: "Điền hồ sơ doanh nghiệp và những việc nên làm trong tuần đầu.", en: "Your company profile and what to do in the first week." } },
  { slug: "ho-so-xac-minh", icon: "inspection", label: { vi: "Xác thực", en: "Verification" },
    description: { vi: "Xác thực doanh nghiệp, lịch sử xuất khẩu, nhà máy và chứng nhận.", en: "Business, export history, factory and certificate verification." } },
  { slug: "san-pham", icon: "samples", label: { vi: "Đăng sản phẩm", en: "Listing products" },
    description: { vi: "Đăng sản phẩm, chụp ảnh, nhập bảng giá và làm nội dung A+.", en: "List products, take photos, set prices and build A+ content." } },
  { slug: "bao-gia", icon: "sourcing-request", label: { vi: "Yêu cầu báo giá", en: "Quote requests" },
    description: { vi: "Đọc yêu cầu, gửi báo giá và trao đổi với người mua.", en: "Read requests, send quotes and talk with buyers." } },
  { slug: "goi-dich-vu", icon: "platform-support", label: { vi: "Gói dịch vụ & quảng bá", en: "Plans & promotion" },
    description: { vi: "Quyền lợi từng gói, đẩy sản phẩm và số liệu lượt xem.", en: "Plan benefits, product boosts and view statistics." } },
];

/**
 * Bài cho nhân viên Vexim: cùng bảng, chỉ đọc được trong CRM (/crm/huong-dan). Không nằm trong
 * GUIDE_TOPICS nên cổng nhà cung cấp không bao giờ hiện bài này.
 */
export const STAFF_GUIDE_TOPIC = "nhan-vien";
export const STAFF_GUIDE_LABEL = "Cho nhân viên Vexim";
export const STAFF_EXCEL_IMPORT_GUIDE = "nhan-vien-nhap-san-pham-tu-excel";

export const GUIDE_TOPIC_SLUGS = GUIDE_TOPICS.map((topic) => topic.slug);
export const DEFAULT_GUIDE_TOPIC = GUIDE_TOPICS[0].slug;

export function guideTopic(slug: string): GuideTopic | null {
  return GUIDE_TOPICS.find((topic) => topic.slug === slug) ?? null;
}

/** Slug các bài gắn với từng trang, để dòng "Hướng dẫn:" đưa đúng bài lên đầu. */
export const DOCUMENTS_GUIDE = "chuan-bi-giay-to-xac-minh";
export const FACTORY_GUIDE = "dat-lich-xac-minh-nha-may";
export const EXCEL_IMPORT_GUIDE = "nhap-san-pham-tu-excel";
export const EXPORT_GUIDE = "xac-thuc-lich-su-xuat-khau";
