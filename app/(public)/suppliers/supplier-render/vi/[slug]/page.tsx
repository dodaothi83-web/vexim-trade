import type { Metadata } from "next";

import { SupplierProfileView, supplierProfileMetadata } from "../../../[slug]/supplier-profile-view";

/**
 * Bản tiếng Việt dựng sẵn (ISR) của trang hồ sơ nhà cung cấp. Người dùng không thấy URL này:
 * middleware.ts viết lại /suppliers/<slug>?lang=vi sang đây, URL trên trình duyệt giữ nguyên
 * (lib/public/supplier-route.ts). Cùng thân trang và chu kỳ làm mới với bản tiếng Anh.
 */
export const revalidate = 3600;

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  return [];
}

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  return supplierProfileMetadata((await params).slug, "vi");
}

export default async function SupplierProfileVi({ params }: PageProps) {
  return <SupplierProfileView slug={(await params).slug} lang="vi" />;
}
