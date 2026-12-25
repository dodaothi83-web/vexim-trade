// node scripts/check-rfq-targeted-supplier.mjs — RFQ gửi từ trang sản phẩm hoặc trang NCC:
// tự tạo lượt khớp đề xuất cho NCC buyer chỉ định, CRM thấy rõ chỉ định này, trang chi tiết
// NCC liệt kê các RFQ đã khớp, form RFQ chung thông báo Vexim hỗ trợ tìm NCC phù hợp.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const realRequire = createRequire(import.meta.url);
function load(file, mocks) {
  const mod = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(source, {
    module: mod, exports: mod.exports, console, Date, process, JSON, Object, Array, String, Boolean, Promise, Error, RegExp, Map, Set,
    require: (id) => {
      if (id === 'node:crypto') return realRequire('node:crypto');
      assert.ok(id in mocks, `${file}: unexpected import ${id}`);
      return mocks[id];
    },
  }, { filename: file });
  return mod.exports;
}

const { createPreferredSupplierMatches } = load('../lib/rfq/auto-match.ts', { '@/lib/types': {} });

function makeStore(existing = []) {
  const matches = [...existing];
  return {
    matches,
    async listRfqMatches(rfqId) { return matches.filter((m) => m.rfq_id === rfqId); },
    async createRfqMatch(input) { const row = { ...input }; matches.push(row); return row; },
  };
}

// Tạo lượt khớp đề xuất cho đúng NCC chỉ định, khử trùng lặp trong danh sách đầu vào.
{
  const store = makeStore();
  const created = await createPreferredSupplierMatches(store, 'rfq-1', ['sup-a', 'sup-b', 'sup-a', ' ']);
  assert.equal(created, 2);
  assert.deepEqual(store.matches.map((m) => m.supplier_id), ['sup-a', 'sup-b']);
  assert.ok(store.matches.every((m) => m.status === 'proposed' && m.rfq_id === 'rfq-1' && m.id),
    'mỗi nhà cung cấp có lời mời riêng trước khi chuyển thẳng vào cổng');
}

// Không tạo trùng khi NCC đã có lượt khớp; không có NCC chỉ định thì không tạo gì.
{
  const store = makeStore([{ rfq_id: 'rfq-1', supplier_id: 'sup-a' }]);
  assert.equal(await createPreferredSupplierMatches(store, 'rfq-1', ['sup-a', 'sup-b']), 1);
  assert.equal(await createPreferredSupplierMatches(store, 'rfq-1', []), 0);
  assert.equal(await createPreferredSupplierMatches(store, '', ['sup-a']), 0);
}

// Luồng gửi RFQ: chỉ RFQ bình thường mới tự khớp, spam và cần duyệt tay thì chờ nhân viên.
const submit = fs.readFileSync(new URL('../lib/rfq/submit.ts', import.meta.url), 'utf8');
assert.match(submit, /createPreferredSupplierMatches\(store, rfq\.id, preferredIds\)/, 'submit RFQ phải tự tạo lượt khớp cho NCC chỉ định');
assert.match(submit, /if \(direct && rfqStatus !== "new"\)/, 'RFQ đích danh nghi spam bị từ chối trước khi tạo, không chuyển sang hàng Vexim');
assert.match(submit, /releaseTargetedQuoteToPortal\(store, rfq(?:, \{ deferNotice: afterResponse \})?\)/, 'phát lời mời trực tiếp không cần nhân viên');

// Trang RFQ trong CRM phải cho nhân viên thấy chỉ định của người mua.
const rfqPage = fs.readFileSync(new URL('../app/crm/rfqs/[id]/page.tsx', import.meta.url), 'utf8');
assert.match(rfqPage, /Nhà cung cấp người mua chọn \(\$\{matches\.length\}\)/, 'RFQ trực tiếp: CRM thấy nhà cung cấp người mua đã chọn');

// Trang chi tiết NCC liệt kê các RFQ đã khớp kèm trạng thái xử lý.
const supplierPage = fs.readFileSync(new URL('../app/crm/suppliers/[slug]/page.tsx', import.meta.url), 'utf8');
assert.match(supplierPage, /RFQ đã gửi cho nhà cung cấp này/, 'trang chi tiết NCC phải có mục RFQ đã gửi');
assert.match(supplierPage, /listRfqMatchesBySupplier/, 'mục RFQ phải lấy lượt khớp theo nhà cung cấp');
assert.match(supplierPage, /Đã khớp, chờ gửi/, 'phải phân biệt RFQ đã khớp nhưng chưa gửi');

// Form RFQ công khai: có NCC chỉ định thì nói rõ gửi cho ai; form chung thì báo Vexim tìm NCC.
// Chữ hiển thị nằm trong từ điển lib/i18n/rfq-form.ts (câu dài tách thành mảng), nên kiểm cả hai file.
const form = fs.readFileSync(new URL('../app/(public)/rfq/rfq-form.tsx', import.meta.url), 'utf8')
  + fs.readFileSync(new URL('../lib/i18n/rfq-form.ts', import.meta.url), 'utf8');
assert.match(form, /You are requesting a quote from/, 'form phải nói rõ nhà cung cấp mà người mua đang xin báo giá');
assert.match(form, /"This request goes straight to the selected supplier\(s\)\.", "Vexim does not review or manage your direct transaction\.", "If it does not work out, post a buying request instead\."/, 'không tự chuyển RFQ cũ sang Vexim: buyer phải gửi RFQ chung mới');
assert.match(form, /After Vexim checks your request, suppliers in this product category contact you and chat with you in your Vexim account\./, 'form chung nói rõ luồng: Vexim duyệt, nhà cung cấp cùng ngành hàng báo giá trực tiếp');
// Thư hỏi hàng (12/2026): một ô đồng ý nêu rõ phạm vi chia sẻ và bật cả hai cờ server vẫn đòi riêng.
assert.match(form, /Share my verified email, phone and the company details I add with only the supplier\(s\) I selected\./, 'direct chỉ chia sẻ liên hệ cho NCC đã chọn, nói rõ trong ô đồng ý');
assert.match(form, /Up to 8 suppliers can open it to see my company, name, email and phone/, 'RFQ chung: nhà cung cấp mở RFQ thấy liên hệ');
assert.match(form, /id="rfq-consent"[^>]+checked=\{data\.consent\}/, 'Một ô đồng ý');
assert.match(form, /share_contact_consent: data\.consent,/, 'Payload gửi cờ chia sẻ liên hệ theo đúng ô đồng ý');
assert.match(form, /consent: false,/, 'Ô đồng ý mặc định tắt');
const rfqPublicPage = fs.readFileSync(new URL('../app/(public)/rfq/page.tsx', import.meta.url), 'utf8');
assert.match(rfqPublicPage, /initialSuppliers/, 'trang RFQ phải truyền tên NCC chỉ định xuống form');

console.log('✅ RFQ targeted supplier: auto proposed matches, CRM preference labels, supplier RFQ list, public form notices.');
