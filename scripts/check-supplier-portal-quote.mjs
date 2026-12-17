// Quote validation and scoped drafts/versions. No production database or mail service.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
function load(file, mocks) {
  const mod = { exports: {} };
  vm.runInNewContext(ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: mod, exports: mod.exports, Date, Number, console,
      require(id) { assert.ok(id in mocks, `Unexpected ${id} in ${file}`); return mocks[id]; } }, { filename: file });
  return mod.exports;
}
const withoutDirectContacts = (s) => String(s).replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:https?:\/\/|www\.)[^\s]+|\+?\d[\d ()-]{8,}\d/gi, '[redacted]');
const contact = load('lib/rfq/buyer-contact.ts', {});
const channel = load('lib/rfq/channel.ts', {});
const core = load('lib/rfq/portal-core.ts', {
  '@/lib/public/product-selection': { withoutDirectContacts }, './buyer-contact': contact, './channel': channel,
});
const quote = load('lib/supplier-portal/quote.ts', {
  '@/lib/public/product-selection': { withoutDirectContacts }, '@/lib/rfq/portal-core': core,
  '@/lib/rfq/buyer-contact': contact, '@/lib/rfq/channel': channel,
});
const form = (o) => { const fd = new FormData(); for (const [k, v] of Object.entries(o)) fd.set(k, v); return fd; };
const good = { price: '6,25', currency: 'usd', unit: 'kg', incoterm: 'fob', lead_time_days: '21',
  valid_until: '2026-12-05', buyer_note: 'Packed in 10kg cartons', note: 'Internal margin to Vexim only',
  delivery_place: 'Cat Lai port', quantity_mode: 'full', spec_match: 'full' };
const now = new Date('2026-11-05T00:00:00Z');
const ok = quote.parseSupplierQuote(form(good), now);
assert.equal(ok.ok, true);
assert.equal(ok.value.price, 6.25);
assert.equal(ok.value.currency, 'USD');
assert.equal(ok.value.buyerNote, 'Packed in 10kg cartons');
assert.equal(JSON.stringify(ok.value.terms), JSON.stringify({ delivery_place: 'Cat Lai port', quantity: { mode: 'full' }, spec_match: { level: 'full' } }));
// Nơi giao, số lượng và quy cách không bắt buộc; bỏ trống thì không lưu gì.
const minimal = quote.parseSupplierQuote(form({ ...good, delivery_place: '', quantity_mode: '', spec_match: '' }), now);
assert.equal(minimal.ok, true, JSON.stringify(minimal));
assert.equal(JSON.stringify(minimal.value.terms), '{}');
assert.equal(quote.QUOTE_ERROR_FIELD.priceOptions, 'price_options');
const options = quote.parseSupplierQuote(form({ ...good, price_option_label_0: ' CIF  Hamburg ', price_option_price_0: '6,45',
  price_option_label_2: 'From 40 MT', price_option_price_2: '5.9', price_option_label_5: 'ignored', price_option_price_5: '1' }), now);
assert.equal(options.ok, true, JSON.stringify(options));
assert.equal(JSON.stringify(options.value.terms.price_options), JSON.stringify([{ label: 'CIF Hamburg', price: 6.45 }, { label: 'From 40 MT', price: 5.9 }]));
const partial = quote.parseSupplierQuote(form({ ...good, quantity_mode: 'partial', quantity_value: ' 12 MT  per month ',
  spec_match: 'alternative', spec_note: 'Moisture 6%' }), now);
assert.equal(JSON.stringify(partial.value.terms.quantity), JSON.stringify({ mode: 'partial', value: '12 MT per month' }));
assert.equal(JSON.stringify(partial.value.terms.spec_match), JSON.stringify({ level: 'alternative', note: 'Moisture 6%' }));
assert.equal(quote.parseSupplierQuote(form({ ...good, spec_note: 'ignored when full' }), now).value.terms.spec_match.note, undefined,
  'A full match stores no deviation note');
