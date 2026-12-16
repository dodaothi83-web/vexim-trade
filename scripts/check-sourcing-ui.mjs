// Một form yêu cầu duy nhất (16/12/2026): nút "Nhận báo giá / Get quotes" ở header, blog, rail và
// thanh tab điện thoại mở form RFQ /rfq. Hộp nhập nhanh cũ đã gỡ; dữ liệu tìm nguồn cũ vẫn giữ RLS.
import assert from 'node:assert/strict';
import fs from 'node:fs';

assert.ok(!fs.existsSync('components/sourcing-composer.tsx'), 'Old sourcing composer removed');
const link = fs.readFileSync('components/sourcing-link.tsx', 'utf8');
assert.match(link, /SOURCING_FORM_HREF = "\/rfq"/);
assert.match(link, /aria-label=\{isVi \? "Nhận báo giá" : "Get quotes"\}/);
assert.doesNotMatch(link, /Sourcing request|Tìm nguồn/, "Nút header không còn chữ Sourcing");
for (const file of ['components/public-header-controls.tsx', 'app/blog/layout.tsx', 'components/marketplace-rail.tsx', 'components/public/mobile-tab-bar.tsx']) {
  const src = fs.readFileSync(file, 'utf8');
  assert.doesNotMatch(src, /sourcing-composer|SourcingComposerTrigger/, `${file} no longer opens the composer`);
  assert.match(src, /SourcingRequestLink|href=\{SOURCING_FORM_HREF\}/, `${file} links to the RFQ form`);
}
const migration = fs.readFileSync('supabase/migrations/20261104_buyer_sourcing_requests.sql', 'utf8');
assert.match(migration, /enable row level security/); assert.match(migration, /revoke all .* from anon, authenticated/); assert.match(migration, /'sourcing-files', 'sourcing-files', false/);
const consentMigration = fs.readFileSync('supabase/migrations/20261115_rfq_buyer_contact_consent.sql', 'utf8');
assert.match(consentMigration, /add column if not exists buyer_contact_consent_at/);
console.log('Sourcing button opens the single RFQ form; legacy sourcing data stays private.');
