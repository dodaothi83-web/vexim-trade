import { blogPostPath, DEFAULT_BLOG_CATEGORY } from "@/lib/blog/blog-categories";
import { hasHarvest } from "@/lib/content-opportunities/industry";
import { classifyIntent, type SearchIntent } from "@/lib/content-opportunities/intent";
import { keywordKey } from "@/lib/content-opportunities/normalize";
import { categoryName, duplicateFor, publicProductsIn, readinessFor, type OpportunityContext } from "@/lib/content-opportunities/service";
import type { Category, Post, SeoTopic } from "@/lib/types";

/**
 * Lộ trình nội dung theo ngành, đi ngược từ lúc người mua gửi yêu cầu báo giá.
 * Mỗi bước là một điều người mua phải biết. Bước nào chưa có bài trả lời thì đó là bài nên viết tiếp.
 * Chỉ đọc và xếp thứ tự, không gọi AI. Ngành mới tự có lộ trình khi đủ sản phẩm.
 */

/** Xếp theo khoảng cách tới lúc gửi yêu cầu báo giá: gần nhất đứng đầu. */
export const ROADMAP_STAGES = [
  { key: "specification", label: "Quy cách", question: "Cần ghi quy cách gì vào yêu cầu báo giá?", intents: ["PRODUCT_SPECIFICATION"] },
  { key: "order", label: "Số lượng và đóng gói", question: "Đặt bao nhiêu, đóng gói thế nào, lấy mẫu ra sao?", intents: ["PURCHASE_PREPARATION"] },
  { key: "supplier", label: "Nhà cung cấp", question: "Kiểm tra nhà cung cấp bằng cách nào?", intents: ["SUPPLIER_VERIFICATION", "SUPPLIER_DISCOVERY"] },
  { key: "import", label: "Nhập khẩu", question: "Cần giấy tờ và chi phí nhập khẩu nào?", intents: ["IMPORT_GUIDANCE"] },
  { key: "grade", label: "Chọn loại và giá", question: "Loại nào hợp nhu cầu, giá chênh vì sao?", intents: ["PRODUCT_COMPARISON", "PRICE_RESEARCH"] },
  { key: "season", label: "Mùa vụ", question: "Khi nào thu hoạch và nên đặt hàng lúc nào?", intents: ["MARKET_RESEARCH"] },
] as const satisfies readonly { key: string; label: string; question: string; intents: readonly SearchIntent[] }[];

export type StageKey = (typeof ROADMAP_STAGES)[number]["key"];
export type StageStatus = "published" | "draft" | "waiting" | "missing";

export const STAGE_STATUS_LABELS: Record<StageStatus, string> = {
  published: "Đã đăng",
  draft: "Chờ duyệt",
  waiting: "Chưa viết",
  missing: "Chưa có chủ đề",
};

export interface RoadmapStage {
  key: StageKey;
  label: string;
  question: string;
  status: StageStatus;
  published: { id: string; title: string; path: string }[];
  drafts: { id: string; title: string }[];
  topics: { id: string; query: string }[];
}

export interface IndustryRoadmap {
  categoryId: string;
  slug: string;
  name: string;
  stages: RoadmapStage[];
}

export interface QueueItem {
  topicId: string;
  query: string;
  categoryName: string;
  stageLabel: string;
  /** Đúng khi bước này chưa có bài nào, sai khi là bài viết thêm cho bước đã có bài. */
  fillsGap: boolean;
}

export interface ContentRoadmap {
  industries: IndustryRoadmap[];
  notReady: { slug: string; name: string; missing: string[] }[];
  queue: QueueItem[];
}

export function stageIndexOf(intent: SearchIntent | null): number {
  return intent ? ROADMAP_STAGES.findIndex((s) => (s.intents as readonly string[]).includes(intent)) : -1;
}

const MONTH_AND_YEAR = /\b(january|february|march|april|may|june|july|august|september|october|november|december)\b[^.]*\b20\d\d\b/i;

