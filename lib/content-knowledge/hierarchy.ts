/**
 * Phân cấp ngành hàng dùng chính cây `categories.parent_id` đang có. Không tạo cây thứ hai.
 * Logic không dựa vào slug: mọi khóa là `id`. Slug chỉ được đọc để hiển thị.
 */

export interface CategoryNode {
  id: string;
  slug: string;
  parent_id: string | null;
  /** true khi danh mục đã lưu trữ (status = archived). */
  archived: boolean;
}

export interface Ancestry {
  /** Từ gốc tới chính danh mục. Trống nếu danh mục không tồn tại. */
  path: CategoryNode[];
  /** true khi danh mục không tồn tại trong dữ liệu đã nạp. */
  missing: boolean;
  /** Mã cha bị thiếu (đường đi bị cắt tại đây). */
  missingParentId: string | null;
  /** true khi chuỗi cha tạo thành vòng lặp; đường đi được cắt tại điểm lặp. */
  cycle: boolean;
  /** Có tổ tiên đã lưu trữ trong đường đi. */
  archivedInPath: boolean;
}

export function indexById(nodes: readonly CategoryNode[]): Map<string, CategoryNode> {
  return new Map(nodes.map((n) => [n.id, n]));
}

/** Đi ngược từ `id` tới gốc. An toàn với cha thiếu, vòng lặp và dữ liệu bẩn. */
export function resolveAncestry(nodes: readonly CategoryNode[], id: string): Ancestry {
  const byId = indexById(nodes);
  const self = byId.get(id);
  if (!self) return { path: [], missing: true, missingParentId: null, cycle: false, archivedInPath: false };

  const chain: CategoryNode[] = [];
  const seen = new Set<string>();
  let current: CategoryNode | undefined = self;
  let missingParentId: string | null = null;
  let cycle = false;
  while (current) {
    if (seen.has(current.id)) { cycle = true; break; }
    seen.add(current.id);
    chain.push(current);
    if (!current.parent_id) break;
    const parent = byId.get(current.parent_id);
    if (!parent) { missingParentId = current.parent_id; break; }
    current = parent;
  }
  const path = chain.reverse();
  return {
    path,
    missing: false,
    missingParentId,
    cycle,
    archivedInPath: path.some((n) => n.archived),
  };
}

/** Kiểm tra đặt cha mới có tạo vòng lặp không. Dùng khi đổi cha ở CRM và trong test. */
export function wouldCreateCycle(nodes: readonly CategoryNode[], categoryId: string, newParentId: string | null): boolean {
  if (!newParentId) return false;
  if (newParentId === categoryId) return true;
  const byId = indexById(nodes);
  const seen = new Set<string>();
  let cursor: string | null = newParentId;
  while (cursor) {
    if (cursor === categoryId) return true;
    if (seen.has(cursor)) return true; // dữ liệu hiện đã có vòng: coi như không an toàn
    seen.add(cursor);
    cursor = byId.get(cursor)?.parent_id ?? null;
  }
  return false;
}

/** Các danh mục con trực tiếp, dùng khi duyệt cây trong CRM. */
export function childrenOf(nodes: readonly CategoryNode[], parentId: string | null): CategoryNode[] {
  return nodes.filter((n) => n.parent_id === parentId);
}

/** Toàn bộ hậu duệ (không gồm chính nó). Có chống vòng lặp. */
export function descendantsOf(nodes: readonly CategoryNode[], id: string): CategoryNode[] {
  const out: CategoryNode[] = [];
  const seen = new Set<string>([id]);
  const queue = [id];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const child of nodes.filter((n) => n.parent_id === cur)) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      out.push(child);
      queue.push(child.id);
    }
  }
  return out;
}

/** Nhãn đường đi để hiển thị, ví dụ "Thực phẩm › Gia vị › Tiêu đen". Dùng tên đã có, không tạo cấp mới. */
export function pathLabel(path: readonly CategoryNode[], nameOf: (n: CategoryNode) => string): string {
  return path.map(nameOf).join(" › ");
}
