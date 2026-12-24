import { sha256, stableJson } from "@/lib/seo-kb/kb-core";

/**
 * Chống gọi AI trùng cho nghiên cứu đề cương.
 *
 * Khóa thao tác (seo_jobs.idempotency_key) = `research:{topicId}:{vân tay}#{n}`:
 * - vân tay: băm các đầu vào làm thay đổi kết quả nghiên cứu (chủ đề, revision đề cương,
 *   bằng chứng công khai, phiên bản và băm KB, phiên bản và băm prompt, model).
 *   KHÔNG gồm ngày kiểm tra (`accessed`) và ngày hôm nay trong prompt: nếu không, mỗi ngày
 *   sẽ sinh khóa mới và gọi lại trả phí dù dữ liệu không đổi.
 * - n: số lần đã yêu cầu cùng vân tay trước đó. Nghiên cứu lại thủ công tăng n (người dùng
 *   chủ động muốn chạy lại). Bấm đúp, tải lại hay thử lại mạng trong cửa sổ ngắn có cùng n
 *   nên không tạo thêm yêu cầu trả phí.
 *
 * Phân biệt các trường hợp:
 * - Bấm nhiều lần / thử lại mạng: cùng vân tay, cùng n → bị chặn bởi khóa duy nhất và cửa sổ thao tác.
 * - Tải lại trang: không gọi nghiên cứu, không ảnh hưởng.
 * - Người dùng nghiên cứu lại (dữ liệu không đổi): sau cửa sổ chờ, n tăng → được phép.
 * - Dữ liệu hoặc KB/prompt đổi: vân tay đổi → được phép ngay.
 */

/** Job đang chạy/chờ quá lâu coi là bị gián đoạn (lời gọi AI tối đa khoảng 4 phút). */
export const STALE_JOB_MS = 15 * 60 * 1000;
/** Cùng một thao tác không được chạy lại trong khoảng này (chặn bấm đúp, thử lại mạng). */
export const SAME_OPERATION_WINDOW_MS = 10 * 60 * 1000;

export interface EvidenceLike {
  id: string;
  url: string;
  locator: string;
  state: string;
}

export interface ResearchFingerprintInput {
  topicId: string;
  briefRevision: number;
  evidence: EvidenceLike[];
  kbVersion: string | null;
  kbHash: string | null;
  promptVersion: string;
  promptHash: string;
  model: string;
}

/** Băm bằng chứng công khai theo nội dung (không gồm ngày kiểm tra). */
export function evidenceFingerprint(evidence: EvidenceLike[]): string {
  const normalized = evidence
    .map((e) => ({ id: e.id, url: e.url, locator: e.locator, state: e.state }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return sha256(stableJson(normalized)).slice(0, 24);
}

/** Vân tay của mọi đầu vào làm thay đổi kết quả nghiên cứu. */
export function researchFingerprint(input: ResearchFingerprintInput): string {
  return sha256(
    stableJson({
      topic: input.topicId,
      briefRevision: input.briefRevision,
      evidence: evidenceFingerprint(input.evidence),
      kb: [input.kbVersion, input.kbHash],
      prompt: [input.promptVersion, input.promptHash],
      model: input.model,
    }),
  ).slice(0, 32);
}

/** Tiền tố chung của mọi lần yêu cầu cùng vân tay. */
export function researchOperationPrefix(topicId: string, fingerprint: string): string {
  return `research:${topicId}:${fingerprint}#`;
}

export function researchJobKey(topicId: string, fingerprint: string, priorRequests: number): string {
  return `${researchOperationPrefix(topicId, fingerprint)}${priorRequests}`;
}

export function isSameOperation(jobKey: string | null | undefined, prefix: string): boolean {
  return Boolean(jobKey && jobKey.startsWith(prefix));
}
