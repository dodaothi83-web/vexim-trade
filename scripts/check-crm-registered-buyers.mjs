// node --experimental-strip-types --no-warnings scripts/check-crm-registered-buyers.mjs
import assert from 'node:assert/strict';
import { buildRegisteredBuyerRows, filterRegisteredBuyers } from '../lib/crm/registered-buyers.ts';

const account = (id, email, extra = {}) => ({
  id, email, company_name: null, verified_at: '2026-12-01T00:00:00Z', created_at: '2026-12-01T00:00:00Z',
  last_seen_at: null, introductions: {}, ...extra,
});
const buyer = (id, email, extra = {}) => ({
  id, email, company: '', contact_name: null, country: null, owner: null, updated_at: '2026-12-01T00:00:00Z', ...extra,
});
const accounts = [
  account('a1', 'anna@acme.com', { created_at: '2026-12-10T00:00:00Z', introductions: { categories: ['c1', 'gone'] } }),
  account('a2', 'bob@beta.io', { company_name: 'Beta Own', created_at: '2026-12-05T00:00:00Z' }),
  account('a3', 'pending@x.com', { verified_at: null }),
];
const buyers = [
  buyer('b1', 'Anna@Acme.com ', { contact_name: 'Anna Lee', country: 'Germany', company: 'Acme GmbH', owner: 'Lan' }),
  buyer('b2', 'anna@acme.com', { updated_at: '2026-12-11T00:00:00Z' }),
  buyer('b3', 'bob@beta.io', { company: 'Beta CRM', owner: 'Minh' }),
];
const rfqs = [{ buyer_id: 'b1' }, { buyer_id: 'b2' }, { buyer_id: 'b1' }, { buyer_id: 'other' }];
const categoryNames = new Map([['c1', 'Coffee']]);

const rows = buildRegisteredBuyerRows({ accounts, buyers, rfqs, categoryNames, ownerScope: null });
assert.deepEqual(rows.map((r) => r.id), ['a1', 'a2'], 'Only verified accounts, newest sign-up first');
const anna = rows[0];
assert.equal(anna.name, 'Anna Lee', 'Name comes from any CRM record with the same email');
assert.equal(anna.country, 'Germany');
assert.equal(anna.company, 'Acme GmbH', 'Company falls back to the CRM record');
assert.equal(anna.rfqCount, 3, 'RFQs are counted across every CRM record with that email');
assert.equal(anna.buyerId, 'b2', 'Profile link opens the most recently updated record');
assert.deepEqual(anna.categories, ['Coffee'], 'Unknown category ids are dropped');
assert.equal(rows[1].company, 'Beta Own', 'The company the buyer typed wins over the CRM record');
assert.equal(rows[1].rfqCount, 0);

const noRfq = buildRegisteredBuyerRows({ accounts, buyers, rfqs: null, categoryNames, ownerScope: null });
assert.equal(noRfq[0].rfqCount, null, 'No RFQ count without RFQ permission');

const scoped = buildRegisteredBuyerRows({ accounts, buyers, rfqs, categoryNames, ownerScope: 'minh' });
assert.deepEqual(scoped.map((r) => r.id), ['a2'], 'Sales only see buyers whose CRM record they own');
assert.deepEqual(buildRegisteredBuyerRows({ accounts, buyers: [], rfqs, categoryNames, ownerScope: 'Lan' }), [],
  'Sales see no account without an owned CRM record');

assert.deepEqual(filterRegisteredBuyers(rows, 'germany').map((r) => r.id), ['a1']);
assert.deepEqual(filterRegisteredBuyers(rows, 'coffee').map((r) => r.id), ['a1']);
assert.deepEqual(filterRegisteredBuyers(rows, '  ').map((r) => r.id), ['a1', 'a2']);
console.log('crm registered buyers: ok');
