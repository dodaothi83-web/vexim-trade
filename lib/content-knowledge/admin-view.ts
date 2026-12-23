/**
 * Lớp xem thuần cho màn hình quản trị kiến thức ngành hàng.
 * Không truy vấn DB, không chứa tên ngành hàng. Mọi quyết định dựa trên cây danh mục và phiên bản.
 */
import type { CategoryKnowledgePayload, SectionKey, UsageLevel } from "@/lib/content-knowledge/schema";
import { SECTION_KEYS } from "@/lib/content-knowledge/schema";
import { validatePayload, EMPTY_PAYLOAD } from "@/lib/content-knowledge/schema";
import type { KnowledgeVersionRecord } from "@/lib/content-knowledge/resolver";
import type { CategoryNode } from "@/lib/content-knowledge/hierarchy";

/** Trạng thái hiển thị cho người vận hành (không có phần trăm hoàn thiện giả). */
export type KnowledgeListStatus = "NOT_SET" | "INHERITED" | "DRAFTING" | "PENDING" | "APPROVED" | "NEEDS_UPDATE" | "ARCHIVED";

export const KNOWLEDGE_STATUS_LABEL: Record<KnowledgeListStatus, string> = {
  NOT_SET: "Chưa thiết lập",
  INHERITED: "Đang kế thừa",
  DRAFTING: "Đang soạn",
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  NEEDS_UPDATE: "Cần cập nhật",
  ARCHIVED: "Đã lưu trữ",
};

export const KNOWLEDGE_STATUS_HINT: Record<KnowledgeListStatus, string> = {
  NOT_SET: "Đang dùng kiến thức B2B dùng chung. Chưa có kiến thức riêng cho ngành này.",
  INHERITED: "Đang dùng kiến thức từ ngành cha. Có thể thêm kiến thức riêng.",
  DRAFTING: "Có bản nháp chưa gửi duyệt.",
  PENDING: "Đang chờ người có quyền duyệt.",
  APPROVED: "Kiến thức riêng đã được duyệt.",
  NEEDS_UPDATE: "Ngành cha đã thay đổi sau khi kiến thức riêng được duyệt. Kiểm tra lại.",
  ARCHIVED: "Ngành hàng đã lưu trữ. Không dùng kiến thức này cho bài mới.",
};

export interface KnowledgeTreeRow {
  id: string;
  name: string;
  slug: string;
  depth: number;
  parentId: string | null;
  hasChildren: boolean;
  archived: boolean;
  status: KnowledgeListStatus;
  statusLabel: string;
  statusHint: string;
  /** Tên ngành cha đang cung cấp kiến thức, nếu có. */
  inheritedFromName: string | null;
  /** Thời điểm cập nhật gần nhất (ISO), từ phiên bản hiện hành hoặc bản nháp. */
  updatedAt: string | null;
}

export interface CategoryLike extends CategoryNode {
  name: string;
}

function latest(rows: KnowledgeVersionRecord[]): KnowledgeVersionRecord | null {
  return rows.length ? rows.reduce((a, b) => (b.version > a.version ? b : a)) : null;
}

/**
 * Trạng thái của một danh mục từ phiên bản của chính nó và của các ngành cha.
 * Ưu tiên: lưu trữ > chờ duyệt > đang soạn > đã duyệt (có cập nhật từ cha → cần cập nhật) > đang kế thừa > chưa thiết lập.
 */
export function knowledgeStatusFor(input: {
  category: CategoryNode;
  ownVersions: KnowledgeVersionRecord[];
  /** Danh mục cha gần nhất có kiến thức đã duyệt, cùng thời điểm duyệt. */
  inheritedApproved: { categoryName: string; approvedAt: string | null } | null;
}): { status: KnowledgeListStatus; inheritedFromName: string | null; updatedAt: string | null } {
  const { category, ownVersions, inheritedApproved } = input;
  if (category.archived) return { status: "ARCHIVED", inheritedFromName: null, updatedAt: null };
  const pending = ownVersions.filter((v) => v.state === "PENDING_REVIEW");
  const drafts = ownVersions.filter((v) => v.state === "DRAFT");
  const approved = ownVersions.filter((v) => v.state === "APPROVED");
  const inheritedName = inheritedApproved?.categoryName ?? null;
  if (pending.length) return { status: "PENDING", inheritedFromName: inheritedName, updatedAt: latest(pending)?.updated_at ?? null };
  if (drafts.length) return { status: "DRAFTING", inheritedFromName: inheritedName, updatedAt: latest(drafts)?.updated_at ?? null };
  if (approved.length) {
    const own = approved[0];
    const parentChanged = !!inheritedApproved?.approvedAt && !!own.approved_at && inheritedApproved.approvedAt > own.approved_at;
    return {
      status: parentChanged ? "NEEDS_UPDATE" : "APPROVED",
      inheritedFromName: inheritedName,
      updatedAt: own.updated_at,
    };
  }
  if (inheritedApproved) return { status: "INHERITED", inheritedFromName: inheritedName, updatedAt: null };
  return { status: "NOT_SET", inheritedFromName: null, updatedAt: null };
}

