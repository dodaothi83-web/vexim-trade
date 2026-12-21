import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

import { readSnapshot, knowledgeUsability } from "@/lib/seo-kb/kb-snapshot";
import { parseTopicTable, parseKbVersion, kbHashOf, compareWithManifest, KB_FILES } from "@/lib/seo-kb/kb-core";
import { validateAgainstSchema, toProviderSchema } from "@/lib/seo-kb/json-schema";
import { selectKnowledge } from "@/lib/seo-kb/retrieval";
import { readFileSync, mkdtempSync, cpSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";

const KB_DIR = path.join(process.cwd(), "docs", "seo-knowledge-base");
const schema = JSON.parse(readFileSync(path.join(KB_DIR, KB_FILES.briefSchema), "utf8")) as Record<string, unknown>;

test("KB 1.0 nạp đủ, khớp manifest", () => {
  const snap = readSnapshot(KB_DIR);
  assert.equal(snap.status, "ok");
  assert.equal(snap.integrity, "verified");
  assert.equal(snap.version, "1.0");
  assert.ok(snap.kbHash && snap.kbHash.length === 64);
  assert.equal(knowledgeUsability(snap).ok, true);
});

test("KB thiếu thư mục: báo rõ, không ném lỗi", () => {
  const snap = readSnapshot(path.join(os.tmpdir(), "kb-khong-ton-tai-xyz"));
  assert.equal(snap.status, "missing");
  const usable = knowledgeUsability(snap);
  assert.equal(usable.ok, false);
  if (!usable.ok) assert.match(usable.reason, /docs\/seo-knowledge-base/);
});

test("KB bị sửa mà không đổi phiên bản: chặn lập đề cương", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "kb-"));
  try {
    cpSync(KB_DIR, dir, { recursive: true });
    const playbook = path.join(dir, KB_FILES.playbook);
    writeFileSync(playbook, readFileSync(playbook, "utf8") + "\nGhi chú sửa đổi.\n", "utf8");
    const snap = readSnapshot(dir);
    assert.equal(snap.integrity, "mismatch");
    assert.deepEqual(snap.changedFiles, [KB_FILES.playbook]);
    assert.equal(knowledgeUsability(snap).ok, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Bảng chủ đề 03: 24 ứng viên, có cột bắt buộc", () => {
  const text = readFileSync(path.join(KB_DIR, KB_FILES.topics), "utf8");
  const parsed = parseTopicTable(text);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.rows.length, 24);
    assert.equal(parsed.rows[0].id, "C01");
  }
  assert.equal(parseKbVersion(readFileSync(path.join(KB_DIR, KB_FILES.readme), "utf8")), "1.0");
});

test("Hợp đồng đề cương: ví dụ C01 (HOLD) hợp lệ; trường lạ bị từ chối", () => {
  const example = JSON.parse(readFileSync(path.join(KB_DIR, KB_FILES.example), "utf8"));
  assert.deepEqual(validateAgainstSchema(example, schema), []);
  const bad = { ...example, unexpected_field: true };
  assert.ok(validateAgainstSchema(bad, schema).length > 0);
});

test("Schema gửi cho nhà cung cấp không còn minLength/pattern", () => {
  const providerText = JSON.stringify(toProviderSchema(schema));
  assert.ok(!providerText.includes('"minLength"'));
  assert.ok(!providerText.includes('"pattern"'));
});

test("Truy xuất KB: có giới hạn ký tự, không đưa nguyên bộ KB, không đưa ví dụ 06/08", () => {
  const snap = readSnapshot(KB_DIR);
  const selected = selectKnowledge({ texts: snap.texts, categorySlug: "raw-cashew-kernels", intent: "PURCHASE_PREPARATION" });
  assert.ok(selected.text.length <= 6000);
  assert.ok(!selected.text.includes("Partner Factory Verified → owns factory"));
  assert.equal(selected.selectionHash.length, 64);
});

test("Băm KB ổn định, không phụ thuộc thứ tự đầu vào", () => {
  const a = kbHashOf([{ name: "a", text: "1" }, { name: "b", text: "2" }]);
  const b = kbHashOf([{ name: "b", text: "2" }, { name: "a", text: "1" }]);
  assert.equal(a, b);
  const manifest = { kb_version: "1.0", kb_hash: a, files: { a: "x" } };
  assert.equal(compareWithManifest(manifest, [{ name: "a", text: "1" }]).ok, false);
});
