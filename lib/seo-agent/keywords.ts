/**
 * Keyword / chủ đề ứng viên cho AI SEO Manager (file thuần, kiểm thử được).
 *
 * Nguyên tắc:
 * - Không có search volume, độ khó, CPC, thứ hạng hay traffic. Chưa có dữ liệu thật thì không đoán.
 * - Nhập CSV luôn qua bước xem trước; người dùng chọn từng dòng. Mọi dòng nhập vào là "candidate".
 * - Chống trùng ở hai lớp: trong file và với dữ liệu đã có (mã chủ đề, truy vấn chuẩn hoá).
 * - Danh mục chỉ ghép theo URL chuẩn https://www.veximtrade.com/products/<slug>.
 */

export const SEO_PROJECT = "vexim";
export const SITE_ORIGIN = "https://www.veximtrade.com";

export const KEYWORD_FORMATS = ["guide", "compare", "update", "other"] as const;
export const KEYWORD_INTENTS = ["informational", "commercial", "transactional", "navigational", "unknown"] as const;
export const EDITORIAL_STATUSES = ["candidate", "approved", "hold", "rejected", "briefed", "done"] as const;

export type KeywordFormat = (typeof KEYWORD_FORMATS)[number];
export type KeywordIntent = (typeof KEYWORD_INTENTS)[number];
export type EditorialStatus = (typeof EDITORIAL_STATUSES)[number];

export const INTENT_LABELS: Record<KeywordIntent, string> = {
  informational: "Tìm hiểu",
  commercial: "So sánh trước khi mua",
  transactional: "Sẵn sàng giao dịch",
  navigational: "Tìm trang cụ thể",
  unknown: "Chưa xác định",
};

export const STATUS_LABELS: Record<EditorialStatus, string> = {
  candidate: "Ứng viên",
  approved: "Đã duyệt",
  hold: "Tạm giữ",
  rejected: "Loại",
  briefed: "Đã có brief duyệt",
  done: "Hoàn tất",
};

