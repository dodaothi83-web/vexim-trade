import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { Breadcrumbs, formatDate } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { hasPermission } from "@/lib/auth/permissions";
import { blocksToHTML } from "@/lib/blocks-to-html";
import { normalizeBlocksFromStorage } from "@/lib/blog/blocks-from-storage";
import { getStore } from "@/lib/db";
import { requireStaffGuideReader, toGuideCard } from "@/lib/guides/portal";
import { STAFF_GUIDE_TOPIC, guideTopic } from "@/lib/guides/topics";

export const dynamic = "force-dynamic";

/** Trang cho người mua nằm chung bảng nhưng có địa chỉ công khai riêng, không mở ở đây. */
const readGuide = cache(async (slug: string) => {
  const guide = await getStore().getSupplierGuideBySlug(slug, { publishedOnly: true });
  return guide && (guide.topic === STAFF_GUIDE_TOPIC || guideTopic(guide.topic)) ? guide : null;
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const guide = await readGuide(decodeURIComponent((await params).slug)).catch(() => null);
  return { title: guide?.topic === STAFF_GUIDE_TOPIC ? guide.title : "Hướng dẫn", robots: { index: false, follow: false } };
}

export default async function StaffGuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const session = await requireStaffGuideReader();
  const guide = await readGuide(decodeURIComponent((await params).slug));
  if (!guide) notFound();
  const forStaff = guide.topic === STAFF_GUIDE_TOPIC;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        breadcrumbs={<Breadcrumbs items={[{ label: "Hướng dẫn", href: "/crm/huong-dan" }, { label: guide.title }]} />}
        title={guide.title}
        sub={`${toGuideCard(guide).minutes} phút đọc. Cập nhật ${formatDate(guide.updated_at)}`}
        actions={hasPermission(session.role, "blog.manage") ? <Link href={`/crm/guides/${guide.id}`} className="btn btn-soft">Sửa bài</Link> : undefined}
      />
      {!forStaff && <p className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
        Bài này viết cho nhà cung cấp. Các bước trong CRM có thể khác.
      </p>}
      {guide.summary && <p className="mb-4 text-[15px] leading-relaxed text-ink-600">{guide.summary}</p>}
      <article className="card px-5 py-6 sm:px-8 [&_h2]:!text-2xl [&_h3]:!text-xl"
        dangerouslySetInnerHTML={{ __html: blocksToHTML(normalizeBlocksFromStorage(guide.content)) }} />
    </div>
  );
}
