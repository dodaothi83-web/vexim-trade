/**
 * Gợi ý liên kết nội bộ theo ngữ cảnh. Thuần (không I/O).
 * Nguyên tắc: chỉ dùng URL có trong danh sách ứng viên công khai (không để AI tự đoán URL);
 * anchor phải nằm nguyên văn trong đoạn; tối đa một liên kết mỗi đoạn và giới hạn tổng số;
 * lý do giải thích bằng tiếng Việt, anchor bằng tiếng Anh.
 */

export type LinkKind = "category" | "product" | "supplier" | "article" | "season" | "verification" | "rfq";

export interface LinkCandidate {
  kind: LinkKind;
  url: string;
  title: string;
  /** Cụm từ tiếng Anh có thể dùng làm anchor. */
  anchors: string[];
  /** Chỉ trang đang công khai mới được gợi ý. */
  public: boolean;
}

export interface LinkSuggestion {
  blockId: string;
  anchor: string;
  url: string;
  kind: LinkKind;
  title: string;
  reasonVi: string;
}

export const LINK_REASON_VI: Record<LinkKind, string> = {
  category: "Trang danh mục này trực tiếp liên quan đến nội dung của đoạn.",
  product: "Sản phẩm này được nhắc đến trong đoạn; người đọc có thể xem thông số và điều kiện.",
  supplier: "Nhà cung cấp liên quan đến nội dung; người đọc có thể xem hồ sơ và trạng thái xác minh.",
  article: "Bài viết liên quan cùng chủ đề, giúp người đọc đi sâu hơn.",
  season: "Lịch mùa vụ liên quan đến thời điểm được nhắc trong đoạn.",
  verification: "Giải thích cách xác minh nhà cung cấp, liên quan đến nội dung về xác minh.",
  rfq: "Trang gửi yêu cầu báo giá phù hợp khi đoạn kêu gọi người mua hỏi giá hoặc đặt hàng.",
};

const MAX_TOTAL = 3;

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Vị trí anchor nằm ngoài liên kết markdown hoặc thẻ <a> sẵn có. */
function findOutsideLinks(text: string, anchor: string): number {
  const re = new RegExp(`\\b${escapeRe(anchor)}\\b`, "i");
  const m = re.exec(text);
  if (!m) return -1;
  const before = text.slice(0, m.index);
  const openLinks = (before.match(/\[/g) ?? []).length - (before.match(/\]/g) ?? []).length;
  const inAnchorTag = before.lastIndexOf("<a") > before.lastIndexOf("</a>");
  return openLinks > 0 || inAnchorTag ? -1 : m.index;
}

function hasLinkTo(text: string, url: string): boolean {
  return text.includes(`href="${url}"`) || text.includes(`](${url})`);
}

export function suggestInternalLinks(
  blocks: { id: string; text: string }[],
  candidates: LinkCandidate[],
  opts: { selfUrl?: string | null; max?: number } = {},
): LinkSuggestion[] {
  const max = Math.min(opts.max ?? MAX_TOTAL, MAX_TOTAL);
  const pool = candidates.filter((c) => c.public && c.url && c.url !== opts.selfUrl && c.url.startsWith("/"));
  const out: LinkSuggestion[] = [];
  const usedUrls = new Set<string>();
  for (const block of blocks) {
    if (out.length >= max) break;
    for (const c of pool) {
      if (usedUrls.has(c.url) || hasLinkTo(block.text, c.url)) continue;
      const anchor = c.anchors.find((a) => a.trim() && findOutsideLinks(block.text, a) >= 0);
      if (!anchor) continue;
      out.push({ blockId: block.id, anchor, url: c.url, kind: c.kind, title: c.title, reasonVi: LINK_REASON_VI[c.kind] });
      usedUrls.add(c.url);
      break; // một liên kết mỗi đoạn
    }
  }
  return out;
}

/** Chèn liên kết vào đúng một lần xuất hiện của anchor (ngoài liên kết sẵn có). Trả null nếu không chèn được. */
export function insertLink(text: string, anchor: string, url: string): string | null {
  const idx = findOutsideLinks(text, anchor);
  if (idx < 0) return null;
  const matched = text.slice(idx, idx + anchor.length);
  // Khối nội dung lưu HTML. Liên kết kiểu markdown sẽ hiện nguyên ký hiệu [..](..) trên trang công khai.
  return `${text.slice(0, idx)}<a href="${url}">${matched}</a>${text.slice(idx + anchor.length)}`;
}

/** Thay URL của một liên kết đã có, giữ nguyên chữ anchor. */
export function replaceLinkUrl(text: string, oldUrl: string, newUrl: string): string | null {
  const html = `href="${oldUrl}"`;
  const markdown = `](${oldUrl})`; // bài cũ có thể còn kiểu markdown
  if (!text.includes(html) && !text.includes(markdown)) return null;
  return text.split(html).join(`href="${newUrl}"`).split(markdown).join(`](${newUrl})`);
}

/** Đếm liên kết nội bộ đã có trong đoạn (để không chèn quá nhiều). */
export function countInternalLinks(text: string): number {
  return (text.match(/\]\(\/[^)\s]*\)|href="\/[^"]*"/g) ?? []).length;
}
