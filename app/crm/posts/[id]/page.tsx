import { notFound } from "next/navigation";

import { getStore } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { PageHeader } from "@/components/page-header";
import { PostEditor } from "@/components/blog/post-editor";
import { listNewsRefsForSeo } from "@/lib/blog/queries";
import { RevisionHistory } from "@/components/content-studio/revision-history";
import { EditorialReviewPanel } from "@/components/content-studio/editorial-review-panel";
import { buildEditorialPanelData } from "@/lib/content-studio/editorial-panel-data";

export const dynamic = "force-dynamic";
/** Kiểm tra và viết lại bằng AI cần lâu hơn mặc định. */
export const maxDuration = 300;

/** Ngành lớn đang đăng, để gắn bài viết với ngành hàng. */
async function loadProductCategories() {
  const all = await getStore().listCategories({ publishedOnly: true }).catch(() => []);
  return all.filter((c) => !c.parent_id && c.status === "published" && c.is_published)
    .map((c) => ({ id: c.id, name: c.name_i18n?.vi || c.name_i18n?.en || c.slug }));
}

export const metadata = { title: "Sửa bài viết" };

export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePagePermission("blog.manage");

  const { id } = await params;
  const post = await getStore().getPost(id);
  if (!post) notFound();
  const [otherPosts, productCategories, panel] = await Promise.all([
    listNewsRefsForSeo(),
    loadProductCategories(),
    post.origin === "ai" ? buildEditorialPanelData(post, getStore()) : Promise.resolve(null),
  ]);

  return (
    <div>
      <PageHeader title="Sửa bài viết" sub={`Cập nhật lần cuối: ${new Date(post.updated_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`} />
      <PostEditor post={post} otherPosts={otherPosts} productCategories={productCategories} />
      {panel && <EditorialReviewPanel data={panel} canExpert={hasPermission(session.role, "blog.expert_review")} />}
      <RevisionHistory postId={post.id} />
    </div>
  );
}
