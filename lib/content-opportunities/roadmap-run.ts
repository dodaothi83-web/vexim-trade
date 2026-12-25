import "server-only";
import { getStore } from "@/lib/db";
import { checkArticle, prepareOutline, writeArticle, type FlowDeps } from "@/lib/content-opportunities/article-flow";
import { MAX_DRAFT_ATTEMPTS } from "@/lib/content-opportunities/draft-service";
import { vietnamDay } from "@/lib/content-opportunities/draft-rules";
import { buildRoadmap } from "@/lib/content-opportunities/roadmap";
import { discoverOpportunities, loadOpportunityContext } from "@/lib/content-opportunities/service";
import type { SeoAgentSettings } from "@/lib/types";

/**
 * Tự viết bản nháp theo lộ trình. Mỗi lần gọi chỉ làm một chặng (dàn ý, viết, kiểm tra) để không vượt thời gian chạy.
 * Gọi lặp trong ngày là an toàn: mỗi ngày trong lịch tối đa một bài, không có bài nào tự đăng.
 */

export const SCHEDULE_ACTOR = { email: "content-roadmap@system", name: "Lịch tự động" };

const DAY_MS = 24 * 60 * 60 * 1000;
/** Số lần lập dàn ý tối đa mỗi ngày, để lỗi lặp lại không tốn tiền. */
const MAX_OUTLINES_PER_DAY = 3;
const MAX_CHECKS = 2;
/** Chủ đề lập dàn ý lỗi thì nghỉ một tuần, nhường chủ đề khác. */
const FAILED_TOPIC_REST_MS = 7 * DAY_MS;

export type ScheduleState = "off" | "stopped" | "paused" | "not_due" | "due";

type ScheduleSettings = Pick<SeoAgentSettings, "auto_generate_enabled" | "emergency_stopped" | "automation_paused" | "publish_weekdays" | "run_hour">;

/** Đã tới lúc chạy chưa, theo giờ Việt Nam. */
export function scheduleState(settings: ScheduleSettings | null, now: Date): ScheduleState {
  if (!settings?.auto_generate_enabled) return "off";
  if (settings.emergency_stopped) return "stopped";
  if (settings.automation_paused) return "paused";
  const local = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const weekday = local.getUTCDay() || 7;
  return settings.publish_weekdays.includes(weekday) && local.getUTCHours() >= settings.run_hour ? "due" : "not_due";
}

export type RoadmapStep =
  | { step: Exclude<ScheduleState, "due"> | "busy" | "done_today" | "week_full" | "nothing_to_write" }
  | { step: "outlined" | "written" | "checked"; id: string }
  | { step: "failed"; message: string };

export async function runRoadmapStep(deps: FlowDeps = {}): Promise<RoadmapStep> {
  const store = deps.store ?? getStore();
  const now = deps.now ?? new Date();
  const settings = await store.getStudioSettings();
  const state = scheduleState(settings, now);
  if (state !== "due" || !settings) return { step: state === "due" ? "off" : state };

  const flow: FlowDeps = { ...deps, store };
  const today = vietnamDay(now);
  const isToday = (iso: string) => vietnamDay(new Date(iso)) === today;
  const posts = await store.listPosts();

  // Bài hôm nay đã có: viết tiếp nếu lỗi, kiểm tra nếu mới viết xong.
  const post = posts.find((p) => p.origin === "ai" && p.created_by === SCHEDULE_ACTOR.name && isToday(p.created_at));
  if (post) {
    const review = (post.ai_review ?? {}) as { state?: unknown; brief_id?: unknown; attempts?: unknown; editorial?: unknown; schedule_checks?: unknown };
    if (review.state === "generating") return { step: "busy" };
    if (review.state === "failed") {
      if (typeof review.brief_id !== "string" || Number(review.attempts ?? 1) >= MAX_DRAFT_ATTEMPTS) return { step: "done_today" };
      const retried = await writeArticle(review.brief_id, SCHEDULE_ACTOR, flow);
      return retried.ok ? { step: "written", id: retried.postId } : { step: "failed", message: retried.message };
    }
    const checks = Number(review.schedule_checks ?? 0);
    if (post.status !== "draft" || review.editorial || checks >= MAX_CHECKS) return { step: "done_today" };
    // Ghi trước khi gọi AI để lần gọi sau không chạy trùng quá giới hạn.
    await store.updatePost(post.id, { ai_review: { ...post.ai_review, schedule_checks: checks + 1 } });
    const checked = await checkArticle(post.id, SCHEDULE_ACTOR, flow);
    return checked.ok ? { step: "checked", id: post.id } : { step: "failed", message: checked.message };
  }

  const recent = posts.filter((p) => p.origin === "ai" && now.getTime() - Date.parse(p.created_at) < 7 * DAY_MS).length;
  if (recent >= settings.weekly_post_target) return { step: "week_full" };

  let ctx = await loadOpportunityContext(store);
  const withPost = new Set(posts.map((p) => (p.ai_review as { brief_id?: unknown } | null)?.brief_id));
  const brief = ctx.briefs.find((b) => b.created_by === SCHEDULE_ACTOR.email && b.status === "APPROVED" && isToday(b.created_at) && !withPost.has(b.id));
  if (brief) {
    const written = await writeArticle(brief.id, SCHEDULE_ACTOR, flow);
    return written.ok ? { step: "written", id: written.postId } : { step: "failed", message: written.message };
  }

  const jobs = await store.listSeoJobs({ since: new Date(now.getTime() - FAILED_TOPIC_REST_MS).toISOString() });
  const mine = jobs.filter((j) => j.created_by === SCHEDULE_ACTOR.email && isToday(j.created_at));
  if (mine.some((j) => j.status === "running" || j.status === "queued")) return { step: "busy" };
  if (mine.length >= MAX_OUTLINES_PER_DAY) return { step: "done_today" };

  // Ngành vừa đủ dữ liệu mà còn bước trống thì thêm chủ đề mẫu. Không gọi AI.
  if (buildRoadmap(ctx, now).industries.some((i) => i.stages.some((s) => s.status === "missing"))) {
    await discoverOpportunities(SCHEDULE_ACTOR, store, { readyOnly: true });
    ctx = await loadOpportunityContext(store);
  }
  const resting = new Set(jobs.filter((j) => j.status === "failed").map((j) => j.topic_id));
  let message: string | null = null;
  for (const item of buildRoadmap(ctx, now).queue.filter((q) => !resting.has(q.topicId))) {
    const outline = await prepareOutline(item.topicId, SCHEDULE_ACTOR, {}, flow);
    if (outline.ok) return { step: "outlined", id: outline.briefId };
    message = outline.message;
    // Đã gọi AI thì dừng, chờ lượt sau. Bị từ chối trước khi gọi AI thì thử chủ đề kế tiếp.
    const called = (await store.listSeoJobs({ topicId: item.topicId })).some((j) => j.created_by === SCHEDULE_ACTOR.email && isToday(j.created_at));
    if (called) break;
  }
  return message ? { step: "failed", message } : { step: "nothing_to_write" };
}
