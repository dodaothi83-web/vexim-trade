// node --experimental-strip-types scripts/check-rfq-requirement-check.mjs
// Danh sách tự đánh dấu và yêu cầu mẫu trong form RFQ.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addRequirementLine, coveredRequirements, REQUIREMENT_KEYS } from '../lib/rfq/requirement-check.ts';
import { rfqExample } from '../lib/i18n/rfq-examples.ts';
import { productFamily } from '../lib/rfq/category-detect.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const covered = (text) => REQUIREMENT_KEYS.filter((key) => coveredRequirements(text)[key]).join(',');

assert.equal(covered(''), '');
assert.equal(covered('hi i want price for dried mango'), '');
assert.equal(covered('hi i want price for dried mango for my shop'), 'use');
assert.equal(covered('We pack nuts and sell them'), '', '"pack" là động từ, chưa phải cách đóng gói');
assert.equal(covered('Cashew kernels W320'), 'spec');
assert.equal(covered('black pepper 500 g/l, 25 kg PP bags. Phytosanitary required. We are a spice importer.'), 'spec,packing,certs,use');
assert.equal(covered('Tiêu đen độ ẩm 13%, bao 25 kg, chứng nhận HACCP, bán lẻ'), 'spec,packing,certs,use');
assert.equal(covered('Specification (grade such as W320, moisture): \nPackaging: \nCertificates needed (e.g. HACCP): \nHow we will use it: '), '', 'Mẫu chưa điền thì chưa đánh dấu');
assert.equal(covered('Packaging: 25 kg bags\nCertificates needed (e.g. HACCP): '), 'packing');

assert.equal(covered('Quy cách: '), '', 'Vừa bấm thêm, chưa viết thì chưa đánh dấu');
assert.equal(covered('Mục đích sử dụng: quà tặng'), 'use');
assert.equal(covered('Specification: best quality\nIntended use: gifts'), 'spec,use');
assert.deepEqual(addRequirementLine('', 'Quy cách'), { text: 'Quy cách: ', caret: 10 });
assert.deepEqual(addRequirementLine('Cần 20 tấn\n', 'Đóng gói'), { text: 'Cần 20 tấn\nĐóng gói: ', caret: 21 });
assert.equal(addRequirementLine('Quy cách: \nĐóng gói: bao', 'Quy cách').text, 'Quy cách: \nĐóng gói: bao', 'Bấm hai lần không thêm dòng trùng');
assert.equal(addRequirementLine('Quy cách: \nĐóng gói: bao', 'Quy cách').caret, 10);
assert.equal(addRequirementLine('Certificates needed (e.g. HACCP): ', 'Certificates').text, 'Certificates needed (e.g. HACCP): ', 'Dùng lại dòng của mẫu');

const detect = read('lib/rfq/category-detect.ts');
const families = [...detect.matchAll(/\{ key: "([a-z-]+)"/g)].map((m) => m[1]);
assert.ok(families.length >= 15);
for (const locale of ['en', 'vi']) for (const family of [...families, null]) {
  const example = rfqExample(family, locale);
  if (family) assert.notEqual(example, rfqExample(null, locale), `${family} (${locale}) có mẫu riêng`);
  for (const key of REQUIREMENT_KEYS) assert.ok(coveredRequirements(example[key])[key], `Mẫu ${family} (${locale}): "${example[key]}" phải tự đánh dấu mục ${key}`);
}
assert.equal(productFamily('cashew-kernels', ''), 'cashew');
assert.equal(productFamily('', 'Dried mango'), 'dried-fruit');
assert.equal(productFamily('', 'steel pipe'), null);

const form = read('app/(public)/rfq/rfq-form.tsx');
assert.doesNotMatch(form, /update\([^)]*rfqExample/, 'Mẫu chỉ để xem, không tự điền');
assert.match(form, /<RequirementCheck [^\n]*onAdd=\{addRequirement\}/, 'Mục còn thiếu là nút thêm dòng');
const staff = read('app/crm/sourcing/new/staff-rfq-form.tsx');
assert.match(staff, /<RequirementCheck /);
assert.doesNotMatch(staff, /onAdd=/, 'Nhân viên dán nguyên văn, không thêm dòng');
assert.match(staff, /<EntryGuide \/>/);
console.log('✅ RFQ requirement check: đánh dấu đúng mục đã nêu, mỗi ngành hàng có yêu cầu mẫu, không tự điền.');
