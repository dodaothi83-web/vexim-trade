import "server-only";

import path from "node:path";

import { KB_DIRECTORY, readSnapshot, type KnowledgeSnapshot } from "@/lib/seo-kb/kb-snapshot";

/**
 * Nạp Knowledge Base cho máy chủ, có cache theo tiến trình.
 * Không bao giờ đưa nguyên văn bộ KB ra trình duyệt. Thiếu file: trả trạng thái rõ, không tự tạo nội dung thay thế.
 */

export {
  KB_DIRECTORY,
  REQUIRED_KB_FILES,
  knowledgeUsability,
  missingRequiredFiles,
  readSnapshot,
} from "@/lib/seo-kb/kb-snapshot";
export type { KbIntegrity, KnowledgeSnapshot } from "@/lib/seo-kb/kb-snapshot";

let cached: { dir: string; snapshot: KnowledgeSnapshot } | null = null;

// Đường dẫn tĩnh để bộ đóng gói chỉ theo dõi đúng thư mục KB (không kéo cả dự án vào máy chủ).
export function loadKnowledgeBase(dir: string = path.join(process.cwd(), "docs", "seo-knowledge-base"), options?: { fresh?: boolean }): KnowledgeSnapshot {
  if (!options?.fresh && cached && cached.dir === dir) return cached.snapshot;
  const snapshot = readSnapshot(dir);
  cached = { dir, snapshot };
  return snapshot;
}

