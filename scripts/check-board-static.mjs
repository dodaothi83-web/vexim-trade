#!/usr/bin/env node
// node scripts/check-board-static.mjs
//
// Trang /buying-requests phục vụ từ CDN (bản dựng sẵn theo ngôn ngữ). Bộ kiểm này khoá:
//   1. Middleware viết lại /buying-requests và ?lang=vi sang /buying-requests/render/en|vi, bỏ query
//      thừa, giữ bản động khi lọc ?cat=, không đụng POST, và chuyển hướng ai gõ thẳng route nội bộ.
//   2. Trang không còn "force-dynamic"; route dựng sẵn có revalidate 5 phút và không đọc phiên.
//   3. Không còn revalidatePath("/buying-requests") đơn lẻ (sẽ bỏ sót bản dựng sẵn); các thao tác
//      đổi bài hoặc suất đều gọi revalidatePublicBoard().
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

// ---- Đường dẫn -------------------------------------------------------------------------------
const boardRoute = load("lib/public/board-route.ts");
const rfqRoute = load("lib/public/rfq-route.ts");
const langPageRoute = load("lib/public/lang-page-route.ts");
const params = (q) => new URLSearchParams(q);
assert.equal(boardRoute.boardRenderTarget("/buying-requests", params("")), "/buying-requests/render/en");
assert.equal(boardRoute.boardRenderTarget("/buying-requests/", params("")), "/buying-requests/render/en");
assert.equal(boardRoute.boardRenderTarget("/buying-requests", params("lang=vi")), "/buying-requests/render/vi");
assert.equal(boardRoute.boardRenderTarget("/buying-requests", params("lang=fr&utm_source=x")), "/buying-requests/render/en");
assert.equal(boardRoute.boardRenderTarget("/buying-requests", params("cat=coffee")), null, "Category filter stays dynamic");
assert.equal(boardRoute.boardRenderTarget("/buying-requests", params("cat=%20")), "/buying-requests/render/en", "Blank filter is the plain board");
assert.equal(boardRoute.boardRenderTarget("/buying-requests-x", params("")), null);
assert.equal(boardRoute.publicBoardUrlFor("/buying-requests/render/vi"), "/buying-requests?lang=vi");
assert.equal(boardRoute.publicBoardUrlFor("/buying-requests/render/en/"), "/buying-requests");
assert.equal(boardRoute.publicBoardUrlFor("/buying-requests/render"), "/buying-requests");
assert.equal(boardRoute.publicBoardUrlFor("/buying-requests"), null);
assert.equal(boardRoute.publicBoardPathFor("/buying-requests/render/vi"), "/buying-requests");

// ---- Middleware ------------------------------------------------------------------------------
const productRoute = load("lib/public/product-route.ts");
const categoryRoute = load("lib/public/category-route.ts");
const homeRoute = load("lib/public/home-route.ts", { mocks: {
  "@/lib/public/product-route": productRoute, "@/lib/public/category-route": categoryRoute, "@/lib/public/board-route": boardRoute, "@/lib/public/rfq-route": rfqRoute, "@/lib/public/supplier-route": load("lib/public/supplier-route.ts"), "@/lib/public/lang-page-route": langPageRoute, "@/lib/buyer/account-lang": { BUYER_LANG_COOKIE: { name: "vexim_locale" }, buyerLangStep: () => ({ kind: "none" }) }, "@/lib/buyer/sign-in-route": { buyerSignInRenderTarget: () => null, publicBuyerSignInUrlFor: () => null },
} });
assert.equal(homeRoute.toPublicPathname("/buying-requests/render/vi"), "/buying-requests", "Client components see the public path");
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

let res = await middleware(request("/buying-requests"));
assert.equal(res.kind, "rewrite"); assert.equal(pathOf(res), "/buying-requests/render/en", "Visitors get the prebuilt English board");
res = await middleware(request("/buying-requests?lang=vi&utm_source=zalo"));
assert.equal(res.kind, "rewrite"); assert.equal(pathOf(res), "/buying-requests/render/vi", "?lang=vi gets the prebuilt Vietnamese board, query dropped");
res = await middleware(request("/buying-requests", { cookie: "signed-in" }));
assert.equal(res.kind, "rewrite", "Signed-in suppliers see the same public page"); assert.equal(verified, 0, "No cookie check on the board");
assert.equal((await middleware(request("/buying-requests?cat=coffee"))).kind, "next", "Filtered board stays dynamic");
assert.equal((await middleware(request("/buying-requests", { method: "POST" }))).kind, "next", "POST is never rewritten");
res = await middleware(request("/buying-requests/render/vi"));
assert.equal(res.kind, "redirect"); assert.equal(res.status, 308); assert.equal(pathOf(res), "/buying-requests?lang=vi");
assert.equal(res.headers.get("X-Robots-Tag"), null);
res = await middleware(request("/buying-requests"));
assert.equal(res.headers.get("X-Robots-Tag"), null, "Board stays indexable on production");

// ---- Trang và route dựng sẵn -----------------------------------------------------------------
const page = read("app/(public)/buying-requests/page.tsx");
assert.doesNotMatch(page, /export const dynamic\s*=/, "The board page is not force-dynamic");
assert.doesNotMatch(page, /cookies\(|headers\(|getSession|buyerSession/, "The board page never reads the session");
assert.match(page, /isPrebuiltBoardRender\(\)/, "Prebuilt render does not cache the error notice");
const render = read("app/(public)/buying-requests/render/[lang]/page.tsx");
assert.match(render, /export const revalidate = 300;/, "Prebuilt board refreshes every 5 minutes");
assert.match(render, /enablePrebuiltBoardRender\(\)/);
assert.doesNotMatch(render, /export const dynamic\s*=/);

// ---- Làm mới cache ----------------------------------------------------------------------------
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
  if (rel === "lib/public/revalidate-board.ts") continue;
  assert.doesNotMatch(fs.readFileSync(file, "utf8"), /revalidatePath\(\s*["'`]\/buying-requests/, `${rel}: use revalidatePublicBoard()`);
}
// Mẫu "[lang]" không ghi nhóm route, ví dụ (public), thì không khớp thẻ cache nào và Next không báo lỗi.
for (const file of [...walk(path.join(root, "app")), ...walk(path.join(root, "lib"))]) {
  assert.doesNotMatch(
    fs.readFileSync(file, "utf8"), /revalidatePath\(\s*(["'`])(?:(?!\1)[^(])*\/\[\w+\](?:(?!\1).)*\1\s*,/,
    `${path.relative(root, file)}: revalidate literal prebuilt paths, a pattern without its route group clears nothing`,
  );
}
const helper = read("lib/public/revalidate-board.ts");
assert.match(helper, /for \(const lang of BOARD_RENDER_LANGS\) revalidatePath\(boardRenderPath\(lang\)\);/, "Helper clears the prebuilt board");
assert.match(helper, /revalidateHomeShell\(\)/, "Helper also refreshes the home 'new requests' section");
for (const [file, count] of [
  // Đăng bài (Vexim), mở RFQ (nhà cung cấp). Người mua không còn chọn báo giá (17/12/2026);
  // người mua xác nhận hoặc gỡ RFQ Vexim nhập thì nhãn và bài trên bảng đổi (25/12/2026).
  ["app/crm/rfqs/[id]/board-actions.ts", 1],
  ["app/supplier/portal/board/actions.ts", 1],
  ["app/(public)/buyer/account/requests/[id]/actions.ts", 1],
]) {
  assert.equal((read(file).match(/revalidatePublicBoard\(\)/g) ?? []).length, count, `${file} refreshes the public board`);
}

console.log("check-board-static: ok");