export interface KeywordRecord {
  id: string;
  project: string;
  topic_id: string | null;
  query: string;
  query_normalized: string;
  format: KeywordFormat;
  intent: KeywordIntent;
  language: string;
  target_country: string | null;
  buyer_question: string | null;
  required_evidence: string | null;
  cta_label: string | null;
  reference_url: string | null;
  category_id: string | null;
  cluster_id: string | null;
  cluster_role: "pillar" | "supporting" | null;
  priority: number | null;
  editorial_status: EditorialStatus;
  assigned_url: string | null;
  assigned_post_id: string | null;
  source: "manual" | "csv" | "kb";
  import_batch: string | null;
  kb_version: string | null;
  notes: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Chuẩn hoá truy vấn để so trùng: chữ thường, bỏ dấu, gộp khoảng trắng, bỏ dấu câu thừa. */
export function normalizeQuery(query: string): string {
  return (query ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9/%.+-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

/**
 * Gợi ý ý định tìm kiếm từ định dạng và câu chữ. Chỉ là gợi ý ban đầu để người biên tập sửa;
 * không phải dữ liệu đo được.
 */
export function suggestIntent(query: string, format: string): KeywordIntent {
  const q = normalizeQuery(query);
  if (/\b(quote|quotation|rfq|order|buy|price list|sample request)\b/.test(q) && !/\btemplate|checklist\b/.test(q)) return "transactional";
  if (format === "compare" || /\bvs\b|\bversus\b|\bcompare|comparison\b/.test(q)) return "commercial";
  if (/\bsuppliers?\b|\bmanufacturers?\b|\bexporters?\b|\bprice\b|\bmoq\b/.test(q)) return "commercial";
  if (/\bveximtrade|vexim\b/.test(q)) return "navigational";
  return "informational";
}

/** Slug danh mục từ URL chuẩn /products/<slug>. Mọi URL khác (kể cả domain khác) → null. */
export function categorySlugFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.host !== "www.veximtrade.com") return null;
  const match = /^\/products\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(parsed.pathname);
  return match?.[1] ?? null;
}

export function categoryUrl(slug: string): string {
  return `${SITE_ORIGIN}/products/${slug}`;
}

/** Chỉ chấp nhận URL công khai của Vexim (dùng cho assigned_url / CTA). */
export function veximPublicUrl(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  try {
    const url = new URL(value.startsWith("/") ? `${SITE_ORIGIN}${value}` : value);
    if (url.protocol !== "https:" || url.host !== "www.veximtrade.com" || url.username || url.password) return null;
    if (/^\/(crm|api|supplier-portal|admin|login|account)(\/|$)/.test(url.pathname)) return null;
    url.hash = "";
    return url.toString().replace(/\/$/, "") || SITE_ORIGIN;
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------------------
 * CSV
 * ------------------------------------------------------------------------- */

/** Bộ đọc CSV theo RFC 4180 (ngoặc kép, dấu phẩy trong ô, xuống dòng trong ô). */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const HEADER_ALIASES: Record<string, string> = {
  id: "topic_id", topic: "topic_id", topic_id: "topic_id",
  query: "query", keyword: "query", keywords: "query",
  format: "format",
  intent: "intent",
  language: "language", lang: "language",
  country: "target_country", target_country: "target_country", market: "target_country",
  buyer_question: "buyer_question", question: "buyer_question",
  required_evidence: "required_evidence", evidence: "required_evidence",
  cta: "cta_label", cta_label: "cta_label",
  reference: "reference_url", reference_url: "reference_url", category_url: "reference_url",
  priority: "priority",
  status: "status",
  notes: "notes",
};

/** Cột số liệu không được nhận: nếu file có, báo rõ và bỏ qua thay vì lưu số chưa kiểm chứng. */
const METRIC_HEADERS = /^(search_?volume|volume|sv|kd|keyword_?difficulty|difficulty|cpc|traffic|rank|ranking|position)$/;

export interface CategoryRef {
  id: string;
  slug: string;
}

export interface ExistingKeywordRef {
  id: string;
  topic_id: string | null;
  query_normalized: string;
  language: string;
  target_country: string | null;
}

export interface CsvPreviewRow {
  line: number;
  key: string;
  topic_id: string | null;
  query: string;
  query_normalized: string;
  format: KeywordFormat;
  intent: KeywordIntent;
  intent_suggested: boolean;
  language: string;
  target_country: string | null;
  buyer_question: string | null;
  required_evidence: string | null;
  cta_label: string | null;
  reference_url: string | null;
  category_slug: string | null;
  category_id: string | null;
  priority: number | null;
  notes: string | null;
  errors: string[];
  warnings: string[];
  /** duplicate_in_file: trùng dòng trước trong cùng file; duplicate_existing: đã có trong hệ thống. */
  duplicate: null | { kind: "in_file"; line: number } | { kind: "existing"; keywordId: string; by: "topic_id" | "query" };
  selectable: boolean;
}

export interface CsvPreview {
  rows: CsvPreviewRow[];
  ignoredColumns: string[];
  headerErrors: string[];
  counts: { total: number; selectable: number; duplicates: number; errors: number };
}

const clip = (value: string | undefined, max: number): string | null => {
  const v = (value ?? "").replace(/\s+/g, " ").trim();
  return v ? v.slice(0, max) : null;
};

export const MAX_CSV_ROWS = 500;

function dupKey(q: string, language: string, country: string | null): string {
  return `${q}|${language}|${country ?? ""}`;
}

/**
 * Xem trước CSV: không ghi gì. Trả từng dòng với lỗi, cảnh báo, trùng lặp và danh mục đã ghép.
 * Dòng có lỗi hoặc trùng không thể chọn.
 */
export function previewKeywordCsv(csv: string, ctx: { categories: CategoryRef[]; existing: ExistingKeywordRef[]; defaultLanguage?: string }): CsvPreview {
  const table = parseCsv(csv);
  const headerErrors: string[] = [];
  if (table.length === 0) return { rows: [], ignoredColumns: [], headerErrors: ["File trống."], counts: { total: 0, selectable: 0, duplicates: 0, errors: 0 } };
  const header = table[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const ignoredColumns = header.filter((h) => METRIC_HEADERS.test(h) || !(h in HEADER_ALIASES));
  const index = new Map<string, number>();
  header.forEach((h, i) => {
    const key = HEADER_ALIASES[h];
    if (key && !METRIC_HEADERS.test(h) && !index.has(key)) index.set(key, i);
  });
  if (!index.has("query")) headerErrors.push("Thiếu cột query (hoặc keyword).");
  const body = table.slice(1);
  if (body.length > MAX_CSV_ROWS) headerErrors.push(`File có ${body.length} dòng; tối đa ${MAX_CSV_ROWS} dòng mỗi lần.`);
  if (headerErrors.length) return { rows: [], ignoredColumns, headerErrors, counts: { total: body.length, selectable: 0, duplicates: 0, errors: 0 } };

  const bySlug = new Map(ctx.categories.map((c) => [c.slug, c.id]));
  const existingTopic = new Map(ctx.existing.filter((e) => e.topic_id).map((e) => [e.topic_id!, e.id]));
  const existingQuery = new Map(ctx.existing.map((e) => [dupKey(e.query_normalized, e.language, e.target_country), e.id]));
  const seenTopic = new Map<string, number>();
  const seenQuery = new Map<string, number>();
  const get = (cells: string[], key: string) => (index.has(key) ? cells[index.get(key)!] : undefined);

  const rows: CsvPreviewRow[] = body.map((cells, i) => {
    const line = i + 2;
    const errors: string[] = [];
    const warnings: string[] = [];
    const query = clip(get(cells, "query"), 200) ?? "";
    if (!query) errors.push("Thiếu truy vấn.");
    const topicRaw = clip(get(cells, "topic_id"), 10)?.toUpperCase() ?? null;
    const topic_id = topicRaw && /^[A-Z][0-9]{2,3}$/.test(topicRaw) ? topicRaw : null;
    if (topicRaw && !topic_id) errors.push(`Mã chủ đề "${topicRaw}" không hợp lệ (dạng C01).`);
    const formatRaw = (clip(get(cells, "format"), 20) ?? "guide").toLowerCase();
    const format = (KEYWORD_FORMATS as readonly string[]).includes(formatRaw) ? (formatRaw as KeywordFormat) : "other";
    if (format === "other" && formatRaw !== "other") warnings.push(`Định dạng "${formatRaw}" không có trong danh sách, ghi là other.`);
    const intentRaw = (clip(get(cells, "intent"), 20) ?? "").toLowerCase();
    const intentGiven = (KEYWORD_INTENTS as readonly string[]).includes(intentRaw);
    const intent = intentGiven ? (intentRaw as KeywordIntent) : suggestIntent(query, format);
    const language = (clip(get(cells, "language"), 5) ?? ctx.defaultLanguage ?? "en").toLowerCase();
    if (!/^[a-z]{2}$/.test(language)) errors.push(`Ngôn ngữ "${language}" không hợp lệ (dạng en, vi).`);
    const countryRaw = clip(get(cells, "target_country"), 5)?.toUpperCase() ?? null;
    const target_country = countryRaw && /^[A-Z]{2}$/.test(countryRaw) ? countryRaw : null;
    if (countryRaw && !target_country) errors.push(`Mã quốc gia "${countryRaw}" không hợp lệ (ISO 2 chữ).`);
    const priorityRaw = clip(get(cells, "priority"), 3);
    const priority = priorityRaw && /^[1-3]$/.test(priorityRaw) ? Number(priorityRaw) : null;
    if (priorityRaw && priority === null) warnings.push("Ưu tiên chỉ nhận 1, 2 hoặc 3; để trống.");
    const reference_url = clip(get(cells, "reference_url"), 500);
    const category_slug = categorySlugFromUrl(reference_url);
    const category_id = category_slug ? bySlug.get(category_slug) ?? null : null;
    if (reference_url && !category_slug) warnings.push("URL tham chiếu không phải trang danh mục chuẩn /products/<slug>; chưa ghép danh mục.");
    if (category_slug && !category_id) warnings.push(`Danh mục "${category_slug}" không có hoặc chưa công khai.`);
    if (reference_url && !/^https:\/\//.test(reference_url)) errors.push("URL tham chiếu phải bắt đầu bằng https://.");
    const statusRaw = (clip(get(cells, "status"), 20) ?? "").toLowerCase();
    if (statusRaw && statusRaw !== "candidate") warnings.push(`Trạng thái "${statusRaw}" trong file bị bỏ qua; dòng nhập vào luôn là ứng viên.`);

    const query_normalized = normalizeQuery(query);
    let duplicate: CsvPreviewRow["duplicate"] = null;
    const qKey = dupKey(query_normalized, language, target_country);
    if (topic_id && existingTopic.has(topic_id)) duplicate = { kind: "existing", keywordId: existingTopic.get(topic_id)!, by: "topic_id" };
    else if (query_normalized && existingQuery.has(qKey)) duplicate = { kind: "existing", keywordId: existingQuery.get(qKey)!, by: "query" };
    else if (topic_id && seenTopic.has(topic_id)) duplicate = { kind: "in_file", line: seenTopic.get(topic_id)! };
    else if (query_normalized && seenQuery.has(qKey)) duplicate = { kind: "in_file", line: seenQuery.get(qKey)! };
    if (topic_id && !seenTopic.has(topic_id)) seenTopic.set(topic_id, line);
    if (query_normalized && !seenQuery.has(qKey)) seenQuery.set(qKey, line);

    return {
      line, key: topic_id ?? `L${line}`, topic_id, query, query_normalized, format, intent, intent_suggested: !intentGiven,
      language, target_country,
      buyer_question: clip(get(cells, "buyer_question"), 400),
      required_evidence: clip(get(cells, "required_evidence"), 600),
      cta_label: clip(get(cells, "cta_label"), 120),
      reference_url, category_slug, category_id, priority,
      notes: clip(get(cells, "notes"), 2000),
      errors, warnings, duplicate,
      selectable: errors.length === 0 && duplicate === null,
    };
  });
  return {
    rows,
    ignoredColumns,
    headerErrors,
    counts: {
      total: rows.length,
      selectable: rows.filter((r) => r.selectable).length,
      duplicates: rows.filter((r) => r.duplicate).length,
      errors: rows.filter((r) => r.errors.length > 0).length,
    },
  };
}

/** Bản ghi sẽ chèn cho các dòng người dùng đã chọn. Dòng không chọn được thì bỏ qua. */
export function rowsToInsert(preview: CsvPreview, selectedKeys: readonly string[], meta: { source: "csv" | "kb"; batch: string; kbVersion: string | null; actor: string }) {
  const chosen = new Set(selectedKeys);
  return preview.rows
    .filter((r) => r.selectable && chosen.has(r.key))
    .map((r) => ({
      project: SEO_PROJECT,
      topic_id: r.topic_id,
      query: r.query,
      query_normalized: r.query_normalized,
      format: r.format,
      intent: r.intent,
      language: r.language,
      target_country: r.target_country,
      buyer_question: r.buyer_question,
      required_evidence: r.required_evidence,
      cta_label: r.cta_label,
      reference_url: r.reference_url,
      category_id: r.category_id,
      priority: r.priority,
      editorial_status: "candidate" as const,
      source: meta.source,
      import_batch: meta.batch,
      kb_version: meta.kbVersion,
      notes: r.notes,
      created_by: meta.actor,
      updated_by: meta.actor,
    }));
}

/* ---------------------------------------------------------------------------
 * Nhập tay / sửa
 * ------------------------------------------------------------------------- */

export interface KeywordInput {
  query: string;
  topic_id: string | null;
  format: KeywordFormat;
  intent: KeywordIntent;
  language: string;
  target_country: string | null;
  buyer_question: string | null;
  required_evidence: string | null;
  cta_label: string | null;
  category_id: string | null;
  cluster_id: string | null;
  cluster_role: "pillar" | "supporting" | null;
  priority: number | null;
  editorial_status: EditorialStatus;
  assigned_url: string | null;
  notes: string | null;
}

export function validateKeywordInput(raw: Record<string, unknown>): { ok: true; value: KeywordInput } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const str = (k: string, max: number) => clip(typeof raw[k] === "string" ? (raw[k] as string) : undefined, max);
  const query = str("query", 200);
  if (!query) errors.push("Nhập truy vấn.");
  const topicRaw = str("topic_id", 10)?.toUpperCase() ?? null;
  if (topicRaw && !/^[A-Z][0-9]{2,3}$/.test(topicRaw)) errors.push("Mã chủ đề dạng C01.");
  const format = (str("format", 20) ?? "guide") as KeywordFormat;
  if (!KEYWORD_FORMATS.includes(format)) errors.push("Định dạng không hợp lệ.");
  const intentRaw = str("intent", 20);
  const intent = (intentRaw ?? suggestIntent(query ?? "", format)) as KeywordIntent;
  if (!KEYWORD_INTENTS.includes(intent)) errors.push("Ý định không hợp lệ.");
  const language = (str("language", 5) ?? "en").toLowerCase();
  if (!/^[a-z]{2}$/.test(language)) errors.push("Ngôn ngữ dạng en, vi.");
  const country = str("target_country", 5)?.toUpperCase() ?? null;
  if (country && !/^[A-Z]{2}$/.test(country)) errors.push("Quốc gia dạng mã ISO 2 chữ.");
  const priorityRaw = str("priority", 3);
  const priority = priorityRaw ? Number(priorityRaw) : null;
  if (priority !== null && ![1, 2, 3].includes(priority)) errors.push("Ưu tiên 1, 2 hoặc 3.");
  const status = (str("editorial_status", 20) ?? "candidate") as EditorialStatus;
  if (!EDITORIAL_STATUSES.includes(status)) errors.push("Trạng thái biên tập không hợp lệ.");
  const assignedRaw = str("assigned_url", 500);
  const assigned_url = assignedRaw ? veximPublicUrl(assignedRaw) : null;
  if (assignedRaw && !assigned_url) errors.push("URL đích phải là trang công khai của www.veximtrade.com.");
  if (format === "update" && status === "approved" && !assigned_url) errors.push("Chủ đề dạng update cần URL đích có thật trước khi duyệt.");
  const roleRaw = str("cluster_role", 20);
  const cluster_role = roleRaw === "pillar" || roleRaw === "supporting" ? roleRaw : null;
  const uuid = (k: string) => {
    const v = str(k, 40);
    if (v && !/^[0-9a-f-]{36}$/i.test(v)) errors.push(`${k} không hợp lệ.`);
    return v || null;
  };
  const category_id = uuid("category_id");
  const cluster_id = uuid("cluster_id");
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      query: query!, topic_id: topicRaw, format, intent, language, target_country: country,
      buyer_question: str("buyer_question", 400), required_evidence: str("required_evidence", 600), cta_label: str("cta_label", 120),
      category_id, cluster_id, cluster_role: cluster_id ? cluster_role : null, priority, editorial_status: status, assigned_url,
      notes: str("notes", 2000),
    },
  };
}

/* ---------------------------------------------------------------------------
 * Nhóm trùng / gần trùng và bộ lọc
 * ------------------------------------------------------------------------- */

function tokens(q: string): Set<string> {
  return new Set(normalizeQuery(q).split(/[^a-z0-9]+/).filter((t) => t.length >= 2 && !STOP.has(t) && !/^\d+$/.test(t) && !/^q[1-4]$/.test(t)));
}
/**
 * Từ không mang ý định riêng (tên nước, năm, tháng, chữ chung của bài SEO). Bỏ đi để hai bài khác mặt hàng
 * như "pepper prices November 2026 buyer guide" và "coffee prices November 2026 buyer guide" không bị coi là trùng.
 */
const STOP = new Set([
  "vs", "the", "and", "for", "of", "in", "to", "from", "a", "an", "on", "what", "how", "why", "your", "you", "is", "are",
  "vietnam", "vietnamese", "us", "global",
  "buyer", "buyers", "guide", "guides", "bulk", "sourcing", "export", "exports", "price", "prices", "market", "update", "insights", "checklist", "need", "know", "should",
  "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december",
]);

/**
 * Mức trùng ý định giữa hai tiêu đề/truy vấn: Jaccard và số từ có nghĩa dùng chung.
 * Chỉ trùng tên mặt hàng (ví dụ "black pepper") không đủ để coi là cùng ý định.
 */
export function intentOverlap(a: string, b: string): { similarity: number; shared: number } {
  const ta = tokens(a);
  const tb = tokens(b);
  let shared = 0;
  ta.forEach((t) => { if (tb.has(t)) shared++; });
  const union = ta.size + tb.size - shared;
  return { similarity: union ? shared / union : 0, shared };
}

export function querySimilarity(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.size || !tb.size) return 0;
  let common = 0;
  ta.forEach((t) => { if (tb.has(t)) common++; });
  return common / (ta.size + tb.size - common);
}

/** Nhóm keyword gần trùng (cùng ngôn ngữ, Jaccard ≥ ngưỡng) để người biên tập gộp hay tách. */
export function groupNearDuplicates<T extends { id: string; query: string; language: string }>(items: readonly T[], threshold = 0.6): T[][] {
  const parent = new Map(items.map((i) => [i.id, i.id]));
  const find = (id: string): string => (parent.get(id) === id ? id : find(parent.get(id)!));
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (items[i].language === items[j].language && querySimilarity(items[i].query, items[j].query) >= threshold) {
        parent.set(find(items[j].id), find(items[i].id));
      }
    }
  }
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const root = find(item.id);
    groups.set(root, [...(groups.get(root) ?? []), item]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

export interface KeywordFilters {
  category?: string | null;
  priority?: string | null;
  intent?: string | null;
  status?: string | null;
  q?: string | null;
}

export function filterKeywords<T extends Pick<KeywordRecord, "category_id" | "priority" | "intent" | "editorial_status" | "query" | "topic_id">>(rows: readonly T[], f: KeywordFilters): T[] {
  const q = f.q ? normalizeQuery(f.q) : "";
  return rows.filter((r) =>
    (!f.category || (f.category === "none" ? !r.category_id : r.category_id === f.category)) &&
    (!f.priority || (f.priority === "none" ? r.priority === null : String(r.priority) === f.priority)) &&
    (!f.intent || r.intent === f.intent) &&
    (!f.status || r.editorial_status === f.status) &&
    (!q || normalizeQuery(r.query).includes(q) || (r.topic_id ?? "").toLowerCase() === q));
}
