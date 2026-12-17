// node scripts/check-page-pdf.mjs
// Tải PDF trang sản phẩm / hồ sơ doanh nghiệp (02/12/2026): máy chủ in bản in A4 (app/print) bằng Chromium,
// bắt buộc đăng nhập, chỉ dữ liệu công khai, không cho Google lập chỉ mục bản in, lưu bản đã in theo nội dung.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/* ---------- 1. Tải PDF: đăng nhập, giới hạn, lưu theo nội dung ---------- */
const download = read('lib/pdf/download.ts');
assert.match(download, /getBuyerSession\(\), getSession\(\)/);
assert.match(download, /if \(!buyer && !staffAllowed\)[\s\S]*status: 401/, 'Chưa đăng nhập thì không tải được');
assert.match(download, /rateLimit\(`page-pdf:/, 'Giới hạn số lần tải');
assert.match(download, /createHash\("sha256"\)[\s\S]*pdf-cache\//, 'Lưu PDF theo dấu nội dung bản in');
assert.match(download, /r2PrivateBucket\(\)/, 'Lưu ở kho riêng tư, không công khai');
assert.match(download, /"Content-Disposition": `attachment; filename=/);
for (const [route, loader] of [['app/api/public/pdf/product/[productId]/route.ts', 'loadProductSheet'], ['app/api/public/pdf/supplier/[slug]/route.ts', 'loadCompanyProfile']]) {
  const s = read(route);
  assert.match(s, new RegExp(`await ${loader}\\(`), `${route}: chỉ trang đang công khai`);
  assert.match(s, /export const maxDuration = 60/);
  assert.match(s, /pdfDownload\(request/);
}

/* ---------- 2. Dữ liệu: cùng điều kiện công khai, không liên hệ riêng ---------- */
const product = read('lib/pdf/product-sheet-data.ts');
assert.match(product, /category\.status !== "published" \|\| !category\.is_published/);
assert.match(product, /card\.isDemo/, 'Không in hồ sơ thử');
assert.match(product, /planRules\.richContent \? readAplusModules/, 'A+ chỉ khi gói còn quyền');
assert.match(product, /withoutDirectContacts/);
const company = read('lib/pdf/company-profile-data.ts');
assert.match(company, /isSyntheticSupplier\(s\)\) return null/);
assert.match(company, /supplierPlanRules\(s\)\.premiumStorefront/, 'Giao diện theo gói');
assert.match(company, /withoutDirectContacts/);
assert.doesNotMatch(company + product, /\.phone\b|contact_email|\.email\b/, 'Không đưa email/điện thoại vào PDF');

/* ---------- 3. Bản in: không lập chỉ mục ---------- */
assert.match(read('app/print/layout.tsx'), /robots: \{ index: false, follow: false \}/);
assert.match(read('middleware.ts'), /ALWAYS_NOINDEX_PREFIXES = \[[\s\S]*"\/print",/);
assert.match(read('app/robots.ts'), /"\/print\/"/);
const css = read('app/print/print.css');
assert.match(css, /@page \{ size: A4; margin: 14mm 15mm 16mm; \}/, 'Khổ A4, lề chuẩn');
assert.match(css, /cookie-consent-title"\] \{ display: none !important; \}/, 'Banner cookie không lên giấy');

/* ---------- 4. Chromium trên Vercel ---------- */
const render = read('lib/pdf/render.ts');
assert.match(render, /process\.env\.VERCEL[\s\S]*@sparticuz\/chromium/);
assert.match(render, /format: "A4", printBackground: true, preferCSSPageSize: true/);
assert.match(render, /finally \{\s*await browser\.close\(\)/, 'Luôn đóng trình duyệt');
assert.match(read('next.config.ts'), /"\/api\/public\/pdf\/\*\*": \["\.\/node_modules\/@sparticuz\/chromium\/bin\/\*\*"\]/);
const pkg = JSON.parse(read('package.json'));
for (const dep of ['@sparticuz/chromium', 'puppeteer-core', 'qrcode']) assert.ok(pkg.dependencies[dep], dep);

/* ---------- 5. Nút tải ---------- */
assert.match(read('app/(public)/products/[slug]/[productId]/page.tsx'), /\{!preview && !card\.isDemo && <div className="mt-2"><DownloadPagePdf/);
// Nút tải là nút phụ: chữ nhỏ, không viền, không chiếm cả chiều ngang.
const pdfButton = read('components/download-page-pdf.tsx');
assert.match(pdfButton, /text-xs font-medium text-ink-500/);
assert.doesNotMatch(pdfButton, /border border-ink-300/);
// Mô tả dạng rich text in ra bằng cùng component với trang web, không in nguyên mã HTML.
const printProduct = read('app/print/products/[slug]/[productId]/page.tsx');
assert.match(printProduct, /<ProductDescription value=\{d\.detail\} className="pr-rich" \/>/);
assert.doesNotMatch(printProduct, /<p className="pr-text">\{d\.detail\}<\/p>/);
assert.match(read('app/(public)/suppliers/[slug]/supplier-profile-view.tsx'), /pdfAction=\{synthetic \? undefined : <DownloadPagePdf/);
assert.match(read('components/public/supplier-storefront.tsx'), /\{!synthetic && pdfAction &&/);
const button = read('components/download-page-pdf.tsx');
assert.match(button, /response\.status === 401\) \{ requireBuyer\(nextPath/, 'Chưa đăng nhập thì mở hộp đăng nhập rồi tải tiếp');

/* ---------- 6. A+ trên giấy ---------- */
const out = ts.transpileModule(read('components/print/print-parts.tsx'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(out, { module: mod, exports: mod.exports, require: (id) => ({ react: React, 'react/jsx-runtime': jsx, qrcode: {} })[id] ?? (() => { throw new Error(`Unexpected ${id}`); })() });
const { PrintAplus, PrintVerified, PrintKv } = mod.exports;
const html = renderToStaticMarkup(React.createElement(PrintAplus, { title: 'Product story', modules: [
  { id: 'a1', type: 'hero', image_path: 'aplus/s/p/1.webp', eyebrow: 'Premium', headline: 'Full grades', sub: 'Shelf life 12 months' },
  { id: 'a2', type: 'steps', items: [{ image_path: 'aplus/s/p/2.webp', title: 'Peeled', text: 'Fully peeled' }] },
  { id: 'a3', type: 'highlights', items: [{ icon: 'leaf', title: 'Organic', text: 'Certified' }] },
  { id: 'a4', type: 'packing', image_path: 'aplus/s/p/3.webp', title: 'Packing', rows: [{ label: 'Bag', value: '20 kg' }] },
  { id: 'a5', type: 'video', video_uid: 'x', title: 'Factory' },
  { id: 'a6', type: 'faq', items: [{ q: 'MOQ?', a: '1 MT' }] },
] }));
assert.match(html, /Premium: Full grades/);
assert.match(html, /src="\/public-media\/aplus\/s\/p\/1\.webp"/, 'Ảnh A+ đi qua /public-media như trang web');
assert.match(html, /<span class="pr-num">1<\/span>/);
assert.match(html, /Bag<\/td><td>20 kg/);
assert.match(html, /MOQ\?/);
assert.doesNotMatch(html, /Factory/, 'Video không in được thì bỏ');
assert.match(renderToStaticMarkup(React.createElement(PrintVerified, { steps: [1, 3] })), />\s*Verified</);
assert.doesNotMatch(renderToStaticMarkup(React.createElement(PrintVerified, { steps: [1, 3] })), /L[123]/, 'PDF không có số cấp');
assert.match(renderToStaticMarkup(React.createElement(PrintVerified, { steps: [3] })), /Business not verified yet/, 'Chưa xác thực doanh nghiệp thì không có nhãn Verified');
assert.match(renderToStaticMarkup(React.createElement(PrintVerified, { steps: [] })), /No Vexim check completed yet/, 'Không gợi ý đã xác minh khi chưa có bước nào');
assert.match(renderToStaticMarkup(React.createElement(PrintKv, { rows: [['MOQ', '1 MT']] })), /<td>MOQ<\/td><td>1 MT<\/td>/);

console.log('✅ Page PDF: sign-in required, public data only, plan-aware layout incl. A+, A4 print page not indexed, content-hash cache in private R2, Chromium traced for Vercel.');