/** Chuỗi ngành cha, gần nhất trước. Có chống vòng lặp. Không giới hạn số tầng. */
export function ancestorsOf(categoryId: string, categories: readonly CategoryLike[]): CategoryLike[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const out: CategoryLike[] = [];
  const seen = new Set<string>([categoryId]);
  let cur = byId.get(categoryId)?.parent_id ? byId.get(byId.get(categoryId)!.parent_id as string) : undefined;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    out.push(cur);
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
  }
  return out;
}

/** Ngành cha gần nhất có phiên bản đã duyệt. Đây là nguồn kế thừa duy nhất cho cả cây và trang chi tiết. */
export function findNearestApproved(
  categoryId: string,
  categories: readonly CategoryLike[],
  versions: readonly KnowledgeVersionRecord[],
): { categoryId: string; categoryName: string; approvedAt: string | null; version: number } | null {
  for (const a of ancestorsOf(categoryId, categories)) {
    const ap = versions.find((v) => v.category_id === a.id && v.state === "APPROVED");
    if (ap) return { categoryId: a.id, categoryName: a.name, approvedAt: ap.approved_at, version: ap.version };
  }
  return null;
}

/**
 * Cây danh mục để hiển thị. Danh mục cha không tồn tại được xem là gốc (không làm mất dòng).
 * Chỉ dùng cấu trúc đã có (parent_id); không đoán theo tên hay slug.
 */
export function buildKnowledgeTree(input: {
  categories: readonly CategoryLike[];
  versions: readonly KnowledgeVersionRecord[];
  query?: string;
  statusFilter?: KnowledgeListStatus | "ALL";
  expanded?: ReadonlySet<string>;
}): KnowledgeTreeRow[] {
  const byId = new Map(input.categories.map((c) => [c.id, c]));
  // Danh mục nằm trong vòng lặp cha–con: coi như gốc (bỏ liên kết cha) để vẫn hiện và không lặp vô hạn.
  const inCycle = (c: CategoryLike): boolean => {
    let cur = c.parent_id ? byId.get(c.parent_id) : undefined;
    for (let steps = 0; cur && steps <= input.categories.length; steps++) {
      if (cur.id === c.id) return true;
      cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
    }
    return false;
  };
  const childrenOf = new Map<string | null, CategoryLike[]>();
  for (const c of input.categories) {
    const parent = !inCycle(c) && c.parent_id && byId.has(c.parent_id) ? c.parent_id : null;
    childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), c]);
  }
  for (const list of childrenOf.values()) list.sort((a, b) => a.name.localeCompare(b.name, "vi"));

  const versionsOf = (id: string) => input.versions.filter((v) => v.category_id === id);
  const statusCache = new Map<string, ReturnType<typeof knowledgeStatusFor>>();
  const statusOf = (c: CategoryLike) => {
    const cached = statusCache.get(c.id);
    if (cached) return cached;
    const inherited = findNearestApproved(c.id, input.categories, input.versions);
    const result = knowledgeStatusFor({ category: c, ownVersions: versionsOf(c.id), inheritedApproved: inherited });
    statusCache.set(c.id, result);
    return result;
  };

  const q = (input.query ?? "").trim().toLocaleLowerCase("vi");
  const matches = (c: CategoryLike) => !q || c.name.toLocaleLowerCase("vi").includes(q) || c.slug.toLowerCase().includes(q);
  const rows: KnowledgeTreeRow[] = [];
  const visited = new Set<string>();
  const visit = (parent: string | null, depth: number) => {
    for (const c of childrenOf.get(parent) ?? []) {
      if (visited.has(c.id)) continue;
      visited.add(c.id);
      const kids = childrenOf.get(c.id) ?? [];
      const s = statusOf(c);
      const subtreeMatches = (node: CategoryLike): boolean => matches(node) || (childrenOf.get(node.id) ?? []).some(subtreeMatches);
      const statusOk = !input.statusFilter || input.statusFilter === "ALL" || s.status === input.statusFilter;
      const include = (matches(c) || (q && subtreeMatches(c))) && statusOk;
      // Khi đang tìm kiếm hoặc lọc, hiện cha của kết quả để giữ đường dẫn; khi không lọc, chỉ hiện nhánh được mở.
      const filtering = !!q || (!!input.statusFilter && input.statusFilter !== "ALL");
      const descendantHit = filtering && kids.some(function hit(k): boolean {
        const ks = statusOf(k);
        const okS = !input.statusFilter || input.statusFilter === "ALL" || ks.status === input.statusFilter;
        return ((matches(k) || (q && subtreeMatches(k))) && okS) || (childrenOf.get(k.id) ?? []).some(hit);
      });
      if (filtering && !include && !descendantHit) continue;
      rows.push({
        id: c.id, name: c.name, slug: c.slug, depth, parentId: parent,
        hasChildren: kids.length > 0, archived: c.archived, status: s.status, statusLabel: KNOWLEDGE_STATUS_LABEL[s.status],
        statusHint: KNOWLEDGE_STATUS_HINT[s.status], inheritedFromName: s.inheritedFromName, updatedAt: s.updatedAt,
      });
      // Nhánh con chỉ hiện khi được mở, hoặc khi đang lọc (để thấy kết quả).
      if (kids.length && (filtering || input.expanded?.has(c.id))) visit(c.id, depth + 1);
    }
  };
  visit(null, 0);
  return rows;
}

