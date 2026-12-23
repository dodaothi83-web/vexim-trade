#!/usr/bin/env node
// node scripts/check-buyer-sign-in-static.mjs
//
// Trang đăng nhập người mua /buyer/sign-in phục vụ từ CDN (bản dựng sẵn /buyer/sign-in/render/<lang>).
// Bộ kiểm này khoá:
//   1. Middleware viết lại lượt vào thông thường (kể cả ?next=, ?lang=, utm_*) sang bản dựng sẵn đúng
//      ngôn ngữ; giữ bản động khi có cookie phiên người mua, ?error=, ?oauth= hoặc POST (Server Action);
//      chuyển hướng ai gõ thẳng route nội bộ; vẫn noindex.
//   2. Bản dựng sẵn không đọc cookie/phiên và không nhúng ?next= vào HTML chung.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

function load(file, mocks = {}, env = {}) {
  const mod = { exports: {} };
  const code = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, {
    module: mod, exports: mod.exports, process: { env }, console, URL, URLSearchParams, Headers, Promise, Error, JSON,
    require: (key) => {
      if (key === "server-only") return {};
      assert.ok(key in mocks, `Unexpected import ${key} in ${file}`);
      return mocks[key];
    },
  }, { filename: file });
  return mod.exports;
}

const config = load("lib/i18n/config.ts");
const route = load("lib/buyer/sign-in-route.ts", { "@/lib/i18n/config": config });
const accountLang = load("lib/buyer/account-lang.ts", { "@/lib/i18n/config": config });

// ---- Quy tắc chọn bản ------------------------------------------------------------------------
const target = (q, { cookie, buyer, method = "GET", pathname = "/buyer/sign-in" } = {}) =>
  route.buyerSignInRenderTarget({ pathname, method, search: new URLSearchParams(q), localeCookie: cookie, buyerSession: buyer });
assert.equal(target(""), "/buyer/sign-in/render/en", "Default is English");
assert.equal(target("", { cookie: "vi" }), "/buyer/sign-in/render/vi", "Language cookie picks the Vietnamese copy");
assert.equal(target("lang=en", { cookie: "vi" }), "/buyer/sign-in/render/en", "?lang wins over the cookie");
assert.equal(target("lang=fr", { cookie: "xx" }), "/buyer/sign-in/render/en", "Unknown values fall back to English");
assert.equal(target("next=%2Frfq%3Fcategory%3Dcashew&utm_source=ads"), "/buyer/sign-in/render/en", "?next= still gets the prebuilt page");
assert.equal(target("", { pathname: "/buyer/sign-in/" }), "/buyer/sign-in/render/en");
assert.equal(target("", { buyer: "signed.token" }), null, "Buyer session cookie keeps the dynamic page (it redirects signed-in buyers)");
assert.equal(target("", { buyer: "" }), "/buyer/sign-in/render/en", "Signed-out (empty) cookie is no session");
assert.equal(target("error=used"), null, "Email link errors stay dynamic");
assert.equal(target("oauth=cancelled"), null, "Google errors stay dynamic");
assert.equal(target("error=%20"), "/buyer/sign-in/render/en", "Blank params are the plain page");
assert.equal(target("", { method: "POST" }), null, "Server Actions are never rewritten");
assert.equal(target("", { pathname: "/buyer/sign-in/verify" }), null, "Email link route is untouched");
assert.equal(target("", { pathname: "/buyer/account" }), null);
assert.equal(route.publicBuyerSignInUrlFor("/buyer/sign-in/render/vi"), "/buyer/sign-in?lang=vi");
assert.equal(route.publicBuyerSignInUrlFor("/buyer/sign-in/render/en"), "/buyer/sign-in");
assert.equal(route.publicBuyerSignInUrlFor("/buyer/sign-in/render"), "/buyer/sign-in");
assert.equal(route.publicBuyerSignInUrlFor("/buyer/sign-in"), null);
assert.equal(route.publicBuyerSignInUrlFor("/buyer/sign-in/verify"), null);

// ---- Middleware ------------------------------------------------------------------------------
const NextResponse = {
  next: () => ({ kind: "next", headers: new Headers(), cookies: { set() {} } }),
  rewrite: (url) => { const res = { kind: "rewrite", url: String(url), headers: new Headers(), saved: null }; res.cookies = { set: (c) => { res.saved = c; } }; return res; },
  redirect: (url, status = 307) => ({ kind: "redirect", url: String(url), status, headers: new Headers() }),
};
const none = () => null;
const { middleware } = load("middleware.ts", {
  "next/server": { NextResponse },
  "@/lib/auth/session-token-edge": { verifySessionTokenEdge: async () => null },
  "@/lib/public/home-route": { homeRenderPath: () => "/home-render/en", publicHomeUrlFor: none },
  "@/lib/public/product-route": { productRenderTarget: none, publicProductRenderUrlFor: none, publicProductUrlFor: none, staffProductViewPath: none },
  "@/lib/public/category-route": { categoryRenderTarget: none, publicCategoryUrlFor: none },
  "@/lib/public/board-route": { boardRenderTarget: none, publicBoardUrlFor: none },
  "@/lib/public/rfq-route": { publicRfqUrlFor: none, rfqRenderTarget: none },
  "@/lib/public/supplier-route": { publicSupplierUrlFor: none, supplierRenderTarget: none },
  "@/lib/public/lang-page-route": { langPageRenderTarget: none, publicLangPageUrlFor: none },
  "@/lib/buyer/account-lang": accountLang,
  "@/lib/buyer/sign-in-route": route,
}, { PUBLIC_SITE_INDEXABLE: "true", VERCEL_ENV: "production" });