/** Tin thị trường theo thời điểm (giá tháng 11, số liệu xuất khẩu) không trả lời câu hỏi mua hàng lâu dài. */
export function isMarketNews(title: string): boolean {
  return MONTH_AND_YEAR.test(title) || /\bexports?\b/i.test(title);
}

/** Bài đã đăng trả lời bước nào của người mua. Không rõ thì trả -1, không tính là đã trả lời. */
export function stageIndexOfTitle(title: string): number {
  if (isMarketNews(title)) return -1;
  const text = title.toLowerCase();
  const stage = (key: StageKey) => ROADMAP_STAGES.findIndex((s) => s.key === key);
  if (/landed cost|freight|compliance|\beudr\b|food safety/.test(text)) return stage("import");
  if (/traceab/.test(text)) return stage("supplier");
  if (/quality yield|oil content|moisture|density/.test(text)) return stage("specification");
  return stageIndexOf(classifyIntent({ query: title }));
}

/**
 * Bài chưa gắn ngành thuộc ngành nào, đoán theo tiêu đề. Chỉ xét ngành không có ngành con,
 * và chỉ lấy ngành khớp nhiều từ nhất, để bài tiêu xay không bị tính cho tiêu đen.
 */
export function leafCategoriesOfTitle(title: string, categories: Category[]): string[] {
  const parents = new Set(categories.map((c) => c.parent_id).filter(Boolean));
  const tokens = new Set(keywordKey(title).split(" "));
  const scored = categories.filter((c) => !parents.has(c.id)).map((c) => {
    const own = [...new Set(keywordKey(categoryName(c)).split(" ").filter(Boolean))];
    const hits = own.filter((t) => tokens.has(t)).length;
    return { id: c.id, hits, ratio: own.length > 0 ? hits / own.length : 0 };
  }).filter((x) => x.ratio >= 0.5);
  const bestHits = Math.max(0, ...scored.map((x) => x.hits));
  const top = scored.filter((x) => x.hits === bestHits);
  const bestRatio = Math.max(0, ...top.map((x) => x.ratio));
  return top.filter((x) => x.ratio === bestRatio).map((x) => x.id);
}

function belongsTo(post: Post, categoryId: string, categories: Category[]): boolean {
  if ((post.related_categories ?? []).includes(categoryId)) return true;
  return leafCategoriesOfTitle(post.title, categories).includes(categoryId);
}

function aiReview(post: Post): { topic_id?: unknown; state?: unknown } {
  return (post.ai_review ?? {}) as { topic_id?: unknown; state?: unknown };
}

function stageIndexOfPost(post: Post, topics: SeoTopic[]): number {
  const topic = post.origin === "ai" ? topics.find((t) => t.id === aiReview(post).topic_id) : undefined;
  return topic?.intent ? stageIndexOf(topic.intent) : stageIndexOfTitle(post.title);
}

function answersOf(ctx: OpportunityContext, categoryId: string, now: Date) {
  return ctx.posts
    .filter((p) => p.category === DEFAULT_BLOG_CATEGORY && belongsTo(p, categoryId, ctx.categories))
    .map((post) => ({
      post,
      stage: stageIndexOfPost(post, ctx.topics),
      live: post.status === "published" && (!post.published_at || new Date(post.published_at) <= now),
    }))
    .filter((x) => x.stage >= 0);
}

/** Chủ đề máy được tự viết: không trùng bài nào, chưa có bài, dàn ý không bị giữ lại hay từ chối. */
function canQueue(topic: SeoTopic, ctx: OpportunityContext): boolean {
  if (topic.status === "archived" || topic.duplicate_decision === "HOLD") return false;
  if (ctx.briefs.some((b) => b.topic_id === topic.id && b.status !== "ARCHIVED" && (b.status === "REJECTED" || b.research_decision !== "READY"))) return false;
  return duplicateFor(topic, ctx).decision === "RESEARCH";
}

