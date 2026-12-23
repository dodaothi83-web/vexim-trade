// node scripts/check-buyer-rfq-outreach.mjs — Buyer list reads real RFQ data (no manual pipeline);
// detail keeps the RFQ outreach history without leaking private fields.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React, { act } from 'react';
import * as jsx from 'react/jsx-runtime';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
function runTs(source, mocks = {}, extras = {}) {
  const mod = { exports: {} };
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(compiled, {
    module: mod, exports: mod.exports, React, Date, Promise, Map, Set, console,
    require(id) { assert.ok(id in mocks, `Unexpected import: ${id}`); return mocks[id]; }, ...extras,
  });
  return mod.exports;
}
const helpers = runTs(read('lib/rfq/buyer-outreach.ts'));

// Execute the actual store methods without loading the application's seed DB or connecting to Supabase.
function storeMethod(file, method, extras) {
  const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true);
  let found;
  function visit(node) {
    if (ts.isMethodDeclaration(node) && node.name.getText(source) === method) found = node;
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(found, `Missing ${method} in ${file}`);
  return runTs(`const store = { ${found.getText(source)} }; exports.store = store;`, {}, extras).store;
}
const rfqs = [
  { id: 'r-ira-1', buyer_id: 'ira', code: 'RFQ-20261110-00001', access_token: 'DO-NOT-LEAK' },
  { id: 'r-ira-2', buyer_id: 'ira', code: 'RFQ-20261111-00002', access_token: 'DO-NOT-LEAK' },
  { id: 'r-abc', buyer_id: 'abc', code: 'RFQ-ABC', access_token: 'DO-NOT-LEAK' },
  { id: 'r-other', buyer_id: 'other', code: 'RFQ-OTHER', access_token: 'DO-NOT-LEAK' },
];
const suppliers = [
  { id: 's1', name: 'CÔNG TY TNHH CHÂU Á HÙNG MẠNH', email: 'PRIVATE-SUPPLIER-EMAIL' },
  { id: 's2', name: 'Nhà cung cấp khác' },
];
const matches = [
  { id: 'm01', rfq_id: 'r-ira-1', supplier_id: 's1', status: 'sent_to_supplier', sent_to_supplier_at: '2026-11-10T04:07:12Z', internal_note: 'SECRET' },
  { id: 'm02', rfq_id: 'r-ira-1', supplier_id: 's2', status: 'proposed', sent_to_supplier_at: null },
  { id: 'm03', rfq_id: 'r-ira-2', supplier_id: 's1', status: 'declined', sent_to_supplier_at: '2026-11-11T05:00:00Z' },
  { id: 'm04', rfq_id: 'r-abc', supplier_id: 's1', status: 'proposed', sent_to_supplier_at: null },
  { id: 'm05', rfq_id: 'r-other', supplier_id: 's2', status: 'sent_to_supplier', sent_to_supplier_at: '2026-11-11T06:00:00Z' },
  { id: 'm06', rfq_id: 'r-ira-1', supplier_id: 's2', status: 'no_response', sent_to_supplier_at: null },
  { id: 'm07', rfq_id: 'r-ira-2', supplier_id: 's2', status: 'proposed', sent_to_supplier_at: '2026-11-11T07:00:00Z' },
];
const db = { rfqs, rfq_matches: matches, suppliers };
const local = storeMethod('lib/db/local.ts', 'listBuyerRfqOutreach', { load: () => db });
assert.equal((await local.listBuyerRfqOutreach([])).length, 0);
const localRows = await local.listBuyerRfqOutreach(['ira', 'abc']);
assert.equal(localRows.length, 2);
assert.equal(localRows[0].rfq_code, 'RFQ-20261111-00002', 'Newest outreach first');
assert.equal(localRows[1].supplier_name, suppliers[0].name);
assert.ok(localRows.every((row) => row.buyer_id === 'ira'));
assert.doesNotMatch(JSON.stringify(localRows), /DO-NOT-LEAK|SECRET|PRIVATE-SUPPLIER-EMAIL/);

