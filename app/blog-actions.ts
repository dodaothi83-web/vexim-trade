"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { PUBLISHED_POSTS_TAG } from "@/lib/blog/queries";

import { getStore } from "@/lib/db";
import { getSession, guard } from "@/lib/auth/session";
import { buildPostPayload, ensureUniqueSlug, slugify } from "@/lib/blog/post-payload";
import type { Post, PostInput } from "@/lib/types";
import { notifyIndexNow } from "@/lib/seo/indexnow";
import { blogPostPath, getBlogCategory } from "@/lib/blog/blog-categories";
import { isAiPost, publishBlockReason } from "@/lib/blog/post-governance";
import { recordPostAttribution, recordPostAudit, recordPostRevision } from "@/lib/blog/post-history";
import { readSeoSettings } from "@/lib/seo-agent/store";

export type BlogActionResult = { ok: true; post: Post } | { ok: false; message: string };

/** Xuất bản cần nội dung thực sự, tránh đăng bài rỗng (đồng bộ với module gốc) */
const MIN_PUBLISH_CHARS = 50;

function refreshPublicPages(post?: { slug: string; category: string } | null) {
  // Danh sách bài đã đăng được cache 1 giờ (lib/blog/queries.ts): xoá ngay để bài mới hiện liền.
  revalidateTag(PUBLISHED_POSTS_TAG, { expire: 0 });
  revalidatePath("/blog");
  revalidatePath("/blog/xuat-khau");
  revalidatePath("/sitemap.xml");
  if (post) revalidatePath(blogPostPath(post));
}

/** Đường dẫn gửi IndexNow cho một bài: trang bài và trang danh sách của đúng mục. */
function indexNowPaths(post: { slug: string; category: string }): string[] {
  return [blogPostPath(post), getBlogCategory(post.category)?.basePath ?? "/blog"];
}

/**
 * Tạo hoặc sửa bài viết. Chỉ người có quyền blog.manage.
 * Dữ liệu đi qua whitelist buildPostPayload trước khi ghi.
 */
export async function savePostAction(
  id: string | null,
  body: Record<string, unknown>,
): Promise<BlogActionResult> {
  const gate = await guard("blog.manage");
  if (gate) return gate;
  const session = await getSession();
  if (!session) return { ok: false, message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." };
  const actor = { id: session.uid, type: "human" as const };

  const store = getStore();
  const built = buildPostPayload(body, { partial: id !== null });
  if (built.errors.length > 0) return { ok: false, message: built.errors.join(". ") };

  const status = built.payload.status === "published" ? "published" : "draft";
  if (status === "published" && built.plainTextLength < MIN_PUBLISH_CHARS) {
    return {
      ok: false,
      message: `Nội dung quá ngắn để xuất bản (cần tối thiểu ${MIN_PUBLISH_CHARS} ký tự)`,
    };
  }

  try {
    if (id === null) {
      const title = String(built.payload.title ?? "");
      const baseSlug = String(built.payload.slug ?? "") || slugify(title);
      const slug = await ensureUniqueSlug(store, baseSlug);
      // Không điền tác giả thì ghi người đang đăng nhập (không dùng tên giả)
      const input: PostInput = {
        title,
        slug,
        excerpt: String(built.payload.excerpt ?? "") || null,
        content: String(built.payload.content ?? "[]"),
        category: String(built.payload.category ?? ""),
        featured_image: String(built.payload.featured_image ?? "") || null,
        featured_image_alt: String(built.payload.featured_image_alt ?? "") || null,
        meta_title: String(built.payload.meta_title ?? "") || null,
        meta_description: String(built.payload.meta_description ?? "") || null,
        focus_keyword: String(built.payload.focus_keyword ?? "") || null,
        author_name: String(built.payload.author_name ?? "") || session?.name || null,
        reviewer_name: String(built.payload.reviewer_name ?? "") || null,
        status,
        published_at: status === "published" ? new Date().toISOString() : null,
      };
      const post = await store.createPost(input);
      // Lịch sử & người tạo: chỉ ghi được sau khi chạy migration AI SEO; lỗi không chặn việc lưu.
      await recordPostAttribution(post.id, {
        created_by: session.uid, updated_by: session.uid,
        ...(post.status === "published" ? { published_by: session.uid } : {}),
      });
      await recordPostRevision(null, post, actor);
      await recordPostAudit(post.status === "published" ? "post.published" : "post.created", null, post, { id: session.uid, email: session.email });
      refreshPublicPages(post);
      if (post.status === "published") notifyIndexNow(indexNowPaths(post));
      return { ok: true, post };
    }

    const current = await store.getPost(id);
    if (!current) return { ok: false, message: "Không tìm thấy bài viết." };

    const patch: Partial<PostInput> = { ...built.payload } as Partial<PostInput>;
    const publishing = status === "published" && current.status !== "published";
    if (publishing && isAiPost(current)) {
      // Bài AI không tự đăng: phải là nhân viên, và theo cấu hình tách người xuất bản (nếu bật).
      const { settings } = await readSeoSettings();
      const blocked = publishBlockReason({
        current, patch: built.payload as Record<string, unknown>, actor,
        requireSeparatePublisher: settings.require_separate_publisher,
      });
      if (blocked) return { ok: false, message: blocked };
      // Cột đã tồn tại (bài có origin): ghi người xuất bản cùng lần cập nhật để qua chốt chặn ở database.
      patch.published_by = session.uid;
      patch.updated_by = session.uid;
    }
    if ("slug" in built.payload || "title" in built.payload) {
      const baseSlug = String(built.payload.slug ?? "") || slugify(String(built.payload.title ?? current.title));
      patch.slug = await ensureUniqueSlug(store, baseSlug, id);
    }
    // Lần đầu xuất bản thì ghi ngày xuất bản; các lần sau giữ nguyên
    if (status === "published" && !current.published_at) {
      patch.published_at = new Date().toISOString();
    }
    if (status === "draft") patch.published_at = current.published_at;

    const post = await store.updatePost(id, patch);
    if (!isAiPost(current)) {
      await recordPostAttribution(post.id, { updated_by: session.uid, ...(publishing ? { published_by: session.uid } : {}) });
    } else if (!publishing) {
      await recordPostAttribution(post.id, { updated_by: session.uid });
    }
    await recordPostRevision(current, post, actor);
    const action = publishing ? "post.published" : current.status === "published" && post.status !== "published" ? "post.unpublished" : "post.updated";
    await recordPostAudit(action, current, post, { id: session.uid, email: session.email });
    refreshPublicPages(current);
    refreshPublicPages(post);
    if (post.status === "published" || current.status === "published") {
      notifyIndexNow([...indexNowPaths(post), ...(blogPostPath(current) !== blogPostPath(post) ? indexNowPaths(current) : [])]);
    }
    return { ok: true, post };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Không lưu được bài viết.",
    };
  }
}

/** Xóa bài viết. Chỉ người có quyền blog.manage. */
export async function deletePostAction(id: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const gate = await guard("blog.manage");
  if (gate) return gate;
  const session = await getSession();
  const store = getStore();
  try {
    const current = await store.getPost(id);
    await store.deletePost(id);
    if (session && current) await recordPostAudit("post.deleted", current, null, { id: session.uid, email: session.email });
    refreshPublicPages(current);
    if (current?.status === "published") notifyIndexNow(indexNowPaths(current));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Không xóa được bài viết.",
    };
  }
}
