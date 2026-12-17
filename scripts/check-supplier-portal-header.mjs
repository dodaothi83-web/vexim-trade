// node --experimental-strip-types --no-warnings scripts/check-supplier-portal-header.mjs
// Khung cổng nhà cung cấp (8/12/2026): menu trái chỉ còn điều hướng; doanh nghiệp, trạng thái
// gian hàng và tài khoản nằm ở thanh trên.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React, { act } from 'react';
import * as jsx from 'react/jsx-runtime';
import { JSDOM } from 'jsdom';
import { loadPortalDictionary } from './lib/portal-dictionary.mjs';
import { loadFormat } from './lib/i18n-format.mjs';
import { storefrontStatus } from '../lib/supplier-portal/storefront-status.ts';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// 1. Trạng thái gian hàng lấy từ hai trường thật của nhà cung cấp.
const cases = [
  [null, 'noProfile', 'muted'],
  [{ onboarding_status: 'not_started', status: 'draft' }, 'notStarted', 'muted'],
  [{ onboarding_status: undefined, status: 'draft' }, 'notStarted', 'muted'],
  [{ onboarding_status: 'pending', status: 'submitted' }, 'pending', 'warning'],
  [{ onboarding_status: 'changes_requested', status: 'draft' }, 'changesRequested', 'warning'],
  [{ onboarding_status: 'approved', status: 'published' }, 'live', 'success'],
  [{ onboarding_status: 'approved', status: 'in_verification' }, 'notPublic', 'warning'],
  [{ onboarding_status: 'approved', status: 'suspended' }, 'suspended', 'muted'],
  [{ onboarding_status: 'approved', status: 'archived' }, 'suspended', 'muted'],
];
for (const [supplier, key, tone] of cases) assert.deepEqual(storefrontStatus(supplier), { key, tone }, JSON.stringify(supplier));

const dict = loadPortalDictionary();
for (const locale of ['vi', 'en']) for (const [, key] of cases) assert.ok(dict[locale].shell.header.status[key], `${locale}: nhãn ${key}`);
assert.equal(dict.vi.shell.header.status.live, 'Gian hàng đang hoạt động');
assert.equal(dict.vi.shell.header.status.notStarted, 'Chưa gửi hồ sơ');