// ---------- Form <-> payload ----------

/** Các nhóm biên tập được trên giao diện. Mỗi nhóm ánh xạ tới một khóa trong payload đã kiểm. */
export const LIST_FIELDS = [
  { key: "buyer_questions", label: "Câu hỏi người mua nên đặt ra", hint: "Mỗi dòng một câu hỏi." },
  { key: "supplier_evaluation", label: "Tiêu chí lựa chọn nhà cung cấp", hint: "Mỗi dòng một tiêu chí. Đây là tiêu chí đánh giá, không phải khẳng định nhà cung cấp đã đạt." },
  { key: "sourcing_checklists", label: "Hồ sơ và điểm cần kiểm tra trước khi đặt hàng", hint: "Mỗi dòng một mục." },
  { key: "procurement_priorities", label: "Ưu tiên khi mua", hint: "Mỗi dòng một ưu tiên." },
  { key: "commercial_risks", label: "Rủi ro thương mại", hint: "Mỗi dòng một rủi ro." },
  { key: "editorial_guidance", label: "Lưu ý khi viết bài", hint: "Mỗi dòng một lưu ý cho người viết." },
  { key: "excluded_terms", label: "Thuật ngữ không dùng cho ngành này", hint: "Mỗi dòng một thuật ngữ thuộc ngành khác." },
] as const;

export type ListFieldKey = (typeof LIST_FIELDS)[number]["key"];

