// node --experimental-strip-types --no-warnings scripts/check-loading-port.mjs
// Exercise the real source hash, buyer resolver, product detail and comparison with mock records.
import * as supplierNames from '../lib/public/supplier-name.ts';
import { productPageCopyModule } from './lib/product-page-copy.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import * as aiModels from '../lib/ai/models.ts';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { prerender } from 'react-dom/static';
import ts from 'typescript';
import * as display from '../lib/public/product-detail-display.ts';
import * as priceDisplay from '../lib/products/price-display.ts';
import * as productSeo from '../lib/seo/product-title.ts';
import { publicSupplierWebsite } from '../lib/public/supplier-website.ts';
import * as publicUrl from '../lib/media/public-url.ts';
import { loadProductDescription } from './product-description-test-utils.mjs';

const require = createRequire(import.meta.url);
function compile(path, mocks) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, {
    exports, process, console, Date,
    require: (key) => {
      if (key === '@/lib/i18n/product-page') return productPageCopyModule;
      if (key === '@/lib/public/supplier-name') return supplierNames;
      if (!(key in mocks)) throw new Error(`${path}: unexpected import ${key}`);
      return mocks[key];
    },
  }, { filename: path });
  return exports;
}

const { description, format } = loadProductDescription();
const translation = compile('../lib/ai/translate-content.ts', {
  'server-only': {},
  'node:crypto': require('node:crypto'),
  '@/lib/ai/trade-glossary': { glossaryInstructions: () => '' }, '@/lib/ai/models': aiModels, '@/lib/ai/company-introduction': { readOutputText: () => '' },
  '@/lib/products/product-description': description,
  '@/lib/products/product-description-format': format,
});
const portDisplay = compile('../lib/public/product-export-port.ts', {
  'server-only': {},
  '@/lib/ai/translate-content': translation,
  '@/lib/public/product-detail-display': display,
});
const { publicProductExportPortDisplay } = portDisplay;
const selection = compile('../lib/public/product-selection.ts', {
  '@/lib/public/category-assignment': { assignProductCategory: () => null },
  '../products/price-display.ts': priceDisplay,
});

const base = {
  id: 'product-1', supplier_id: 'supplier-1', name: 'Product', category: 'cashew',
  description: null, spec: null, description_detail: null, packaging: null, certifications: null,
  moq: '5000 kg', monthly_capacity: null, payment_terms: null,
  raw_material_region: null, input_material_origin: null, incoterm_place: null,
  export_port: 'Nam Đình Vũ', specs: {}, oem: false, odm: false, samples: false,
};
function withTranslation(product, english, origin = 'staff') {
  return {
    ...product,
    translation_meta: {
      source_hash: translation.productSourceHash(product), translated_at: '2026-10-27T00:00:00Z', origin,
      fields: { export_port: english },
    },
  };
}

const fresh = withTranslation(base, 'Nam Dinh Vu Port, Hai Phong');
assert.equal(publicProductExportPortDisplay(fresh), 'Nam Dinh Vu Port, Hai Phong', 'A current saved English translation is used');
assert.equal(publicProductExportPortDisplay(withTranslation(base, 'Nam Đình Vũ', 'ai')), 'Nam Dinh Vu',
  'A saved AI response that retained the Vietnamese name still uses the known English spelling');
assert.equal(publicProductExportPortDisplay(base), 'Nam Dinh Vu', 'The reported port works without a saved translation');
assert.equal(publicProductExportPortDisplay(withTranslation(base, '  ')), 'Nam Dinh Vu', 'Whitespace is not a translation');

const previouslyCatLai = withTranslation({ ...base, export_port: 'Cát Lái' }, 'Cat Lai Port');
const stale = { ...previouslyCatLai, export_port: 'Nam Đình Vũ' };
assert.equal(publicProductExportPortDisplay(stale), 'Nam Dinh Vu', 'Never show a previous port after the source changes');
assert.equal(publicProductExportPortDisplay({ ...previouslyCatLai, export_port: null }), '', 'Clearing the port does not resurrect an old translation');
assert.equal(publicProductExportPortDisplay({ ...base, translation_meta: { fields: { export_port: 'Cat Lai' } } }), 'Nam Dinh Vu',
  'Unverifiable legacy translations do not override the current source');