for (const [patch, error] of [
  [{ price: '0' }, 'price'], [{ price: '-1' }, 'price'], [{ price: '1.23456' }, 'price'], [{ price: 'abc' }, 'price'],
  [{ currency: 'JPY' }, 'currency'], [{ unit: '' }, 'unit'], [{ unit: 'call 0912345678' }, 'unit'],
  [{ incoterm: 'XYZ' }, 'incoterm'], [{ lead_time_days: '0' }, 'leadTime'], [{ lead_time_days: '2.5' }, 'leadTime'],
  [{ valid_until: '2026-11-01' }, 'validUntil'], [{ valid_until: '2028-01-01' }, 'validUntil'], [{ valid_until: '' }, 'validUntil'],
  [{ delivery_place: 'call 0912345678' }, 'deliveryPlace'], [{ delivery_place: 'x'.repeat(121) }, 'deliveryPlace'],
  [{ quantity_mode: 'some' }, 'quantity'], [{ quantity_mode: 'partial', quantity_value: '' }, 'quantity'],
  [{ quantity_mode: 'partial', quantity_value: 'mail me@x.com' }, 'quantity'],
  [{ spec_match: 'maybe' }, 'specMatch'],
  [{ price_option_label_0: 'CIF Hamburg', price_option_price_0: '' }, 'priceOptions'],
  [{ price_option_label_0: '', price_option_price_0: '6.4' }, 'priceOptions'],
  [{ price_option_label_0: 'CIF Hamburg', price_option_price_0: '0' }, 'priceOptions'],
  [{ price_option_label_0: 'call 0912345678', price_option_price_0: '6.4' }, 'priceOptions'],
  [{ price_option_label_0: 'x'.repeat(61), price_option_price_0: '6.4' }, 'priceOptions'], [{ spec_match: 'partial', spec_note: '' }, 'specNote'],
  [{ spec_match: 'partial', spec_note: 'see www.other.com' }, 'specNote'],
  [{ note: 'x'.repeat(1001) }, 'note'], [{ buyer_note: 'Contact sales@example.com' }, 'buyerNote'],
  [{ buyer_note: 'see https://other.example' }, 'buyerNote'], [{ buyer_note: 'x'.repeat(1001) }, 'buyerNote'],
]) assert.equal(quote.parseSupplierQuote(form({ ...good, ...patch }), now).error, error, JSON.stringify(patch));
assert.equal(quote.parseSupplierQuote(form({ intent: 'decline', note: '' }), now).value.intent, 'decline');

const consent = contact.buyerContactConsentSpec({ company: 'Buyer Co', contact_name: 'Jane',
  email: 'buyer@example.com', phone: null, country: 'VN', website: null, business_type: null },
'2026-11-04T00:00:00Z', 'rfq_form', false);
const openConsent = contact.buyerContactConsentSpec({ company: 'Buyer Co', contact_name: 'Jane',
  email: 'buyer@example.com', phone: null, country: 'VN', website: null, business_type: null },
'2026-11-04T00:00:00Z', 'rfq_form', true);
const rfqs = { r1: { id: 'r1', code: 'RFQ-1', status: 'matching', source_page: '/rfq',
  source_product_id: null, preferred_supplier_ids: [], specs: openConsent } };
