#!/usr/bin/env node
// node scripts/check-for-suppliers-static.mjs
//
// /for-suppliers có bản tiếng Anh và tiếng Việt, cả hai dựng sẵn lúc build. Bộ kiểm này khoá:
//   1. Middleware viết lại /for-suppliers → /for-suppliers/render/en và ?lang=vi → /render/vi,
//      bỏ query khác, không đụng POST, và chuyển hướng ai gõ thẳng route nội bộ về URL công khai.
//   2. Route dựng sẵn chỉ có en, vi; trang không đọc phiên, cookie hay searchParams.
//   3. Hai bản có cùng cấu trúc nội dung, metadata có canonical và hreflang, sitemap có bản vi.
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

const langPageRoute = load("lib/public/lang-page-route.ts");
const params = (q) => new URLSearchParams(q);
assert.equal(langPageRoute.langPageRenderTarget("/for-suppliers", params("")), "/for-suppliers/render/en");
assert.equal(langPageRoute.langPageRenderTarget("/for-suppliers/", params("lang=vi&utm_source=zalo")), "/for-suppliers/render/vi");
assert.equal(langPageRoute.langPageRenderTarget("/for-suppliers", params("lang=fr")), "/for-suppliers/render/en");
assert.equal(langPageRoute.langPageRenderTarget("/for-buyers", params("lang=vi")), null);
assert.equal(langPageRoute.publicLangPagePathFor("/for-suppliers/render/vi"), "/for-suppliers");
assert.equal(langPageRoute.publicLangPagePathFor("/for-suppliers"), null);
assert.equal(langPageRoute.publicLangPageUrlFor("/for-suppliers/render/vi"), "/for-suppliers?lang=vi");
assert.equal(langPageRoute.publicLangPageUrlFor("/for-suppliers/render/en"), "/for-suppliers");
assert.equal(langPageRoute.publicLangPageUrlFor("/for-suppliers/render"), "/for-suppliers");

// ---- Middleware ------------------------------------------------------------------------------
const boardRoute = load("lib/public/board-route.ts");
const rfqRoute = load("lib/public/rfq-route.ts");
const productRoute = load("lib/public/product-route.ts");
const categoryRoute = load("lib/public/category-route.ts");
const homeRoute = load("lib/public/home-route.ts", { mocks: {
  "@/lib/public/product-route": productRoute, "@/lib/public/category-route": categoryRoute, "@/lib/public/board-route": boardRoute, "@/lib/public/rfq-route": rfqRoute, "@/lib/public/supplier-route": load("lib/public/supplier-route.ts"), "@/lib/public/lang-page-route": langPageRoute, "@/lib/buyer/account-lang": { BUYER_LANG_COOKIE: { name: "vexim_locale" }, buyerLangStep: () => ({ kind: "none" }) }, "@/lib/buyer/sign-in-route": { buyerSignInRenderTarget: () => null, publicBuyerSignInUrlFor: () => null },
} });
assert.equal(homeRoute.toPublicPathname("/for-suppliers/render/vi"), "/for-suppliers", "Client components see the public path");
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

let res = await middleware(request("/for-suppliers?lang=vi&utm_source=zalo"));
assert.equal(res.kind, "rewrite"); assert.equal(pathOf(res), "/for-suppliers/render/vi", "Vietnamese view gets the prebuilt vi page");
assert.equal(res.headers.get("X-Robots-Tag"), null, "The page stays indexable");
res = await middleware(request("/for-suppliers"));
assert.equal(res.kind, "rewrite"); assert.equal(pathOf(res), "/for-suppliers/render/en");
assert.equal(verified, 0, "No cookie check on a static page");
assert.equal((await middleware(request("/for-suppliers", { method: "POST" }))).kind, "next", "Server Actions are never rewritten");
res = await middleware(request("/for-suppliers/render/vi"));
assert.equal(res.kind, "redirect"); assert.equal(res.status, 308); assert.equal(pathOf(res), "/for-suppliers?lang=vi");

// ---- Pages -----------------------------------------------------------------------------------
const render = read("app/(public)/for-suppliers/render/[lang]/page.tsx");
assert.match(render, /export const dynamicParams = false/);
assert.match(render, /LANG_PAGE_LANGS\.map/);
assert.doesNotMatch(render, /export const (dynamic|revalidate)\s*=/, "Fully static, built once per deploy");
for (const file of ["app/(public)/for-suppliers/page.tsx", "app/(public)/for-suppliers/for-suppliers-content.tsx", "app/(public)/for-suppliers/render/[lang]/page.tsx"]) {
  const src = read(file);
  assert.doesNotMatch(src, /searchParams|cookies\(|headers\(|getSession|getBuyerSession/, `${file} must not read the request`);
}
const content = read("app/(public)/for-suppliers/for-suppliers-content.tsx");
assert.match(content, /lang=\{lang\}/, "Wrapper carries the page language");
assert.match(content, /canonical = lang === "vi" \? "\/for-suppliers\?lang=vi" : "\/for-suppliers"/);
assert.match(content, /languages: \{ en: "\/for-suppliers", vi: "\/for-suppliers\?lang=vi", "x-default": "\/for-suppliers" \}/);
assert.match(read("app/sitemap.ts"), /vi: `\$\{SITE_URL\}\/for-suppliers\?lang=vi`/);

const { FOR_SUPPLIERS_COPY: copy } = load("lib/i18n/for-suppliers.ts");
const shape = (v) => Array.isArray(v) ? v.map(shape) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v;
assert.deepEqual(Object.keys(copy.vi), Object.keys(copy.en));
for (const key of ["benefits", "steps", "needs"]) assert.equal(copy.vi[key].length, copy.en[key].length, `${key}: same count`);
assert.equal(JSON.stringify(shape(copy.vi.benefits).map((b) => Object.keys(b))), JSON.stringify(shape(copy.en.benefits).map((b) => Object.keys(b))));
const viText = JSON.stringify(copy.vi);
assert.doesNotMatch(viText, /xác minh(?! email)|NCC|buyer|[—–]/, "Vietnamese copy follows the house style");
assert.match(viText, /xác thực/);

console.log("✅ /for-suppliers: English and Vietnamese both prebuilt, ?lang=vi gets the vi copy, canonical + hreflang + sitemap.");