const unknown = { ...base, export_port: 'Cảng Chưa Biết' };
assert.equal(publicProductExportPortDisplay(unknown), 'Cảng Chưa Biết', 'Unknown untranslated names are preserved');
assert.equal(publicProductExportPortDisplay(withTranslation(unknown, 'Example Port')), 'Example Port',
  'A current reviewed English translation works for any port, not only hard-coded aliases');
assert.equal(publicProductExportPortDisplay({ ...withTranslation(unknown, 'Example Port'), description: 'Nội dung thay đổi' }), 'Cảng Chưa Biết',
  'A stale translation falls back conservatively when its source cannot be verified');
const longSource = { ...base, export_port: `${'a'.repeat(180)} additional port information` };
assert.equal(publicProductExportPortDisplay(withTranslation(longSource, 'Partial translation')), longSource.export_port,
  'A legacy port longer than the translation input limit is never truncated to a partial translation');
const original = JSON.stringify(fresh);
publicProductExportPortDisplay(fresh);
assert.equal(JSON.stringify(fresh), original, 'Buyer display never rewrites stored supplier information');

// Supplier profile uses the same known-port aliases, including without a translation cache.
const supplierEnglish = compile('../lib/public/supplier-english.ts', { '@/lib/public/product-detail-display': display });
assert.deepEqual([...supplierEnglish.supplierPortsDisplay({
  ports: ['Nam Đình Vũ', 'Cảng Nam Đình Vũ', 'Nam Hải Đình Vũ'], profile_translation_meta: null,
})], ['Nam Dinh Vu', 'Nam Dinh Vu Port', 'Nam Hai Dinh Vu']);

