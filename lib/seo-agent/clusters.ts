/**
 * Topic cluster (file thuần): trang trụ cột, chủ đề hỗ trợ, độ phủ, chủ đề còn thiếu và gợi ý liên kết nội bộ.
 * Chỉ gợi ý; không tự sửa bài hay thêm liên kết.
 */

import type { InventoryRow } from "@/lib/seo-agent/inventory";
import type { KeywordRecord } from "@/lib/seo-agent/keywords";

export interface ClusterRecord {
  id: string;
  slug: string;
  name: string;
  category_id: string | null;
  pillar_url: string | null;
  pillar_post_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClusterInput {
  slug: string;
  name: string;
  category_id: string | null;
  pillar_url: string | null;
  notes: string | null;
}

export function validateClusterInput(raw: Record<string, unknown>): { ok: true; value: ClusterInput } | { ok: false; errors: string[] } {
  const s = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string).trim() : "");
  const errors: string[] = [];
  const name = s("name").slice(0, 160);
  const slug = (s("slug") || name).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  if (!name) errors.push("Nhập tên cluster.");
  if (!slug) errors.push("Slug không hợp lệ.");
  const pillar = s("pillar_url");
  let pillar_url: string | null = null;
  if (pillar) {
    try {
      const url = new URL(pillar);
      if (url.protocol !== "https:" || url.host !== "www.veximtrade.com") errors.push("Trang trụ cột phải là URL công khai của www.veximtrade.com.");
      else pillar_url = url.toString().replace(/\/$/, "");
    } catch {
      errors.push("URL trang trụ cột không hợp lệ.");
    }
  }
  const category_id = s("category_id") || null;
  if (category_id && !/^[0-9a-f-]{36}$/i.test(category_id)) errors.push("Danh mục không hợp lệ.");
  if (errors.length) return { ok: false, errors };
  return { ok: true, value: { slug, name, category_id, pillar_url, notes: s("notes").slice(0, 2000) || null } };
}

export interface ClusterView {
  cluster: ClusterRecord;
  pillar: { url: string | null; kind: "category" | "post" | "other" | "missing" };
  topics: Array<{
    keyword: Pick<KeywordRecord, "id" | "query" | "topic_id" | "editorial_status" | "priority" | "assigned_url" | "cluster_role">;
    /** Bài đã xuất bản đang trả lời chủ đề (gán URL hoặc ghép từ kiểm kê). */
    posts: Array<{ id: string; title: string; url: string }>;
    covered: boolean;
  }>;
  coverage: { total: number; covered: number; percent: number };
  missing: Array<{ id: string; query: string; topic_id: string | null }>;
  linkSuggestions: Array<{ fromUrl: string; fromTitle: string; toUrl: string; reason: string }>;
}

const path = (url: string) => {
  try {
    return new URL(url).pathname.replace(/\/$/, "") || "/";
  } catch {
    return url;
  }
};

export function buildClusterView(cluster: ClusterRecord, keywords: readonly KeywordRecord[], inventory: readonly InventoryRow[]): ClusterView {
  const members = keywords.filter((k) => k.cluster_id === cluster.id && k.editorial_status !== "rejected");
  const pillarUrl = cluster.pillar_url;
  const pillarKind: ClusterView["pillar"]["kind"] = !pillarUrl ? "missing" : /\/products\/[a-z0-9-]+$/.test(pillarUrl) ? "category" : /\/blog\//.test(pillarUrl) ? "post" : "other";
  const topics = members.map((k) => {
    const posts = inventory
      .filter((row) => (k.assigned_url && row.url === k.assigned_url) || row.matchedKeywords.some((m) => m.id === k.id))
      .map((row) => ({ id: row.id, title: row.title, url: row.url }));
    return {
      keyword: { id: k.id, query: k.query, topic_id: k.topic_id, editorial_status: k.editorial_status, priority: k.priority, assigned_url: k.assigned_url, cluster_role: k.cluster_role },
      posts,
      covered: posts.length > 0 || Boolean(k.assigned_url),
    };
  }).sort((a, b) => Number(a.keyword.cluster_role !== "pillar") - Number(b.keyword.cluster_role !== "pillar") ||
    (a.keyword.priority ?? 9) - (b.keyword.priority ?? 9) || (a.keyword.topic_id ?? a.keyword.query).localeCompare(b.keyword.topic_id ?? b.keyword.query));

  const covered = topics.filter((t) => t.covered).length;
  const linkSuggestions: ClusterView["linkSuggestions"] = [];
  if (pillarUrl) {
    const pillarPath = path(pillarUrl);
    const seen = new Set<string>();
    for (const topic of topics) {
      for (const post of topic.posts) {
        if (seen.has(post.id)) continue;
        seen.add(post.id);
        const row = inventory.find((r) => r.id === post.id);
        if (row && !row.linkedPaths.includes(pillarPath)) {
          linkSuggestions.push({ fromUrl: post.url, fromTitle: post.title, toUrl: pillarUrl, reason: "Bài hỗ trợ chưa trỏ về trang trụ cột." });
        }
      }
    }
    // Các bài cùng cluster trỏ chéo khi chưa có liên kết (tối đa 2 gợi ý mỗi bài để không thành danh sách dài).
    const postsInCluster = [...seen].map((id) => inventory.find((r) => r.id === id)).filter((r): r is InventoryRow => Boolean(r));
    for (const row of postsInCluster) {
      const targets = postsInCluster.filter((o) => o.id !== row.id && !row.linkedPaths.includes(path(o.url))).slice(0, 2);
      for (const t of targets) linkSuggestions.push({ fromUrl: row.url, fromTitle: row.title, toUrl: t.url, reason: `Cùng cluster: "${t.title}".` });
    }
  }
  return {
    cluster,
    pillar: { url: pillarUrl, kind: pillarKind },
    topics,
    coverage: { total: topics.length, covered, percent: topics.length ? Math.round((covered / topics.length) * 100) : 0 },
    missing: topics.filter((t) => !t.covered).map((t) => ({ id: t.keyword.id, query: t.keyword.query, topic_id: t.keyword.topic_id })),
    linkSuggestions,
  };
}

/**
 * Gợi ý cluster khởi đầu từ KB (theo ngành C/P/K/S và danh mục tham chiếu). Chỉ là bản nháp để
 * người dùng bấm tạo; không tự tạo.
 */
export function suggestClustersFromKeywords(keywords: readonly Pick<KeywordRecord, "topic_id" | "reference_url" | "cluster_id">[], industries: Record<string, { label?: string; category_slugs: readonly string[] }>) {
  const out: Array<{ code: string; slug: string; name: string; pillar_url: string; topics: number }> = [];
  for (const [code, def] of Object.entries(industries)) {
    const items = keywords.filter((k) => !k.cluster_id && k.topic_id?.startsWith(code));
    if (!items.length) continue;
    const ref = items.find((k) => k.reference_url)?.reference_url ?? null;
    if (!ref) continue;
    const slug = def.category_slugs.find((s) => ref.endsWith(`/${s}`)) ?? def.category_slugs[0];
    out.push({ code, slug: `${slug}-buying`, name: def.label ?? slug, pillar_url: ref, topics: items.length });
  }
  return out;
}
