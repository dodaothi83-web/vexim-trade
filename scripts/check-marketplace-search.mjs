// node --experimental-strip-types --no-warnings scripts/check-marketplace-search.mjs
// Exercises the real public catalogue gates and ranked projection, then renders
// the search page with a local in-memory store (no network or production data).
import { mediaMocks } from './lib/media-mocks.mjs';
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { assignProductCategory } from "../lib/public/category-assignment.ts";
import * as attributes from "../lib/product-attributes.ts";
import * as readiness from "../lib/media/readiness.ts";
import * as ranking from "../lib/public/ranking.ts";
import * as searchRanking from "../lib/public/search-ranking.ts";
import * as grade from "../lib/public/grade-resolution.ts";
import * as displayName from "../lib/public/display-name.ts";
import * as detail from "../lib/public/product-detail-display.ts";
import * as verification from "../lib/verification-status.ts";
import * as verificationAttributes from "../lib/verification-attributes.ts";
import * as categoryNames from "../lib/public/category-names.ts";
import * as comparison from "../lib/public/product-comparison.ts";
import * as supplierSeo from "../lib/public/supplier-seo.ts";
import * as cacheCodec from "../lib/public/catalog-cache-codec.ts";
import * as priceDisplay from "../lib/products/price-display.ts";
import * as supplierNames from "../lib/public/supplier-name.ts";
import * as categoryFacets from "../lib/public/search-category-facets.ts";
import * as publicUrl from "../lib/media/public-url.ts";

const require = createRequire(import.meta.url);
const jsx = require("react/jsx-runtime");
const silentConsole = { ...console, error() {} };
function load(path, mocks, globals = {}) {
  const exports = {};
  const js = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(js, {
    exports, console: silentConsole, process, Date, Map, Set, URLSearchParams, ...globals,
    require: (name) => {
      if (name === "server-only") return {};
      if (name === "@/lib/public/supplier-name") return supplierNames;
      assert.ok((name in mocks || name in mediaMocks), `${path}: unexpected import ${name}`);
      return name in mocks ? mocks[name] : mediaMocks[name];
    },
  }, { filename: path });
  return exports;
}

const selection = load("../lib/public/product-selection.ts", {
  "@/lib/public/category-assignment": { assignProductCategory },
  "../products/price-display.ts": priceDisplay,
});
const english = load("../lib/public/supplier-english.ts", { "@/lib/public/product-detail-display": detail });
const category = (id, en, vi, parent_id = null, extra = {}) => ({
  id, slug: id, parent_id, name_i18n: { en, vi }, status: "published", is_published: true,
  product_fields: [{ key: "grade", label: "Grade", type: "select", options: ["W320", "W240", "ST25"], filterable: true }],
  sort_order: 1, ...extra,
});
const categories = [
  category("nuts", "Nuts", "Các loại hạt"),
  category("cashew", "Cashew", "Hạt điều", "nuts"),
  category("nut-snacks", "Roasted snacks", "Hạt rang", "cashew"),
  category("rice", "Rice", "Gạo"),
  category("draft-category", "Draft category", "Bản nháp", null, { status: "draft", is_published: false }),
];
const supplier = (id, name, extra = {}) => ({
  id, name, display_name: name, trade_name: null, slug: id, province: "Bình Phước",
  profile_translation_meta: null, status: "published", is_demo: false, summary_i18n: {},
  products: "Food", moq_text: "1 MT", lead_time_days: 14, ...extra,
});
const suppliers = [
  supplier("alpha", "Alpha Foods"),
  supplier("beta", "Beta Trading"),
  supplier("rice-supplier", "Rice Merchant"),
  supplier("van-phuoc", "Vạn Phước"),
  supplier("draft-supplier", "Hidden Supplier", { status: "draft" }),
  supplier("demo-supplier", "Demo supplier", { is_demo: true }),
  supplier("sample-supplier", "Test Supplier"),
  supplier("contact-supplier", "Contact sales@secret.example.com +84 987 654 321"),
];
const product = (id, supplier_id, categorySlug, name, extra = {}) => ({
  id, supplier_id, name, display_name: null, name_i18n: { en: name }, category: categorySlug,
  reviewed_category_slug: categorySlug, supplier_originated: false, supplier_review_status: "approved",
  description: null, spec: null, specs: {}, ready_for_buyer: true, moq: "1 MT", unit: "kg",
  ref_price: null, price_publicly_visible: false, currency: "USD", price_valid_until: null,
  lead_time_days: 14, incoterm: "FOB", oem: false, odm: false, samples: false,
  created_at: "2026-01-01", updated_at: "2026-01-01", ...extra,
});
const baseProducts = [
  product("a-w320", "alpha", "cashew", "Cashew W320", { specs: { grade: "W320", secret_spec: "private-spec-marker" }, supplier_review_note: "private-review-marker", ref_price: 98765 }),
  product("a-w240", "alpha", "cashew", "Cashew W240", { specs: { grade: "W240" } }),
  product("a-w320b", "alpha", "cashew", "Cashew W320 second", { specs: { grade: "W320" } }),
  product("a-w320c", "alpha", "cashew", "Cashew W320 third", { specs: { grade: "W320" } }),
  product("a-w320d", "alpha", "cashew", "Cashew W320 fourth", { specs: { grade: "W320" } }),
  product("b-snack", "beta", "nut-snacks", "Roasted snack"),
  product("rice-st25", "rice-supplier", "rice", "Jasmine rice ST25", { specs: { grade: "ST25" } }),
  product("root-item", "van-phuoc", "nuts", "Nut assortment"),
  product("hidden-source", "alpha", "cashew", "private-raw-name-marker", { display_name: "Public special offer" }),
  product("paused", "alpha", "cashew", "Cashew W320 paused", { supplier_review_status: "paused" }),
  product("not-ready", "alpha", "cashew", "Cashew W320 not ready", { ready_for_buyer: false }),
  product("not-approved", "alpha", "cashew", "Cashew W320 draft", { supplier_review_status: "draft" }),
  product("no-category-review", "alpha", "cashew", "Cashew W320 unreviewed", { supplier_originated: true, reviewed_category_slug: null }),
  product("no-buyer-media", "alpha", "cashew", "Cashew W320 internal image"),
  product("expired-media", "alpha", "cashew", "Cashew W320 expired image"),
  product("draft-owner", "draft-supplier", "cashew", "Cashew W320 private owner"),
  product("demo-product", "demo-supplier", "cashew", "Cashew W320 demo"),
  product("synthetic-product", "sample-supplier", "cashew", "Cashew W320 synthetic"),
  product("test-only", "alpha", "cashew", "TEST ONLY Cashew W320"),
  product("draft-category-product", "alpha", "draft-category", "Cashew W320 private category"),
];
const mediaFor = (p, extra = {}) => ({
  id: `media-${p.id}`, owner_type: "product", product_id: p.id, supplier_id: p.supplier_id,
  kind: "image", audience: "buyer", status: "checked", expires_on: null,
  storage_path: `products/${p.id}/photo.jpg`, thumb_path: null, sort_order: 0, created_at: "2026-01-01", ...extra,
});
let rows = [...baseProducts];
let media = baseProducts.map((p) => mediaFor(p, p.id === "no-buyer-media" ? { audience: "internal", storage_path: "private/internal.jpg" }
  : p.id === "expired-media" ? { expires_on: "2020-01-01" } : {}));
