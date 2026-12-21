import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import {
  compareWithManifest,
  KB_FILES,
  KB_MANIFEST_FILE,
  kbHashOf,
  parseKbVersion,
  type KbFileKey,
  type KbManifest,
} from "@/lib/seo-kb/kb-core";

/**
 * Đọc snapshot Knowledge Base từ đĩa. Không cache, không server-only, để kiểm thử được.
 * Lớp máy chủ có cache nằm ở kb-loader.ts.
 */

export const KB_DIRECTORY = path.join("docs", "seo-knowledge-base");

export type KbIntegrity = "verified" | "mismatch" | "no_manifest" | "missing";

export interface KnowledgeSnapshot {
  /** ok: đủ mọi file; partial: thiếu một số file; missing: không có thư mục. */
  status: "ok" | "partial" | "missing";
  integrity: KbIntegrity;
  /** Phiên bản chính thức từ VERSION.json (ưu tiên), nếu không có thì từ 00-README. */
  version: string | null;
  /** Băm toàn bộ file đã nạp. Ghi vào mỗi đề cương để biết nó dựa trên KB nào. */
  kbHash: string | null;
  changedFiles: string[];
  missing: string[];
  texts: Partial<Record<KbFileKey, string>>;
  directory: string;
}

/** File bắt buộc để chạy lập đề cương. Thiếu một trong số này thì không gọi AI. */
export const REQUIRED_KB_FILES: KbFileKey[] = ["readme", "evidence", "agent", "briefSchema", "playbook", "topics"];

export function readSnapshot(dir: string): KnowledgeSnapshot {
  if (!existsSync(dir)) {
    return { status: "missing", integrity: "missing", version: null, kbHash: null, changedFiles: [], missing: Object.values(KB_FILES), texts: {}, directory: dir };
  }
  const texts: Partial<Record<KbFileKey, string>> = {};
  const missing: string[] = [];
  for (const key of Object.keys(KB_FILES) as KbFileKey[]) {
    const file = path.join(dir, KB_FILES[key]);
    try {
      if (!existsSync(file)) throw new Error("missing");
      texts[key] = readFileSync(file, "utf8");
    } catch {
      missing.push(KB_FILES[key]);
    }
  }
  const loaded = (Object.keys(KB_FILES) as KbFileKey[])
    .filter((k) => texts[k] !== undefined)
    .map((k) => ({ name: KB_FILES[k], text: texts[k] as string }));
  const kbHash = loaded.length > 0 ? kbHashOf(loaded) : null;

  let manifest: KbManifest | null = null;
  const manifestPath = path.join(dir, KB_MANIFEST_FILE);
  if (existsSync(manifestPath)) {
    try {
      manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as KbManifest;
    } catch {
      manifest = null;
    }
  }
  let integrity: KbIntegrity = "no_manifest";
  let changedFiles: string[] = [];
  if (manifest && typeof manifest.kb_version === "string" && manifest.files) {
    const check = compareWithManifest(manifest, loaded);
    integrity = missing.length === 0 && check.ok ? "verified" : "mismatch";
    changedFiles = [...check.changed, ...check.unexpected];
  }
  const version = manifest?.kb_version ?? (texts.readme ? parseKbVersion(texts.readme) : null);
  const status = missing.length === 0 ? "ok" : "partial";
  return { status, integrity, version, kbHash, changedFiles, missing, texts, directory: dir };
}

/** Các file bắt buộc còn thiếu (để báo chính xác cho người phụ trách). */
export function missingRequiredFiles(snapshot: KnowledgeSnapshot): string[] {
  return REQUIRED_KB_FILES.filter((k) => snapshot.texts[k] === undefined).map((k) => KB_FILES[k]);
}

/** Có được phép dùng KB để lập đề cương không, và nếu không thì vì sao. */
export function knowledgeUsability(snapshot: KnowledgeSnapshot): { ok: true } | { ok: false; reason: string } {
  if (snapshot.status === "missing") return { ok: false, reason: "Chưa có bộ kiến thức SEO trong hệ thống. Báo người phụ trách kỹ thuật bổ sung thư mục docs/seo-knowledge-base." };
  if (missingRequiredFiles(snapshot).length > 0) return { ok: false, reason: "Bộ kiến thức SEO thiếu tệp bắt buộc. Báo người phụ trách kỹ thuật kiểm tra." };
  if (snapshot.integrity === "mismatch") return { ok: false, reason: "Bộ kiến thức SEO đã đổi nội dung nhưng chưa cập nhật phiên bản. Báo người phụ trách kỹ thuật." };
  return { ok: true };
}
