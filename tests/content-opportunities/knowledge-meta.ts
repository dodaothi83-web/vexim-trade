import type { DataStore } from "@/lib/db/types";

/**
 * Meta giống luồng lập đề cương thật: snapshot "kiến thức đã dùng" lấy từ đúng resolve + đoạn tri thức đã lọc.
 * Dùng cho fixture đề cương khi test không đi qua researchBrief. Không tạo snapshot giả.
 */
export async function knowledgeMetaFor(store: DataStore, topicId: string): Promise<Record<string, unknown>> {
  const topic = await store.getSeoTopic(topicId);
  if (!topic?.category_id) return {};
  const svc = await import("@/lib/content-opportunities/service");
  const ctx = await svc.loadOpportunityContext(store);
  const bk = await svc.resolveBriefKnowledge(store, ctx, topic.category_id, topic.intent, new Date());
  return { knowledge_usage: bk.usage };
}