const later = new Date(Date.now() + 40 * 3600_000).toISOString();
const matches = {
  m1: { id: 'm1', rfq_id: 'r1', supplier_id: 's1', status: 'sent_to_supplier',
    sent_to_supplier_at: '2026-11-01', supplier_replied_at: null, quote_price: null, sent_to_buyer_at: null,
    slot_claimed_at: '2026-11-01', response_due_at: later, slot_released_at: null,
    updated_at: '2026-11-01T00:00:00Z' },
  other: { id: 'other', rfq_id: 'r1', supplier_id: 's2', status: 'sent_to_supplier',
    sent_to_supplier_at: '2026-11-01', updated_at: '2026-11-01T00:00:00Z' },
};
const messages = [], audit = [], versions = [];
let conflict = false;
const store = {
  getRfqMatch: async (id) => matches[id] ?? null,
  getRfq: async (id) => rfqs[id] ?? null,
  updateRfqMatchIfState: async (id, supplierId, status, updatedAt, patch) => {
    const m = matches[id];
    if (conflict || !m || m.supplier_id !== supplierId || !m.sent_to_supplier_at ||
        m.status !== status || m.updated_at !== updatedAt) return null;
    Object.assign(m, patch, { updated_at: new Date(Date.parse(updatedAt) + 1000).toISOString() });
    return m;
  },
  publishRfqQuotes: async (rfqId, ids, expected) => ids.flatMap((id) => {
    const m = matches[id];
    if (!m || m.rfq_id !== rfqId || m.status !== 'quoted' || expected?.[id] !== m.updated_at) return [];
    const v = { id: `v${versions.length + 1}`, match_id: id, version: versions.filter((r) => r.match_id === id).length + 1,
      quote_price: m.quote_price, quote_currency: m.quote_currency, quote_unit: m.quote_unit,
      quote_incoterm: m.quote_incoterm, quote_lead_time_days: m.quote_lead_time_days,
      quote_valid_until: m.quote_valid_until, buyer_note: m.quote_buyer_note,
      published_at: new Date(Date.now() + versions.length * 1000).toISOString() };
    versions.push(v); Object.assign(m, { status: 'presented_to_buyer', sent_to_buyer_at: v.published_at,
      updated_at: new Date(Date.parse(m.updated_at) + 1000).toISOString() });
    rfqs[rfqId].status = 'quoted'; return [v];
  }),
  addMessage: async (m) => messages.push(m),
  addAuditLog: async (e) => audit.push(e),
};
const record = (matchId, value, supplierId = 's1') => quote.recordSupplierPortalQuote({ store,
  supplier: { id: supplierId, email: 's1@example.com' }, actorEmail: 's1@example.com', matchId, quote: value });

await assert.rejects(record('other', ok.value), /notFound/, 'cannot edit another supplier’s invitation');
await assert.rejects(record('missing', ok.value), /notFound/);
// RFQ chung: báo giá trong suất đang giữ đi thẳng tới người mua (tự công bố), không qua Vexim.
const first = await record('m1', ok.value);
assert.equal(first.direct, true, 'open RFQ slot quotes reach the buyer directly');
assert.equal(matches.m1.status, 'quoted');
assert.equal(matches.m1.quote_price, 6.25);
assert.equal(matches.m1.quote_buyer_note, 'Packed in 10kg cartons');
assert.equal(JSON.stringify(matches.m1.quote_terms), JSON.stringify(ok.value.terms), 'Commercial terms are saved with the quote');
assert.equal(matches.m1.internal_note, undefined, 'private note goes to CRM timeline only');
assert.equal(messages.at(-1).rfq_match_id, 'm1');
assert.match(messages.at(-1).body_text, /6.25 USD \/ kg[\s\S]*Internal margin to Vexim only/);
assert.equal(audit.at(-1).action, 'supplier_portal.quote');
await store.publishRfqQuotes('r1', ['m1'], { m1: matches.m1.updated_at });
assert.equal(core.lastPublishedQuote(versions, matches.m1).quote_price, 6.25);
assert.equal(core.lastPublishedQuote(versions, matches.m1).buyer_note, 'Packed in 10kg cartons');
assert.doesNotMatch(JSON.stringify(versions), /Internal margin/);
await record('m1', { ...ok.value, price: 6.1, buyerNote: 'Revised packing' });
await store.publishRfqQuotes('r1', ['m1'], { m1: matches.m1.updated_at });
assert.equal(versions.length, 2);
assert.equal(core.lastPublishedQuote(versions, matches.m1).version, 2);
assert.equal(versions[0].quote_price, 6.25, 'version 1 is immutable');
// Không giữ suất (hết hạn hoặc chưa nhận) thì không báo giá được.
Object.assign(matches.other, { slot_claimed_at: null });
await assert.rejects(quote.recordSupplierPortalQuote({ store, supplier: { id: 's2', email: 's2@example.com' }, actorEmail: 's2@example.com',
  matchId: 'other', quote: ok.value }), /notFound/, 'no slot, no quote');
// RFQ chung cũ (chính sách trước, không chọn nhà cung cấp) không còn luồng báo giá.
rfqs.r1.specs = consent;
await assert.rejects(record('m1', ok.value), /notFound/, 'legacy mediated RFQs have no quote flow');
rfqs.r1.specs = openConsent;

