import Link from "next/link";
import { BookOpen } from "lucide-react";

import { readPublishedGuides } from "@/lib/guides/portal";

/** Dòng "Hướng dẫn:" trong CRM. Mở tab mới để không mất dữ liệu đang nhập; bài chưa đăng thì không hiện. */
export async function StaffGuideHint({ slug }: { slug: string }) {
  const guide = (await readPublishedGuides()).find((row) => row.slug === slug);
  if (!guide) return null;
  return <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
    <span className="inline-flex items-center gap-1.5 font-semibold text-ink-600">
      <BookOpen className="size-3.5 text-brand-700" aria-hidden="true" />Hướng dẫn:
    </span>
    <Link href={`/crm/huong-dan/${encodeURIComponent(guide.slug)}`} target="_blank"
      className="font-medium text-brand-700 underline decoration-brand-200 underline-offset-2 hover:decoration-brand-600">{guide.title}</Link>
  </p>;
}
