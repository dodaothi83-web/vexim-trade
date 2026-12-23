#!/usr/bin/env node
// node scripts/check-rfq-static.mjs
//
// Form /rfq không có tham số nội dung phục vụ từ CDN (bản dựng sẵn /rfq/render). Bộ kiểm này khoá:
//   1. Middleware viết lại /rfq (kể cả ?lang=, utm_*) sang /rfq/render, giữ bản động khi có tham số
//      sản phẩm/nhà cung cấp, không đụng POST, chuyển hướng ai gõ thẳng route nội bộ, và vẫn noindex.
//   2. Bản dựng sẵn không đọc phiên; form lấy email từ phiên phía trình duyệt và utm từ URL trình duyệt.
//   3. Không còn force-dynamic; mọi chỗ làm mới /rfq dùng revalidateRfqForm().
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

function load(file, { env = {}, mocks = {} } = {}) {
  const mod = { exports: {} };
  const code = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, {
    module: mod, exports: mod.exports, process: { env }, console: { warn() {}, error() {}, log() {} },
    URL, Headers, Promise, Error, JSON,
    require: (key) => {
      if (key === "server-only") return {};
      assert.ok(key in mocks, `Unexpected import ${key} in ${file}`);
      return mocks[key];
    },
  }, { filename: file });
  return mod.exports;
}

const boardRoute = load("lib/public/board-route.ts");
const rfqRoute = load("lib/public/rfq-route.ts");
const langPageRoute = load("lib/public/lang-page-route.ts");
const params = (q) => new URLSearchParams(q);
assert.equal(rfqRoute.rfqRenderTarget("/rfq", params("")), "/rfq/render");
assert.equal(rfqRoute.rfqRenderTarget("/rfq/", params("utm_source=ads&gclid=1")), "/rfq/render");
assert.equal(rfqRoute.rfqRenderTarget("/rfq/", params("lang=vi&utm_source=ads&gclid=1")), "/rfq/render/vi", "?lang=vi gets the Vietnamese prebuilt form");
assert.equal(rfqRoute.rfqRenderTarget("/rfq", params("lang=fr")), "/rfq/render", "Unknown lang falls back to English");
for (const key of ["category", "product", "product_id", "grade", "suppliers", "sample", "intent", "similar"]) {
  assert.equal(rfqRoute.rfqRenderTarget("/rfq", params(`${key}=x`)), null, `?${key}= stays dynamic`);
}
assert.equal(rfqRoute.rfqRenderTarget("/rfq", params("category=%20")), "/rfq/render", "Blank params are the plain form");
assert.equal(rfqRoute.rfqRenderTarget("/rfq/status/abc", params("")), null, "Status pages are untouched");
assert.equal(rfqRoute.publicRfqPathFor("/rfq/render"), "/rfq");
assert.equal(rfqRoute.publicRfqPathFor("/rfq/render/"), "/rfq");
assert.equal(rfqRoute.publicRfqPathFor("/rfq/render/vi"), "/rfq", "Client components see the bare public path");
assert.equal(rfqRoute.publicRfqUrlFor("/rfq/render/vi"), "/rfq?lang=vi", "Typed internal Vietnamese path redirects with lang");
assert.equal(rfqRoute.publicRfqUrlFor("/rfq/render"), "/rfq");
assert.equal(rfqRoute.publicRfqPathFor("/rfq"), null);
assert.equal(rfqRoute.publicRfqPathFor("/rfq/status/abc"), null);

// ---- Middleware ------------------------------------------------------------------------------
const productRoute = load("lib/public/product-route.ts");
const categoryRoute = load("lib/public/category-route.ts");
const homeRoute = load("lib/public/home-route.ts", { mocks: {
  "@/lib/public/product-route": productRoute, "@/lib/public/category-route": categoryRoute, "@/lib/public/board-route": boardRoute, "@/lib/public/rfq-route": rfqRoute, "@/lib/public/supplier-route": load("lib/public/supplier-route.ts"), "@/lib/public/lang-page-route": langPageRoute, "@/lib/buyer/account-lang": { BUYER_LANG_COOKIE: { name: "vexim_locale" }, buyerLangStep: () => ({ kind: "none" }) }, "@/lib/buyer/sign-in-route": { buyerSignInRenderTarget: () => null, publicBuyerSignInUrlFor: () => null },
} });
assert.equal(homeRoute.toPublicPathname("/rfq/render"), "/rfq", "Client components see the public path");
const NextResponse = {
  next: () => ({ kind: "next", headers: new Headers() }),
  rewrite: (url) => ({ kind: "rewrite", url: String(url), headers: new Headers() }),
  redirect: (url, status = 307) => ({ kind: "redirect", url: String(url), status, headers: new Headers() }),
};
let verified = 0;
const { middleware } = load("middleware.ts", {
  env: { PUBLIC_SITE_INDEXABLE: "true", VERCEL_ENV: "production" },
  mocks: {
    "next/server": { NextResponse },
    "@/lib/auth/session-token-edge": { verifySessionTokenEdge: async () => { verified += 1; return { uid: "u" }; } },
    "@/lib/public/home-route": homeRoute,
    "@/lib/public/product-route": productRoute,
    "@/lib/public/category-route": categoryRoute,
    "@/lib/public/board-route": boardRoute,
    "@/lib/public/rfq-route": rfqRoute, "@/lib/public/supplier-route": load("lib/public/supplier-route.ts"), "@/lib/public/lang-page-route": langPageRoute, "@/lib/buyer/account-lang": { BUYER_LANG_COOKIE: { name: "vexim_locale" }, buyerLangStep: () => ({ kind: "none" }) }, "@/lib/buyer/sign-in-route": { buyerSignInRenderTarget: () => null, publicBuyerSignInUrlFor: () => null },
  },
});
function request(url, { method = "GET", cookie } = {}) {
  const nextUrl = new URL(url, "https://www.veximtrade.com");
  nextUrl.clone = () => new URL(nextUrl);
  return {
    method, url: nextUrl.toString(), nextUrl, headers: new Headers({ host: "www.veximtrade.com" }),
    cookies: { get: (name) => (name === "vxt_session" && cookie ? { value: cookie } : undefined) },
  };
}
const pathOf = (res) => { const u = new URL(res.url); return u.pathname + u.search; };