// Render the real product detail component and project the real comparison data.
const category = { id: 'category-1', slug: 'cashew', name_i18n: { en: 'Cashew' }, status: 'published', is_published: true, seo_indexable: false };
const card = {
  id: base.id, name: 'Product', supplierId: base.supplier_id, supplierName: 'Supplier', supplierSlug: 'supplier',
  supplierProfileImage: null, supplierFoundedYear: null, province: 'Vietnam', verificationSteps: [], isDemo: false,
  grade: null, gradeRows: [], attributes: {}, moq: '5000 kg', price: null, pricePoint: null, leadTimeDays: 20, incoterm: 'FOB',
  rawMaterialRegion: '', inputMaterialOrigin: '', imagePaths: [], cardImagePath: null,
};
let currentProduct = base;
let moreFromSupplier = [];
let currentSupplier = { id: base.supplier_id, status: 'published', website: 'https://www.example-supplier.vn/about', email: 'private@example.com' };
const store = {
  getCategoryBySlug: async () => category,
  getProduct: async () => currentProduct,
  getSupplier: async () => currentSupplier,
  listCategories: async () => [category],
  listMedia: async () => [],
  listCertificates: async () => [],
};
const Null = () => null;
const Wrapper = ({ children }) => React.createElement('div', null, children);
const Link = ({ href, children, prefetch: _prefetch, ...props }) => React.createElement('a', { href, ...props }, children);
const supplierProfileCopy = compile('../lib/i18n/supplier-profile.ts', {});
const { SupplierWebsiteLink } = compile('../components/public/supplier-website-link.tsx', {
  '@/lib/i18n/supplier-profile': supplierProfileCopy,
  'react/jsx-runtime': require('react/jsx-runtime'),
  'lucide-react': require('lucide-react'),
  '@/lib/public/supplier-website': { publicSupplierWebsite },
});
const common = {
  'react/jsx-runtime': require('react/jsx-runtime'),
  'server-only': {},
  '@/lib/db': { getStore: () => store },
  '@/lib/public/product-detail-display': display,
  '@/lib/public/product-export-port': portDisplay,
};
const detailPage = compile('../app/(public)/products/[slug]/[productId]/page.tsx', {
  ...common,
  'react': React,
  '@/components/brand/vexim-icons': { VeximTradeIcon: Null },
  '@/lib/supplier-plan-catalog': { readPlanCatalog: async () => ({}) },
  '@/lib/media/public-url': publicUrl,
  '@/lib/products/aplus': { aplusVideoEmbedUrl: () => '', aplusVideoThumbnailUrl: () => '', isoDuration: () => '', productShowsAplus: () => false, readAplusModules: () => [], readGalleryVideo: () => null },
  '@/components/public/product-aplus': { ProductAplus: Null },
  '@/lib/supplier-plans': { supplierPlanRules: () => null },
  '@/components/public/product-certificate-cards': { ProductCertificateCards: Null },
  '@/components/products/ask-supplier-dialog': { AskSupplierDialog: Null },
  '@/components/public/mobile-action-bar': { MobileActionBar: Null },
  'next/link': { default: Link },
  'next/navigation': { notFound: () => { throw new Error('unexpected notFound'); } },
  'lucide-react': require('lucide-react'),
  '@/components/ui': { Breadcrumbs: Null },
  '@/components/verified-attribute-badge': { VerifiedAttributeBadge: Null },
  '@/components/verified-attribute-chips': { VerifiedAttributeChips: Null },
  '@/lib/auth/session': { getSession: async () => null },
  '@/lib/auth/permissions': { hasPermission: () => false },
  '@/lib/public/product-catalog': { listMoreFromSupplier: async () => moreFromSupplier, listPublicCategoryProducts: async () => [card], shareableProductImages: () => [] },
  '@/lib/public/product-page-tag': { tagProductPage: async () => {} },
  '@/lib/product-attributes': { fieldsFor: () => [], publicProductAttributes: () => ({}), supplierFieldsFor: () => [] },
  '@/lib/public/product-video': { shareableProductVideo: () => null },
  '@/components/product-media-gallery': { ProductMediaGallery: Null },
  '@/components/sticky-product-column': { StickyProductColumn: Wrapper },
  '@/components/product-trade-labels': { ProductTradeLabels: Null },
  '@/components/share-product-button': { ShareProductButton: () => null },
  '@/lib/i18n/server': { getLocale: async () => 'en' },
  '@/lib/public/product-staff-view': { isStaffProductView: () => false, productViewLang: () => 'en' },
  '@/components/buyer-saved-products': { SaveProductButton: () => null },
  '@/components/public-product-card': { cardTitleGrades: (p) => [...(p?.cardGrades ?? []), ...(p?.grade ? [p.grade] : [])], PublicProductCard: Null },
  '@/components/public/product-description': { ProductDescription: Null },
  '@/components/public/quantity-price-table': { QuantityPriceTable: Null },
  '@/components/public/supplier-website-link': { SupplierWebsiteLink },
  '@/components/public/supplier-activity': { SupplierActivityBadge: () => null },
  '@/components/download-page-pdf': { DownloadPagePdf: () => null },
  '@/components/public/similar-offers-rail': { SimilarOffersRail: Wrapper },
  '@/lib/public/product-selection': { productBelongsToCategory: () => true, withoutDirectContacts: selection.withoutDirectContacts },
  '@/lib/public/product-category-redirect': { movedProductDestination: () => null },
  '@/lib/public/product-extras-display': { packagingSummaryEnglish: () => '', samplePriceEnglish: () => '' },
  '@/lib/public/product-certificates': { productCertificatesFor: async () => [] },
  '@/lib/public/similar-offers': { similarOffers: () => [] },
  '@/lib/public/ranking': { categoryTieWindow: () => 0 },
  '@/lib/chat/service': { supplierChatAvailable: async () => false },
  '@/lib/traffic/server': { createTrafficToken: () => 'token' },
  '@/components/supplier-traffic-beacon': { SupplierTrafficBeacon: Null },
  '@/lib/site': { SITE_URL: 'https://example.com' },
  '@/lib/seo/product-title': productSeo,
  '@/lib/public/supplier-seo': { safeJsonLd: JSON.stringify },
  '@/lib/public/product-comparison': { hasProductComparisonPeer: () => false },
});
const comparison = compile('../lib/public/product-comparison-data.ts', {
  ...common,
  '@/lib/product-attributes': { fieldsFor: () => [] },
  '@/lib/public/certificates': { publicSupplierCertificates: () => [] },
  '@/lib/public/product-catalog': { getPublicProductRecordsByIds: async () => [{ card, product: currentProduct, supplier: { id: base.supplier_id }, category }] },
  '@/lib/public/product-comparison': { productDetailHref: () => '/products/cashew/product-1' },
  '@/lib/public/product-selection': { withoutDirectContacts: selection.withoutDirectContacts },
  '@/lib/public/supplier-website': { publicSupplierWebsite },
});