// 2. Layout truyền dữ liệu thật; menu trái không còn khối doanh nghiệp và tài khoản.
const layout = read('app/supplier/portal/layout.tsx');
assert.match(layout, /<SupplierSidebar approved=\{approved\} messages=\{m\.shell\} lang=\{locale\} \/>/);
assert.match(layout, /status: storefrontStatus\(supplier\)/, 'Trạng thái đọc từ hồ sơ nhà cung cấp');
assert.match(layout, /company=\{identityFailed \? undefined/, 'Không đọc được hồ sơ thì không đoán trạng thái');
const sidebar = read('components/supplier-sidebar.tsx');
assert.doesNotMatch(sidebar, /logoutAction|viewPublicPage|portalOpen|supplierName|email/, 'Menu trái chỉ còn điều hướng');
assert.doesNotMatch(sidebar, /href: "\/supplier\/portal\/profile"/, 'Thông tin doanh nghiệp chuyển vào menu tài khoản');
assert.match(sidebar, /min-h-0 flex-1 space-y-5 overflow-y-auto/, 'Vùng menu cuộn khi dài hơn màn hình');

// 3. Thanh trên vẽ đúng: tên, chấm trạng thái, nút trang công khai; tài khoản chỉ hiện khi mở menu.
const dom = new JSDOM('<div id="root"></div>', { url: 'https://www.veximtrade.com/supplier/portal' });
for (const key of ['window', 'document', 'Element', 'HTMLElement', 'Event', 'MouseEvent', 'KeyboardEvent', 'CustomEvent', 'Node']) globalThis[key] = dom.window[key];
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import('react-dom/client');
const router = { refresh() {} };
const mod = { exports: {} };
vm.runInNewContext(ts.transpileModule(read('components/supplier-topbar.tsx'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText,
  { module: mod, exports: mod.exports, window, document, Node, CustomEvent, Date, Intl,
    fetch: async () => ({ ok: true, json: async () => ({ unread: 0, items: [], pendingRfqs: 0, rfqsKnown: true, readsKnown: true }) }),
    require(id) {
      const mocks = {
        react: React, 'react/jsx-runtime': jsx,
        'next/navigation': { usePathname: () => '/supplier/portal/verification', useRouter: () => router },
        'next/link': { default: ({ children, prefetch: _p, ...props }) => React.createElement('a', props, children) },
        'lucide-react': new Proxy({}, { get: () => () => null }),
        '@/lib/i18n/format': loadFormat(),
        '@/components/locale-switch': { LocaleSwitch: () => React.createElement('select', { 'data-locale': '1' }) },
        '@/app/auth-actions': { logoutAction: async () => {} },
        '@/app/supplier/portal/notice-actions': { markAllSupplierNoticesReadAction: async () => ({}), markSupplierNoticeReadAction: async () => ({}) },
      };
      assert.ok(id in mocks, `Unexpected ${id}`); return mocks[id];
    } });
const { SupplierTopbar } = mod.exports;
const messages = dict.vi.shell;
const longName = 'Công ty TNHH Chế biến và Xuất khẩu Nông sản Hạt điều Đồng Nai Một Thành Viên';
const root = createRoot(document.getElementById('root'));
await act(async () => root.render(React.createElement(SupplierTopbar, {
  messages, lang: 'vi', intl: 'vi-VN',
  company: { name: longName, status: { key: 'live', tone: 'success' }, publicUrl: '/suppliers/dong-nai-cashew' },
  account: { name: 'Nguyễn Thị B', email: 'ncc@example.com', showCompanyDetails: true },
})));
const header = document.querySelector('header');
assert.ok(header.textContent.includes(longName));
assert.match(header.innerHTML, /class="truncate[^"]*" title="Công ty TNHH/, 'Tên dài được cắt gọn, có title đầy đủ');
assert.ok(header.textContent.includes('Gian hàng đang hoạt động'));
assert.ok(header.querySelector('.bg-emerald-500'), 'Chấm xanh khi gian hàng đang hoạt động');
const publicLink = header.querySelector('a[href="/suppliers/dong-nai-cashew"]');
assert.ok(publicLink && publicLink.target === '_blank' && publicLink.getAttribute('aria-label') === 'Xem trang công khai');
assert.ok(header.querySelector('a[href="/?lang=vi"]')?.textContent.includes('Xem website'), 'Nhà cung cấp mở được website công khai từ cổng');
assert.match(header.innerHTML, /h-\[60px\][^"]*lg:h-16/, 'Thanh trên cao 60px, 64px trên desktop');
assert.ok(!header.textContent.includes('ncc@example.com') && !header.textContent.includes('Nguyễn Thị B'), 'Không hiện thường trực tên và email');

const accountButton = header.querySelector('button[aria-haspopup="menu"]');
assert.equal(accountButton.textContent, 'NB', 'Avatar dùng chữ cái đầu');
await act(async () => accountButton.dispatchEvent(new MouseEvent('click', { bubbles: true })));
const menu = header.querySelector('[role="menu"]');
assert.ok(menu.textContent.includes('Nguyễn Thị B') && menu.textContent.includes('ncc@example.com'));
assert.ok(menu.querySelector('a[href="/supplier/portal/profile"]').textContent.includes('Thông tin doanh nghiệp'));
assert.ok(menu.textContent.includes('Đăng xuất'));
await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
assert.equal(header.querySelector('[role="menu"]'), null, 'Esc đóng menu tài khoản');

// Chưa công khai: không có nút trang công khai, chấm hổ phách; cổng chưa mở thì ẩn Thông tin doanh nghiệp.
await act(async () => root.render(React.createElement(SupplierTopbar, {
  messages, lang: 'vi', intl: 'vi-VN',
  company: { name: 'Hạt điều Bình Phước', status: { key: 'pending', tone: 'warning' }, publicUrl: null },
  account: { name: null, email: 'ncc@example.com', showCompanyDetails: false },
})));
assert.equal(document.querySelector('header a[target="_blank"]'), null);
assert.ok(document.querySelector('header .bg-amber-500'));
assert.ok(document.querySelector('header').textContent.includes('Hồ sơ đang chờ duyệt'));
await act(async () => document.querySelector('button[aria-haspopup="menu"]').dispatchEvent(new MouseEvent('click', { bubbles: true })));
assert.equal(document.querySelector('[role="menu"] a[href="/supplier/portal/profile"]'), null);
await act(async () => root.unmount());
dom.window.close();

// Website công khai: phiên nhà cung cấp/nhân viên thấy nút "Trang quản trị" thay cho "Đăng nhập".
const sessionRoute = read('app/api/public/session/route.ts');
assert.match(sessionRoute, /role === "supplier" \? "\/supplier\/portal" : "\/crm\/dashboard"/, 'API phiên công khai trả đường vào trang quản trị');
assert.match(sessionRoute, /portalHref,/);
const signIn = read('components/public-sign-in-link.tsx');
assert.match(signIn, /if \(portalHref\) return <PublicPortalLink/, 'Có phiên quản trị thì thay nút Đăng nhập');
assert.ok(signIn.includes('"Trang quản trị"'));
const publicHeader = read('components/public-header-controls.tsx');
assert.match(publicHeader, /portalHref && !buyerEmail && <span className="md:hidden"><PublicPortalLink/, 'Điện thoại cũng thấy nút về trang quản trị');
assert.match(publicHeader, /portalHref && !buyerEmail\s*\? <Link href=\{portalHref\}/, 'Menu điện thoại có nút về trang quản trị');

console.log('✅ Supplier portal header: real storefront status, public link, account menu; sidebar keeps navigation only.');