export function parseLines(text: string): string[] {
  return text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

export function formatLines(items: readonly string[]): string {
  return items.join("\n");
}

/** Thuật ngữ nhập dạng "Thuật ngữ | Định nghĩa", mỗi dòng một mục. */
export function parseTerminology(text: string): { term: string; definition: string; protected: boolean }[] {
  return parseLines(text).map((line) => {
    const idx = line.indexOf("|");
    const term = (idx >= 0 ? line.slice(0, idx) : line).trim();
    const definition = (idx >= 0 ? line.slice(idx + 1) : "").trim();
    return { term, definition, protected: false };
  }).filter((t) => t.term);
}

export function formatTerminology(terms: readonly { term: string; definition: string }[]): string {
  return terms.map((t) => (t.definition ? `${t.term} | ${t.definition}` : t.term)).join("\n");
}

export interface EditorValues {
  industry_overview: string;
  terminology: string;
  lists: Record<ListFieldKey, string>;
  /** Các nhóm nhập dạng hàng. Không có = giữ nguyên dữ liệu hiện có (không làm mất dữ liệu). */
  specs?: Record<string, string>[];
  sources?: Record<string, string>[];
  experiences?: Record<string, string>[];
  /** Quyền sử dụng theo nhóm cho AI: chỉ "public" hoặc "internal"; để trống = chưa phân loại. */
  usage?: Partial<Record<SectionKey, string>>;
}

/** Nhãn tiếng Việt cho quyền sử dụng (không hiển thị A/B/C). */
export const SECTION_USAGE_OPTIONS: { value: UsageLevel | ""; label: string }[] = [
  { value: "", label: "Chưa phân loại (không gửi cho AI)" },
  { value: "public", label: "Công khai (dùng trong nội dung và gợi ý AI)" },
  { value: "internal", label: "Chỉ nội bộ (không gửi cho AI)" },
];

export const SPEC_FIELDS = ["name", "name_en", "field_key", "unit", "description", "buyer_meaning", "how_to_check", "risk_if_unmet", "impact", "supplier_questions", "scope", "source_ids", "reviewed_on"] as const;
export const SOURCE_FIELDS = ["title", "publisher", "url", "kind", "scope_note", "note", "published_at", "last_verified_at", "review_due_at", "verification"] as const;
export const EXPERIENCE_FIELDS = ["title", "usage", "context", "buyer_problem", "cause", "experience", "buyer_impact", "recommendation", "supplier_questions", "evidence_basis", "scope", "reviewed_on", "confirmation", "is_sample", "id"] as const;

/**
 * Đọc các hàng nhập dạng `prefix__i__field` từ form. Không dùng JSON trên giao diện.
 * Hàng trống hoàn toàn bị bỏ qua. Mã hàng thiếu được tạo theo thứ tự, không trùng.
 */
export function parseRows(entries: [string, string][], prefix: string, fields: readonly string[], max = 40): Record<string, string>[] {
  const byIndex = new Map<number, Record<string, string>>();
  const re = new RegExp(`^${prefix}__(\\d{1,3})__([a-z_]+)$`);
  for (const [name, value] of entries) {
    const m = re.exec(name);
    if (!m || (m[2] !== "id" && !fields.includes(m[2]))) continue;
    const i = Number(m[1]);
    if (!byIndex.has(i)) byIndex.set(i, {});
    byIndex.get(i)![m[2]] = String(value ?? "");
  }
  const rows = [...byIndex.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r)
    .filter((r) => fields.some((f) => f !== "id" && (r[f] ?? "").trim() !== "" && r[f] !== "off"));
  const seen = new Set<string>();
  return rows.slice(0, max).map((r, i) => {
    let id = (r.id ?? "").trim() || `${prefix}-${i + 1}`;
    while (seen.has(id)) id = `${id}-x`;
    seen.add(id);
    return { ...r, id };
  });
}

export function valuesFromPayload(p: CategoryKnowledgePayload): EditorValues {
  const lists = Object.fromEntries(LIST_FIELDS.map((f) => [f.key, formatLines(p[f.key] as string[])])) as Record<ListFieldKey, string>;
  return {
    industry_overview: p.industry_overview,
    terminology: formatTerminology(p.terminology),
    lists,
    specs: p.knowledge_specs.map((k) => ({ id: k.id, name: k.name, name_en: k.name_en, field_key: k.field_key ?? "", unit: k.unit, description: k.description, buyer_meaning: k.buyer_meaning, how_to_check: k.how_to_check, risk_if_unmet: k.risk_if_unmet, impact: k.impact ?? "", supplier_questions: (k.supplier_questions ?? []).join("\n"), scope: k.scope ?? "", source_ids: k.source_ids.join(", "), reviewed_on: k.reviewed_on ?? "" })),
    sources: p.approved_sources.map((s) => ({ id: s.id, title: s.title, publisher: s.publisher, url: s.url ?? "", kind: s.kind, scope_note: s.scope_note ?? "", note: s.note ?? "", published_at: s.published_at ?? "", last_verified_at: s.last_verified_at ?? "", review_due_at: s.review_due_at ?? "", verification: s.verification ?? "unverified" })),
    usage: { ...p.section_usage },
    experiences: p.commercial_experiences.map((e) => ({ id: e.id, title: e.title, usage: e.usage, context: e.context, buyer_problem: e.buyer_problem, cause: e.cause, experience: e.experience, buyer_impact: e.buyer_impact, recommendation: e.recommendation, supplier_questions: formatLines(e.supplier_questions), evidence_basis: e.evidence_basis, scope: e.scope, reviewed_on: e.reviewed_on ?? "", confirmation: e.confirmation, is_sample: e.is_sample ? "on" : "" })),
  };
}

/**
 * Ghép giá trị form vào payload hiện có. Giữ nguyên các khóa không có trên form (không làm mất dữ liệu),
 * rồi kiểm lại toàn bộ bằng validatePayload trước khi lưu.
 */
export function payloadFromValues(current: CategoryKnowledgePayload | null, values: EditorValues): { ok: true; payload: CategoryKnowledgePayload } | { ok: false; errors: string[] } {
  const base: CategoryKnowledgePayload = current ? structuredClone(current) : structuredClone(EMPTY_PAYLOAD);
  base.industry_overview = values.industry_overview.trim();
  base.terminology = parseTerminology(values.terminology);
  for (const f of LIST_FIELDS) {
    (base as unknown as Record<string, unknown>)[f.key] = parseLines(values.lists[f.key] ?? "");
  }
  if (values.specs) base.knowledge_specs = values.specs.map((r) => ({
    ...r,
    // Liên kết bằng khóa ổn định. Trống = thông số bổ sung. Trường đã mất vẫn được giữ (không xóa kiến thức).
    field_key: r.field_key?.trim() ? r.field_key.trim() : null,
    source_ids: splitCsv(r.source_ids ?? ""),
    supplier_questions: parseLines(r.supplier_questions ?? ""),
  })) as unknown as CategoryKnowledgePayload["knowledge_specs"];
  if (values.sources) base.approved_sources = values.sources.map((r) => ({ ...r, url: r.url?.trim() ? r.url.trim() : null, kind: r.kind || "other", verification: r.verification === "verified" ? "verified" : "unverified" })) as unknown as CategoryKnowledgePayload["approved_sources"];
  if (values.usage) {
    const next: Partial<Record<SectionKey, UsageLevel>> = {};
    for (const key of SECTION_KEYS) {
      const v = values.usage[key];
      if (v === "public" || v === "internal") next[key] = v;
    }
    base.section_usage = next;
  }
  // Giữ người xác nhận của kinh nghiệm đã có (theo mã), để lưu lại không làm mất dấu xác nhận.
  const confirmerById = new Map(base.commercial_experiences.map((e) => [e.id, e.confirmed_by]));
  if (values.experiences) base.commercial_experiences = values.experiences.map((r) => ({
    ...r,
    supplier_questions: parseLines(r.supplier_questions ?? ""),
    usage: r.usage === "public" || r.usage === "internal" ? r.usage : "unclassified",
    confirmation: r.confirmation === "confirmed" ? "confirmed" : "unconfirmed",
    confirmed_by: r.confirmation === "confirmed" ? (confirmerById.get(r.id) ?? null) : null,
    is_sample: r.is_sample === "on" || r.is_sample === "true",
    reviewed_on: r.reviewed_on || null,
  })) as unknown as CategoryKnowledgePayload["commercial_experiences"];
  const checked = validatePayload(base);
  return checked.ok ? { ok: true, payload: checked.value } : { ok: false, errors: checked.errors };
}

export function splitCsv(text: string): string[] {
  return text.split(",").map((s) => s.trim()).filter(Boolean);
}

/** Thông số sản phẩm có sẵn của danh mục (chỉ đọc). Kiểu dữ liệu thực tế của catalog: văn bản hoặc danh sách lựa chọn. */
export function productFieldSummary(fields: readonly { key: string; label: string; type: string; options?: string[]; supplier_added?: boolean }[]): { key: string; label: string; typeLabel: string; optionCount: number; supplierAdded: boolean }[] {
  return fields.map((f) => ({
    key: f.key,
    label: f.label,
    typeLabel: f.type === "select" ? "Danh sách lựa chọn" : "Văn bản",
    optionCount: f.options?.length ?? 0,
    supplierAdded: f.supplier_added === true,
  }));
}

/**
 * Tóm tắt thay đổi chính giữa hai nội dung (dùng để so sánh phiên bản). Chỉ đếm, không hiện mã.
 */
export function summarizeChanges(before: CategoryKnowledgePayload, after: CategoryKnowledgePayload): { overviewChanged: boolean; sections: { label: string; added: number; removed: number }[] } {
  const keyOf = (v: unknown) => JSON.stringify(v);
  const diff = (a: string[], b: string[]) => {
    const sa = new Set(a), sb = new Set(b);
    return { added: [...sb].filter((x) => !sa.has(x)).length, removed: [...sa].filter((x) => !sb.has(x)).length };
  };
  const sections: { label: string; added: number; removed: number }[] = [];
  const push = (label: string, a: string[], b: string[]) => {
    const d = diff(a, b);
    if (d.added || d.removed) sections.push({ label, ...d });
  };
  for (const f of LIST_FIELDS) push(f.label, (before[f.key] as string[]), (after[f.key] as string[]));
  push("Thuật ngữ chuyên ngành", before.terminology.map((t) => keyOf(t)), after.terminology.map((t) => keyOf(t)));
  push("Thông số bổ sung", before.knowledge_specs.map(keyOf), after.knowledge_specs.map(keyOf));
  push("Nguồn tham khảo", before.approved_sources.map(keyOf), after.approved_sources.map(keyOf));
  push("Kinh nghiệm thương mại", before.commercial_experiences.map(keyOf), after.commercial_experiences.map(keyOf));
  return { overviewChanged: before.industry_overview !== after.industry_overview, sections };
}

/** Đếm mục đã có, dùng cho dòng tóm tắt "Thông tin đang có". Không tính điểm phần trăm. */
export function filledSections(p: CategoryKnowledgePayload): { filled: string[]; missing: string[] } {
  const filled: string[] = [];
  const missing: string[] = [];
  const check = (ok: boolean, label: string) => (ok ? filled : missing).push(label);
  check(p.industry_overview.trim().length > 0, "Tổng quan ngành hàng");
  check(p.terminology.length > 0, "Thuật ngữ chuyên ngành");
  check(p.buyer_questions.length > 0, "Câu hỏi của người mua");
  check(p.supplier_evaluation.length > 0, "Tiêu chí lựa chọn nhà cung cấp");
  check(p.commercial_risks.length > 0, "Rủi ro thương mại");
  check(p.editorial_guidance.length > 0, "Lưu ý khi viết bài");
  return { filled, missing };
}

/** Tên hiển thị của danh mục: tiếng Anh, rồi tiếng Việt, rồi slug (cùng quy tắc với phần còn lại của hệ thống). */
export function categoryDisplayName(c: { name_i18n?: unknown; slug: string }): string {
  const i18n = c.name_i18n as Record<string, string> | null | undefined;
  return (i18n?.en || i18n?.vi || c.slug).trim();
}

/** Chuyển danh mục lưu trữ sang dạng cây. Lưu trữ = status 'archived'. */
export function toCategoryLike(c: { id: string; slug: string; parent_id: string | null; name_i18n?: unknown; status?: string }): CategoryLike {
  return { id: c.id, slug: c.slug, parent_id: c.parent_id ?? null, archived: c.status === "archived", name: categoryDisplayName(c) };
}

/** Quyền truy cập màn hình: người quản lý hoặc người duyệt. Người viết bài không vào được. */
export function knowledgeScreenAccess(perms: { manage: boolean; review: boolean }): "full" | "review_only" | "none" {
  if (perms.manage) return "full";
  if (perms.review) return "review_only";
  return "none";
}

export type DetailPrimary = "SETUP" | "CONTINUE_DRAFT" | "REVIEW" | "WAITING" | "NEW_REVISION" | "UPDATE_FROM_PARENT" | "NONE";

/**
 * Hành động chính duy nhất theo trạng thái và quyền. Người chỉ có quyền duyệt không thấy hành động viết.
 */
export function primaryActionFor(status: KnowledgeListStatus, access: { manage: boolean; review: boolean }): DetailPrimary {
  if (status === "ARCHIVED") return "NONE";
  if (status === "PENDING") return access.review ? "REVIEW" : "WAITING";
  if (!access.manage) return "NONE";
  switch (status) {
    case "NOT_SET":
    case "INHERITED": return "SETUP";
    case "DRAFTING": return "CONTINUE_DRAFT";
    case "APPROVED": return "NEW_REVISION";
    case "NEEDS_UPDATE": return "UPDATE_FROM_PARENT";
  }
}