export function buildRoadmap(ctx: OpportunityContext, now: Date = new Date()): ContentRoadmap {
  const industries: IndustryRoadmap[] = [];
  const notReady: ContentRoadmap["notReady"] = [];
  const queue: (QueueItem & { stage: number; round: number; covered: number })[] = [];
  const written = new Set(ctx.posts.filter((p) => p.origin === "ai" && aiReview(p).state !== "failed").map((p) => aiReview(p).topic_id));

  for (const category of ctx.categories) {
    if (!category.is_published || publicProductsIn(ctx, category.slug).length === 0) continue;
    const name = categoryName(category);
    const readiness = readinessFor(ctx, category);
    if (!readiness.ready) {
      notReady.push({ slug: category.slug, name, missing: readiness.missing });
      continue;
    }
    const answers = answersOf(ctx, category.id, now);
    // Chủ đề riêng của ngành đứng trước chủ đề mẫu giống nhau ở mọi ngành.
    const topics = ctx.topics
      .filter((t) => t.category_id === category.id && t.status !== "archived" && !written.has(t.id))
      .sort((a, b) => Number(a.source_key?.startsWith("auto:") ?? false) - Number(b.source_key?.startsWith("auto:") ?? false));
    const stages: RoadmapStage[] = [];
    ROADMAP_STAGES.forEach((s, index) => {
      if (s.key === "season" && !hasHarvest(category, ctx.categories)) return;
      const published = answers.filter((a) => a.stage === index && a.live).map(({ post }) => ({ id: post.id, title: post.title, path: blogPostPath(post) }));
      const drafts = answers.filter((a) => a.stage === index && !a.live).map(({ post }) => ({ id: post.id, title: post.title }));
      const waiting = topics.filter((t) => stageIndexOf(t.intent) === index);
      stages.push({
        key: s.key, label: s.label, question: s.question,
        status: published.length > 0 ? "published" : drafts.length > 0 ? "draft" : waiting.length > 0 ? "waiting" : "missing",
        published, drafts, topics: waiting.map((t) => ({ id: t.id, query: t.query })),
      });
      const answered = published.length + drafts.length > 0;
      waiting.filter((t) => canQueue(t, ctx)).forEach((t, i) => queue.push({
        topicId: t.id, query: t.query, categoryName: name, stageLabel: s.label, fillsGap: !answered && i === 0,
        stage: index, round: published.length + drafts.length + i, covered: answers.length,
      }));
    });
    industries.push({ categoryId: category.id, slug: category.slug, name, stages });
  }

  // Bước còn trống đi trước, gần yêu cầu báo giá đi trước, ngành ít bài đi trước để các ngành luân phiên nhau.
  queue.sort((a, b) => Number(b.fillsGap) - Number(a.fillsGap) || a.round - b.round || a.stage - b.stage || a.covered - b.covered || a.categoryName.localeCompare(b.categoryName));
  return {
    industries: industries.sort((a, b) => a.name.localeCompare(b.name)),
    notReady: notReady.sort((a, b) => a.name.localeCompare(b.name)),
    queue: queue.map(({ topicId, query, categoryName: c, stageLabel, fillsGap }) => ({ topicId, query, categoryName: c, stageLabel, fillsGap })),
  };
}

/** Bài đã đăng cùng ngành ở bước kế tiếp, gần yêu cầu báo giá hơn. Bước cuối thì không có, nút gửi yêu cầu là bước kế tiếp. */
export function nextArticleFor(ctx: OpportunityContext, topic: Pick<SeoTopic, "category_id" | "intent">, now: Date = new Date()): { title: string; path: string } | null {
  const current = stageIndexOf(topic.intent);
  if (!topic.category_id || current <= 0) return null;
  const next = answersOf(ctx, topic.category_id, now)
    .filter((a) => a.live && a.stage < current)
    .sort((a, b) => b.stage - a.stage || (b.post.published_at ?? "").localeCompare(a.post.published_at ?? ""))[0];
  return next ? { title: next.post.title, path: blogPostPath(next.post) } : null;
}
