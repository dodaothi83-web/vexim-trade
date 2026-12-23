import "server-only";

import { ACTIVE_KB_VERSION, KB_INDUSTRIES, KB_VERSIONS } from "@/lib/seo-kb/generated/kb";
import type { KbBundle } from "@/lib/seo-kb/types";

export { selectKbContext, industryForCategory, industryForTopicId } from "@/lib/seo-kb/select";
export { KB_INDUSTRIES };

/** Bản KB đang dùng (chỉ đọc phía máy chủ, không bao giờ gửi nguyên bản ra trình duyệt hay vào prompt). */
export function activeKb(): KbBundle {
  const bundle = KB_VERSIONS[ACTIVE_KB_VERSION];
  if (!bundle) throw new Error(`SEO KB version ${ACTIVE_KB_VERSION} is missing`);
  return bundle;
}
