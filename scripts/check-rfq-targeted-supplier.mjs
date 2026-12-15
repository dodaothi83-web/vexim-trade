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
assert.match(rfqPage, /Người mua chỉ định nhà cung cấp/, 'trang RFQ phải có hộp thông tin nhà cung cấp do người mua chỉ định');
assert.match(rfqPage, /preferred_supplier_ids/, 'trang RFQ phải đọc danh sách nhà cung cấp chỉ định từ RFQ');
assert.match(rfqPage, />Người mua chỉ định</, 'lượt khớp của nhà cung cấp được chỉ định phải có nhãn riêng');

// Trang chi tiết NCC liệt kê các RFQ đã khớp kèm trạng thái xử lý.
const supplierPage = fs.readFileSync(new URL('../app/crm/suppliers/[slug]/page.tsx', import.meta.url), 'utf8');
assert.match(supplierPage, /RFQ đã gửi cho nhà cung cấp này/, 'trang chi tiết NCC phải có mục RFQ đã gửi');
assert.match(supplierPage, /listRfqMatchesBySupplier/, 'mục RFQ phải lấy lượt khớp theo nhà cung cấp');
assert.match(supplierPage, /Đã khớp, chờ gửi/, 'phải phân biệt RFQ đã khớp nhưng chưa gửi');

// Form RFQ công khai: có NCC chỉ định thì nói rõ gửi cho ai; form chung thì báo Vexim tìm NCC.
const form = fs.readFileSync(new URL('../app/(public)/rfq/rfq-form.tsx', import.meta.url), 'utf8');
assert.match(form, /You are requesting a quote from/, 'form phải nói rõ nhà cung cấp mà người mua đang xin báo giá');
assert.match(form, /This request goes straight to the selected supplier\(s\)\. Vexim does not review or manage your direct transaction\. If it does not work out, send a new general RFQ to Vexim\./, 'không tự chuyển RFQ cũ sang Vexim: buyer phải gửi RFQ chung mới');
assert.match(form, /Not sure which supplier fits\? Tell us what you need\. Vexim will select verified suppliers that match your specs, quantity and market, and send you their quotes to compare\./, 'form chung phải thông báo Vexim chọn NCC theo yêu cầu để buyer so sánh báo giá');
assert.match(form, /Suppliers are matched on your requirements only\. Paid listings never affect who we recommend\./, 'form chung phải nói rõ việc ghép NCC không bị ảnh hưởng bởi tin trả phí');
// 15/12/2026 (chủ dự án): gộp hai ô đồng ý thành một. Ô duy nhất phải NÊU RÕ phạm vi chia sẻ
// liên hệ (không suy ra từ đồng ý xử lý dữ liệu) và bật cả hai cờ mà server vẫn đòi riêng.
assert.match(form, /Share my company, name, verified email, phone, country, website and business type with only the supplier\(s\) I selected\./, 'direct chỉ chia sẻ liên hệ cho NCC đã chọn, nói rõ trong ô đồng ý');
assert.match(form, /Vexim uses my contact details to coordinate this request\. Invited suppliers do not see them\./, 'RFQ chung không chia sẻ liên hệ buyer cho NCC');
assert.match(form, /id="rfq-consent"[^>]+checked=\{data\.consent && data\.share_contact_consent\}/, 'Ô đồng ý chỉ tick khi cả hai cờ đều bật');
assert.match(form, /consent: e\.target\.checked, share_contact_consent: e\.target\.checked/, 'Ô đồng ý duy nhất bật cả hai cờ');
assert.match(form, /share_contact_consent: data\.share_contact_consent/, 'Payload vẫn gửi cờ chia sẻ liên hệ riêng');
assert.match(form, /share_contact_consent: false,/, 'Cờ chia sẻ liên hệ mặc định tắt');
const rfqPublicPage = fs.readFileSync(new URL('../app/(public)/rfq/page.tsx', import.meta.url), 'utf8');
assert.match(rfqPublicPage, /initialSuppliers/, 'trang RFQ phải truyền tên NCC chỉ định xuống form');

console.log('✅ RFQ targeted supplier: auto proposed matches, CRM preference labels, supplier RFQ list, public form notices.');
