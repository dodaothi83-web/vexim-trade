import { keyOverlap } from "@/lib/content-opportunities/normalize";

/**
 * Kiểm kê nội dung hiện có. Chỉ đọc và đề xuất, không sửa, không xóa, không chuyển hướng bài nào.
 * Hành động: KEEP giữ nguyên · OPTIMIZE tối ưu · EXPAND bổ sung · MERGE đề xuất hợp nhất · REVIEW cần kiểm tra.
 */

export type ContentAction = "KEEP" | "OPTIMIZE" | "EXPAND" | "MERGE" | "REVIEW";

export const CONTENT_ACTION_LABELS: Record<ContentAction, string> = {
  KEEP: "Giữ nguyên",
  OPTIMIZE: "Tối ưu",
  EXPAND: "Bổ sung nội dung",
  MERGE: "Đề xuất hợp nhất",
  REVIEW: "Cần kiểm tra",
};

export interface InventoryPost {
  id: string;
  title: string;
  status: "published" | "draft";
  excerpt: string | null;
  meta_description: string | null;
  focus_keyword: string | null;
  categories: string[];
  wordCount: number;
  keyKey: string;
}

export interface InventoryResult {
  id: string;
  action: ContentAction;
  reasons: string[];
  overlapWith: string[];
}

export const MIN_WORDS_FOR_FULL_GUIDE = 300;

/** Đếm từ trong nội dung dạng khối JSON hoặc văn bản thường. Không đếm JSON. */
export function wordCountFromContent(content: string): number {
  let text = content;
  try {
    const parsed: unknown = JSON.parse(content);
    text = collectText(parsed).join(" ");
  } catch {
    text = content.replace(/<[^>]+>/g, " ");
  }
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

function collectText(node: unknown): string[] {
  if (typeof node === "string") return [node];
  if (Array.isArray(node)) return node.flatMap(collectText);
  if (node && typeof node === "object") return Object.values(node as Record<string, unknown>).flatMap(collectText);
  return [];
}

export function classifyContent(post: InventoryPost, peers: InventoryPost[]): InventoryResult {
  const reasons: string[] = [];
  if (post.status !== "published") {
    return { id: post.id, action: "REVIEW", reasons: ["Bản nháp, chưa đăng."], overlapWith: [] };
  }
  if (post.categories.length === 0) {
    return { id: post.id, action: "REVIEW", reasons: ["Chưa gắn ngành hàng."], overlapWith: [] };
  }
  const overlapping = peers
    .filter((other) => other.id !== post.id && other.status === "published"
      && other.categories.some((c) => post.categories.includes(c))
      && post.keyKey && other.keyKey && keyOverlap(post.keyKey, other.keyKey) >= 0.6)
    .map((other) => other.id);
  if (overlapping.length > 0) {
    return {
      id: post.id,
      action: "MERGE",
      reasons: [`Trùng ý định với ${overlapping.length} bài khác cùng ngành hàng. Đề xuất hợp nhất, không tự hợp nhất.`],
      overlapWith: overlapping,
    };
  }
  if (post.wordCount < MIN_WORDS_FOR_FULL_GUIDE) {
    return { id: post.id, action: "EXPAND", reasons: [`Nội dung dưới ${MIN_WORDS_FOR_FULL_GUIDE} từ.`], overlapWith: [] };
  }
  if (!post.meta_description || !post.excerpt || !post.focus_keyword) {
    const missing: string[] = [];
    if (!post.meta_description) missing.push("mô tả hiển thị trên tìm kiếm");
    if (!post.excerpt) missing.push("đoạn tóm tắt");
    if (!post.focus_keyword) missing.push("từ khóa chính");
    reasons.push(`Thiếu ${missing.join(", ")}.`);
    return { id: post.id, action: "OPTIMIZE", reasons, overlapWith: [] };
  }
  return { id: post.id, action: "KEEP", reasons: ["Đủ thông tin cơ bản, không trùng bài khác."], overlapWith: [] };
}

export function classifyAll(posts: InventoryPost[]): InventoryResult[] {
  return posts.map((post) => classifyContent(post, posts));
}
