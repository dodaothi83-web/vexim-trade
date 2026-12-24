import { keyOverlap } from "@/lib/content-opportunities/normalize";
import { INTENT_LABELS, type SearchIntent } from "@/lib/content-opportunities/intent";

/**
 * Phát hiện trùng ý định trước khi lập đề cương.
 *  - Trùng khóa hoặc tương đồng cao với trang đã đăng cùng ngành → UPDATE (cập nhật trang hiện có).
 *  - Trùng với bản nháp hoặc đề cương đang chờ → HOLD (đưa về người biên tập).
 *  - Ý định không rõ hoặc gần giống → HOLD.
 *  - Khác hẳn → RESEARCH (được phép nghiên cứu bài mới).
 */

export type DuplicateDecision = "RESEARCH" | "UPDATE" | "HOLD";

export interface CorpusItem {
  kind: "post" | "category" | "supplier_guide" | "draft" | "brief";
  id: string;
  title: string;
  url: string | null;
  keyKey: string;
  categorySlug: string | null;
  /** Các ngành suy ra từ tiêu đề khi bài chưa được gắn ngành. */
  inferredCategorySlugs?: string[];
  intent: SearchIntent | null;
  /** published: đang công khai; draft/queued: chưa công khai hoặc đang chờ xử lý. */
  state: "published" | "draft" | "queued";
}

export interface DuplicateCandidate {
  keyKey: string;
  categorySlug: string | null;
  intent: SearchIntent | null;
  /** Bỏ qua chính chủ đề đang xét (khi chạy lại cho cùng chủ đề). */
  excludeId?: string | null;
  /** Từ trong tên ngành. Chỉ trùng các từ này thì chưa phải trùng chủ đề. */
  categoryTokens?: string[];
}

const GENERIC_TOKENS = new Set(["vietnam", "guide", "buyer", "bulk", "sourcing"]);

/** Hai chủ đề có chung ít nhất một từ ngoài tên ngành và các từ chung chung hay không. */
function sharesTopicWord(a: string, b: string, categoryTokens: string[]): boolean {
  const skip = new Set(categoryTokens);
  const other = new Set(b.split(" "));
  return a.split(" ").some((t) => t && other.has(t) && !skip.has(t) && !GENERIC_TOKENS.has(t) && !/^20\d\d$/.test(t));
}

export interface DuplicateMatch {
  id: string;
  kind: CorpusItem["kind"];
  title: string;
  url: string | null;
  state: CorpusItem["state"];
  match: "exact_key" | "similar_key" | "same_intent_category" | "category_covers_intent";
}

export interface DuplicateAssessment {
  decision: DuplicateDecision;
  reason: string;
  matches: DuplicateMatch[];
  /** URL công khai cần cập nhật (chỉ có khi UPDATE). */
  existingUrl: string | null;
}

/** Trang danh mục trả lời trực tiếp nhu cầu "tìm nhà cung cấp" trong ngành hàng của nó. */
const CATEGORY_COVERS: ReadonlySet<SearchIntent> = new Set(["SUPPLIER_DISCOVERY"]);

export function assessDuplicateIntent(candidate: DuplicateCandidate, corpus: CorpusItem[]): DuplicateAssessment {
  const relevant = corpus.filter((item) => item.id !== candidate.excludeId);
  const matches: DuplicateMatch[] = [];

  for (const item of relevant) {
    if (!candidate.keyKey) break;
    if (item.keyKey && item.keyKey === candidate.keyKey) {
      matches.push({ id: item.id, kind: item.kind, title: item.title, url: item.url, state: item.state, match: "exact_key" });
      continue;
    }
    if (item.kind === "category" && candidate.categorySlug && item.categorySlug === candidate.categorySlug
      && candidate.intent && CATEGORY_COVERS.has(candidate.intent)) {
      matches.push({ id: item.id, kind: item.kind, title: item.title, url: item.url, state: item.state, match: "category_covers_intent" });
      continue;
    }
    const sameCategory = Boolean(candidate.categorySlug)
      && (item.categorySlug === candidate.categorySlug || (item.inferredCategorySlugs ?? []).includes(candidate.categorySlug ?? ""));
    if (sameCategory && item.intent && item.intent === candidate.intent
      && (!candidate.categoryTokens || sharesTopicWord(item.keyKey, candidate.keyKey, candidate.categoryTokens))) {
      const overlap = keyOverlap(item.keyKey, candidate.keyKey);
      if (overlap >= 0.6) matches.push({ id: item.id, kind: item.kind, title: item.title, url: item.url, state: item.state, match: "similar_key" });
      else if (overlap >= 0.34) matches.push({ id: item.id, kind: item.kind, title: item.title, url: item.url, state: item.state, match: "same_intent_category" });
    }
  }

  const published = matches.filter((m) => m.state === "published" && m.url);
  const pending = matches.filter((m) => m.state !== "published");
  const strongPublished = published.find((m) => m.match === "exact_key" || m.match === "similar_key" || m.match === "category_covers_intent");
  const uncertain = matches.find((m) => m.match === "same_intent_category");

  if (pending.some((m) => m.match === "exact_key")) {
    return {
      decision: "HOLD",
      reason: "Đã có bản nháp hoặc đề cương đang chờ cho cùng ý định. Mở mục đó để tiếp tục.",
      matches,
      existingUrl: null,
    };
  }
  if (strongPublished) {
    const label = strongPublished.kind === "category" ? "trang danh mục" : "bài đã đăng";
    return {
      decision: "UPDATE",
      reason: `Ý định này đã có ${label}. Nên cập nhật trang đó thay vì viết trang mới.`,
      matches,
      existingUrl: strongPublished.url,
    };
  }
  if (uncertain || pending.length > 0) {
    return {
      decision: "HOLD",
      reason: "Chưa rõ có trùng với nội dung hiện có không. Cần người biên tập so sánh trước.",
      matches,
      existingUrl: null,
    };
  }
  return { decision: "RESEARCH", reason: "Chưa có nội dung nào trả lời đúng câu hỏi này.", matches: [], existingUrl: null };
}

export function intentLabelOrDash(intent: SearchIntent | null): string {
  return intent ? INTENT_LABELS[intent] : "Chưa phân loại";
}
