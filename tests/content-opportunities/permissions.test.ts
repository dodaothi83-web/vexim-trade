import { test } from "node:test";
import assert from "node:assert/strict";

import { hasPermission } from "@/lib/auth/permissions";
import type { UserRole } from "@/lib/types";

const role = (r: UserRole) => r;

test("Biên tập viên soạn và đăng bài nhưng không xác nhận chuyên môn", () => {
  assert.equal(hasPermission(role("editor"), "blog.manage"), true);
  assert.equal(hasPermission(role("editor"), "blog.publish"), true);
  assert.equal(hasPermission(role("editor"), "blog.expert_review"), false);
});

test("Xác nhận chuyên môn chỉ cấp cho admin và trưởng kiểm duyệt (reviewer)", () => {
  assert.equal(hasPermission(role("admin"), "blog.expert_review"), true);
  assert.equal(hasPermission(role("reviewer"), "blog.expert_review"), true);
  for (const r of ["sale", "sourcing", "viewer", "supplier"] as UserRole[]) {
    assert.equal(hasPermission(r, "blog.expert_review"), false, r);
  }
});

test("Quyền xuất bản: admin và sale có; người chỉ xem không có", () => {
  assert.equal(hasPermission(role("admin"), "blog.publish"), true);
  assert.equal(hasPermission(role("sale"), "blog.publish"), true);
  assert.equal(hasPermission(role("viewer"), "blog.publish"), false);
  assert.equal(hasPermission(role("reviewer"), "blog.publish"), false);
});

test("Không làm hỏng quyền blog hiện tại: mọi role có blog.manage trước đây vẫn có", () => {
  for (const r of ["admin", "sale", "editor"] as UserRole[]) assert.equal(hasPermission(role(r), "blog.manage"), true, r);
  assert.equal(hasPermission(role("viewer"), "blog.manage"), false);
});

test("Quyền quản trị AI (seo.manage) chỉ admin; vai trò không xác định bị từ chối", () => {
  assert.equal(hasPermission(role("admin"), "seo.manage"), true);
  assert.equal(hasPermission(role("editor"), "seo.manage"), false);
  assert.equal(hasPermission(role("reviewer"), "seo.manage"), false);
  assert.equal(hasPermission(null, "blog.expert_review"), false);
  assert.equal(hasPermission("bogus" as UserRole, "blog.publish"), false);
});