async function renderPage(element) {
  const { prelude } = await prerender(element);
  return await new Response(prelude).text();
}

async function checkSurfaces(product, expected) {
  currentProduct = product;
  const html = await renderPage(await detailPage.default({ params: Promise.resolve({ slug: 'cashew', productId: base.id }) }));
  const value = html.match(/<dt[^>]*>Loading port<\/dt><dd[^>]*>(.*?)<\/dd>/)?.[1] ?? null;
  assert.equal(value, expected, 'Product detail renders the expected loading port');
  const [projected] = await comparison.getPublicProductsForComparison([base.id]);
  assert.equal(projected.exportPort, expected, 'Comparison uses the same loading-port value');
}
await checkSurfaces(base, 'Nam Dinh Vu');
await checkSurfaces(fresh, 'Nam Dinh Vu Port, Hai Phong');
await checkSurfaces(stale, 'Nam Dinh Vu');
await checkSurfaces({ ...previouslyCatLai, export_port: null }, null);
await checkSurfaces(unknown, 'Cảng Chưa Biết');
await checkSurfaces({ ...base, export_port: 'Nam Đình Vũ, supplier@example.com' }, 'Nam Dinh Vu, [contact via Vexim]');
await checkSurfaces(withTranslation(base, 'Nam Dinh Vu, supplier@example.com'), 'Nam Dinh Vu, [contact via Vexim]');

const pageParams = { params: Promise.resolve({ slug: 'cashew', productId: base.id }) };
let pageHtml = await renderPage(await detailPage.default(pageParams));
assert.match(pageHtml, /href="https:\/\/www\.example-supplier\.vn\/about"/, 'Product supplier card links to the website');
assert.match(pageHtml, /Company website: example-supplier\.vn \(opens in a new tab\)/);
assert.doesNotMatch(pageHtml, /private@example\.com/);
currentSupplier = { ...currentSupplier, website: 'javascript:alert(1)' };
pageHtml = await renderPage(await detailPage.default(pageParams));
assert.doesNotMatch(pageHtml, /Company website:|javascript:alert/, 'Invalid links are not displayed on product details');
currentSupplier = { ...currentSupplier, status: 'draft', website: 'https://hidden.example.vn/' };
pageHtml = await renderPage(await detailPage.default(pageParams));
assert.doesNotMatch(pageHtml, /hidden\.example\.vn/, 'A supplier that is no longer public gets no external link');

// Nhà cung cấp chỉ có một sản phẩm, không có nhà cung cấp khác: cả hai khối gợi ý đều ẩn.
assert.doesNotMatch(pageHtml, /id="more-from-supplier"|id="similar-offers"/, 'No sibling or similar products: both rails are hidden');
moreFromSupplier = [{ card: { ...card, id: 'sibling-1', name: 'Sibling' }, categorySlug: 'pepper' }];
pageHtml = await renderPage(await detailPage.default(pageParams));
assert.match(pageHtml, /id="more-from-supplier"/, 'Supplier with other products shows More from this supplier');
assert.doesNotMatch(pageHtml, /id="similar-offers"/);
moreFromSupplier = [];

console.log('✅ Loading port and product supplier website: safe, current supplier data on the detail card.');
