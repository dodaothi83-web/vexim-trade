import type { Post } from "@/lib/types";

/**
 * Quy tắc xuất bản và lịch sử phiên bản cho bài viết (file thuần, kiểm thử được).
 *
 * - Bài do người viết (origin vắng hoặc "human"): giữ nguyên luồng cũ, ai có blog.manage đều đăng được.
 * - Bài do AI tạo (origin "ai"): chỉ con người đăng được. Khi cấu hình bật "tách người xuất bản",
 *   người đăng phải khác người sửa nháp cuối và lần đăng không được sửa nội dung cùng lúc.
 *   Mặc định tắt để một quản trị viên vẫn tự duyệt và đăng được.
 */

export interface PublishActor {
  id: string;
  type: "human" | "ai" | "system";
}

/** Các trường nội dung: đổi một trong số này là "sửa bài". */
export const CONTENT_FIELDS = [
  "title", "slug", "excerpt", "content", "category", "featured_image", "featured_image_alt",
  "meta_title", "meta_description", "focus_keyword", "author_name", "reviewer_name", "related_categories",
] as const;

export function isAiPost(post: Pick<Post, "origin"> | null | undefined): boolean {
  return post?.origin === "ai";
}

function same(a: unknown, b: unknown): boolean {
  const norm = (v: unknown) => (v === undefined || v === "" ? null : v);
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/** Lần lưu có đổi nội dung so với bản hiện tại không. */
export function changesContent(current: Partial<Post>, patch: Record<string, unknown>): boolean {
  return CONTENT_FIELDS.some((field) => field in patch && !same(patch[field], current[field]));
}

/**
 * Trả về lý do từ chối, hoặc null nếu được xuất bản. Chỉ gọi khi bài đang chuyển sang published.
 */
export function publishBlockReason(input: {
  current: Pick<Post, "origin" | "created_by" | "updated_by"> & Partial<Post>;
  patch: Record<string, unknown>;
  actor: PublishActor;
  requireSeparatePublisher: boolean;
}): string | null {
  if (!isAiPost(input.current)) return null;
  if (input.actor.type !== "human" || !input.actor.id) {
    return "Bài do AI tạo chỉ được xuất bản bởi một nhân viên đã đăng nhập.";
  }
  if (input.requireSeparatePublisher) {
    if (input.current.updated_by && input.current.updated_by === input.actor.id) {
      return "Cấu hình yêu cầu người xuất bản khác người sửa nháp cuối. Hãy nhờ một biên tập viên khác duyệt và đăng.";
    }
    if (changesContent(input.current, input.patch)) {
      return "Cấu hình yêu cầu tách người xuất bản: hãy lưu bản nháp trước, người khác duyệt rồi mới đăng.";
    }
  }
  return null;
}

export type RevisionReason = "create" | "update" | "publish" | "unpublish";

export function revisionReason(before: Pick<Post, "status"> | null, after: Pick<Post, "status">): RevisionReason {
  if (!before) return after.status === "published" ? "publish" : "create";
  if (before.status !== "published" && after.status === "published") return "publish";
  if (before.status === "published" && after.status !== "published") return "unpublish";
  return "update";
}

/** Ảnh chụp nội dung bài để lưu phiên bản (không gồm id/thời gian, không gồm ai_review). */
export function revisionSnapshot(post: Post): Record<string, unknown> {
  const snapshot: Record<string, unknown> = {};
  for (const field of [...CONTENT_FIELDS, "status", "published_at"] as const) snapshot[field] = post[field as keyof Post] ?? null;
  snapshot.origin = post.origin ?? "human";
  return snapshot;
}

/** Dữ liệu ngắn gọn cho audit_log: không chép nội dung bài. */
export function auditSummary(post: Pick<Post, "title" | "slug" | "status" | "category"> | null): Record<string, unknown> | null {
  return post ? { title: post.title, slug: post.slug, status: post.status, category: post.category } : null;
}
