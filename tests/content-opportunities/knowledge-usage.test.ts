import { test } from "node:test";
import assert from "node:assert/strict";

import { compareKnowledgeUsage, knowledgeUsageView, readKnowledgeUsage, promptDigest, type KnowledgeUsage } from "@/lib/content-opportunities/knowledge-usage";

/** Phần thuần của snapshot tri thức đã dùng. Luồng thật (store, researchBrief, cổng) ở knowledge-impact.test.ts. */

function base(over: Partial<KnowledgeUsage> = {}): KnowledgeUsage {
  return {
    version: 2,
    resolvedAt: "2026-12-18T03:00:00.000Z",
    resolverVersion: "knowledge-resolver-4b2.1",
    policyVersion: "global-policy-4b2.1",
    promptDigest: promptDigest("đoạn tri thức A"),
    industry: { categoryId: "cashew", name: "Hạt điều" },
    category: { categoryId: "cashew-roasted", name: "Hạt điều rang muối" },
    path: [{ categoryId: "cashew", name: "Hạt điều", archived: false }, { categoryId: "cashew-roasted", name: "Hạt điều rang muối", archived: false }],
    versions: [{ categoryId: "cashew", versionId: "v-1", version: 1, contentHash: "h1", name: "Hạt điều", inherited: true }],
    attributes: [{ label: "Cấp hạt", unit: null }],
    expiredSourceIds: [],
    ...over,
  };
}

test("So sánh theo digest đoạn tri thức gửi cho AI: giống thì A, khác thì B", () => {
  const stored = base();
  assert.equal(compareKnowledgeUsage(stored, base({ resolvedAt: "2026-12-30T00:00:00.000Z" })).level, "none");
  assert.equal(compareKnowledgeUsage(stored, base({ promptDigest: promptDigest("đoạn tri thức B") })).level, "important");
  assert.equal(compareKnowledgeUsage(null, base()).level, "unrecorded");
  assert.equal(compareKnowledgeUsage(stored, null).level, "blocking");
});

test("Snapshot phiên bản cũ hoặc sai cấu trúc không được đọc như dữ liệu thật", () => {
  assert.equal(readKnowledgeUsage({ kb_version: "1.0" }), null);
  assert.equal(readKnowledgeUsage({ knowledge_usage: { version: 1, fingerprint: "x" } }), null);
  assert.equal(readKnowledgeUsage({ knowledge_usage: base() })?.promptDigest, base().promptDigest);
});

test("Dữ liệu hiển thị không chứa hash, digest, ID hay tên trường nội bộ", () => {
  const view = knowledgeUsageView(base(), (iso) => `NGÀY:${iso.slice(0, 10)}`);
  assert.ok(view);
  const text = JSON.stringify(view);
  for (const banned of ["\"h1\"", "v-1", "cashew-roasted\"", "contentHash", "promptDigest", "versionId", "knowledge_usage", "fingerprint"]) {
    assert.equal(text.includes(banned), false, `lộ ${banned}`);
  }
  assert.deepEqual(view.sources, [{ label: "Kế thừa từ Hạt điều", version: 1 }]);
  assert.deepEqual(view.attributes, [{ label: "Cấp hạt", unit: null }]);
});
