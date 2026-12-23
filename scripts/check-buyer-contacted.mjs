// node --experimental-strip-types --no-warnings scripts/check-buyer-contacted.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDemoBuyer, isNewBuyerLead, rfqReachedSupplier } from '../lib/crm/buyer-contacted-core.ts';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// RFQ đã tới nhà cung cấp
assert.equal(rfqReachedSupplier({ status: 'new' }, null, []), false, 'A new RFQ with no supplier yet is still waiting');
assert.equal(rfqReachedSupplier({ status: 'new' }, { status: 'draft' }, []), false, 'A board draft has not reached suppliers');
assert.equal(rfqReachedSupplier({ status: 'new' }, { status: 'rejected' }, []), false, 'A post that was not published has not reached suppliers');
assert.equal(rfqReachedSupplier({ status: 'new' }, null, [{ status: 'proposed', sent_to_supplier_at: null }]), false,
  'An internal match suggestion is not a delivery');
assert.equal(rfqReachedSupplier({ status: 'new' }, null, [{ status: 'sent_to_supplier', sent_to_supplier_at: '2026-12-18T00:00:00Z' }]), true);
assert.equal(rfqReachedSupplier({ status: 'matching' }, { status: 'published' }, []), true, 'A published board post reached suppliers');
assert.equal(rfqReachedSupplier({ status: 'in_progress' }, null, []), true, 'Direct RFQ labelled "Đã tới nhà cung cấp"');
assert.equal(rfqReachedSupplier({ status: 'spam' }, { status: 'published' }, []), false, 'Spam never counts as contact');

// Badge: chỉ Khách mới thật, không đếm hồ sơ demo
assert.equal(isDemoBuyer({ source: 'demo' }), true);
assert.equal(isDemoBuyer({ source: ' DEMO ' }), true);
assert.equal(isDemoBuyer({ source: '/rfq' }), false);
assert.equal(isNewBuyerLead({ stage: 'lead', source: '/rfq' }), true);
assert.equal(isNewBuyerLead({ stage: null, source: null }), true, 'Missing stage is still a new lead');
assert.equal(isNewBuyerLead({ stage: 'lead', source: 'demo' }), false, 'Demo profiles are not counted');
assert.equal(isNewBuyerLead({ stage: 'contacted', source: '/rfq' }), false);

// Nơi gọi: menu, chat NCC, RFQ tới NCC, bảng RFQ, cron, nút trên hồ sơ
assert.match(read('app/crm/layout.tsx'), /isNewBuyerLead\(b\) && isOwnedBy/);
assert.match(read('lib/chat/service.ts'), /if \(sender === "supplier"\) await markEmailBuyersContacted\(store, conversation\.buyer_email\)/);
assert.match(read('lib/rfq/targeted-portal.ts'), /if \(sent > 0\) await markRfqBuyerContacted\(store, rfq\.buyer_id\)/);
assert.match(read('app/crm/rfqs/[id]/board-actions.ts'), /if \(publish\) await markRfqBuyerContacted\(store, rfq\.buyer_id\)/);
assert.match(read('app/api/cron/rfq-sla/route.ts'), /promoteContactedLeads\(store\)/);
const actions = read('app/actions.ts');
const action = actions.slice(actions.indexOf('export async function markBuyerContactedAction'));
assert.match(action.slice(0, 400), /guard\("buyers\.manage"\)[\s\S]*denyIfNotOwnedBuyer\(id\)/, 'Button needs manage permission and owner scope');
const helper = read('lib/crm/buyer-contacted.ts');
assert.match(helper, /if \(\(buyer\.stage \?\? "lead"\) !== "lead"\) return false;/, 'Only Khách mới is moved; later stages stay with staff');
console.log('buyer contacted: ok');
