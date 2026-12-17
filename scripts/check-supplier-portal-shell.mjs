// node scripts/check-supplier-portal-shell.mjs
// Khung cổng NCC: một menu trái dùng chung, mỗi chức năng một trang, thông báo chỉ ở chuông.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { loadPortalDictionary } from './lib/portal-dictionary.mjs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as icons from 'lucide-react';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const portalCopy = loadPortalDictionary();
// Hồ sơ doanh nghiệp đọc nhãn từ từ điển; đây là những nhãn nhà cung cấp phải thấy.
const viProfileFields = [
  ...Object.values(portalCopy.vi.profile.view.info.fields),
  portalCopy.vi.profile.view.about.title,
  'Bước tiếp theo',
];

function load(path, mocks) {
  const exports = {};
  const code = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { exports, module: { exports }, process, console, require: (key) => {
    if (!(key in mocks)) throw new Error(`Unexpected import ${key} in ${path}`);
    return mocks[key];
  } });
  return exports;
}

const layout = read('app/supplier/portal/layout.tsx');
const sidebarSource = read('components/supplier-sidebar.tsx');

// 1. Khung trang: menu trái cố định 240px, nội dung lệch phải, cùng nhịp với khu CRM.
assert.match(layout, /<SupplierSidebar/, 'Cổng NCC dùng menu trái dùng chung');
assert.match(layout, /<div className="lg:pl-60">/, 'Nội dung lệch phải đúng 240px như CRM');
assert.match(layout, /<main className="mx-auto min-h-screen w-full max-w-\[1500px\]/, 'Nội dung trong khung main thống nhất');
assert.match(layout, /<SupplierTopbar messages=\{m\.shell\}/, 'Có thanh trên riêng cho chuông thông báo');
assert.doesNotMatch(layout, /listProductsBySupplier|listSupplierRfqInvitations|buildSupplier(RfqBoard|NoticeFeed)/,
  'Khung trang không tải dữ liệu của từng trang: thiếu bảng thì trang tự báo, không trắng cả cổng');
assert.match(layout, /catch \(error\) \{\s*identityFailed = true;/, 'Lỗi đọc tên doanh nghiệp không đá người dùng ra ngoài');
assert.match(layout, /identityFailed && /, 'Chỉ chặn đăng nhập khi thật sự không có phiên hợp lệ');

// 2. Menu: mỗi chức năng là một trang riêng, không còn mục neo vào tổng quan.
const nav = sidebarSource.slice(sidebarSource.indexOf('const NAV:'), sidebarSource.indexOf('const NAV_GROUPS'));
const hrefs = [...nav.matchAll(/href: "([^"]+)"/g)].map((m) => m[1]);
assert.deepEqual(hrefs, [
  '/supplier/portal', '/supplier/portal/storefront', '/supplier/portal/products', '/supplier/portal/categories',
  '/supplier/portal/traffic', '/supplier/portal/rfqs', '/supplier/portal/documents',
  '/supplier/portal/verification/export', '/supplier/portal/verification/factory', '/supplier/portal/profile',
], 'Menu xếp theo tính năng: gian hàng, công việc, xác minh (L2 và L3 tách riêng), tài khoản');
assert.ok(hrefs.includes('/supplier/portal/boost'), 'Menu NCC có lối vào Đẩy sản phẩm; trang vẫn đóng mua gói');
assert.doesNotMatch(sidebarSource, /href: "[^"]*#/, 'Menu không trỏ vào neo trong trang tổng quan');
assert.doesNotMatch(sidebarSource, /href="\/crm/, 'Cổng NCC không hiện đường dẫn CRM');

// Thông báo chỉ ở chuông thanh trên: không mục menu, không trang riêng, không dải trạng thái.
const topbar = read('components/supplier-topbar.tsx');
assert.ok(!hrefs.includes('/supplier/portal/notifications'), 'Thông báo không nằm trong menu trái');
assert.ok(!existsSync(new URL('../app/supplier/portal/notifications', import.meta.url)), 'Không có trang thông báo riêng');
assert.doesNotMatch(topbar, /href="\/supplier\/portal\/notifications"|href="\/crm/, 'Chuông không dẫn sang trang thông báo riêng hay sang CRM');
assert.match(topbar, /<Link href=\{n\.href/, 'Tiêu đề thông báo mở đúng trang xử lý việc đó');
assert.doesNotMatch(topbar, /Mở việc này/, 'Không còn liên kết mở trùng với tiêu đề');
// Nhãn chuông đọc từ từ điển, có cả bản tiếng Việt kèm số chưa đọc.
const bellCopy = loadPortalDictionary().vi.shell.topbar;
assert.match(topbar, /fill\(messages\.topbar\.notificationsUnread, \{ count: unread \}\)/,
  'Chuông có nhãn đọc được kèm số chưa đọc');
assert.match(bellCopy.notificationsUnread, /\{count\} chưa đọc/);
assert.match(topbar, /fetch\("\/api\/supplier-portal\/notifications"/, 'Chuông tự lấy dữ liệu, không chặn tải trang');
assert.match(topbar, /markSupplierNoticeReadAction/, 'Đánh dấu đã đọc ngay trong chuông');
assert.match(topbar, /max-h-\[min\(60vh,420px\)\][^"]*overflow-y-auto/, 'Danh sách cuộn trong chuông');
assert.doesNotMatch(topbar, /border-t border-brand-100 bg-brand-50/, 'Không còn dải tóm tắt thông báo dưới thanh trên');
assert.doesNotMatch(topbar, /listSupplierRfqInvitations|getStore/, 'Chuông không truy vấn CSDL từ trình duyệt');
assert.match(read('app/api/supplier-portal/notifications/route.ts'), /buildSupplierNoticeFeed/,
  'Endpoint thông báo dùng lại đúng lớp dữ liệu của cổng');

// 3. Không trang nào tự dựng <main> hay tiêu đề riêng: một ngôn ngữ thị giác.
for (const page of ['page.tsx', 'storefront/page.tsx', 'rfqs/page.tsx', 'documents/page.tsx', 'profile/page.tsx',
  'traffic/page.tsx', 'categories/page.tsx', 'verification/page.tsx']) {
  const source = read(`app/supplier/portal/${page}`);
  assert.doesNotMatch(source, /<main/, `${page} không tự dựng khung main`);
  assert.doesNotMatch(source, /<h1/, `${page} dùng tiêu đề chung PageHeader`);
  assert.match(source, /PageHeader|SupplierProductStorefront/, `${page} có tiêu đề trang`);
}

// 4. Menu vẽ đúng trạng thái đang chọn và ẩn mục cần quyền khi cổng chưa mở.
const jsx = await import('react/jsx-runtime');
function renderSidebar(pathname, props) {
  const { SupplierSidebar } = load('components/supplier-sidebar.tsx', {
    'react/jsx-runtime': jsx,
    react: React,
    'next/link': { default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children) },
    'next/navigation': { usePathname: () => pathname },
    'lucide-react': icons,
    '@/app/auth-actions': { logoutAction: async () => {} },
    '@/components/ui': { cx: (...parts) => parts.filter(Boolean).join(' ') },
    '@/components/brand-logo': { Logo: () => React.createElement('span', null, 'logo') },
  });
  return renderToStaticMarkup(React.createElement(SupplierSidebar, props));
}

// Nhãn menu nằm trong từ điển cổng; check này kiểm bản tiếng Việt.
const base = {
  supplierName: 'Dong Nai Cashew', email: 'ncc@example.com', userName: 'Nguyễn Thị B',
  approved: true, publicUrl: null, messages: portalCopy.vi.shell, lang: 'vi',
};
const html = renderSidebar('/supplier/portal/rfqs', base);
for (const label of ['Tổng quan', 'Hồ sơ doanh nghiệp', 'Sản phẩm', 'Danh mục kinh doanh', 'Thống kê', 'Yêu cầu báo giá',
  'Giấy tờ và chứng nhận', 'Nhà máy', 'Lịch sử xuất khẩu', 'Thông tin doanh nghiệp', 'GIAN HÀNG ĐANG HOẠT ĐỘNG'])
  assert.ok(html.includes(label), `Menu có mục ${label}`);
assert.match(html, /<a href="\/supplier\/portal\/rfqs" aria-current="page"/, 'Mục đang mở được đánh dấu');
assert.match(html, /ncc@example\.com/, 'Menu hiện email đăng nhập');
assert.match(html, /Đăng xuất/, 'Menu có lối đăng xuất như CRM');

const nested = renderSidebar('/supplier/portal/products/new', base);
assert.match(nested, /<a href="\/supplier\/portal\/products" aria-current="page"/, 'Trang con vẫn giữ mục Sản phẩm đang chọn');
assert.doesNotMatch(nested, /<a href="\/supplier\/portal" aria-current="page"/, 'Trang con không đánh dấu sai Tổng quan');

const pending = renderSidebar('/supplier/portal', { ...base, approved: false });
assert.match(pending, /ĐANG CHỜ VEXIM XÁC NHẬN/, 'Cổng chưa mở hiện rõ trạng thái chờ');
assert.ok(!pending.includes('href="/supplier/portal/rfqs"'), 'Chưa mở cổng thì không hiện mục RFQ');
assert.ok(pending.includes('href="/supplier/portal"'), 'Vẫn vào được Tổng quan để nộp hồ sơ');

// 6. Hồ sơ doanh nghiệp phản chiếu trang công khai và tự đổi ảnh được ngay trên thẻ hồ sơ.
const profile = read('app/supplier/portal/profile/page.tsx');
for (const field of ['Tên pháp nhân', 'Tên thương mại', 'Loại hình', 'Mã số thuế (tự khai)', 'Địa chỉ đăng ký',
  'Mặt hàng chính', 'Thị trường', 'Công suất mỗi tháng', 'MOQ', 'Cảng xuất', 'Incoterms', 'Thời gian giao',
  'Giới thiệu trên trang công khai', 'Bước tiếp theo'])
  assert.ok(viProfileFields.includes(field), `Hồ sơ hiển thị ${field}`);
assert.doesNotMatch(profile, /kind="cover"|kind="profile"|SupplierPhotoButton/,
  'Ảnh bìa và ảnh đại diện thuộc trang buyer thấy, không nằm trong hồ sơ doanh nghiệp');
assert.match(portalCopy.vi.profile.view.levels.here, /Đang ở đây/, 'Nói rõ nhà cung cấp đang ở bước xác minh nào');
assert.match(profile, /\{view\.levels\.here\}/, 'Nhãn bước hiện tại đọc từ từ điển');
assert.match(profile, /href="\/supplier\/portal\/storefront"/, 'Thông tin doanh nghiệp dẫn sang Hồ sơ doanh nghiệp để đối chiếu');
assert.match(portalCopy.vi.profile.view.info.groups.contact, /Liên hệ \(không hiển thị công khai\)/,
  'Liên hệ nội bộ được ghi rõ là không công khai');
assert.match(profile, /\{view\.info\.groups\.contact\}/, 'Nhóm liên hệ đọc nhãn từ từ điển');

// 7. “Hồ sơ doanh nghiệp”: đúng giao diện buyer, dựng từ component dùng chung với trang công khai.
const storefront = read('app/supplier/portal/storefront/page.tsx');
assert.match(storefront, /<SupplierStorefront/, 'Hồ sơ doanh nghiệp dùng chung khung với trang công khai');
assert.match(read('app/(public)/suppliers/[slug]/supplier-profile-view.tsx'), /<SupplierStorefront/, 'Trang công khai cũng dùng khung đó');
assert.doesNotMatch(storefront, /notFound\(/, 'Hồ sơ chưa publish vẫn xem trước được, không 404');
assert.match(storefront, /productLinks=\{published\}/, 'Chưa publish thì sản phẩm không dẫn tới trang 404');
assert.match(storefront, /rfqActions=\{false\}/, 'Nhà cung cấp không tự gửi RFQ cho chính mình');
assert.match(storefront, /robots: \{ index: false, follow: false \}/, 'Bản xem trước không vào chỉ mục tìm kiếm');
assert.doesNotMatch(storefront, /SupplierTrafficBeacon|createTrafficToken/, 'Xem trước không tự đếm lượt xem gian hàng');
assert.match(storefront, /kind="cover"/, 'Ảnh bìa có nút thêm ảnh ngay trên trang buyer thấy');
assert.match(storefront, /kind="profile"/, 'Ảnh đại diện có nút thêm ảnh ngay trên trang buyer thấy');
assert.match(storefront, /\{copy\.preview\.notPublished\}/, 'Nói rõ hồ sơ chưa lên sóng, câu chữ nằm trong từ điển');
assert.match(portalCopy.en.storefront.preview.notPublished, /Not published yet/, 'Bản tiếng Anh giữ câu như trang buyer');
assert.match(portalCopy.en.storefront.preview.verification, /checks approved/, 'Hiện số bước xác minh đã duyệt');
assert.match(portalCopy.en.storefront.preview.notReviewed, /Not reviewed yet/, 'Hiện những bước còn thiếu');
assert.doesNotMatch(storefront, /chưa hiện với buyer|hidden from buyer/i, 'Không thêm danh sách “chưa hiện với buyer”');
assert.match(storefront, /getSupplierStorefront\(supplier\)/, 'Dựng đúng dữ liệu buyer thấy cho cả hồ sơ chưa publish');
assert.match(storefront, /supplierPortalAccess\(\)/, 'Lấy NCC từ phiên đăng nhập');
assert.match(storefront, /robots: \{ index: false, follow: false \}/s, 'Trang xem trước noindex');

const upload = read('app/api/supplier-portal/profile-image/route.ts');
assert.match(upload, /supplierPortalAccess\(\)/, 'Lấy NCC của phiên đang đăng nhập, không nhận id từ client');
assert.doesNotMatch(upload, /supplier_id"/, 'Không đọc supplier_id từ form');
assert.match(upload, /portalApproved\(access\.supplier\)/, 'Cổng chưa mở thì không cho đổi ảnh');
assert.match(upload, /validateUpload\("image", bytes, file\.name\)/, 'Server tự kiểm magic bytes');
assert.match(upload, /3 \* 1024 \* 1024/, 'Ảnh tối đa 3 MB sau khi nén');
assert.match(read('components/supplier-photo-button.tsx'), /\/api\/supplier-portal\/profile-image/,
  'Nút + gửi ảnh lên đúng route của cổng NCC');

// 8. Hai cấp xác minh là hai trang riêng, mỗi trang một mục menu.
const factoryPage = read('app/supplier/portal/verification/factory/page.tsx');
const exportPage = read('app/supplier/portal/verification/export/page.tsx');
assert.match(factoryPage, /<VerificationLevelPage level=\{2\} \/>/, 'Trang nhà máy chỉ dựng hồ sơ L2');
assert.match(exportPage, /<VerificationLevelPage level=\{3\} \/>/, 'Trang xuất khẩu chỉ dựng hồ sơ L3');
assert.match(sidebarSource, /href: "\/supplier\/portal\/verification\/factory", labelKey: "factory", icon: Factory/,
  'Menu có mục L2 riêng');
assert.match(sidebarSource, /href: "\/supplier\/portal\/verification\/export", labelKey: "exportHistory", icon: Ship/,
  'Menu có mục L3 riêng');
assert.ok(!hrefs.includes('/supplier/portal/verification'), 'Không còn mục menu gộp L2 · L3');
assert.doesNotMatch(read('app/supplier/portal/verification/level-page.tsx'), /#level-[23]/,
  'Hai trang không còn phụ thuộc neo cuộn trong một trang gộp');

// 9. Ô chọn tệp phải là khung rõ ràng, không phải dòng chữ mặc định của trình duyệt.
for (const file of ['app/supplier/portal/l1-doc-upload.tsx', 'app/supplier/portal/supplier-profile-form.tsx', 'app/supplier/portal/certificate-upload.tsx']) {
  const src = read(file);
  assert.doesNotMatch(src, /type="file"[^>]*className="input/, `${file}: ô chọn tệp không dùng input mặc định một dòng`);
}
assert.match(read('components/file-picker.tsx'), /sr-only[\s\S]*type="file"|type="file"[\s\S]*sr-only/,
  'FilePicker giữ input thật để form vẫn gửi tệp và vẫn kiểm tra required');
// Trang Giấy tờ L1: mỗi thẻ giấy tờ có ô tải riêng, không bắt chọn mục ở ô select rồi mới chọn tệp.
const docsPage = read('app/supplier/portal/documents/page.tsx');
assert.match(docsPage, /<L1DocUpload checklistKey=\{row\.key\}/, 'Mỗi mục giấy tờ L1 có ô tải riêng trong thẻ');
assert.doesNotMatch(docsPage, /<SupplierPortalUpload/, 'Không còn ô chọn tệp dùng chung với select mục tài liệu');

console.log('✅ Supplier portal shell: one menu, one page per function, L2/L3 split, notifications live inside the bell.');