// An additional private asset must never become a search thumbnail.
media.push(mediaFor(baseProducts[0], { id: "private-image", audience: "internal", storage_path: "private/evidence.jpg" }));
let failure = "";
let counts = {};
const track = (key) => { counts[key] = (counts[key] ?? 0) + 1; };
const store = {
  listCategories: async (opts) => {
    track("categories");
    if (failure === "categories") throw new Error("simulated category failure");
    return opts?.publishedOnly ? categories.filter((c) => c.is_published) : categories;
  },
  listSuppliers: async () => { track("suppliers"); return suppliers; },
  listProducts: async () => {
    track("products");
    if (failure === "products") throw new Error("simulated catalogue failure");
    return rows;
  },
  listMedia: async () => [],
  listMediaForProducts: async (ids) => {
    track("productMedia");
    if (failure === "media") throw new Error("simulated media page failure");
    const wanted = new Set(ids);
    return media.filter((m) => wanted.has(m.product_id));
  },
  listVerifications: async (id) => {
    if (failure === "verification") throw new Error("simulated verification page failure");
    return (id === "alpha" ? [1, 2, 3] : id === "beta" ? [1] : [])
      .map((target_level) => ({ target_level, status: "approved" }));
  },
  listCertificates: async () => {
    if (failure === "certificate") throw new Error("simulated certificate page failure");
    return [];
  },
};
const db = { getStore: () => store };
const catalog = load("../lib/public/catalog.ts", {
  "@/lib/db": db,
  "@/lib/media/readiness": readiness,
  "@/lib/verification-status": verification,
  "@/lib/public/product-selection": selection,
  "@/lib/public/display-name": displayName,
});
const priceUnits = load("../lib/public/price-units.ts", { "../products/price-display.ts": priceDisplay });
const gradePricing = load("../lib/products/grade-pricing.ts", {
  "@/lib/public/price-units": priceUnits,
  "@/lib/public/grade-resolution": grade,
});
const sentryMessages = [];
const sentry = { captureMessage: (message, context) => { sentryMessages.push({ message, context }); } };
let badgeLabels = new Map();
const productCatalog = load("../lib/public/product-catalog.ts", {
  "next/cache": { unstable_cache: (fn) => fn },
  "@/lib/public/catalog-cache-codec": cacheCodec,
  "@sentry/nextjs": sentry,
  "@/lib/db": db,
  "@/lib/product-attributes": attributes,
  "@/lib/media/readiness": readiness,
  "@/lib/public/catalog": catalog,
  "@/lib/public/supplier-seo": supplierSeo,
  "@/lib/public/product-selection": selection,
  "@/lib/public/grade-resolution": grade,
  "@/lib/products/grade-pricing": gradePricing,
  "@/lib/public/ranking": ranking,
  "@/lib/public/display-name": displayName,
  "@/lib/public/supplier-english": english,
  "@/lib/public/product-detail-display": detail,
  // Approved quantity prices are projected for buyers; this fixture has none, so the
  // identity projection keeps the legacy cards this check compares.
  "@/lib/public/quantity-catalog-legacy-preview": { projectQuantityCatalogPreview: async (records) => records },
  // Only the labels on gated public cards reach search facets; tests can supply
  // approved-looking card labels without loading private certificate records.
  "@/lib/public/certificate-badges": { categoryPathOf: (id) => [id], certificateLabelsForProducts: async (_store, cards) =>
    new Map(cards.filter(({ id }) => badgeLabels.has(id)).map(({ id }) => [id, badgeLabels.get(id)])) },
  "@/lib/public/category-certificate-data": { readCategoryCertificateData: async () => ({ certificates: [], media: [], scopes: [], optouts: [] }) },
});

// The shared snapshot must return exactly the same gated cards and order as the
// existing per-category API. It must not change the scoring weights or prices.
const cashew = categories.find((c) => c.slug === "cashew");
const baseline = await productCatalog.listPublicCategoryProducts(cashew, { today: "2026-10-28" });
const snapshot = await productCatalog.loadPublicProductCatalogSnapshot({ categories });
const shared = await productCatalog.listPublicCategoryProducts(cashew, { today: "2026-10-28", snapshot });
assert.equal(JSON.stringify(shared), JSON.stringify(baseline), "The shared snapshot preserves every public card, gate and ranked order");
// Bản chụp đi qua cache (đóng gói gọn + nén) cho đúng các thẻ, cổng duyệt và thứ tự như đọc thẳng.
const cachedSnapshot = await productCatalog.loadPublicProductCatalogSnapshot();
const viaCache = await productCatalog.listPublicCategoryProducts(cashew, { today: "2026-10-28", snapshot: cachedSnapshot });
assert.equal(JSON.stringify(viaCache), JSON.stringify(baseline), "The packed cache snapshot preserves every public card, gate and ranked order");
for (const supplier of cachedSnapshot.suppliers) {
  for (const product of supplier.main_products) {
    assert.ok(cachedSnapshot.products.includes(product), "Main products are restored from the shared product list, not stored twice");
    for (const field of cacheCodec.CACHE_DROPPED_PRODUCT_FIELDS) assert.ok(!(field in product), `${field} stays out of the shared cache`);
  }
}
{
  const product = { id: "p1", name: "Cashew", description: "short", description_detail: "long".repeat(500), description_detail_i18n: { en: "x" }, aplus_content: [{ type: "text" }] };
  const changed = { id: "p2", name: "Changed copy" };
  const original = { id: "p2", name: "Original" };
  const payload = cacheCodec.packCatalogBase({ suppliers: [{ id: "s1", main_products: [product, changed] }], products: [product, original], categories: [{ id: "c1" }] });
  assert.ok(payload.startsWith("gz1:") && payload.length < JSON.stringify({ product }).length, "The cache payload is compressed");
  const restored = cacheCodec.unpackCatalogBase(payload);
  assert.deepEqual(restored.suppliers[0].main_products.map((p) => p.name), ["Cashew", "Changed copy"], "A modified main product copy is kept as is");
  assert.equal(restored.suppliers[0].main_products[0], restored.products[0], "An identical main product is stored once and restored by id");
  assert.deepEqual({ ...restored.products[0] }, { id: "p1", name: "Cashew", description: "short" }, "Only detail-page fields are dropped");
  assert.deepEqual(cacheCodec.decodeCachePayload(cacheCodec.encodeCachePayload({ a: [1, "Hạt điều"] })), { a: [1, "Hạt điều"] });
  assert.throws(() => cacheCodec.decodeCachePayload("{}"), /Unknown catalogue cache payload/);
}
{
  // Cảnh báo dung lượng: im lặng dưới 60%, cảnh báo từ 60%, khẩn từ 90% giới hạn 2 MB.
  const limit = cacheCodec.CACHE_ITEM_LIMIT_BYTES;
  assert.equal(limit, 2 * 1024 * 1024);
  assert.equal(cacheCodec.cacheSizeAlert("public-catalog-snapshot", "x".repeat(Math.floor(limit * 0.59))), null);
  const warning = cacheCodec.cacheSizeAlert("public-catalog-snapshot", "x".repeat(Math.ceil(limit * 0.6)));
  assert.equal(warning.level, "warning");
  assert.equal(warning.percent, 60);
  const critical = cacheCodec.cacheSizeAlert("public-catalog-snapshot", "x".repeat(Math.ceil(limit * 0.95)));
  assert.equal(critical.level, "error");
  assert.ok(!/\d{4,}/.test(warning.message + critical.message), "Alert messages stay constant so Sentry groups them into one issue");
  // Dữ liệu thử nhỏ, không được gửi cảnh báo nào.
  assert.deepEqual(sentryMessages, [], "A small catalogue cache never alerts");
  const big = "x".repeat(Math.ceil(limit * 0.7));
  assert.equal(productCatalog.watchCacheSize("test-cache", big), big, "The watcher returns the payload unchanged");
  productCatalog.watchCacheSize("test-cache", big);
  assert.equal(sentryMessages.length, 1, "One alert per cache every 6 hours per server process");
  assert.equal(sentryMessages[0].context.level, "warning");
  assert.equal(sentryMessages[0].context.tags.cache, "test-cache");
  assert.equal(sentryMessages[0].context.extra.bytes, big.length);
  sentryMessages.length = 0;
}
const allowed = new Set(shared.map((p) => p.id));
for (const id of ["a-w320", "a-w240", "a-w320b", "a-w320c", "a-w320d", "hidden-source"]) assert.ok(allowed.has(id), id);
for (const id of ["paused", "not-ready", "not-approved", "no-category-review", "no-buyer-media", "expired-media", "draft-owner", "demo-product", "synthetic-product", "test-only", "draft-category-product"]) {
  assert.ok(!allowed.has(id), `${id} must not enter the public catalogue`);
}
const publicCard = shared.find((p) => p.id === "a-w320");
assert.equal(publicCard.price, null, "A private price cannot be exposed by search");
assert.equal(publicCard.attributes.secret_spec, undefined, "Only configured public attributes survive projection");
assert.ok(!JSON.stringify(publicCard).includes("private-review-marker"));
assert.ok(!JSON.stringify(publicCard).includes("private/evidence.jpg"));
assert.deepEqual(Object.values(ranking.MARKETPLACE_RANKING_WEIGHTS), [0, 30, 15, 15, 10], "Verification adds no ranking points; profile weights unchanged");

