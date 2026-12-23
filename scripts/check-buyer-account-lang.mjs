// Tài khoản người mua theo đúng ngôn ngữ người dùng đang xem (?lang=vi trên URL như cả website).
// node scripts/check-buyer-account-lang.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import * as jsx from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
function load(path, mocks = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    exports, URLSearchParams, console, require: (id) => { assert.ok(id in mocks, `Unexpected ${id}`); return mocks[id]; },
  });
  return exports;
}

const config = load("lib/i18n/config.ts");
const lang = load("lib/buyer/account-lang.ts", { "@/lib/i18n/config": config });
const plain = (v) => JSON.parse(JSON.stringify(v)); // đối tượng tạo trong vm khác prototype
const step = (pathname, query, cookie, method = "GET") => plain(lang.buyerLangStep({ pathname, method, search: new URLSearchParams(query), cookie }));

// 1. ?lang=vi trên tài khoản ghi cookie (lỗi cũ: trang bỏ qua ?lang=vi, hiện toàn tiếng Anh).
assert.deepEqual(step("/buyer/account", "lang=vi", undefined), { kind: "persist", locale: "vi" });
assert.deepEqual(step("/buyer/account", "tab=saved&lang=en", "vi"), { kind: "persist", locale: "en" });
assert.deepEqual(step("/buyer/account/requests/abc", "lang=vi", "vi"), { kind: "none" }, "Cookie đã khớp thì không ghi lại");
assert.deepEqual(step("/sign-in", "lang=vi", "en"), { kind: "persist", locale: "vi" }, "Cửa đăng nhập cũng nhận ?lang");
assert.deepEqual(step("/buyer/sign-in", "lang=vi&next=%2Fbuyer%2Faccount", undefined), { kind: "persist", locale: "vi" });
assert.deepEqual(step("/buyer/account", "lang=fr", "en"), { kind: "none" }, "Ngôn ngữ lạ bị bỏ qua");

// 2. Cookie tiếng Việt mà URL không có ?lang: thêm ?lang=vi, giữ nguyên tham số khác.
assert.deepEqual(step("/buyer/account", "tab=requests", "vi"), { kind: "redirect", search: "?tab=requests&lang=vi" });
assert.deepEqual(step("/buyer/account/messages", "", "vi"), { kind: "redirect", search: "?lang=vi" });
assert.deepEqual(step("/buyer/account", "", "vi", "POST"), { kind: "none" }, "Server Action không bị chuyển hướng");
assert.deepEqual(step("/buyer/account", "", "en"), { kind: "none" });
assert.deepEqual(step("/buyer/sign-in", "", "vi"), { kind: "none" }, "Trang đăng nhập tự đọc cookie, không cần chuyển hướng");
assert.deepEqual(step("/products/cashew", "", "vi"), { kind: "none" }, "Trang công khai không bị đụng tới");
assert.deepEqual(step("/buyers", "lang=vi", "en"), { kind: "none" });

// 3. Link từ trang công khai vào tài khoản luôn mang ngôn ngữ đang xem.
assert.equal(lang.withBuyerLang("/buyer/account", "vi"), "/buyer/account?lang=vi");
assert.equal(lang.withBuyerLang("/buyer/account?tab=saved", "en"), "/buyer/account?tab=saved&lang=en");
assert.equal(lang.withBuyerLang("/buyer/account#x", "vi"), "/buyer/account?lang=vi#x");
assert.equal(lang.withBuyerLang("/sign-in?lang=en", "vi"), "/sign-in?lang=en");

