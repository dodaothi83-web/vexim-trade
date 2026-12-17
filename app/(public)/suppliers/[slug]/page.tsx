import type { Metadata } from "next";

import { SupplierProfileView, supplierProfileMetadata } from "./supplier-profile-view";

/**
 * Trang dựng sẵn (ISR) phục vụ từ CDN thay vì render lại mỗi lượt xem (từng là force-dynamic chỉ
 * vì đọc hai cookie phiên). Bản này KHÔNG đọc cookie/phiên — đọc là Next.js buộc render động:
 *  - Đếm lượt xem: beacon gửi id + slug nhà cung cấp; /api/public/traffic tự tra lại hồ sơ
 *    (đã công khai, đúng slug, không phải hồ sơ thử) và tự bỏ qua người có phiên nhân viên/NCC.
 *    Không nhúng mã ký có hạn vào HTML vì HTML được giữ trong cache.
 *  - Nút tải báo cáo nhà máy tự biết người mua đã đăng nhập hay chưa ở trình duyệt
 *    (useBuyerEnquiryAuth); API báo cáo vẫn bắt buộc đăng nhập.
 * Làm mới mỗi giờ và ngay khi CRM/cổng NCC gọi revalidatePath("/suppliers/<slug>").
 * Bản tiếng Việt (?lang=vi) là route riêng supplier-render/vi/[slug] (lib/public/supplier-route.ts).
 */
// 1 giờ (chủ dự án duyệt 24/11/2026); NCC/nhân viên sửa thì làm mới ngay (revalidatePath/Tag).
export const revalidate = 3600;

/** Không dựng sẵn lúc build (cần CSDL): mỗi hồ sơ được dựng ở lượt xem đầu rồi giữ trong cache. */
export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  return [];
}

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  return supplierProfileMetadata((await params).slug, "en");
}

export default async function SupplierProfile({ params }: PageProps) {
  return <SupplierProfileView slug={(await params).slug} lang="en" />;
}