let queried = 0;
const rfqMap = new Map(rfqs.map((r) => [r.id, r]));
const supplierMap = new Map(suppliers.map((s) => [s.id, s]));
function must() {
  return { from(table) {
    assert.equal(table, 'rfq_matches');
    const query = {
      fromBuyerIds: [], after: null, limitSize: 500,
      select(columns) {
        assert.match(columns, /rfq:rfqs!inner\(buyer_id,code\)/);
        assert.match(columns, /supplier:suppliers!inner\(name\)/);
        assert.doesNotMatch(columns, /\*|access_token|email|internal_note|quote_price/);
        return this;
      },
      in(column, ids) { assert.equal(column, 'rfq.buyer_id'); this.fromBuyerIds = ids; return this; },
      not(column, op, value) { assert.equal(`${column}:${op}:${value}`, 'sent_to_supplier_at:is:null'); return this; },
      neq(column, value) { assert.equal(`${column}:${value}`, 'status:proposed'); return this; },
      order(column, opts) { assert.equal(column, 'id'); assert.equal(opts.ascending, true); return this; },
      limit(size) { this.limitSize = size; return this; },
      gt(column, value) { assert.equal(column, 'id'); this.after = value; return this; },
      then(resolve) {
        queried += 1;
        const data = matches
          .filter((m) => this.fromBuyerIds.includes(rfqMap.get(m.rfq_id)?.buyer_id))
          .filter((m) => !!m.sent_to_supplier_at && m.status !== 'proposed')
          .filter((m) => !this.after || m.id > this.after)
          .sort((a, b) => a.id.localeCompare(b.id)).slice(0, Math.min(this.limitSize, 1)) // Simulate server cap = 1.
          .map((m) => ({ ...m, rfq: rfqMap.get(m.rfq_id), supplier: supplierMap.get(m.supplier_id) }));
        return resolve({ data, error: null });
      },
    };
    return query;
  } };
}
const supabaseSource = ts.createSourceFile('lib/db/supabase.ts', read('lib/db/supabase.ts'), ts.ScriptTarget.Latest, true);
let pager;
function findPager(node) {
  if (ts.isFunctionDeclaration(node) && node.name?.text === 'readAllById') pager = node;
  ts.forEachChild(node, findPager);
}
findPager(supabaseSource);
assert.ok(pager);
const supabaseExtras = {
  must, ID_BATCH_SIZE: 80, READ_PAGE_SIZE: 500,
  failPagedRead(op, reason) { throw Error(`${op}: ${String(reason)}`); },
};
const remoteMethod = (() => {
  let method;
  function find(node) {
    if (ts.isMethodDeclaration(node) && node.name.getText(supabaseSource) === 'listBuyerRfqOutreach') method = node;
    ts.forEachChild(node, find);
  }
  find(supabaseSource);
  assert.ok(method);
  return runTs(`${pager.getText(supabaseSource)}\nconst store = { ${method.getText(supabaseSource)} }; exports.store = store;`, {}, supabaseExtras).store;
})();
assert.equal((await remoteMethod.listBuyerRfqOutreach([])).length, 0);
assert.equal(queried, 0);
const remoteRows = await remoteMethod.listBuyerRfqOutreach(['ira', 'abc']);
assert.equal(remoteRows.length, 2, 'Keyset paging must not stop at a short PostgREST page');
assert.equal(queried, 3, 'Two one-row pages plus an empty page');
assert.deepEqual(JSON.parse(JSON.stringify(remoteRows)), JSON.parse(JSON.stringify(localRows)));
assert.doesNotMatch(JSON.stringify(remoteRows), /DO-NOT-LEAK|SECRET|PRIVATE-SUPPLIER-EMAIL/);
const grouped = helpers.groupBuyerRfqOutreach(remoteRows);
assert.equal(helpers.uniqueRfqSuppliers(grouped.get('ira')).length, 1, 'Same supplier in two RFQs is one supplier');
assert.equal(helpers.hasBuyerSupplierRelation({ supplier_id: null }, grouped.get('ira')), true);
assert.equal(helpers.hasBuyerSupplierRelation({ supplier_id: null }, grouped.get('abc') ?? []), false);
assert.equal(helpers.hasBuyerSupplierRelation({ supplier_id: 's2' }, []), true);

