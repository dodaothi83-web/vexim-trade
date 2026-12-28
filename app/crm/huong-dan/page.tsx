import Link from "next/link";

import { Card, EmptyState } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { listPublishedGuidesByTopic, readPublishedGuides, requireStaffGuideReader, toGuideCard, type GuideCard } from "@/lib/guides/portal";
import { STAFF_GUIDE_LABEL, STAFF_GUIDE_TOPIC } from "@/lib/guides/topics";

export const dynamic = "force-dynamic";

export const metadata = { title: "Hướng dẫn", robots: { index: false, follow: false } };

/** Trang đọc hướng dẫn cho mọi nhân viên. Soạn và sửa bài ở /crm/guides. */
export default async function StaffGuidesPage() {
  await requireStaffGuideReader();
  const [groups, published] = await Promise.all([listPublishedGuidesByTopic(), readPublishedGuides()]);
  const staff = published.filter((guide) => guide.topic === STAFF_GUIDE_TOPIC)
    .sort((a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title, "vi")).map(toGuideCard);

  return (
    <div>
      <PageHeader title="Hướng dẫn" sub="Bài cho nhân viên và các bài nhà cung cấp đang đọc." />
      {groups === null ? (
        <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
          Chưa tải được bài hướng dẫn. Hãy tải lại trang.
        </p>
      ) : !staff.length && !groups.length ? (
        <EmptyState icon={null} title="Chưa có bài hướng dẫn" sub="Bài đã xuất bản sẽ hiện ở đây." />
      ) : (
        <div className="space-y-6">
          {staff.length > 0 && <GuideList id="staff" title={STAFF_GUIDE_LABEL} guides={staff} />}
          {groups.map(({ topic, guides }) => (
            <GuideList key={topic.slug} id={topic.slug} title={`Cho nhà cung cấp: ${topic.label.vi}`} guides={guides} />
          ))}
        </div>
      )}
    </div>
  );
}

function GuideList({ id, title, guides }: { id: string; title: string; guides: GuideCard[] }) {
  return <section aria-labelledby={`guides-${id}`}>
    <h2 id={`guides-${id}`} className="mb-2 text-[13px] font-bold text-ink-900">{title}</h2>
    <Card className="divide-y divide-ink-100 p-0">
      {guides.map((guide) => (
        <Link key={guide.id} href={`/crm/huong-dan/${encodeURIComponent(guide.slug)}`}
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-[13px] hover:bg-ink-50">
          <span className="min-w-0">
            <span className="font-semibold text-ink-900">{guide.title}</span>
            {guide.summary && <span className="mt-0.5 block text-[12px] text-ink-500">{guide.summary}</span>}
          </span>
          <span className="shrink-0 text-[12px] text-ink-500">{guide.minutes} phút đọc</span>
        </Link>
      ))}
    </Card>
  </section>;
}
