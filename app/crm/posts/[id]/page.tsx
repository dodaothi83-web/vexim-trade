import { notFound } from "next/navigation";

import { getStore } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth/session";
import { PageHeader } from "@/components/page-header";
import { PostEditor } from "@/components/blog/post-editor";
import { listNewsRefsForSeo } from "@/lib/blog/queries";
import { listPostRevisions } from "@/lib/blog/post-history";

export const dynamic = "force-dynamic";

/** Ngành lớn đang đăng, để gắn bài viết với ngành hàng. */
async function loadProductCategories() {
  const all = await getStore().listCategories({ publishedOnly: true }).catch(() => []);
  return all.filter((c) => !c.parent_id && c.status === "published" && c.is_published)
    .map((c) => ({ id: c.id, name: c.name_i18n?.vi || c.name_i18n?.en || c.slug }));
}

export const metadata = { title: "Sửa bài viết" };

export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePagePermission("blog.manage");

  const { id } = await params;
  const post = await getStore().getPost(id);
  if (!post) notFound();
  const [otherPosts, productCategories, revisions] = await Promise.all([
    listNewsRefsForSeo(), loadProductCategories(), listPostRevisions(id).catch(() => ({ rows: [], available: false })),
  ]);
  const reasonLabel: Record<string, string> = { create: "Tạo bài", update: "Sửa", publish: "Xuất bản", unpublish: "Gỡ xuất bản" };

  return (
    <div>
      <PageHeader title="Sửa bài viết" sub={`Cập nhật lần cuối: ${new Date(post.updated_at).toLocaleString("vi-VN")}`} />
      <PostEditor post={post} otherPosts={otherPosts} productCategories={productCategories} />
      {revisions.available && (
        <details className="mt-6 rounded-xl border border-ink-200 bg-white p-4 text-sm">
          <summary className="cursor-pointer font-semibold text-ink-800">Lịch sử phiên bản ({revisions.rows.length}{revisions.rows.length === 20 ? "+" : ""})</summary>
          {revisions.rows.length === 0
            ? <p className="mt-2 text-ink-500">Chưa có phiên bản nào. Phiên bản được ghi từ lần lưu tiếp theo.</p>
            : <ul className="mt-2 space-y-1 text-ink-700">{revisions.rows.map((r) => (
              <li key={r.revision_number} className="tabular-nums">
                #{r.revision_number} · {reasonLabel[r.change_reason ?? ""] ?? r.change_reason ?? "Sửa"} · {r.actor_type === "human" ? "Nhân viên" : r.actor_type === "ai" ? "AI" : "Hệ thống"} ·{" "}
                {new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" }).format(new Date(r.created_at))}
              </li>))}</ul>}
        </details>
      )}
    </div>
  );
}