const Link = ({ href, children, prefetch, scroll, ...props }) => React.createElement("a", { href, ...props }, children);
const cardProps = [];
const Card = (props) => {
  cardProps.push(props);
  const id = decodeURIComponent(props.href.split("?")[0].split("/").at(-1));
  return React.createElement("article", { "data-product-id": id }, props.name);
};
const icons = new Proxy({}, { get: () => () => null });
const brandIcons = { supplierTypeIcon: () => () => null };
const supplierCard = load("../components/public/search-supplier-card.tsx", {
  "react/jsx-runtime": jsx,
  "@/lib/media/public-url": publicUrl,
  "next/link": { default: Link },
  "lucide-react": icons,
  "@/components/brand/vexim-icons": brandIcons,
  "@/components/verified-attribute-badge": { VerifiedAttributeBadge: () => null },
  "@/lib/public/product-selection": selection,
  "@/lib/public/supplier-name": supplierNames,
  "@/lib/verification-attributes": verificationAttributes,
});
const searchCatalog = {
  ...productCatalog,
  listPublicCategoryProducts: async (c, opts) => {
    if (failure === `category:${c.slug}`) throw new Error("simulated category failure");
    return productCatalog.listPublicCategoryProducts(c, opts);
  },
  // Thật: một danh mục lỗi làm hỏng lượt dựng chỉ mục (không được cache), trang quay về
  // đọc từng danh mục và báo kết quả chưa đầy đủ.
  loadPublicSearchIndex: async () => {
    if (failure.startsWith("category:")) throw new Error("simulated category failure while building the search index");
    return productCatalog.loadPublicSearchIndex();
  },
};
const searchFilters = load("../lib/public/search-filters.ts", {
  "@/lib/product-attributes": attributes,
  "@/lib/public/product-detail-display": detail,
  "@/lib/products/grade-pricing": gradePricing,
  "@/lib/verification-status": verification,
});
const page = load("../app/(public)/search/page.tsx", {
  "react/jsx-runtime": jsx,
  "next/link": { default: Link },
  "lucide-react": icons,
  "@/components/ui": { Breadcrumbs: () => null },
  "@/lib/site": { pageTitle: (title) => `${title} · Vexim Trade` },
  "@/components/public-product-card": { cardTitleGrades: (p) => [...(p?.cardGrades ?? []), ...(p?.grade ? [p.grade] : [])], PublicProductCard: Card },
  "@/components/public/search-filter-form": { SearchFilterForm: ({ children }) => React.createElement("form", { action: "/search", method: "get" }, children) },
  "@/components/public/search-supplier-card": supplierCard,
  "@/lib/db": db,
  "@/lib/public/catalog": catalog,
  "@/lib/public/category-names": categoryNames,
  "@/lib/public/grade-resolution": grade,
  "@/lib/public/product-catalog": searchCatalog,
  "@/lib/public/product-comparison": comparison,
  "@/lib/public/product-selection": selection,
  "@/lib/public/search-filters": searchFilters,
  "@/lib/public/search-category-facets": categoryFacets,
  "@/lib/public/ranking": ranking,
  "@/lib/public/search-ranking": searchRanking,
  "@/lib/public/supplier-seo": supplierSeo,
  "@/lib/public/supplier-english": english,
}).default;
async function render(params = {}) {
  counts = {};
  cardProps.length = 0;
  return renderToStaticMarkup(await page({ searchParams: Promise.resolve(params) }));
}
const ids = (html) => [...html.matchAll(/data-product-id="([^"]+)"/g)].map((m) => m[1]);
// One card per supplier, even though its title, profile CTA and checks can each link to the profile.
const supplierCards = (html) => [...html.matchAll(/data-search-supplier="([^"]+)"/g)].map((m) => m[1]);

// Empty search offers real browsing without spending a catalogue read.
let html = await render({ lang: "vi" });
assert.match(html, /Tìm sản phẩm và nhà cung cấp/);
assert.match(html, /Xem danh mục/);
assert.doesNotMatch(html, /aria-label="Loại kết quả tìm kiếm"/, "Empty searches browse categories without loading the catalogue");
assert.equal(counts.products ?? 0, 0, "An empty search does not load or mislabel the whole product catalogue");

html = await render({ q: "  W320 ", cat: "cashew", lang: "vi" });
assert.match(html, /Kết quả tìm kiếm/);
assert.match(html, /Danh mục:/);
assert.deepEqual(new Set(ids(html)), new Set(["a-w320", "a-w320b", "a-w320c", "a-w320d"]), "All four matching offers from one supplier must remain visible");
assert.match(html, /tab=suppliers/, "The supplier tab remains reachable from the product results");
assert.doesNotMatch(html, /aria-label="Nhà cung cấp phù hợp"/, "Supplier results are not stacked below products");
assert.equal(counts.suppliers, 1, "All category calls share one supplier snapshot");
assert.equal(counts.products, 1, "Supplier projection and every category share one product snapshot");
assert.ok(!JSON.stringify(cardProps).includes("private-review-marker"));
assert.ok(!JSON.stringify(cardProps).includes("private-spec-marker"));
assert.ok(!html.includes("private/evidence.jpg"));
assert.ok(!html.includes("98765"));
assert.ok(cardProps.every((card) => !card.comparison), "A category with only one supplier has no comparison option");
assert.doesNotMatch(html, /href="\/products\/cashew(?:\?|")/,
  "Repeated category links are not rendered above the four matching product cards");
// A real-world style pepper title containing "Price" used to appear for "rice".
const pepperOffer = product("pepper-best-price", "pepper-supplier", "pepper", "Best Price Premium Vietnam Black Pepper");
categories.push(category("pepper", "Pepper", "Hồ tiêu"));
suppliers.push(supplier("pepper-supplier", "Best Price Spices"));
rows.push(pepperOffer);
media.push(mediaFor(pepperOffer));
html = await render({ q: "rice", lang: "en" });
assert.deepEqual(ids(html), ["rice-st25"], "Rice finds genuine rice, not pepper whose title says Price");
assert.doesNotMatch(html, /href="\/products\/rice(?:\?|")/,
  "The English rice result has no redundant category row");
assert.ok(cardProps.some((card) => card.href === "/products/rice/rice-st25"),
  "The rice product still links to its detail page");
