// node --experimental-strip-types --no-warnings scripts/check-verification-attributes.mjs
// Xác thực theo thuộc tính (12/2026): tên, điều kiện nhãn "Verified", hàng chưa xác thực, bộ lọc.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildVerifiedFacets, isBusinessVerified, matchesVerifiedFilters, parseVerifiedFilterQuery,
  toggleVerifiedFilter, verificationAttributes, verifiedAttributes,
} from '../lib/verification-attributes.ts';

const labels = (rows) => rows.map((row) => `${row.label}:${row.verified ? 'on' : 'off'}`);

assert.equal(isBusinessVerified([1]), true);
assert.equal(isBusinessVerified([2, 3]), false, 'Nhãn "Verified" cần doanh nghiệp đã xác thực');

// Nhà sản xuất chưa kiểm nhà máy: hàng nhà máy là Factory Video, không có On-site.
assert.deepEqual(labels(verificationAttributes({ levels: [1], supplierType: 'manufacturer' })),
  ['Business Verified:on', 'Export History Verified:off', 'Factory Video Verified:off', 'Certificate Verified:off']);
// NCC thương mại: hàng còn thiếu là nhà máy đối tác.
assert.deepEqual(labels(verificationAttributes({ levels: [1], supplierType: 'trading' })),
  ['Business Verified:on', 'Export History Verified:off', 'Partner Factory Verified:off', 'Certificate Verified:off']);
// Đã duyệt cả hai phạm vi: hai hàng.
assert.deepEqual(labels(verifiedAttributes({ levels: [1, 2, 3], l2Scope: 'both', certificates: ['HACCP', 'HACCP ', 'ISO 22000'] })),
  ['Business Verified:on', 'Export History Verified:on', 'Factory Video Verified:on', 'Partner Factory Verified:on', 'Certificate Verified:on']);
assert.match(verifiedAttributes({ levels: [1], certificates: ['HACCP', 'HACCP '] }).at(-1).detail, /^HACCP · valid/, 'Chứng nhận không lặp tên');
// On-site chỉ khi mọi báo cáo nhà máy của chính NCC là on-site.
const onSite = [{ code: 'R1', method: 'on_site', reviewedOn: '2026-10-01', inspectorName: 'A', partner: false }];
assert.equal(verifiedAttributes({ levels: [1, 2], l2Scope: 'factory', factoryReviews: onSite })[1].label, 'On-site Factory Verified');
assert.equal(verifiedAttributes({ levels: [1, 2], l2Scope: 'factory', factoryReviews: [...onSite, { ...onSite[0], code: 'R2', method: 'video_call' }] })[1].label, 'Factory Video Verified');
// Hợp đồng đối tác không phải kiểm nhà máy.
assert.ok(!verifiedAttributes({ levels: [1, 2], l2Scope: 'partner_contract' }).some((row) => row.key === 'factory'));

// Bộ lọc: không gì bật sẵn, chọn nhiều thì phải có đủ, giá trị lạ bị bỏ.
assert.deepEqual(parseVerifiedFilterQuery(undefined), []);
assert.deepEqual(parseVerifiedFilterQuery('partner,EXPORT,bogus'), ['export', 'partner']);
assert.deepEqual(toggleVerifiedFilter(['export'], 'factory'), ['export', 'factory']);
assert.deepEqual(toggleVerifiedFilter(['export', 'factory'], 'export'), ['factory']);
assert.equal(matchesVerifiedFilters([1, 3], 'factory', ['export']), true);
assert.equal(matchesVerifiedFilters([1, 3], null, ['export', 'factory']), false);
assert.equal(matchesVerifiedFilters([1, 2], 'partner_contract', ['factory']), false, 'Hợp đồng đối tác không khớp lọc nhà máy');
assert.equal(matchesVerifiedFilters([1], null, []), true);
const facets = buildVerifiedFacets([
  { verificationSteps: [1, 3], l2Scope: null },
  { verificationSteps: [1, 2, 3], l2Scope: 'factory' },
  { verificationSteps: [1], l2Scope: null },
]);
assert.deepEqual(facets.map((f) => `${f.code}:${f.count}`), ['export:2', 'factory:1'], 'Chỉ hiện lựa chọn có sản phẩm');

// Trang công khai không còn cấp L1/L2/L3.
for (const file of [
  '../components/public-product-card.tsx',
  '../components/public/search-supplier-card.tsx',
  '../components/public/product-comparison-table.tsx',
  '../components/public/supplier-storefront.tsx',
  '../app/(public)/compare/page.tsx',
  '../app/(public)/suppliers/[slug]/supplier-profile-view.tsx',
  '../app/(public)/products/[slug]/[productId]/page.tsx',
  '../app/(public)/how-we-verify/page.tsx',
  '../app/(public)/how-we-verify/how-we-verify-content.tsx',
]) {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  assert.doesNotMatch(source, /VerificationTierBadge|VerificationPips|<VerifiedBadge|verified-badge"/, `${file}: không dùng nhãn cấp`);
}
const category = readFileSync(new URL('../app/(public)/products/[slug]/page.tsx', import.meta.url), 'utf8');
assert.match(category, /<VerifiedFacetChips slug=\{cat\.slug\}/, 'Trang danh mục có bộ lọc Verified by Vexim');
const route = readFileSync(new URL('../lib/public/category-route.ts', import.meta.url), 'utf8');
assert.match(route, /params\.has\("verified"\)/, 'Đang lọc xác thực thì dùng bản động');
// Cổng nhà cung cấp (giai đoạn 3): từ điển không còn cấp, số bước, "xác minh" hay lời hứa thứ hạng.
for (const name of ['verification', 'overview', 'shell', 'notices', 'profile', 'evidence', 'boost', 'documents', 'onboarding']) {
  const source = readFileSync(new URL(`../lib/i18n/portal/${name}.ts`, import.meta.url), 'utf8')
    .split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n');
  assert.doesNotMatch(source, /"[^"\n]*(\bL[123]\b|L\{level\}|Bước \{level\}|Step \{level\}|\d\/3 (bước|steps)|xác minh|Xác minh|xếp hạng danh mục|ranks above|more weight in category)[^"\n]*"/,
    `lib/i18n/portal/${name}.ts: dùng tên thuộc tính, không cấp/bước/xếp hạng`);
}
console.log('✅ Attribute verification: names, Verified condition, missing rows, filters; no L1/L2/L3 on public pages or in portal copy.');
