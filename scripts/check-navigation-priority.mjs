#!/usr/bin/env node
// node scripts/check-navigation-priority.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sidebar = read('components/sidebar.tsx');
const nav = sidebar.split('const NAV:')[1]?.split('const NAV_GROUPS')[0];
assert.ok(nav, 'CRM navigation exists');
const hrefs = [...nav.matchAll(/href: "([^"]+)"/g)].map((m) => m[1]);
assert.deepEqual(hrefs, [
  '/crm/support', '/crm/mail', '/crm/tasks', '/crm/dashboard',
  '/crm/sourcing', '/crm/managed-rfqs', '/crm/rfqs', '/crm/messages', '/crm/buyers', '/crm/prospects',
  '/crm/suppliers', '/crm/products', '/crm/verifications', '/crm/verifications/submissions', '/crm/certificates',
  '/crm/plans', '/crm/service-requests', '/crm/buyer-services', '/crm/sponsored',
  '/crm/traffic', '/crm/team',
  // Quản lý nội dung (Content Studio) đứng sau báo cáo, trước nhóm nội dung & cài đặt.
  '/crm/content-studio', '/crm/posts', '/crm/content-studio/opportunities', '/crm/content-studio/settings', '/crm/content-studio/knowledge-review',
  '/crm/huong-dan', '/crm/guides', '/crm/categories', '/crm/settings',
], 'Chats and mail first, then buyers, suppliers, revenue and reports; content studio next; content and settings last');
assert.match(sidebar, /\{ key: "content", label: "NỘI DUNG & CÀI ĐẶT", collapsible: true \}/, 'Rarely used group is collapsible');
assert.equal((sidebar.match(/collapsible: true/g) ?? []).length, 1, 'Only the content group collapses, so no badge is ever hidden');
assert.match(sidebar, /visibleGroups\.length === 1 \|\| openGroups\.includes\(group\.key\) \|\| items\.some\(\(item\) => item\.href === activeHref\)/, 'Active page or single-group roles keep the group open');
assert.match(sidebar, /aria-expanded=\{expanded\}/, 'Toggle exposes its state');
assert.match(sidebar, /href: "\/crm\/categories", label: "Danh mục sản phẩm"/, 'Category menu uses product-focused wording');
assert.match(sidebar, /perm: "rfq\.view"/, 'RFQ remains permission-gated');
assert.match(sidebar, /pendingSponsoredRequests === null \? \{ text: "!", title: "Chưa tải được yêu cầu đẩy sản phẩm" \}/, 'Unknown request count is a visible warning, not zero');
assert.match(read('app/crm/layout.tsx'), /return null; \/\/ unknown is not zero/, 'Failed request count remains unknown');
assert.match(sidebar, /hasPermission\(session\.role, item\.perm\)/, 'Implied view permissions remain visible');
assert.match(sidebar, /pathname === "\/crm\/templates" \? "\/crm\/settings"/, 'Templates highlights Settings');

for (const [path, entry] of [
  ['app/crm/mail/compose/page.tsx', 'components/mail-threads.tsx'],
  ['app/crm/templates/page.tsx', 'app/crm/settings/page.tsx'],
  ['app/crm/settings/users/page.tsx', 'app/crm/settings/page.tsx'],
]) {
  assert.ok(existsSync(new URL(`../${path}`, import.meta.url)), `${path} remains available`);
  const route = `/${path.replace(/^app\//, '').replace(/\/page\.tsx$/, '')}`;
  // Trang Cài đặt liệt kê lối tắt dạng dữ liệu (href: "..."), các trang khác dùng thuộc tính JSX.
  assert.ok(read(entry).includes(`href="${route}"`) || read(entry).includes(`href: "${route}"`) ||
    (path.includes('mail/compose') && read(entry).includes('href="/crm/mail/compose"')),
  `${entry} links to ${path}`);
}
const settings = read('app/crm/settings/page.tsx');
assert.match(settings, /hasPermission\(session\.role, "templates\.manage"\)/, 'Templates entry is hidden from unauthorized roles');
// Cổng NCC dùng chung menu trái với CRM; thêm sản phẩm vẫn là nút hành động, không phải mục menu.
const supplierNav = read('components/supplier-sidebar.tsx');
assert.doesNotMatch(supplierNav, /href="\/supplier\/portal\/products\/new"/, 'Add product is an action, not a tab');
// Cổng nhà cung cấp: nhóm Công việc (tổng quan, tin nhắn, RFQ) đứng đầu menu.
assert.match(supplierNav, /const NAV_GROUPS = \["work", "shop", "verify", "grow", "account"\]/);
const supplierHrefs = [...supplierNav.matchAll(/href: "([^"]+)"/g)].map((m) => m[1]);
assert.deepEqual(supplierHrefs.slice(0, 3), ['/supplier/portal', '/supplier/portal/messages', '/supplier/portal/rfqs']);
assert.match(supplierNav, /pathname\.startsWith\(`\$\{href\}\/`\)/, 'Product section stays selected on nested pages');
assert.match(read('app/supplier/portal/products/product-storefront.tsx'), /href="\/supplier\/portal\/products\/new"/, 'Supplier can still add a product');
console.log('✅ Navigation prioritizes marketplace workflows; secondary routes remain accessible and gated.');
