/* Cập nhật VERSION.json của Knowledge Base: npx tsx scripts/kb-manifest.ts --write  | --check */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { kbHashOf, sha256, KB_MANIFEST_FILE, compareWithManifest, type KbManifest } from "../lib/seo-kb/kb-core";

const dir = path.join(process.cwd(), "docs", "seo-knowledge-base");
const names = readdirSync(dir).filter((n) => n !== KB_MANIFEST_FILE).sort();
const files = names.map((name) => ({ name, text: readFileSync(path.join(dir, name), "utf8") }));
const current = JSON.parse(readFileSync(path.join(dir, KB_MANIFEST_FILE), "utf8")) as KbManifest;

if (process.argv.includes("--write")) {
  const manifest: KbManifest = {
    kb_version: current.kb_version,
    kb_hash: kbHashOf(files),
    files: Object.fromEntries(files.map((f) => [f.name, sha256(f.text)])),
  };
  writeFileSync(path.join(dir, KB_MANIFEST_FILE), JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.log(`Đã ghi ${KB_MANIFEST_FILE}: kb_version ${manifest.kb_version}, ${files.length} tệp.`);
} else {
  const check = compareWithManifest(current, files);
  const hashOk = current.kb_hash === kbHashOf(files);
  if (!check.ok || !hashOk) {
    console.error("KB lệch manifest:", [...check.changed, ...check.unexpected]);
    process.exit(1);
  }
  console.log(`KB ${current.kb_version} khớp manifest (${files.length} tệp).`);
}