assert.doesNotMatch(html, /name="cat"/, "Results from a single category have nothing to narrow: the category block is hidden");
assert.doesNotMatch(html, /<select name="cat"/, "The long native category dropdown is gone");
html = await render({ q: "rice", lang: "en", tab: "suppliers" });
assert.deepEqual(supplierCards(html), ["rice-supplier"], "A Price-only supplier is not a rice supplier");
html = await render({ q: "price", lang: "en", tab: "products" });
assert.ok(ids(html).includes(pepperOffer.id), "Searching for Price still finds the pepper product");
html = await render({ q: "pepper", cat: "pepper", lang: "en" });
assert.deepEqual(ids(html), [pepperOffer.id], "The pepper category and keyword still find pepper");
media.pop(); rows.pop(); suppliers.pop(); categories.pop();
html = await render({ q: "W320", cat: "cashew", lang: "vi", tab: "suppliers" });
assert.ok(supplierCards(html).includes("alpha"), "A matched product also makes its supplier discoverable");
assert.equal(ids(html).length, 0, "The supplier tab does not render product cards");
assert.match(html, /aria-current="page"[^>]*>.*?Nhà cung cấp/, "The active supplier tab is announced");
assert.match(html, /href="\/suppliers\/alpha\?lang=vi"/, "The company profile stays reachable");
assert.match(html, /href="\/rfq\?suppliers=alpha&amp;lang=vi"/, "The quote action targets this supplier, not a generic RFQ");
// Bốn offer W320 ngang điểm nhau luân phiên theo khung giờ (categoryTieWindow), nên thẻ có thể chọn
// bất kỳ 3 trong 4: kiểm đúng tập offer khớp thay vì một id cố định (trước đây test đỏ theo giờ chạy).
const w320Offers = new Set(["a-w320", "a-w320b", "a-w320c", "a-w320d"]);
const galleryLinks = [...html.matchAll(/href="\/products\/cashew\/([a-z0-9-]+)\?lang=vi"/g)].map((m) => m[1]);
assert.equal(new Set(galleryLinks).size, 3, "The gallery shows three offers");
assert.ok(galleryLinks.every((id) => w320Offers.has(id)), "The gallery links to the actual matching public products");
const galleryImages = [...html.matchAll(/src="\/public-media\/products\/([a-z0-9-]+)\/photo.jpg"/g)].map((m) => m[1]);
assert.ok(galleryImages.length > 0 && galleryImages.every((id) => w320Offers.has(id)), "The gallery uses gated buyer media of those offers");
assert.doesNotMatch(html, /href="\/products\/cashew\/a-w240\?lang=vi"/, "An unrelated grade must not appear beside a keyword result");
assert.match(html, /4 sản phẩm công khai/, "The offer count reflects the matching public products");
for (const check of ["Đã xác thực doanh nghiệp", "Đã xác thực lịch sử xuất khẩu", "Đã xác thực nhà máy qua video"]) {
  assert.ok(html.includes(check), `Only approved and scoped checks appear: ${check}`);
}
assert.doesNotMatch(html, /private\/evidence|private-review-marker|private-spec-marker|98765|Verified PRO|Top sponsor listing/,
  "The supplier card never draws from private media, notes, prices or Alibaba UI claims");

html = await render({ q: "hat dieu w320", cat: "nuts", lang: "vi" });
assert.equal(ids(html).length, 4, "Vietnamese search ignores accents and combines category names with a public grade");
html = await render({ q: "van phuoc", lang: "vi" });
assert.ok(supplierCards(html).includes("van-phuoc"), "Vietnamese names can be found without diacritics, including đ");
assert.equal(ids(html).length, 0, "A supplier-name query opens the supplier tab, without a second section below it");
assert.ok(ids(await render({ q: "van phuoc", lang: "vi", tab: "products" })).includes("root-item"),
  "Searching a supplier also finds its public products in the other tab");
const savedVan = suppliers[3];
const beforeNameTest = rows;
suppliers[3] = { ...savedVan, name: "Vạn Phước Nuts", display_name: "Vạn Phước Nuts" };
rows = rows.map((p) => p.id === "root-item" ? { ...p, name: "Van Phuoc Nuts assorted", name_i18n: { en: "Van Phuoc Nuts assorted" } } : p);
html = await render({ q: "van phuoc nuts", lang: "vi" });
assert.ok(supplierCards(html).includes("van-phuoc"));
assert.equal(ids(html).length, 0, "An exact multi-word supplier name stays on the supplier tab even when the words occur on a product");
assert.ok(ids(await render({ q: "van phuoc nuts", lang: "vi", tab: "products" })).includes("root-item"));
suppliers[3] = savedVan;
rows = beforeNameTest;

