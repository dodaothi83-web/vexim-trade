import { notFound, redirect } from "next/navigation";

import { GuideEditor } from "@/components/guides/guide-editor";
import { PageHeader } from "@/components/page-header";
import { requirePagePermission } from "@/lib/auth/session";
import { getStore } from "@/lib/db";
import { MANAGED_GUIDE } from "@/lib/guides/buyer-pages";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sửa trang cho người mua" };

/** Mở trang người mua để sửa: đã có bài thì sửa bài đó, chưa có thì bắt đầu từ nội dung mặc định. */
export default async function EditBuyerGuidePage({ params }: { params: Promise<{ lang: string }> }) {
  await requirePagePermission("blog.manage");
  const { lang } = await params;
  if (lang !== "en" && lang !== "vi") notFound();
  const draft = MANAGED_GUIDE[lang];
  const existing = await getStore().getSupplierGuideBySlug(draft.slug);
  if (existing) redirect(`/crm/guides/${existing.id}`);
  return (
    <div>
      <PageHeader title="Sửa trang cho người mua" sub="Đang mở nội dung mặc định. Bấm Xuất bản để thay bằng bản của bạn." />
      <GuideEditor guide={null} draft={draft} />
    </div>
  );
}
