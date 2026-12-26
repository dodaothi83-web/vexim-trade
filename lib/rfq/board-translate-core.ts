import type { BoardPostTranslation, RfqBoardPost } from "../types.ts";
import { detectChatLanguage } from "../chat/translate-core.ts";

/** Phần chữ người xem đọc được của bài. Bản dịch chỉ phủ các trường này. */
export type BoardPostText = Pick<RfqBoardPost, "title" | "description" | "clarification">;

/** Khoá so khớp bản dịch với bản gốc: bài đổi chữ thì khoá khác và bản dịch cũ bị bỏ. */
export function boardSourceKey(post: BoardPostText): string {
  return JSON.stringify([post.title, post.description, post.clarification ?? ""]);
}

/** Dịch sang ngôn ngữ còn lại: bài tiếng Việt → tiếng Anh, bài khác → tiếng Việt. Không đoán được thì không dịch. */
export function boardTranslationTarget(post: BoardPostText): "vi" | "en" | null {
  // Nhãn "Quy cách:", "Đóng gói:" do bản nháp thêm vào, không phải lời người mua: bỏ ra trước khi đoán,
  // nếu không thư tiếng Anh bị coi là tiếng Việt và không bao giờ được dịch.
  const lang = detectChatLanguage(`${post.title}\n${post.description.replace(/^(Quy cách|Đóng gói):/gm, "")}`);
  if (!lang) return null;
  return lang === "vi" ? "en" : "vi";
}

/** Bản dịch đúng ngôn ngữ người xem và khớp bản gốc hiện tại; không thì null (hiện bản gốc). */
export function pickBoardTranslation(post: BoardPostText & { translated?: BoardPostTranslation | null }, locale: string): BoardPostTranslation | null {
  const t = post.translated;
  if (!t || t.lang !== locale) return null;
  if (t.source !== boardSourceKey(post)) return null;
  return t;
}

/** Bài cần dịch: có chiều dịch và chưa có bản dịch khớp bản gốc hiện tại. */
export function boardNeedsTranslation(post: BoardPostText & { translated?: BoardPostTranslation | null }): boolean {
  if (!boardTranslationTarget(post)) return false;
  return !post.translated || post.translated.source !== boardSourceKey(post);
}