// The Buyer list shows real RFQ data only: status per RFQ, quotes received, last activity. No pipeline.
const summaryMod = runTs(read('lib/crm/buyer-rfq-summary.ts'), {
  '@/lib/rfq/channel': { rfqChannel: (r) => r.channel },
  '@/lib/rfq/managed': { managedStage: () => 'new', MANAGED_STAGE_LABEL: {} },
  '@/lib/rfq/buyer-contact': { isOpenPolicyRfq: (r) => r.open === true },
  '@/lib/rfq/open-stage': {
    OPEN_RFQ_STAGE_LABEL: { collecting: 'Đang nhận báo giá', quoted: 'Đã có báo giá', closed: 'Đã đóng', review: 'Chờ duyệt đăng' },
    openRfqStage: (rfq, post, ms) => rfq.status === 'lost' ? 'closed' : !post ? 'review' : ms.some((m) => m.sent_to_buyer_at) ? 'quoted' : 'collecting',
  },
});
const summary = summaryMod.summarizeBuyerRfqs([
  { rfq: { id: 'r1', code: 'RFQ-1', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-02T00:00:00Z', status: 'matching', channel: 'sourcing', open: true },
    post: { status: 'published', expires_at: null },
    matches: [
      { id: 'a', status: 'quoted', sent_to_buyer_at: '2026-12-05T00:00:00Z', updated_at: '2026-12-05T00:00:00Z' },
      { id: 'b', status: 'sent_to_supplier', sent_to_buyer_at: null, updated_at: '2026-12-03T00:00:00Z' },
    ] },
  { rfq: { id: 'r2', code: 'RFQ-2', created_at: '2026-12-10T00:00:00Z', updated_at: '2026-12-10T00:00:00Z', status: 'quoted', channel: 'direct' },
    post: null, matches: [{ id: 'c', status: 'declined', sent_to_buyer_at: null, updated_at: '2026-12-11T00:00:00Z' }] },
]);
assert.deepEqual(summary.rfqs.map((r) => r.code), ['RFQ-2', 'RFQ-1'], 'Newest RFQ first');
assert.equal(summary.rfqs[1].statusText, 'Đã có báo giá', 'Shared RFQ uses the real board stage');
assert.equal(summary.rfqs[0].statusText, 'Nhà cung cấp đã báo giá', 'Direct RFQ uses its own status');
assert.equal(summary.quotes, 1, 'Only quotes actually sent count; a claimed slot or a decline does not');
assert.equal(summary.lastActivityAt, '2026-12-11T00:00:00Z');
assert.equal(summaryMod.summarizeBuyerRfqs([]).lastActivityAt, null);

const dom = new JSDOM('<div id="root"></div>', { url: 'https://www.veximtrade.com/crm/buyers' });
for (const key of ['window', 'document', 'HTMLElement', 'Element', 'Event', 'MouseEvent', 'Node']) globalThis[key] = dom.window[key];
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const link = ({ children, ...props }) => React.createElement('a', props, children);
const ui = {
  Badge: ({ children }) => React.createElement('span', null, children),
  Button: ({ children, ...props }) => React.createElement('button', props, children),
  EmptyState: ({ title }) => React.createElement('p', null, title),
  cx: (...values) => values.filter(Boolean).join(' '),
  formatDate: (value) => value ?? '—',
  relativeTime: (value) => `lúc ${value}`,
};
const table = runTs(read('components/buyer-table.tsx'), {
  react: React, 'react/jsx-runtime': jsx,
  'next/link': { default: link },
  'lucide-react': new Proxy({}, { get: () => () => null }),
  '@/lib/crm/buyer-rfq-summary': { RFQ_TONE_CLASS: summaryMod.RFQ_TONE_CLASS },
  '@/components/ui': ui,
}, { window: dom.window, document: dom.window.document });
const buyers = [
  { id: 'ira', company: 'Iraivan Traders', email: 'ira@example.com', owner: 'Minh', updated_at: '2026-11-11T10:00:00Z' },
  { id: 'abc', company: 'Công ty ABC', email: null, owner: null, updated_at: '2026-11-10T10:00:00Z' },
];
const root = createRoot(document.getElementById('root'));
await act(async () => root.render(React.createElement(table.BuyerTable, {
  buyers, summaries: { ira: summary }, canManage: true,
})));
const rowsText = () => [...document.querySelectorAll('tbody tr')].map((tr) => tr.cells[0].textContent);
assert.match(rowsText()[0], /Iraivan/, 'Sorted by latest RFQ activity');
const iraRow = document.querySelector('a[href="/crm/buyers/ira"]')?.closest('tr');
assert.match(iraRow.cells[1].textContent, /RFQ-2[\s\S]*Nhà cung cấp đã báo giá[\s\S]*RFQ-1[\s\S]*Đã có báo giá/);
assert.ok(iraRow.querySelector('a[href="/crm/rfqs/r1"]'), 'RFQ code links to the CRM RFQ');
assert.equal(iraRow.cells[2].textContent.trim(), '1');
assert.match(iraRow.cells[3].textContent, /2026-12-11/);
const abcRow = document.querySelector('a[href="/crm/buyers/abc"]')?.closest('tr');
assert.match(abcRow.cells[1].textContent, /Chưa gửi RFQ/);
assert.match(abcRow.cells[4].textContent, /Chưa có sale phụ trách/);
assert.match(document.body.textContent, /Đã gửi RFQ:\s*1/);
assert.match(document.body.textContent, /Báo giá đã nhận:\s*1/);
assert.match(document.body.textContent, /Thiếu email:\s*1/);
assert.doesNotMatch(document.body.textContent, /Gắn nhà cung cấp|Giá trị|pipeline|Mọi trạng thái/i, 'No manual pipeline left');
const filter = document.querySelector('select[aria-label="Lọc theo RFQ"]');
await act(async () => {
  filter.value = 'noRfq';
  filter.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
});
assert.doesNotMatch(document.querySelector('tbody').textContent, /Iraivan/);
assert.match(document.querySelector('tbody').textContent, /Công ty ABC/);
await act(async () => {
  filter.value = 'quoted';
  filter.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
});
assert.match(document.querySelector('tbody').textContent, /Iraivan/);
assert.doesNotMatch(document.querySelector('tbody').textContent, /Công ty ABC/);
await act(async () => root.unmount());

const listPage = read('app/crm/buyers/page.tsx');
assert.match(listPage, /requirePagePermission\("buyers.view"/);
assert.match(listPage, /listBuyersWithSupplier\(ownerScopeOf\(session\)\)/);
assert.match(listPage, /hasPermission\(session.role, "rfq.view"\)/);
assert.match(listPage, /loadBuyerRfqSummaries\(getStore\(\), shownBuyers.map\(\(b\) => b.id\)\)/);
assert.doesNotMatch(listPage, /crm\/pipeline/);
const detail = read('app/crm/buyers/[id]/page.tsx');
assert.match(detail, /if \(!buyer\) notFound\(\)/);
assert.match(detail, /listBuyerRfqOutreach\(\[buyer.id\]\)/);
assert.match(detail, /Nhà cung cấp nhận RFQ/);
assert.ok(detail.includes('href={`/crm/rfqs/${item.rfq_id}`}'), 'Buyer detail keeps the historical RFQ link');
assert.doesNotMatch(detail, /StageSelect|SupplierPicker|deal_value|FUNNEL_STAGES/);
assert.doesNotMatch(listPage + detail + read('components/buyer-table.tsx'), /updateBuyer\(|attachSupplierAction|changeStageAction|dispatchRfqToSuppliers\(/);
assert.ok(!fs.existsSync(new URL('../app/crm/pipeline/page.tsx', import.meta.url)), 'Pipeline page removed');
console.log('✅ CRM buyer: list shows real RFQ status, quotes and last activity; no pipeline, no writes or mail; detail keeps RFQ history.');
