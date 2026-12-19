import "server-only";

import { getStore } from "@/lib/db";
import { getSupabaseClient } from "@/lib/db/supabase";
import { auditSummary, revisionReason, revisionSnapshot, type PublishActor } from "@/lib/blog/post-governance";
import { isMissingSchema, SEO_MIGRATION } from "@/lib/seo-agent/store";
import type { Post } from "@/lib/types";

/**
 * Lịch sử phiên bản + nhật ký thao tác cho bài viết.
 *
 * Mọi hàm ở đây là "best effort": lỗi (kể cả migration chưa chạy) chỉ ghi log, KHÔNG làm
 * hỏng việc lưu bài. Nhờ vậy luồng biên tập hiện tại chạy y như cũ trước khi áp dụng migration.
 */

let warnedMissing = false;
function warnMissing(what: string) {
  if (warnedMissing) return;
  warnedMissing = true;
  console.warn(`[blog] ${what} chưa hoạt động: cần chạy ${SEO_MIGRATION}.`);
}

/** Ghi người tạo / sửa / xuất bản vào các cột mới của posts (nếu đã có). */
export async function recordPostAttribution(postId: string, fields: { created_by?: string; updated_by?: string; published_by?: string }) {
  const db = getSupabaseClient();
  if (!db || Object.keys(fields).length === 0) return;
  try {
    const { error } = await db.from("posts").update(fields).eq("id", postId);
    if (error) {
      if (isMissingSchema(error)) warnMissing("Ghi người tạo/sửa/xuất bản");
      else console.error("[blog] attribution failed", error.message);
    }
  } catch (error) {
    console.error("[blog] attribution failed", (error as Error)?.message);
  }
}

export async function recordPostRevision(before: Post | null, after: Post, actor: PublishActor): Promise<number | null> {
  const db = getSupabaseClient();
  if (!db) return null;
  try {
    const { data, error } = await db.rpc("add_post_revision", {
      p_post_id: after.id,
      p_snapshot: revisionSnapshot(after),
      p_actor_id: actor.id,
      p_actor_type: actor.type,
      p_change_reason: revisionReason(before, after),
    });
    if (error) {
      if (isMissingSchema(error)) warnMissing("Lịch sử phiên bản bài viết");
      else console.error("[blog] revision failed", error.message);
      return null;
    }
    return typeof data === "number" ? data : null;
  } catch (error) {
    console.error("[blog] revision failed", (error as Error)?.message);
    return null;
  }
}

export async function recordPostAudit(action: string, before: Post | null, after: Post | null, actor: { id: string; email: string }) {
  const id = after?.id ?? before?.id;
  if (!id) return;
  try {
    await getStore().addAuditLog({
      actor_id: actor.id, actor_email: actor.email, entity: "post", entity_id: id, action,
      before: auditSummary(before), after: auditSummary(after),
    });
  } catch (error) {
    console.error("[blog] audit log failed", (error as Error)?.message);
  }
}

export interface PostRevisionRow {
  revision_number: number;
  actor_id: string | null;
  actor_type: "human" | "ai" | "system";
  change_reason: string | null;
  created_at: string;
}

export async function listPostRevisions(postId: string, limit = 20): Promise<{ rows: PostRevisionRow[]; available: boolean }> {
  const db = getSupabaseClient();
  if (!db) return { rows: [], available: false };
  const { data, error } = await db.from("post_revisions")
    .select("revision_number, actor_id, actor_type, change_reason, created_at")
    .eq("post_id", postId).order("revision_number", { ascending: false }).limit(limit);
  if (error) {
    if (!isMissingSchema(error)) console.error("[blog] list revisions failed", error.message);
    return { rows: [], available: false };
  }
  return { rows: (data ?? []) as PostRevisionRow[], available: true };
}