html = await render({ cat: "nuts", lang: "vi" });
assert.ok(ids(html).includes("b-snack"), "A parent includes a published grandchild");
assert.ok(ids(html).includes("a-w320"), "A parent includes its published child");
assert.ok(ids(html).includes("root-item"), "A parent includes its own products");
assert.ok(!ids(html).includes("rice-st25"), "A different category cannot leak into results");
// Category facet: only categories with matching products, one tap (radio), with counts.
{
  const facetHtml = await render({ cat: "nuts", lang: "en" });
  const radios = [...facetHtml.matchAll(/<input type="radio"[^>]*name="cat"[^>]*value="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(radios.includes("") && radios.includes("nuts") && radios.includes("cashew"),
    "A parent browse lists itself, its matching child and an All option");
  assert.ok(!radios.includes("rice") && !radios.includes("pepper"), "Categories without matching products are not listed");
  assert.match(facetHtml, /name="cat" checked="" value="nuts"/, "The selected category is checked");
  assert.doesNotMatch(facetHtml, /name="cat" checked="" value="(?!nuts)/, "Only the selected category is checked");
  assert.match(facetHtml, /Remove category/, "The selected category can always be removed");
}
{
  const emptyHtml = await render({ q: "rice", cat: "nuts", lang: "en" });
  assert.doesNotMatch(emptyHtml, /type="radio"[^>]*name="cat"/, "Matches in just one other category leave nothing to choose between");
  assert.match(emptyHtml, /<input type="hidden" name="cat" value="nuts"\/>/, "Changing other filters keeps the selected category");
  assert.match(emptyHtml, /href="\/search\?q=rice&amp;lang=en"[^>]*>Remove category/, "Removing the category keeps the keyword");
}
html = await render({ cat: "nuts", lang: "vi", tab: "suppliers" });
assert.ok(supplierCards(html).includes("beta"));
assert.ok(!supplierCards(html).includes("rice-supplier"), "Supplier category filter uses genuinely public products");
html = await render({ q: "rice", cat: "nuts", lang: "vi" });
assert.match(html, /Không tìm thấy kết quả/);
assert.equal(ids(html).length, 0);
assert.ok(!supplierCards(html).includes("rice-supplier"));
html = await render({ q: "Beta", cat: "rice" });
assert.match(html, /No matching results/);
assert.match(html, /aria-label="Search result types"/, "Even an empty category has two tabs and filters to change the category");
assert.match(html, /name="cat"/);
assert.equal(ids(html).length, 0);

// Search facets use the same public-card fields and grouping as the category grid.
// A direct supplier-name hit must support product facets even if the offer title
// does not mention the company; no unreviewed offer or badge supplies an option.
const savedFacetRows = rows;
const savedFacetMedia = media;
const savedFacetAlpha = suppliers[0];
const savedFacetBeta = suppliers[1];
const savedFacetCategory = categories[1];
categories[1] = { ...savedFacetCategory, product_fields: [
  ...savedFacetCategory.product_fields,
  { key: "processing", label: "Processing", type: "select", options: ["Raw", "Roasted"], filterable: true,
    showWhen: { key: "grade", value: "W240" } },
] };
suppliers[0] = { ...savedFacetAlpha, supplier_type: "trading" };
suppliers[1] = { ...savedFacetBeta, supplier_type: "manufacturer", province: "Đồng Nai" };
const betaFacet = product("facet-beta", "beta", "cashew", "Cashew W320 bulk", {
  specs: { grade: "W320" }, translation_meta: { fields: { raw_material_region: "Dak Lak" } },
});
rows = [...rows.map((p) => p.id === "a-w240" ? { ...p, specs: { ...p.specs, processing: "Raw" },
  moq: "6 MT", incoterm: "CIF", lead_time_days: 30, oem: true, samples: true,
  translation_meta: { fields: { raw_material_region: "Dong Nai" } } }
  : p.id === "a-w320" ? { ...p, translation_meta: { fields: { raw_material_region: "Binh Phuoc" } } }
  : p.id === "paused" ? { ...p, translation_meta: { fields: { raw_material_region: "Private Region" } } } : p), betaFacet];
media = [...media, mediaFor(betaFacet)];
badgeLabels = new Map([["a-w240", ["HACCP"]], ["a-w320", ["ISO 22000"]], ["paused", ["Internal Only"]]]);

html = await render({ q: "Alpha Foods", cat: "cashew", tab: "suppliers" });
assert.deepEqual(supplierCards(html), ["alpha"]);
assert.match(html, /name="grade" value="W240"/, "Direct supplier hits offer grades from their public listings");
assert.match(html, /<option value="Dong Nai">Dong Nai<\/option>/, "Source regions come from public products, not supplier addresses");
assert.match(html, /<option value="CIF">CIF<\/option>/);
assert.match(html, /name="certificate" value="HACCP"/);
assert.match(html, /name="supplierType"/);
assert.doesNotMatch(html, /Private Region|Internal Only/, "Hidden products cannot supply search facets");
const facetParams = { q: "Alpha Foods", cat: "cashew", grade: "W240", "attr.processing": "Raw", moq: "large",
  lead: "30", incoterm: "CIF", region: "Dong Nai", certificate: "HACCP", oem: "1", samples: "1",
  verified: "2", location: "Binh Phuoc", supplierType: "trading" };
html = await render({ ...facetParams, tab: "products" });
assert.deepEqual(ids(html), ["a-w240"], "All offer and supplier facets narrow product results together");
assert.deepEqual(Array.from(cardProps[0].highlightedGrades), ["W240"]);
assert.match(html, /name="grade" checked="" value="W240"/);
assert.doesNotMatch(html, /name="p"|name="s"/, "Changing a filter through either GET form resets pagination");
const supplierTabUrl = html.match(/href="(\/search\?[^\"]*tab=suppliers[^\"]*)"/)?.[1].replaceAll("&amp;", "&");
assert.ok(supplierTabUrl, "Switching tabs has a shareable URL");
const linkParams = new URL(supplierTabUrl, "https://example.test").searchParams;
for (const [key, value] of Object.entries(facetParams)) assert.equal(linkParams.get(key), value, `${key} survives tab navigation`);
assert.match(html, /href="\/search\?q=Alpha\+Foods&amp;cat=cashew&amp;lang=en&amp;tab=products"[^>]*>Clear filters/, "Clear resets facets and pages while preserving the active tab");
html = await render({ ...facetParams, tab: "suppliers" });
assert.deepEqual(supplierCards(html), ["alpha"], "A supplier passes when one public offer matches every facet");
assert.equal(ids(html).length, 0, "Supplier filtering never also renders the products section");
assert.match(html, /href="\/products\/cashew\/a-w240"/, "The card showcases the exact offer that passed all product filters");
assert.doesNotMatch(html, /href="\/products\/cashew\/a-w320"/, "Other public offers cannot be pictured as satisfying different facets");
assert.match(html, /6 MT/, "The featured offer's actual MOQ is shown without making a supplier-wide claim");
html = await render({ q: "Alpha Foods", cat: "cashew", tab: "suppliers", grade: "W320", certificate: "HACCP" });
assert.equal(supplierCards(html).length, 0, "A grade on one offer and certificate on another cannot be combined");
assert.match(html, /No matching suppliers/);
html = await render({ q: "Alpha Foods", cat: "cashew", tab: "products", grade: "W320", "attr.processing": "Raw" });
assert.ok(ids(html).includes("a-w320"), "An attribute of another grade is discarded, not applied to this grade");
assert.doesNotMatch(html, /name="attr.processing"/, "A conditional attribute is hidden when its parent grade differs");
html = await render({ ...facetParams, tab: "products", grade: ["W240", "not-approved"],
  certificate: ["HACCP", "Internal Only"], region: "Private Region", verified: "999" });
assert.deepEqual(ids(html), ["a-w240"], "Stale or forged facet values are ignored rather than reading private rows");
assert.doesNotMatch(html, /Internal Only|Private Region|not-approved/);
html = await render({ cat: "cashew", tab: "suppliers", region: "Dong Nai", location: "Binh Phuoc" });
assert.deepEqual(supplierCards(html), ["alpha"], "Product source region and supplier registered location filter independently");
html = await render({ cat: "cashew", tab: "suppliers", supplierType: "manufacturer" });
assert.deepEqual(supplierCards(html), ["beta"]);
html = await render({ cat: "cashew", tab: "suppliers", supplierType: "manufacturer", verified: "2" });
assert.equal(supplierCards(html).length, 0, "A stated manufacturer type never implies an approved factory check");
html = await render({ q: "Alpha Foods", cat: "cashew", tab: "suppliers", verified: "4" });
assert.equal(supplierCards(html).length, 0, "Factory approval alone does not imply a partner contract approval");
const listVerifications = store.listVerifications;
store.listVerifications = async (id) => id === "beta"
  ? [{ target_level: 2, status: "approved", l2_scope: "partner_contract" }] : listVerifications(id);
html = await render({ cat: "cashew", tab: "suppliers", verified: "4" });
assert.deepEqual(supplierCards(html), ["beta"], "Only a partner-contract approval satisfies that verification choice");
const partnerCard = html.match(/<article data-search-supplier="beta"[\s\S]*?<\/article>/)?.[0] ?? "";
assert.match(partnerCard, /Partner Factory Verified/, "The card names the approved partner-factory scope, not factory ownership");
assert.doesNotMatch(partnerCard, /Factory verification/, "A partner-only review is not presented as a factory visit");
html = await render({ cat: "cashew", tab: "products", verified: "2" });
assert.ok(ids(html).includes("a-w320") && !ids(html).includes("facet-beta"),
  "A partner contract is not described as factory verification on product cards");
store.listVerifications = listVerifications;

rows = savedFacetRows;
media = savedFacetMedia;
suppliers[0] = savedFacetAlpha;
suppliers[1] = savedFacetBeta;
categories[1] = savedFacetCategory;
badgeLabels = new Map();

// Search cards project only public profile fields, not a raw supplier or a
// guessed image. Missing photos/catalogue-only offers and company-only hits
// must remain honest, navigable and legible.
const savedCardAlpha = suppliers[0];
suppliers[0] = { ...savedCardAlpha, display_name: "ALPHA FOODS", supplier_type: "trading",
  profile_image: "suppliers/alpha/profile-logo.webp",
  summary_i18n: { en: "Write sales@secret.example.com for cashews" },
  products: "Cashews; call +84 987 654 321 for details" };
html = await render({ q: "Alpha Foods", cat: "cashew", tab: "suppliers" });
assert.match(html, /src="\/public-media\/suppliers\/alpha\/profile-logo.webp"/, "An uploaded public company image can identify the card");
assert.match(html, />Alpha Foods<\/a>/, "An ALL CAPS registered name is readable without changing its record");
assert.match(html, /Trading company/, "Business type is rendered as neutral, supplier-stated information");
assert.doesNotMatch(html, /sales@secret.example.com|\+84 987 654 321/, "A profile blurb must not reveal supplier direct contacts");
suppliers[0] = { ...savedCardAlpha, profile_image: "private/evidence.jpg" };
html = await render({ q: "Alpha Foods", tab: "suppliers" });
assert.doesNotMatch(html, /src="\/public-media\/private\/evidence.jpg"/, "Only public supplier profile assets become avatars");
suppliers[0] = savedCardAlpha;

const catalogueOnly = supplier("catalogue-only", "Catalogue Only Supplier");
const catalogueItem = product("catalogue-item", catalogueOnly.id, "cashew", "Cashew catalogue item");
suppliers.push(catalogueOnly);
rows.push(catalogueItem);
media.push(mediaFor(catalogueItem, { kind: "catalogue", storage_path: "products/catalogue-item/specification.pdf" }));
html = await render({ q: "Catalogue Only Supplier", cat: "cashew", tab: "suppliers" });
assert.deepEqual(supplierCards(html), ["catalogue-only"]);
assert.match(html, /No photo/, "A buyer-ready catalogue-only offer uses a clear image placeholder");
assert.match(html, /href="\/products\/cashew\/catalogue-item"/, "The catalogue-only product is still navigable");
assert.doesNotMatch(html, /specification.pdf|<img/, "A PDF is never drawn as a product photo");
suppliers.pop(); rows.pop(); media.pop();

suppliers.push(supplier("company-only", "Company Only Supplier", { products: null, summary_i18n: {} }));
html = await render({ q: "Company Only Supplier", tab: "suppliers" });
assert.deepEqual(supplierCards(html), ["company-only"]);
assert.match(html, /No public offers in this search/, "A company-name hit without offers keeps an honest empty gallery");
assert.match(html, /No checks published yet/, "No approval is inferred from a published company profile");
assert.doesNotMatch(html, /href="\/products\//, "No product route is fabricated");
assert.doesNotMatch(html, /Chat with supplier/, "Search never offers ungated supplier chat");
suppliers.pop();

for (const query of ["private-spec-marker", "private-review-marker", "private-raw-name-marker", "sales@secret.example.com", "+84 987 654 321", "doesnotexist-987654"]) {
  html = await render({ q: query });
  assert.match(html, /No matching results/, `${query} is not a public search field`);
  assert.equal(ids(html).length, 0);
  assert.equal(supplierCards(html).length, 0);
}
html = await render({ q: "W320", cat: "draft-category", lang: "vi" });
assert.match(html, /không tồn tại hoặc chưa được công khai/);
// The keyword-independent search index may be read (it is cached), but its rows must not leak in.
assert.equal(ids(html).length, 0, "Invalid/private categories never silently fall back to all results");
html = await render({ q: ["W320", "rice"], cat: ["cashew", "rice"], lang: ["vi", "en"] });
assert.equal(ids(html).length, 4, "Repeated parameters use their first value safely");
assert.match(html, /Kết quả tìm kiếm/);
html = await render({ q: "z".repeat(160) });
assert.ok(html.includes("z".repeat(120)));
assert.ok(!html.includes("z".repeat(121)), "Untrusted query text is limited to 120 characters");

failure = "categories";
html = await render({ q: "W320", lang: "vi" });
assert.match(html, /Chưa tải được kết quả tìm kiếm/);
assert.doesNotMatch(html, /Không tìm thấy kết quả/);
failure = "products";
html = await render({ q: "W320" });
assert.match(html, /Search results could not be loaded/);
assert.doesNotMatch(html, /No matching results/);
failure = "category:cashew";
html = await render({ q: "W320", cat: "cashew", lang: "vi" });
assert.match(html, /Một số kết quả chưa tải được/);
assert.doesNotMatch(html, /Không tìm thấy kết quả/);
html = await render({ q: "rice", lang: "vi" });
assert.match(html, /Một số kết quả chưa tải được/);
assert.ok(ids(html).includes("rice-st25"), "A failing category does not hide healthy category results");
failure = "verification";
html = await render({ q: "W320", lang: "vi" });
assert.match(html, /Chưa tải được kết quả tìm kiếm/, "A failed evidence page does not silently erase a supplier's checks");
failure = "media";
html = await render({ q: "W320", cat: "cashew", lang: "vi" });
assert.match(html, /Một số kết quả chưa tải được/, "A failed media page is not reported as no matching products");
failure = "certificate";
html = await render({ q: "W320", cat: "cashew", lang: "vi" });
assert.match(html, /Một số kết quả chưa tải được/, "A failed certificate page cannot silently change the existing ranking");
failure = "";

// Một nhóm cha gộp tên các nhóm con ("Coffee, Tea & Beverages") không được kéo sản phẩm
// của nhóm con này vào khi người mua gõ tên nhóm con kia.
{
  const added = [
    category("coffee-tea-specialty-beverages", "Coffee, Tea & Beverages", "Cà phê, Trà & Đồ uống"),
    category("coffee", "Coffee", "Cà phê", "coffee-tea-specialty-beverages"),
    category("tea", "Tea", "Trà", "coffee-tea-specialty-beverages"),
    category("cinnamon-star-anise", "Cinnamon and star anise", "Quế và hồi"),
    category("cassia-cinnamon", "Cassia cinnamon", "Quế", "cinnamon-star-anise"),
    category("star-anise", "Star anise", "Hoa hồi", "cinnamon-star-anise"),
  ];
  const addedProducts = [
    product("bev-robusta", "alpha", "coffee", "Robusta roasted beans"),
    product("bev-black-tea", "beta", "tea", "Black tea OP"),
    product("spice-cassia", "alpha", "cassia-cinnamon", "Split cassia bark"),
    product("spice-anise", "beta", "star-anise", "Autumn crop whole flower"),
  ];
  categories.push(...added);
  rows.push(...addedProducts);
  media.push(...addedProducts.map((p) => mediaFor(p)));
  const found = async (q, lang = "en") => new Set(ids(await render({ q, lang })));
  assert.deepEqual(await found("coffee"), new Set(["bev-robusta"]), "Searching coffee does not return tea through the parent name");
  assert.deepEqual(await found("cà phê", "vi"), new Set(["bev-robusta"]), "Searching cà phê does not return trà through the parent name");
  assert.deepEqual(await found("tea"), new Set(["bev-black-tea"]), "Searching tea does not return coffee through the parent name");
  assert.deepEqual(await found("beverages"), new Set(["bev-robusta", "bev-black-tea"]), "The parent-only word still finds every child");
  assert.deepEqual(await found("đồ uống", "vi"), new Set(["bev-robusta", "bev-black-tea"]), "The Vietnamese parent-only word still finds every child");
  assert.deepEqual(await found("cinnamon"), new Set(["spice-cassia"]), "Searching cinnamon does not return star anise");
  assert.deepEqual(await found("anise"), new Set(["spice-anise"]), "Searching anise does not return cassia");
  assert.deepEqual(await found("quế", "vi"), new Set(["spice-cassia"]), "Searching quế does not return hoa hồi");
  html = await render({ q: "coffee", cat: "coffee-tea-specialty-beverages" });
  assert.deepEqual(new Set(ids(html)), new Set(["bev-robusta"]), "The same rule applies inside a selected parent category");
  categories.splice(categories.length - added.length, added.length);
  rows = rows.filter((row) => !addedProducts.includes(row));
  media = media.filter((asset) => !addedProducts.some((p) => asset.product_id === p.id));
}

const sharedSnapshot = await productCatalog.loadPublicProductCatalogSnapshot({ categories });
counts = {};
const [concurrentA, concurrentB] = await Promise.all([
  productCatalog.listPublicCategoryProducts(cashew, { snapshot: sharedSnapshot }),
  productCatalog.listPublicCategoryProducts(cashew, { snapshot: sharedSnapshot }),
]);
assert.equal(JSON.stringify(concurrentA), JSON.stringify(concurrentB));
assert.equal(counts.productMedia, 1, "Concurrent requests within one server snapshot share in-flight media reads");
const cachedCategories = [...sharedSnapshot.categoryByProduct];
assert.ok(cachedCategories.length > 0, "Product categories are computed within the request");
await productCatalog.listPublicCategoryProducts(categories.find((c) => c.slug === "rice"), { snapshot: sharedSnapshot });
assert.equal(JSON.stringify([...sharedSnapshot.categoryByProduct]), JSON.stringify(cachedCategories),
  "Another category reuses the same per-product category decisions");

// Relevance and B rounds are global across categories, even when an unrelated
// supplier name looks like a grade. Since 12/2026 verification adds no rank: the first
// round has one card per supplier in profile/rotation order, not by verification tier.
const savedAlpha = suppliers[0];
const savedMedia = media;
suppliers[0] = { ...savedAlpha, name: "W320 Export", display_name: "W320 Export" };
suppliers.push(supplier("delta", "Delta Trading"));
const mixed = [
  product("b-w320", "beta", "nut-snacks", "Roasted W320", { specs: { grade: "W320" } }),
  product("d-w320", "delta", "cashew", "Whole W320", { specs: { grade: "W320" } }),
  product("a-misleading", "alpha", "cashew", "Cashew W320 confusing", { specs: { grade: "W240" } }),
  product("a-multigrade", "alpha", "cashew", "Z Cashew W240 W320"),
];
rows = [...baseProducts, ...mixed];
media = [...savedMedia, ...mixed.map((p) => mediaFor(p))];
html = await render({ q: "W320", lang: "vi" });
let orderedMixed = ids(html);
const supplierOf = (id) => id.split("-")[0];
assert.deepEqual(new Set(orderedMixed.slice(0, 3).map(supplierOf)), new Set(["a", "b", "d"]),
  "Each supplier gets a turn across categories before any supplier repeats");
// Các offer W320 của alpha ngang độ khớp và ngang điểm nên luân phiên theo khung giờ
// (categoryTieWindow): thẻ đầu của alpha có thể là bất kỳ offer W320 nào, kể cả thẻ ghi
// "W240 W320" trong tên. Kiểm đúng tập offer khớp thay vì một id cố định (test từng đỏ theo giờ chạy).
const alphaW320 = new Set(["a-w320", "a-w320b", "a-w320c", "a-w320d", "a-multigrade"]);
assert.ok(orderedMixed.slice(0, 3).some((id) => alphaW320.has(id)), "The alpha card in the first round is one of its W320 offers");
assert.ok(!orderedMixed.includes("a-w240"), "A structured W240 is not a W320 result just because the supplier is named W320 Export");
assert.ok(!orderedMixed.includes("a-misleading"), "Structured W240 excludes a product whose title also mentions W320");
assert.ok(orderedMixed.includes("a-multigrade"), "An inferred grade does not suppress another grade explicitly listed in the name");
assert.match(html, /aria-label="Sản phẩm phù hợp"/, "Genuine grade matches open in the product tab");
assert.doesNotMatch(html, /aria-label="Nhà cung cấp phù hợp"/, "Supplier cards never stack below product cards");
assert.match(html, /q=W320&amp;lang=vi&amp;tab=suppliers/, "Buyers can switch to suppliers without losing the query");
assert.doesNotMatch(html, /href="\/products\/(?:cashew|nut-snacks)(?:\?|")/,
  "Product results across multiple categories have no extra category links");
assert.ok(cardProps.some((card) => card.href.startsWith("/products/cashew/")) &&
  cardProps.some((card) => card.href.startsWith("/products/nut-snacks/")),
  "Product details still link to the correct category path without the extra category row");
const cardId = (card) => decodeURIComponent(card.href.split("?")[0].split("/").at(-1));
const mixedCards = new Map(cardProps.map((card) => [cardId(card), card]));
assert.ok(mixedCards.get("d-w320").comparison, "An alternative supplier in the same category enables comparison");
assert.equal(mixedCards.get("b-w320").comparison, undefined, "A different category does not create a comparison peer");
const otherIndustry = product("other-industry-w320", "rice-supplier", "rice", "Rice W320", { specs: { grade: "W320" } });
rows.push(otherIndustry);
media.push(mediaFor(otherIndustry));
html = await render({ q: "WW320", lang: "vi" });
assert.ok(ids(html).includes("b-w320") && ids(html).includes("d-w320"), "WW320 also finds public W320 offers");
assert.ok(!ids(html).includes("other-industry-w320"), "Cashew aliases do not create matches in other categories");
suppliers[0] = savedAlpha;
suppliers.pop();
rows = [...baseProducts];
media = savedMedia;

// Five suppliers spanning four categories and three pages. Since 12/2026 the order
// inside a round follows profile score and daily rotation, never verification tier
// (covered in check-marketplace-ranking.mjs); the next round starts even when a page ends mid-round.
const crossSuppliers = ["alpha", "beta", "rice-supplier", "van-phuoc", "contact-supplier"];
const crossCategories = ["cashew", "nut-snacks", "rice", "nuts", "cashew"];
const cross = crossSuppliers.flatMap((supplierId, s) => Array.from({ length: 11 }, (_, n) =>
  product(`cross-${s}-${n}`, supplierId, crossCategories[s], `Roundneedle lot ${String(n).padStart(2, "0")} supplier ${s}`)));
rows = [...baseProducts, ...cross];
media = [...savedMedia, ...cross.map((p) => mediaFor(p))];
const crossPages = [];
for (let p = 1; p <= 3; p++) {
  html = await render({ q: "Roundneedle", lang: "vi", p: String(p) });
  crossPages.push(...ids(html));
}
assert.equal(crossPages.length, 55);
assert.deepEqual(new Set(crossPages), new Set(cross.map((p) => p.id)));
const crossById = new Map(cross.map((p) => [p.id, p]));
for (let start = 0; start < crossPages.length; start += 5) {
  const suppliersInRound = crossPages.slice(start, start + 5).map((id) => crossById.get(id).supplier_id);
  assert.equal(new Set(suppliersInRound).size, 5, "Each cross-category round has one offer per supplier");
}
html = await render({ q: "Roundneedle", cat: "nuts", lang: "vi" });
assert.match(html, /<strong[^>]*>44<\/strong> sản phẩm/, "Category filters still limit the global search scope");
assert.ok(cardProps.every((card) => !card.href.includes("/products/rice/")));
rows = [...baseProducts];
media = savedMedia;

// A comparison peer beyond the current page is still a real result, but a
// different category must not count. The first page contains only one supplier.
const extras = Array.from({ length: 21 }, (_, i) => product(`peer-alpha-${i}`, "alpha", "cashew", `Cashew W320 extra ${i}`, { specs: { grade: "W320" } }));
const latePeer = product("peer-beta", "beta", "cashew", "Cashew W3200");
rows = [...baseProducts, ...extras, latePeer];
media = [...savedMedia, ...extras.map((p) => mediaFor(p)), mediaFor(latePeer)];
html = await render({ q: "W320", cat: "cashew", lang: "vi" });
assert.equal(ids(html).length, 24);
assert.ok(!ids(html).includes("peer-beta"), "The partial-code peer is on a later page");
assert.ok(cardProps.every((card) => card.comparison?.categorySlug === "cashew"), "A peer on a later page enables comparison");
html = await render({ q: "W320", cat: "cashew", lang: "vi", p: "2" });
assert.ok(ids(html).includes("peer-beta"));
rows = [...baseProducts];
media = savedMedia;

// A larger set exercises both independent pagers and verifies that every card
// remains reachable exactly once, with supplier rounds continuing across pages.
for (let i = 1; i <= 17; i++) suppliers.push(supplier(`bulk-supplier-${i}`, `Bulkneedle supplier ${i}`));
const bulk = Array.from({ length: 53 }, (_, i) => product(`bulk-${i + 1}`, `bulk-supplier-${(i % 17) + 1}`, "cashew", `Bulkneedle lot ${String(i + 1).padStart(2, "0")}`));
rows = [...baseProducts, ...bulk];
media = [...media, ...bulk.map((p) => mediaFor(p))];
const firstPage = await render({ q: "Bulkneedle", cat: "cashew", lang: "vi" });
assert.match(firstPage, /<strong[^>]*>53<\/strong> sản phẩm/);
assert.match(firstPage, /<span>Nhà cung cấp<\/span><span[^>]*>17<\/span>/);
assert.match(firstPage, /Trang 1\/3/);
assert.doesNotMatch(firstPage, /Trang 1\/2/, "The inactive supplier pager is not shown");
assert.equal(ids(firstPage).length, 24);
assert.match(firstPage, /q=Bulkneedle&amp;cat=cashew&amp;lang=vi&amp;tab=products&amp;p=2/);
const secondPage = await render({ q: "Bulkneedle", cat: "cashew", lang: "vi", p: "2", s: "2" });
assert.equal(ids(secondPage).length, 24);
assert.match(secondPage, /q=Bulkneedle&amp;cat=cashew&amp;lang=vi&amp;tab=products&amp;p=3&amp;s=2/, "Product paging preserves the supplier page");
const supplierSecondPage = await render({ q: "Bulkneedle", cat: "cashew", lang: "vi", tab: "suppliers", p: "2", s: "2" });
assert.match(supplierSecondPage, /Trang 2\/2/);
assert.match(supplierSecondPage, /q=Bulkneedle&amp;cat=cashew&amp;lang=vi&amp;tab=suppliers&amp;p=2/, "Supplier paging preserves the product page");
assert.equal(supplierCards(supplierSecondPage).length, 5);
assert.equal(ids(supplierSecondPage).length, 0);
const thirdPage = await render({ q: "Bulkneedle", cat: "cashew", lang: "vi", p: "3" });
assert.equal(ids(thirdPage).length, 5);
const bulkPages = [...ids(firstPage), ...ids(secondPage), ...ids(thirdPage)];
assert.deepEqual(new Set(bulkPages), new Set(bulk.map((p) => p.id)), "All product pages contain exactly the matching offers");
const bulkSupplier = new Map(bulk.map((p) => [p.id, p.supplier_id]));
for (let start = 0; start < bulkPages.length; start += 17) {
  const round = bulkPages.slice(start, start + 17).map((id) => bulkSupplier.get(id));
  assert.equal(new Set(round).size, round.length, "A supplier appears at most once per global round, including across pages");
}
assert.deepEqual(ids(await render({ q: "Bulkneedle", cat: "cashew", lang: "vi", p: "2", s: "2" })), ids(secondPage),
  "Repeated requests with unchanged data have the same page order");
const beyond = await render({ q: "Bulkneedle", cat: "cashew", p: "999999", s: "999999" });
assert.equal(ids(beyond).length, 5, "Out-of-range pages clamp to the last page");
assert.match(beyond, /Page 3 of 3/);

// Exercise the real catalogue, unchanged ranking and every search page above
// PostgREST's typical 1,000-row cap. Timing is local/in-memory, not production.
for (let i = 0; i < 125; i++) suppliers.push(supplier(`scale-supplier-${i}`, `Scaleneedle supplier ${i}`));
const large = Array.from({ length: 1025 }, (_, i) => product(`scale-${i}`, `scale-supplier-${i % 125}`, "cashew", `Scaleneedle lot ${String(i).padStart(4, "0")}`));
rows = [...baseProducts, ...large];
media = [...baseProducts.map((p) => mediaFor(p)), ...large.map((p) => mediaFor(p))];
const scaleStarted = performance.now();
const seenPages = [];
for (let p = 1; p <= Math.ceil(large.length / 24); p++) {
  const rendered = await render({ q: "Scaleneedle", cat: "cashew", lang: "vi", p: String(p) });
  assert.match(rendered, /<strong[^>]*>1025<\/strong> sản phẩm/);
  assert.match(rendered, /<span>Nhà cung cấp<\/span><span[^>]*>125<\/span>/);
  assert.equal(counts.products, 1, "Each search shares the product read across suppliers and categories");
  seenPages.push(...ids(rendered));
}
assert.equal(seenPages.length, 1025);
assert.equal(new Set(seenPages).size, 1025, "All pages have distinct offers");
assert.deepEqual(new Set(seenPages), new Set(large.map((p) => p.id)), "Every matching offer is reachable");
const scaleSupplier = new Map(large.map((p) => [p.id, p.supplier_id]));
for (let start = 0; start < seenPages.length; start += 125) {
  const round = seenPages.slice(start, start + 125).map((id) => scaleSupplier.get(id));
  assert.equal(new Set(round).size, round.length, "Large-catalog supplier rounds do not reset at page boundaries");
}
const scaleMs = Math.round(performance.now() - scaleStarted);

// Suppliers have their own independent 12-card pager; test beyond 1,000 too.
suppliers.length = 0;
for (let i = 0; i < 1009; i++) suppliers.push(supplier(`wide-supplier-${i}`, `Wideneedle supplier ${String(i).padStart(4, "0")}`));
const wide = suppliers.map((s, i) => product(`wide-product-${i}`, s.id, "cashew", `Wideneedle lot ${String(i).padStart(4, "0")}`));
rows = wide;
media = wide.map((p) => mediaFor(p));
store.listVerificationsForSuppliers = async () => [];
const supplierStarted = performance.now();
const supplierPages = [];
for (let s = 1; s <= Math.ceil(suppliers.length / 12); s++) {
  const rendered = await render({ q: "Wideneedle", cat: "cashew", lang: "vi", tab: "suppliers", s: String(s) });
  assert.match(rendered, /<strong[^>]*>1009<\/strong> nhà cung cấp/);
  supplierPages.push(...supplierCards(rendered));
}
assert.equal(supplierPages.length, 1009);
assert.equal(new Set(supplierPages).size, 1009, "All supplier pages have distinct suppliers");
assert.deepEqual(new Set(supplierPages), new Set(suppliers.map((s) => s.slug)), "No supplier disappears after the first 1,000");
const supplierMs = Math.round(performance.now() - supplierStarted);

// The real Client Component must submit a shareable GET URL on each change, not
// merely render the SSR fixture's static form. The submit button remains a fallback.
const dom = new JSDOM('<div id="mount"></div>', { url: "https://example.test/search" });
const previousGlobals = { window: globalThis.window, document: globalThis.document,
  FormData: globalThis.FormData, IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT };
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.FormData = dom.window.FormData;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
try {
  const navigations = [];
  const filterForm = load("../components/public/search-filter-form.tsx", {
    react: React,
    "react/jsx-runtime": jsx,
    "next/navigation": { useRouter: () => ({ replace: (url, options) => navigations.push({ url, options }) }) },
  }, { FormData: dom.window.FormData }).SearchFilterForm;
  const root = createRoot(dom.window.document.getElementById("mount"));
  await React.act(async () => root.render(React.createElement(filterForm, {
    applyLabel: "Apply filters", pendingLabel: "Updating…",
    children: React.createElement(React.Fragment, null,
      React.createElement("input", { type: "hidden", name: "q", value: "Alpha Foods", readOnly: true }),
      React.createElement("input", { type: "hidden", name: "tab", value: "products", readOnly: true }),
      React.createElement("select", { name: "moq", defaultValue: "" },
        React.createElement("option", { value: "" }, "Any"), React.createElement("option", { value: "large" }, "Over 5 tons")),
      React.createElement("input", { type: "checkbox", name: "grade", value: "W320" }),
    ),
  })));
  const form = dom.window.document.querySelector("form");
  assert.equal(form.getAttribute("method"), "get");
  assert.equal(form.getAttribute("action"), "/search");
  const moq = form.querySelector("select");
  moq.value = "large";
  await React.act(async () => moq.dispatchEvent(new dom.window.Event("change", { bubbles: true })));
  assert.equal(navigations[0].url, "/search?q=Alpha+Foods&tab=products&moq=large");
  await React.act(async () => form.querySelector('[name="grade"]').click());
  assert.equal(navigations[1].url, "/search?q=Alpha+Foods&tab=products&moq=large&grade=W320");
  assert.equal(navigations[1].options.scroll, false);
  await React.act(async () => form.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })));
  assert.equal(navigations[2].url, navigations[1].url);
  await React.act(async () => root.unmount());
} finally {
  for (const [key, value] of Object.entries(previousGlobals)) {
    if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
  }
  dom.window.close();
}

console.log(`✅ Marketplace search: two tabs, gated supplier galleries, public facets and rounds across categories/pages; 1,025 products / 43 pages (${scaleMs} ms) and 1,009 suppliers / 85 pages (${supplierMs} ms), local in-memory timings only.`);
