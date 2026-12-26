"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { PUBLISHED_POSTS_TAG } from "@/lib/blog/queries";

import { getStore } from "@/lib/db";
import { getSession, guard } from "@/lib/auth/session";
import { buildPostPayload, ensureUniqueSlug, slugify } from "@/lib/blog/post-payload";
import { gateNextStep, type GateStep } from "@/lib/content-studio/editorial-rules";
import { publishGateForSave } from "@/lib/content-studio/editorial-service";
import type { Post, PostInput } from "@/lib/types";
import { notifyIndexNow } from "@/lib/seo/indexnow";
import { blogPostPath, getBlogCategory } from "@/lib/blog/blog-categories";

export type BlogActionResult = { ok: true; post: Post } | { ok: false; message: string; next?: GateStep };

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

/**
 * Ghi ảnh chụp bài sau mỗi lần lưu để xem lại lịch sử. Lỗi ghi lịch sử không chặn việc lưu bài
 * (bài cũ và bài mới vẫn hoạt động khi chưa cập nhật CSDL), nhưng được ghi nhật ký máy chủ.
 */
async function recordRevision(
  store: ReturnType<typeof getStore>,
  post: Post,
  reason: "create" | "update" | "publish",
  actor: string | null,
) {
  try {
    await store.createPostRevision({
      post_id: post.id,
      created_by: actor,
      reason,
      status: post.status,
      title: post.title,
      excerpt: post.excerpt,
      content: post.content,
      category: post.category,
    });
  } catch {
    console.error("[blog] không ghi được lịch sử chỉnh sửa bài viết");
  }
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
      const session = await getSession();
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
        origin: "manual",
        created_by: session?.name ?? null,
        updated_by: session?.name ?? null,
        published_by: status === "published" ? session?.name ?? null : null,
      };
      const post = await store.createPost(input);
      await recordRevision(store, post, "create", session?.name ?? null);
      refreshPublicPages(post);
      if (post.status === "published") notifyIndexNow(indexNowPaths(post));
      return { ok: true, post };
    }

    const current = await store.getPost(id);
    if (!current) return { ok: false, message: "Không tìm thấy bài viết." };
    // Bài do AI soạn: nội dung sẽ lưu (không phải dữ liệu form) phải khớp lần kiểm duyệt và xác nhận của người.
    if (current.origin === "ai" && (built.payload.status ?? current.status) === "published") {
      // Đăng bài AI cần quyền xuất bản riêng, ngoài quyền biên tập.
      const publishGate = await guard("blog.publish");
      if (publishGate) return { ok: false, message: "Bạn không có quyền đăng bài này. Nhờ người có quyền xuất bản." };
      const gate = await publishGateForSave(current, { ...current, ...(built.payload as Partial<typeof current>) } as typeof current);
      if (gate) return { ok: false, message: gate, next: gateNextStep(gate) };
    }

    const patch: Partial<PostInput> = { ...built.payload } as Partial<PostInput>;
    if ("slug" in built.payload || "title" in built.payload) {
      const baseSlug = String(built.payload.slug ?? "") || slugify(String(built.payload.title ?? current.title));
      patch.slug = await ensureUniqueSlug(store, baseSlug, id);
    }
    // Lần đầu xuất bản thì ghi ngày xuất bản; các lần sau giữ nguyên
    if (status === "published" && !current.published_at) {
      patch.published_at = new Date().toISOString();
    }
    if (status === "draft") patch.published_at = current.published_at;

    const session = await getSession();
    patch.updated_by = session?.name ?? null;
    // Người đăng là người thực hiện lần chuyển sang đã đăng; các lần sau giữ nguyên.
    if (status === "published" && !current.published_at) patch.published_by = session?.name ?? null;
    const post = await store.updatePost(id, patch);
    await recordRevision(store, post, status === "published" && !current.published_at ? "publish" : "update", session?.name ?? null);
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
  const store = getStore();
  try {
    const current = await store.getPost(id);
    await store.deletePost(id);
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
