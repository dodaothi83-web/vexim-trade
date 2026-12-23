import { test } from "node:test";
import assert from "node:assert/strict";

import { buildSeoEvent, leadDedupeKey } from "@/lib/content-opportunities/analytics";
import { auditProductMedia } from "@/lib/content-opportunities/media-audit";

const on = { analytics: true };
const off = { analytics: false };
const day = new Date("2026-12-18T10:00:00Z");

test("Sự kiện SEO: không có consent thì không ghi", () => {
  assert.deepEqual(buildSeoEvent("seo_article_view", { post_slug: "a" }, off, day), { ok: false, reason: "consent_missing" });
});

test("Sự kiện SEO: chỉ thuộc tính cho phép; từ chối thông tin cá nhân và giá trị lạ", () => {
  assert.equal(buildSeoEvent("seo_article_view", { post_slug: "black-pepper" }, on, day).ok, true);
  assert.deepEqual(buildSeoEvent("rfq_start", { email: "a@b.c" }, on, day), { ok: false, reason: "forbidden_property" });
  assert.deepEqual(buildSeoEvent("rfq_start", { category_slug: "pepper", utm_extra: "x" }, on, day), { ok: false, reason: "unexpected_property" });
  assert.deepEqual(buildSeoEvent("seo_product_click", { product_id: "<script>" }, on, day), { ok: false, reason: "unsafe_value" });
  assert.deepEqual(buildSeoEvent("pageview", {}, on, day), { ok: false, reason: "unknown_event" });
});

test("Chống trùng: xem bài trong cùng ngày có cùng khóa; ngày khác khác khóa", () => {
  const a = buildSeoEvent("seo_article_view", { post_slug: "p" }, on, day);
  const b = buildSeoEvent("seo_article_view", { post_slug: "p" }, on, new Date("2026-12-18T20:00:00Z"));
  const c = buildSeoEvent("seo_article_view", { post_slug: "p" }, on, new Date("2026-12-19T01:00:00Z"));
  assert.ok(a.ok && b.ok && c.ok);
  if (a.ok && b.ok && c.ok) {
    assert.equal(a.event.dedupeKey, b.event.dedupeKey);
    assert.notEqual(a.event.dedupeKey, c.event.dedupeKey);
  }
});

test("generate_lead chỉ tính một lần cho mỗi RFQ", () => {
  assert.equal(leadDedupeKey("rfq-1"), leadDedupeKey("rfq-1"));
  assert.notEqual(leadDedupeKey("rfq-1"), leadDedupeKey("rfq-2"));
});

test("Kiểm kê ảnh: sản phẩm không có ảnh cho người mua thì báo chưa sẵn sàng; không bịa số", () => {
  const audit = auditProductMedia(
    [{ id: "p1", name: "Hạt điều W320" }, { id: "p2", name: "Tiêu đen ASTA" }],
    [{ product_id: "p1", kind: "image", audience: "buyer", status: "approved", expires_on: null } as never],
  );
  assert.equal(audit.total, 2);
  assert.equal(audit.items.find((i) => i.productId === "p2")?.ready, false);
  assert.equal(audit.ready + audit.notReady, audit.total);
});