let res = await middleware(request("/rfq?utm_source=zalo"));
assert.equal(res.kind, "rewrite"); assert.equal(pathOf(res), "/rfq/render", "Plain form gets the prebuilt page, query dropped");
res = await middleware(request("/rfq?utm_source=zalo&lang=vi"));
assert.equal(res.kind, "rewrite"); assert.equal(pathOf(res), "/rfq/render/vi", "Vietnamese plain form gets its own prebuilt page");
assert.equal(res.headers.get("X-Robots-Tag"), "noindex, nofollow", "The form stays noindex");
res = await middleware(request("/rfq", { cookie: "signed-in" }));
assert.equal(res.kind, "rewrite"); assert.equal(verified, 0, "No cookie check on the form");
assert.equal((await middleware(request("/rfq?category=cashew-kernels&suppliers=s1"))).kind, "next", "Direct RFQ stays dynamic");
assert.equal((await middleware(request("/rfq", { method: "POST" }))).kind, "next", "Server Actions are never rewritten");
assert.equal((await middleware(request("/rfq/status/tok"))).kind, "next");
res = await middleware(request("/rfq/render"));
assert.equal(res.kind, "redirect"); assert.equal(res.status, 308); assert.equal(pathOf(res), "/rfq");
res = await middleware(request("/rfq/render/vi"));
assert.equal(res.kind, "redirect"); assert.equal(res.status, 308); assert.equal(pathOf(res), "/rfq?lang=vi");

const page = read("app/(public)/rfq/page.tsx");
assert.doesNotMatch(page, /export const dynamic\s*=/, "The form page is not force-dynamic");
assert.match(page, /isPrebuiltRfqRender\(\) \? null : await getBuyerSession\(\)/, "Prebuilt form never reads the buyer session");
assert.doesNotMatch(page, /cookies\(|headers\(|getSession\(/);
const render = read("app/(public)/rfq/render/page.tsx");
assert.match(render, /export const revalidate = 3600;/);
assert.match(render, /enablePrebuiltRfqRender\(\)/);
assert.match(render, /searchParams=\{Promise\.resolve\(\{\}\)\}/, "Prebuilt form has no content params");
const renderVi = read("app/(public)/rfq/render/vi/page.tsx");
assert.match(renderVi, /export const revalidate = 3600;/);
assert.match(renderVi, /enablePrebuiltRfqRender\(\)/);
assert.match(renderVi, /searchParams=\{Promise\.resolve\(\{ lang: "vi" \}\)\}/, "Vietnamese prebuilt form passes only the language");
assert.match(read("lib/public/revalidate-rfq.ts"), /revalidatePath\(RFQ_RENDER_PATH_VI\)/, "Refreshing the form clears the Vietnamese copy too");
const form = read("app/(public)/rfq/rfq-form.tsx");
assert.doesNotMatch(form, /useSearchParams\(\)|import \{[^}]*useSearchParams/, "useSearchParams would force client rendering of the prebuilt form");
assert.match(form, /usePublicSession\(\)/, "Signed-in email comes from the browser session");
assert.match(form, /new URLSearchParams\(window\.location\.search\)/, "utm_* read from the browser URL");

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}
const root = new URL("..", import.meta.url).pathname;
for (const file of [...walk(path.join(root, "app")), ...walk(path.join(root, "lib"))]) {
  const rel = path.relative(root, file);
  if (rel === "lib/public/revalidate-rfq.ts") continue;
  assert.doesNotMatch(fs.readFileSync(file, "utf8"), /revalidatePath\(\s*["'`]\/rfq["'`]/, `${rel}: use revalidateRfqForm()`);
}
for (const file of ["app/crm/categories/publication-actions.ts", "app/crm/categories/reorder-actions.ts", "app/crm/settings/quantity-pricing/actions.ts", "app/supplier/portal/product-actions.ts"]) {
  assert.match(read(file), /revalidateRfqForm\(\)/, `${file} refreshes the prebuilt form`);
}

console.log("check-rfq-static: ok");