conflict = true;
await assert.rejects(record('m1', ok.value), /closed/, 'stale concurrent edits are rejected');
conflict = false;
for (const status of ['won', 'lost', 'spam']) {
  rfqs.r1.status = status;
  await assert.rejects(record('m1', ok.value), /closed/, status);
}
rfqs.r1.status = 'matching'; rfqs.r1.specs = { inquiry_kind: 'supplier_question' };
await assert.rejects(record('m1', ok.value), /notFound/, 'direct questions have no quote flow');
rfqs.r1.specs = openConsent;
matches.m1.sent_to_supplier_at = null;
await assert.rejects(record('m1', ok.value), /notFound/, 'an unsent match is invisible');
matches.m1.sent_to_supplier_at = '2026-11-01';

// Only the supplier named in a consented direct RFQ can auto-publish.
Object.assign(rfqs.r1, { preferred_supplier_ids: ['s1'], source_product_id: 'p1', specs: consent });
assert.equal((await record('m1', { ...ok.value, price: 6.2 })).direct, true);
assert.equal(core.canDirectPublishRfqQuote(rfqs.r1, matches.other), false);
rfqs.r1.preferred_supplier_ids = ['s2'];
await assert.rejects(record('m1', { ...ok.value, price: 6.3 }), /notFound/, 'non-named supplier cannot submit a quote');
rfqs.r1.preferred_supplier_ids = ['s1']; rfqs.r1.specs = {};
await assert.rejects(record('m1', ok.value), /notFound/, 'no retroactive contact consent for quotes');
rfqs.r1.specs = consent;
Object.assign(matches.m1, { sent_to_buyer_at: null, status: 'sent_to_supplier' });
await record('m1', { intent: 'decline', note: 'No stock' });
assert.equal(matches.m1.status, 'declined');
assert.match(messages.at(-1).body_text, /không tham gia[\s\S]*No stock/);
await assert.rejects(record('m1', ok.value), /closed/, 'declined invitation cannot be resurrected');

const action = read('app/supplier/portal/rfqs/quote-actions.ts');
assert.match(action, /^"use server"/);
assert.match(action, /supplierPortalAccess\(\)/);
assert.match(action, /portalApproved\(access\.supplier\)/);
assert.match(action, /result\.intent === "quote" && result\.direct[\s\S]*publishRfqQuotes/);
assert.doesNotMatch(action, /presentShortlistToBuyer/);
assert.match(read('app/supplier/portal/rfqs/quote-form.tsx'), /name="buyer_note"/);
assert.match(read('app/supplier/portal/rfqs/quote-form.tsx'), /name="note"/);
// Tệp kèm báo giá (RFQ chung): chỉ khi đang giữ suất, đúng cuộc riêng của RFQ và của chính NCC; lỗi tệp không mất báo giá.
assert.match(action, /isOpenPolicyRfq\(rfq\) \|\| !canSupplierChatAboutRfq\(rfq, match\)/);
assert.match(action, /conversation\.supplier_id !== access\.supplier\.id \|\| conversation\.rfq_id !== rfq\.id/);
assert.match(action, /uploaderKey: `supplier:\$\{access\.supplier\.id\}`/);
assert.match(action, /filesFailed = true/);
const filesAction = read('app/supplier/portal/rfqs/[matchId]/actions.ts');
assert.match(filesAction, /export async function prepareQuoteFilesAction[\s\S]*supplierOfferAccess[\s\S]*isOpenPolicyRfq\(access\.rfq\) \|\| !canSupplierChatAboutRfq/);
assert.match(read('app/supplier/portal/rfqs/quote-form.tsx'), /\{openSlot && <QuoteFiles/);
assert.match(read('app/supplier/portal/rfqs/quote-form.tsx'), /disabled=\{pending \|\| filesBusy\}/);
const offer = read('app/(public)/buyer/account/requests/[id]/offers/[matchId]/page.tsx');
assert.match(offer, /open && quote && buyer\?\.email \? await supplierFilesForOpenRfq/);
const quoteFiles = read('lib/rfq/quote-files.ts');
assert.match(quoteFiles, /conversation\.rfq_id !== input\.rfqId/);
assert.match(quoteFiles, /m\.sender === "supplier"/);
assert.match(quoteFiles, /attachmentsByMessage\(store, messages\.map\(\(m\) => m\.id\), "buyer"\)/);
console.log('✅ Supplier quotes: scoped ownership, separate buyer/private notes, open-slot and consented direct publishing, revisions, CAS.');