function request(url, { method = "GET", cookies = {} } = {}) {
  const nextUrl = new URL(url, "https://www.veximtrade.com");
  nextUrl.clone = () => new URL(nextUrl);
  const cookieHeader = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ");
  return {
    method, url: nextUrl.toString(), nextUrl, headers: new Headers({ host: "www.veximtrade.com", cookie: cookieHeader }),
    cookies: { get: (name) => (name in cookies ? { value: cookies[name] } : undefined) },
  };
}
const pathOf = (res) => { const u = new URL(res.url); return u.pathname + u.search; };

let res = await middleware(request("/buyer/sign-in?next=%2Fproducts%2Fx&utm_source=zalo"));
assert.equal(res.kind, "rewrite"); assert.equal(pathOf(res), "/buyer/sign-in/render/en", "Query dropped so every visit shares one cached copy");
assert.equal(res.headers.get("X-Robots-Tag"), "noindex, nofollow", "Sign-in stays noindex");
res = await middleware(request("/buyer/sign-in", { cookies: { vexim_locale: "vi" } }));
assert.equal(pathOf(res), "/buyer/sign-in/render/vi", "Cookie language gets the Vietnamese copy");
res = await middleware(request("/buyer/sign-in?lang=vi&next=%2Frfq", { cookies: { vexim_locale: "en" } }));
assert.equal(res.kind, "rewrite"); assert.equal(pathOf(res), "/buyer/sign-in/render/vi", "?lang=vi switches language and still gets the prebuilt page");
assert.equal(res.saved?.value, "vi", "…and the language cookie is saved for later pages");
assert.equal((await middleware(request("/buyer/sign-in", { cookies: { vxt_buyer: "tok" } }))).kind, "next", "Signed-in buyers get the dynamic page (redirect)");
assert.equal((await middleware(request("/buyer/sign-in?error=expired"))).kind, "next");
assert.equal((await middleware(request("/buyer/sign-in?oauth=failed"))).kind, "next");
assert.equal((await middleware(request("/buyer/sign-in", { method: "POST" }))).kind, "next", "Server Actions run on the real route");
res = await middleware(request("/buyer/sign-in/render/vi"));
assert.equal(res.kind, "redirect"); assert.equal(res.status, 308); assert.equal(pathOf(res), "/buyer/sign-in?lang=vi");
res = await middleware(request("/buyer/sign-in/render/en?lang=vi"));
assert.equal(res.kind, "redirect", "Internal path redirects even with ?lang");

const middlewareSource = read("middleware.ts");
assert.match(middlewareSource, /const BUYER_COOKIE = "vxt_buyer";/);
assert.match(read("lib/auth/buyer-session.ts"), /BUYER_SESSION_COOKIE = "vxt_buyer"/, "Middleware reads the real buyer cookie name");

// ---- Trang -----------------------------------------------------------------------------------
const page = read("app/(auth)/buyer/sign-in/page.tsx");
assert.match(page, /!prebuilt && await getBuyerSession\(\)/, "Prebuilt page never reads the buyer session");
assert.match(page, /UrlNextBuyerSignInForm/);
const render = read("app/(auth)/buyer/sign-in/render/[lang]/page.tsx");
assert.match(render, /setRenderLocale\(locale\)/, "Language comes from the path, not cookies()");
assert.match(render, /enablePrebuiltBuyerSignInRender\(\)/);
assert.match(render, /searchParams=\{Promise\.resolve\(\{\}\)\}/, "Prebuilt page has no search params");
assert.match(render, /dynamicParams = false/);
assert.match(render, /index: false/, "Prebuilt page is noindex too");
assert.doesNotMatch(render, /cookies\(|headers\(|getBuyerSession/);
const urlNext = read("components/buyer-sign-in-url-next.tsx");
assert.doesNotMatch(urlNext, /useSearchParams\(\)\s*[;,)]|import \{[^}]*useSearchParams/, "useSearchParams would force client rendering of the prebuilt page");
assert.match(urlNext, /safeNextPath\(/, "Return path from the URL is still filtered");

console.log("✅ Đăng nhập người mua: lượt vào thông thường nhận bản dựng sẵn theo ngôn ngữ, phiên/lỗi giữ bản động.");
