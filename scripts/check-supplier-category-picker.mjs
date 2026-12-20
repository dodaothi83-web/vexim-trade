// node scripts/check-supplier-category-picker.mjs — chọn danh mục là thêm ngay, tối đa 5.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadPortalDictionary } from './lib/portal-dictionary.mjs';
import { loadFormat } from './lib/i18n-format.mjs';

const path = '../app/supplier/portal/supplier-category-picker.tsx';
const source = readFileSync(new URL(path, import.meta.url), 'utf8');
const jsx = await import('react/jsx-runtime');
const exports = {};
const portal = loadPortalDictionary();
// Hai import runtime của component: `fill` và react. Chuỗi hiển thị nằm trong từ điển.
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText, {
  exports, React, console,
  require: (key) => key === 'react/jsx-runtime' ? jsx : key === 'react' ? React
    : key === '@/lib/i18n/format' ? loadFormat()
    // Chỉ ngành chính là lựa chọn; mock đúng quy tắc của registrationCategoryOptions.
    : key === '@/lib/supplier-portal/category-proposals' ? { registrationCategoryOptions: (list, keep = []) =>
      list.filter((c) => !c.parent_slug || !list.some((p) => p.slug === c.parent_slug) || keep.includes(c.slug)) }
    : null,
});

const categories = [
  { id: 'c1', slug: 'cashew-kernels', label: 'Hạt điều nhân', group: 'Hạt' },
  { id: 'c2', slug: 'pepper', label: 'Hồ tiêu', group: 'Gia vị' },
];
const render = (initial, locale = 'vi', list = categories) => renderToStaticMarkup(React.createElement(
  exports.SupplierCategoryPicker, { categories: list, initial, messages: portal[locale].onboarding.picker },
));

// Không còn nút "Thêm": chọn trong ô là thêm thẳng.
assert.doesNotMatch(source, />Thêm</, 'Nút Thêm đã bỏ');
assert.match(source, /type="checkbox"/, 'Chọn bằng ô tick');
assert.match(source, /disabled=\{!checked && atLimit\}/, 'Đủ 5 thì khóa ô chưa tick');
assert.doesNotMatch(render([]), /name="requested_category_slugs"/, 'Chưa chọn gì thì không gửi danh mục nào');
assert.match(render([]), /Chọn danh mục…/, 'Chưa chọn thì ô hiện chữ mời chọn');
assert.match(render([]), /<details/, 'Danh mục là dropdown');
const pickerSource = readFileSync(new URL('../app/supplier/portal/supplier-category-picker.tsx', import.meta.url), 'utf8');
assert.match(pickerSource, /addEventListener\("mousedown"/, 'Bấm ra ngoài thì đóng dropdown');
assert.match(pickerSource, /event\.key === "Escape"/, 'Nhấn Esc thì đóng dropdown');

// Danh mục đã chọn được gửi kèm bằng input ẩn và có nút bỏ.
const chosen = render(['cashew-kernels']);
assert.match(chosen, /name="requested_category_slugs" value="cashew-kernels"/);
assert.match(chosen, /Đã chọn 1\/5/);
assert.match(chosen, /aria-label="Bỏ cashew-kernels"/, 'Mỗi ngành đã chọn có nút × bỏ nhanh');
assert.match(chosen, /<input type="checkbox"[^>]*checked=""[^>]*>/, 'Ngành đã chọn được tick sẵn');

// Nhóm con không phải lựa chọn riêng: chọn ngành cha là gồm nhóm con, không tính vào trần 5.
const withChild = [...categories, { id: 'k1', slug: 'raw-cashew-kernels', label: 'Nhân điều thô', group: 'Hạt điều nhân', parent_slug: 'cashew-kernels' }];
assert.doesNotMatch(render([], 'vi', withChild), /Nhân điều thô/, 'Nhóm con không hiện trong ô chọn ngành');

// Đủ 5 thì khoá ô chọn thay vì cho bấm tiếp.
const five = ['a', 'b', 'c', 'd', 'e'].map((slug) => ({ id: slug, slug, label: slug, group: null }));
assert.match(render(['a', 'b', 'c', 'd', 'e'], 'vi', five), /Đã chọn 5\/5/);
assert.match(render(['a', 'b', 'c', 'd', 'e'], 'vi', [...five, { id: 'f', slug: 'f', label: 'f', group: null }]), /<input type="checkbox"[^>]*disabled=""[^>]*\/?>/, 'Ô chưa tick bị khóa khi đủ 5');
assert.match(render(['a', 'b', 'c', 'd', 'e'], 'vi', five), /Đã chọn 5\/5/);

// Ngôn ngữ mặc định là tiếng Anh: cùng component, chuỗi đổi theo từ điển.
const english = render([], 'en');
assert.match(english, /Choose a category/, 'Bản tiếng Anh đọc từ từ điển');
assert.doesNotMatch(english, /Đã chọn/, 'Không còn tiếng Việt khi ngôn ngữ là en');

// Form phải chặn ở bước 1 nếu chưa chọn danh mục nào.
const form = readFileSync(new URL('../app/supplier/portal/supplier-profile-form.tsx', import.meta.url), 'utf8');
assert.match(form, /function categoriesChosen\(/, 'Form kiểm danh mục đã chọn');
assert.match(form, /setStepError\(m\.form\.errors\.noCategorySubmit\)/, 'Gửi hồ sơ không có danh mục bị chặn tại chỗ');
assert.match(portal.vi.onboarding.form.errors.noCategorySubmit, /Chọn ít nhất một danh mục kinh doanh, hoặc ghi ngành bạn bán trước khi gửi hồ sơ/, 'Câu chặn nằm trong từ điển, bản tiếng Việt giữ nguyên');
console.log('✅ Category picker: choosing a category adds it immediately, five max, blocked before submit.');