// 4. Middleware dùng đúng các bước trên, và chỉ đổi header Cookie khi vừa đổi ngôn ngữ.
const middleware = read("middleware.ts");
assert.match(middleware, /buyerLangStep\(/);
assert.match(middleware, /finish\(req, signInRewrite, langStep\.locale\)/);
assert.match(middleware, /if \(locale\) requestHeaders\.set\("cookie"/);
const header = read("components/public-header-controls.tsx");
assert.match(header, /params\.set\("lang", targetLang\)/, "Đổi sang English trên tài khoản phải ghi rõ ?lang=en");
for (const file of ["components/public-sign-in-link.tsx", "components/public/mobile-tab-bar.tsx"]) {
  assert.doesNotMatch(read(file), /href="\/buyer\/account/, `${file}: link vào tài khoản phải mang ngôn ngữ`);
}

// 5. Phần giới thiệu nhà cung cấp và trang lỗi có bản tiếng Việt, không còn chữ tiếng Anh viết cứng.
const { buyerIntroMessages, introCategoryName } = load("lib/i18n/buyer-introductions.ts");
const keys = (o, p = "") => Object.entries(o).flatMap(([k, v]) => typeof v === "string" ? [p + k] : keys(v, `${p}${k}.`));
assert.deepEqual(plain(keys(buyerIntroMessages.vi)), plain(keys(buyerIntroMessages.en)));
for (const locale of ["en", "vi"]) {
  for (const key of keys(buyerIntroMessages[locale])) {
    const value = key.split(".").reduce((o, k) => o[k], buyerIntroMessages[locale]);
    assert.ok(value.trim(), `${locale}.${key} trống`);
    assert.doesNotMatch(value, /—/, `${locale}.${key}: không dùng gạch dài`);
  }
}
assert.equal(introCategoryName({ name: "Cashew", nameVi: "Hạt điều" }, "vi"), "Hạt điều");
assert.equal(introCategoryName({ name: "Cashew" }, "vi"), "Cashew");
assert.equal(introCategoryName({ name: "Cashew", nameVi: "Hạt điều" }, "en"), "Cashew");
const intro = read("components/buyer-introductions.tsx");
for (const text of ["Supplier introductions</h2>", "What do you source?", "Send me supplier introductions", "Yes, send me", "Could not save"]) {
  assert.ok(!intro.includes(text), `Còn chữ tiếng Anh viết cứng: ${text}`);
}

const { fill } = load("lib/i18n/format.ts");
const noOp = () => null;
const mocks = {
  "react/jsx-runtime": jsx,
  "next/link": { default: ({ children, prefetch, ...props }) => React.createElement("a", props, children) },
  "next/navigation": { useRouter: () => ({ refresh() {} }) },
  react: { useState: (v) => [v, () => {}], useTransition: () => [false, () => {}], useRef: (v) => ({ current: v }), useEffect: () => {} },
  "lucide-react": new Proxy({}, { get: () => noOp }),
  "@/app/(public)/buyer/introductions/actions": {},
  "@/lib/i18n/format": { fill },
  "@/lib/i18n/buyer-introductions": { buyerIntroMessages },
};
const components = load("components/buyer-introductions.tsx", mocks);
const categories = [{ id: "a", slug: "cashew", name: "Hạt điều" }];
const vi = buyerIntroMessages.vi;
const account = renderToStaticMarkup(React.createElement(components.IntroAccountCard, { categories, optIn: true, initial: ["a"], locale: "vi" }));
for (const text of [vi.title, vi.productsYouSource, vi.twice, vi.weekly, vi.save, vi.howOften, "Hạt điều"]) assert.ok(account.includes(text), text);
const onboarding = renderToStaticMarkup(React.createElement(components.IntroOnboardingCard, { categories, initial: [], locale: "vi" }));
for (const text of [vi.onboardingTitle, vi.sendMe, vi.skip]) assert.ok(onboarding.includes(text), text);
const prompt = renderToStaticMarkup(React.createElement(components.IntroPrompt, { category: categories[0], source: "rfq", locale: "vi" }));
assert.ok(prompt.includes(fill(vi.promptRfq, { category: "Hạt điều" })));
const english = renderToStaticMarkup(React.createElement(components.IntroAccountCard, { categories, optIn: true, initial: ["a"] }));
assert.ok(english.includes("Supplier introductions"), "Mặc định vẫn là tiếng Anh");

// 6. Đổi tab bằng tiếng Việt không qua chuyển hướng: link trong tài khoản mang sẵn ?lang=vi.
assert.equal(lang.accountLink("/buyer/account?tab=saved", "vi"), "/buyer/account?tab=saved&lang=vi");
assert.equal(lang.accountLink("/buyer/account?tab=saved", "en"), "/buyer/account?tab=saved");
assert.match(read("components/buyer-account-nav.tsx"), /href=\{buyerAccountHref\(id, vi\)\}/);
for (const file of ["app/(public)/buyer/account/page.tsx", "components/buyer-enquiry-detail.tsx", "app/(public)/buyer/account/requests/[id]/offers/[matchId]/page.tsx"]) {
  assert.match(read(file), /accountLink\(/, `${file}: link trong tài khoản giữ ngôn ngữ`);
}

// 7. Khối gợi ý: danh sách công khai theo danh mục cache dùng chung; chỉ khoá theo slug, không theo người mua.
const cache = read("lib/public/category-products-cache.ts");
assert.match(cache, /unstable_cache\(\s*async \(slug: string\)/);
assert.match(cache, /tags: \["public-catalog"\]/);
assert.doesNotMatch(cache, /getBuyerSession|cookies\(|\.email\b/, "Cache dùng chung không đọc dữ liệu người mua");
assert.match(read("app/(public)/buyer/account/page.tsx"), /cachedCategoryProducts\(category\.slug\)/);

const unavailable = read("components/buyer-enquiry-unavailable.tsx");
assert.match(unavailable, /getLocale\(\)/);
for (const page of ["app/(public)/buyer/account/page.tsx", "app/(public)/buyer/account/messages/page.tsx", "app/(public)/buyer/account/requests/[id]/page.tsx", "app/(public)/buyer/account/requests/[id]/offers/[matchId]/page.tsx", "app/(public)/buyer/introductions/page.tsx"]) {
  assert.match(read(page), /generateMetadata/, `${page}: tiêu đề tab theo ngôn ngữ`);
}
// 8. Phía người mua không dùng thuật ngữ RFQ (17/12/2026): "Yêu cầu mua hàng" (đăng lên bảng) và
// "Hỏi giá nhà cung cấp" (gửi một nhà cung cấp tự chọn). Phía nhà cung cấp vẫn giữ chữ RFQ.
const buyerFiles = ["app/(public)/buyer/account/page.tsx", "components/buyer-account-nav.tsx", "components/buyer-enquiry-detail.tsx",
  "app/(public)/buyer/account/requests/[id]/offers/[matchId]/page.tsx", "lib/i18n/buyer-auth.ts", "lib/email/buyer-auth.ts", "app/(public)/how-it-works/page.tsx"];
for (const file of buyerFiles) {
  assert.doesNotMatch(read(file), /["`][^"`\n]*\b(?:RFQ chung|RFQ trực tiếp|RFQ đích danh|[Oo]pen RFQs?|[Dd]irect RFQs?|RFQs sent|RFQ đã gửi)\b[^"`\n]*["`]/, `${file}: còn thuật ngữ RFQ phía người mua`);
}
assert.match(read("app/(public)/buyer/account/page.tsx"), /"Gửi yêu cầu mua hàng" : "Post a buying request"/);
assert.match(read("components/buyer-account-nav.tsx"), /"Hỏi giá nhà cung cấp" : "Quote requests"/);

console.log("✅ Tài khoản người mua theo ?lang=vi, giữ ngôn ngữ khi chuyển trang, và phần giới thiệu nhà cung cấp có bản tiếng Việt.");
