import type { Post } from "@/lib/types";
import type { DataStore } from "@/lib/db/types";
import { getStore } from "@/lib/db";
import { blogPostPath } from "@/lib/blog/blog-categories";
import { editableBlocksFromContent, replaceBlockText } from "@/lib/content-studio/block-edit";
import {
  insertLink, replaceLinkUrl, suggestInternalLinks, type LinkCandidate, type LinkSuggestion,
} from "@/lib/content-studio/internal-links";

/**
 * Ứng viên lấy từ dữ liệu công khai thật: bài đã đăng và danh mục đã công khai.
 * Chưa nối với sản phẩm, nhà cung cấp, lịch mùa vụ, trang xác minh và trang RFQ: các loại này
 * cần nguồn dữ liệu công khai riêng và được để ở giai đoạn sau.
 */
export async function buildLinkCandidates(store: DataStore): Promise<LinkCandidate[]> {
  const [posts, categories] = await Promise.all([
    store.listPosts({ status: "published" }),
    store.listCategories({ publishedOnly: true }).catch(() => []),
  ]);
  const out: LinkCandidate[] = [];
  for (const p of posts) {
    if (p.status !== "published") continue;
    out.push({
      kind: "article", url: blogPostPath(p), title: p.title,
      anchors: [p.title, p.focus_keyword ?? ""].filter(Boolean), public: true,
    });
  }
  for (const c of categories) {
    if (c.status !== "published" || !c.is_published || c.parent_id) continue;
    const en = c.name_i18n?.en ?? "";
    out.push({ kind: "category", url: `/products/${c.slug}`, title: en || c.slug, anchors: en ? [en] : [], public: true });
  }
  return out;
}

export async function linkSuggestionsForPost(post: Post, store: DataStore = getStore()): Promise<LinkSuggestion[]> {
  const candidates = await buildLinkCandidates(store);
  const blocks = editableBlocksFromContent(post.content).filter((b) => b.type === "paragraph");
  const selfUrl = post.status === "published" ? blogPostPath(post) : null;
  return suggestInternalLinks(blocks, candidates, { selfUrl });
}

export type LinkWriteResult = { ok: true } | { ok: false; message: string };

async function candidateUrls(store: DataStore): Promise<Set<string>> {
  return new Set((await buildLinkCandidates(store)).map((c) => c.url));
}

/** Chèn một liên kết. Chỉ URL trong danh sách công khai được chấp nhận. */
export async function insertInternalLink(
  postId: string, blockId: string, anchor: string, url: string, deps: { store?: DataStore } = {},
): Promise<LinkWriteResult> {
  const store = deps.store ?? getStore();
  const post = await store.getPost(postId);
  if (!post) return { ok: false, message: "Không tìm thấy bài viết." };
  if (!(await candidateUrls(store)).has(url)) return { ok: false, message: "Trang này không có trong danh sách công khai. Không chèn." };
  const block = editableBlocksFromContent(post.content).find((b) => b.id === blockId && b.type === "paragraph");
  if (!block) return { ok: false, message: "Chỉ chèn liên kết vào đoạn văn." };
  const text = insertLink(block.text, anchor, url);
  if (text === null) return { ok: false, message: "Không tìm thấy cụm từ để làm liên kết trong đoạn." };
  const content = replaceBlockText(post.content, blockId, text);
  if (content === null) return { ok: false, message: "Không tìm thấy đoạn." };
  await store.updatePost(postId, { content });
  return { ok: true };
}

/** Thay URL của liên kết đã có. URL mới cũng phải nằm trong danh sách công khai. */
export async function replaceInternalLink(
  postId: string, blockId: string, oldUrl: string, newUrl: string, deps: { store?: DataStore } = {},
): Promise<LinkWriteResult> {
  const store = deps.store ?? getStore();
  const post = await store.getPost(postId);
  if (!post) return { ok: false, message: "Không tìm thấy bài viết." };
  if (!(await candidateUrls(store)).has(newUrl)) return { ok: false, message: "Trang mới không có trong danh sách công khai." };
  const block = editableBlocksFromContent(post.content).find((b) => b.id === blockId && b.type === "paragraph");
  if (!block) return { ok: false, message: "Không tìm thấy đoạn." };
  const text = replaceLinkUrl(block.text, oldUrl, newUrl);
  if (text === null) return { ok: false, message: "Không tìm thấy liên kết cũ trong đoạn." };
  const content = replaceBlockText(post.content, blockId, text);
  if (content === null) return { ok: false, message: "Không tìm thấy đoạn." };
  await store.updatePost(postId, { content });
  return { ok: true };
}
