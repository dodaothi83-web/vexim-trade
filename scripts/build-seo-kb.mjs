#!/usr/bin/env node
// node scripts/build-seo-kb.mjs [--check]
//
// Tách SEO Knowledge Base (docs/seo-knowledge-base) thành từng mục có nhãn và sinh
// lib/seo-kb/generated/kb.ts. --check: chỉ so sánh, báo lỗi nếu file sinh ra đã cũ.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const kbRoot = resolve(root, "docs/seo-knowledge-base");
const out = resolve(root, "lib/seo-kb/generated/kb.ts");
const sha = (text) => createHash("sha256").update(text).digest("hex");
const manifest = JSON.parse(readFileSync(resolve(kbRoot, "manifest.json"), "utf8"));

function splitMarkdown(text) {
  // Mục cấp 2 ("## "); phần trước mục đầu tiên có heading "".
  const parts = [];
  let current = { heading: "", lines: [] };
  for (const line of text.split(/\r?\n/)) {
    const m = /^##\s+(.+)$/.exec(line);
    if (m) { parts.push(current); current = { heading: m[1].trim(), lines: [] }; continue; }
    current.lines.push(line);
  }
  parts.push(current);
  return parts.map((p) => ({ heading: p.heading, text: p.lines.join("\n").replace(/^#\s.*$/m, "").trim() }));
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); if (row.some((c) => c !== "")) rows.push(row); }
  const [header, ...body] = rows;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

const versions = {};
for (const [version, def] of Object.entries(manifest.versions)) {
  const dir = resolve(kbRoot, def.dir);
  const files = [];
  const sections = [];
  const cache = {};
  for (const [file, kind] of Object.entries(def.files)) {
    const text = readFileSync(resolve(dir, file), "utf8").replace(/^\uFEFF/, "");
    cache[file] = text;
    files.push({ file, kind, sha256: sha(text), bytes: Buffer.byteLength(text) });
  }
  for (const rule of def.sections) {
    const part = splitMarkdown(cache[rule.file]).find((p) => p.heading === rule.heading);
    if (!part) throw new Error(`KB ${version}: missing section "${rule.heading}" in ${rule.file}`);
    if (rule.kind === "glossary") {
      // Mỗi dòng bảng là một mục riêng, gắn ngành hàng để chỉ gửi đúng phần liên quan.
      const lines = part.text.split("\n").filter((l) => l.startsWith("|"));
      const [head, , ...rows] = lines;
      for (const line of rows) {
        const term = line.split("|")[1].trim();
        const industries = def.glossary_industries[term];
        if (!industries) throw new Error(`KB ${version}: glossary row "${term}" has no industry mapping in manifest.json`);
        const text = `${head}\n${lines[1]}\n${line}`;
        sections.push({ id: `${rule.file}#glossary:${term}`, file: rule.file, heading: `${rule.heading} · ${term}`, kind: "glossary",
          tasks: rule.tasks, industries, text, sha256: sha(text) });
      }
      continue;
    }
    sections.push({ id: `${rule.file}#${rule.heading || "intro"}`, file: rule.file, heading: rule.heading || "Intro", kind: rule.kind,
      tasks: rule.tasks, industries: ["*"], text: part.text, sha256: sha(part.text) });
  }
  versions[version] = {
    version, approvedBy: def.approved_by, approvedOn: def.approved_on, status: def.status,
    files, sections,
    topics: parseCsv(cache["03-Topics.csv"]),
    briefSchema: JSON.parse(cache["05-Brief.schema.json"]),
    examples: { c01: JSON.parse(cache["06-C01.example.json"]) },
    evaluation: JSON.parse(cache["08-Evaluation.json"]),
    contentHash: sha(files.map((f) => `${f.file}:${f.sha256}`).join("\n")),
  };
}

const body = `// Sinh tự động bởi scripts/build-seo-kb.mjs từ docs/seo-knowledge-base. KHÔNG sửa tay.
import "server-only";

import type { KbBundle } from "@/lib/seo-kb/types";

export const ACTIVE_KB_VERSION = ${JSON.stringify(manifest.active_version)};
export const KB_INDUSTRIES = ${JSON.stringify(manifest.industries, null, 2)} as const;
export const KB_VERSIONS: Record<string, KbBundle> = ${JSON.stringify(versions, null, 2)};
`;

if (process.argv.includes("--check")) {
  let current = "";
  try { current = readFileSync(out, "utf8"); } catch { /* thiếu file */ }
  if (current !== body) { console.error("lib/seo-kb/generated/kb.ts đã cũ: chạy node scripts/build-seo-kb.mjs"); process.exit(1); }
  console.log("SEO KB: generated file is up to date.");
} else {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, body);
  console.log(`SEO KB: wrote ${out} (${Object.values(versions).map((v) => `${v.version}: ${v.sections.length} sections, ${v.topics.length} topics`).join("; ")})`);
}
