// node scripts/check-rfq-board.mjs
// Bảng "Yêu cầu mua hàng": chỉ RFQ chung có đồng ý của người mua; bài là bản sao ẩn danh do Vexim duyệt;
// không lộ liên hệ; thứ tự chỉ theo ngày đăng; quan tâm/câu hỏi riêng tư; email tối đa 1 thư/ngày.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as buyerLabelsModule from "../lib/rfq/buyer-labels.ts";

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
function load(file, mocks) {
  const mod = { exports: {} };
  vm.runInNewContext(ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: mod, exports: mod.exports, Date, Number, Set, Map, Math, RegExp, console,
      require: (id) => { assert.ok(id in mocks, `Unexpected ${id} in ${file}`); return mocks[id]; } });
  return mod.exports;
}

const channel = load("lib/rfq/channel.ts", {});
const contact = load("lib/rfq/buyer-contact.ts", {});
const summary = load("lib/buyer/request-summary.ts", {});
const countries = load("lib/countries.ts", {});
const publicCountry = load("lib/public/country.ts", { "@/lib/countries": countries });
const board = load("lib/rfq/board.ts", { "@/lib/rfq/channel": channel, "@/lib/rfq/buyer-contact": contact, "@/lib/buyer/request-summary": summary, "@/lib/countries": countries, "@/lib/public/country": publicCountry, "@/lib/rfq/buyer-labels": buyerLabelsModule });
const contactLib = load("lib/rfq/buyer-contact.ts", {});
const slotsLib = load("lib/rfq/slots.ts", {});
const feed = load("lib/rfq/board-feed.ts", { "@/lib/rfq/board": board, "@/lib/rfq/buyer-contact": contactLib, "@/lib/rfq/slots": slotsLib });

// Điều kiện đăng
const OPEN = { buyer_contact_policy_version: "rfq_open_v1" };
const general = { source_page: "/rfq", specs: { ...OPEN }, preferred_supplier_ids: [], source_product_id: null, status: "new", spam_score: 0 };
assert.equal(board.rfqBoardEligible(general), true);
assert.equal(board.rfqBoardEligible({ ...general, specs: {} }), false, "RFQ cũ không theo chính sách RFQ chung thì không đăng");
assert.equal(board.rfqBoardEligible({ ...general, specs: { ...OPEN, board_opt_in: false } }), true, "Không còn ô chọn: mọi RFQ chung đều lên bảng sau khi duyệt");
assert.equal(board.rfqBoardEligible({ ...general, preferred_supplier_ids: ["s1"] }), false, "RFQ gửi thẳng NCC không lên bảng");
assert.equal(board.rfqBoardEligible({ ...general, status: "won" }), false);
assert.equal(board.rfqBoardEligible({ ...general, spam_score: 60 }), true, "Điểm spam chỉ là tín hiệu; Vexim quyết định khi duyệt");
assert.equal(board.rfqBoardEligible({ ...general, status: "spam" }), false, "Đã cách ly thì không đăng");

// Bài mở / đóng
const now = Date.parse("2026-12-15T00:00:00Z");
const live = { status: "published", expires_at: "2026-12-20T00:00:00Z" };
assert.equal(board.boardPostOpen(live, "matching", now), true);
assert.equal(board.boardPostOpen(live, "lost", now), false, "RFQ đã đóng thì bài tự ẩn");
assert.equal(board.boardPostOpen({ ...live, expires_at: "2026-12-14T00:00:00Z" }, "new", now), false, "Hết 30 ngày thì ẩn");
assert.equal(board.boardPostOpen({ ...live, status: "draft" }, "new", now), false);

// Ẩn danh
const identity = { company: "Hamburg Foods GmbH", contactName: "Anna Weber", email: "anna@hamburgfoods.de" };
const redacted = board.redactBoardText("Hamburg Foods GmbH needs cashew. Call +49 40 1234 5678, anna@hamburgfoods.de, www.hamburgfoods.de. Anna Weber", { ...identity, website: "hamburgfoods.de" });
for (const leak of ["Hamburg Foods", "Anna Weber", "@", "1234", "www."]) assert.ok(!redacted.includes(leak), `Còn lộ "${leak}"`);
assert.equal(board.boardTextLeaks(["Cashew W320, 20 MT"], identity), false);
assert.equal(board.boardTextLeaks(["Contact anna@x.de"], identity), true);
assert.equal(board.boardTextLeaks(["See example.com"], identity), true);
assert.equal(board.boardTextLeaks(["Phone 0901 234 567"], identity), true);
assert.equal(board.boardTextLeaks(["For hamburg foods gmbh"], identity), true, "Tên công ty người mua chặn đăng");

// Số lượng theo khoảng, không lộ con số chính xác
assert.match(board.boardQuantityLabel(18, "MT"), /^5–20\b/);
assert.notEqual(board.boardQuantityLabel(18, "MT"), "18 MT");
assert.equal(board.boardQuantityLabel(18000, "kg"), board.boardQuantityLabel(18, "MT"), "kg quy đổi ra tấn");

// Bản nháp: không chép liên hệ; giá chỉ khi người mua cho phép
const rfq = { ...general, product_text: "Cashew W320 for Hamburg Foods GmbH", quantity: 18, unit: "MT", destination_country: "Germany",
  incoterm: "CIF", target_price: 6.9, target_price_currency: "USD", frequency: "Monthly",
  specs: { ...OPEN, buyer_contact: { company: "Hamburg Foods GmbH", contact_name: "Anna Weber", email: "anna@hamburgfoods.de", business_type: "importer" } } };
const draft = board.draftBoardPost(rfq, "cashew");
assert.ok(!JSON.stringify(draft).includes("Hamburg Foods") && !JSON.stringify(draft).includes("anna@"), "Bản nháp không có danh tính");
assert.equal(draft.target_price_label, null, "Không chia sẻ giá thì không hiện giá");
assert.ok(board.draftBoardPost({ ...rfq, specs: { ...rfq.specs, share_target_price: true } }, null).target_price_label?.includes("6.9"));

// Ngành theo dõi
assert.deepEqual([...feed.followedCategories(["a", "b"], [{ category_slug: "b", enabled: false }, { category_slug: "c", enabled: true }])], ["a", "c"]);

// Thứ tự theo ngày đăng; đếm quan tâm
const posts = [
  { id: "p1", rfq_id: "r1", status: "published", published_at: "2026-12-10T00:00:00Z", expires_at: "2027-01-09T00:00:00Z" },
  { id: "p2", rfq_id: "r2", status: "published", published_at: "2026-12-12T00:00:00Z", expires_at: "2027-01-11T00:00:00Z" },
  { id: "p3", rfq_id: "r3", status: "published", published_at: "2026-12-13T00:00:00Z", expires_at: "2027-01-12T00:00:00Z" },
];
const store = {
  listRfqBoardPosts: async () => posts,
  getRfq: async (id) => ({ id, status: id === "r3" ? "won" : "matching", specs: { ...OPEN } }),
  listRfqMatches: async () => [],
};
const open = await feed.listOpenBoardPosts(store, now);
assert.deepEqual([...open.map((p) => p.id)], ["p2", "p1"], "Mới đăng trước; RFQ đã chốt bị ẩn");
assert.deepEqual({ ...open.find((p) => p.id === "p1").slots }, { left: 8, total: 8 }, "Mỗi bài có 8 suất báo giá");
assert.equal(open[0].interestCount, undefined, "Không còn đếm quan tâm");

// Nguồn: quy tắc trong code
const feedSrc = read("lib/rfq/board-feed.ts");
assert.ok(!/plan|verified|verification|ranking_score/i.test(feedSrc.replace(/\/\*[\s\S]*?\*\//g, "")), "Thứ tự không dùng gói/xác thực");
const actions = read("app/supplier/portal/board/actions.ts");
assert.match(actions, /portalApproved\(access\.supplier\)/, "Chỉ NCC đã duyệt cổng");
assert.match(actions, /boardPostOpen\(post, rfq\.status\)/, "Chỉ bài đang mở");
assert.doesNotMatch(actions, /sendBoardInterestAction|askBoardQuestionAction|createRfqBoardResponse/, "Không còn quan tâm hay hỏi Vexim");
const page = read("app/supplier/portal/board/page.tsx");
assert.ok(!/buyer_contact|buyer_id|rfq\.code|email:/.test(page), "Trang cổng không đọc liên hệ người mua");
assert.ok(!/<textarea[^>]*name="comment"/.test(page), "Không có bình luận công khai");
const crm = read("app/crm/rfqs/[id]/board-actions.ts");
assert.match(crm, /guard\("rfq\.manage"\)/);
assert.match(crm, /rfqBoardEligible/);
assert.match(crm, /boardTextLeaks/);
assert.doesNotMatch(crm, /canInviteSupplier|intent === "close"/, "CRM không mời nhà cung cấp, không đóng bài đã đăng");
assert.match(crm, /existing && existing\.status !== "draft"\) back\("locked"\)/, "Đã quyết định thì không sửa lại");
assert.match(crm, /publish && !patch.category_slug/, "Đăng bài bắt buộc có ngành hàng");
const mail = read("lib/rfq/board-mail.ts");
assert.match(mail, /claimRfqBoardDigest/, "Khoá một thư mỗi ngày");
assert.match(mail, /boardAccess\(supplier\)/, "Email bài mới bỏ qua gian hàng tạm ngưng");
assert.ok(!/buyer_contact|description/.test(mail), "Email không chép mô tả hay liên hệ");
assert.match(read("app/api/cron/rfq-sla/route.ts"), /runBoardDigest\(store\)/);
const sql = read("supabase/migrations/20270106_rfq_board.sql");
for (const t of ["rfq_board_posts", "rfq_board_responses", "supplier_board_follows", "rfq_board_digests"])
  assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`, "i"), `${t} bật RLS`);
const submit = read("lib/rfq/submit.ts");
assert.doesNotMatch(submit, /board_opt_in/, "Không còn cờ đồng ý đăng bảng");

// Một form duy nhất: mọi nút "Tìm nguồn" mở /rfq (RFQ tạo ngay, có SLA); hộp nhập nhanh đã bỏ.
assert.ok(!fs.existsSync(new URL("../components/sourcing-composer.tsx", import.meta.url)), "Hộp nhập nhanh đã gỡ");
assert.match(read("components/sourcing-link.tsx"), /SOURCING_FORM_HREF = "\/rfq"/);
for (const file of ["components/public-header-controls.tsx", "components/marketplace-rail.tsx", "components/public/mobile-tab-bar.tsx", "app/blog/layout.tsx"])
  assert.match(read(file), /SourcingRequestLink|SOURCING_FORM_HREF/, `${file} mở form RFQ`);
assert.ok(!fs.existsSync(new URL("../lib/sourcing/to-rfq.ts", import.meta.url)), "Yêu cầu tìm nguồn viết tự do đã bỏ");

// Cổng NCC: thẻ Tổng quan, số đếm trên menu (chỉ mốc giờ, không nội dung)
const recent = await feed.recentBoardPostsForSupplier({
  listRfqBoardPosts: async () => [
    { id: "a", rfq_id: "r1", status: "published", category_slug: "cashew", published_at: "2026-12-14T00:00:00Z", expires_at: "2027-01-13T00:00:00Z" },
    { id: "b", rfq_id: "r2", status: "published", category_slug: "coffee", published_at: "2026-12-14T00:00:00Z", expires_at: "2027-01-13T00:00:00Z" },
    { id: "c", rfq_id: "r3", status: "published", category_slug: "cashew", published_at: "2026-12-13T00:00:00Z", expires_at: "2027-01-12T00:00:00Z" },
    { id: "d", rfq_id: "missing", status: "published", category_slug: "cashew", published_at: "2026-12-13T00:00:00Z", expires_at: "2027-01-12T00:00:00Z" },
  ],
  listSupplierBoardFollows: async () => [],
  listRfqMatchesBySupplier: async () => [{ rfq_id: "r3" }],
  getRfq: async (id) => id === "missing" ? null : { id, status: "matching", specs: { ...OPEN } },
}, { id: "s1", requested_category_slugs: ["cashew"] }, now);
assert.deepEqual([...recent.map((p) => p.id)], ["a"], "Chỉ ngành theo dõi, chưa nhận suất, RFQ còn tồn tại");
const summaryApi = read("app/api/supplier/board/summary/route.ts");
assert.match(summaryApi, /boardAccess\(access\.supplier\)/, "Số đếm menu bỏ qua gian hàng tạm ngưng");
assert.match(summaryApi, /published: posts\.map\(\(p\) => p\.published_at\)/, "API số đếm chỉ trả mốc giờ");
assert.match(read("components/supplier-sidebar.tsx"), /\/api\/supplier\/board\/summary/);
assert.match(read("app/supplier/portal/page.tsx"), /recentBoardPostsForSupplier\(store, supplier/);
assert.match(read("app/supplier/portal/board/page.tsx"), /<MarkBoardSeen \/>/);
assert.match(read("app/supplier/portal/board/page.tsx"), /<GuideHint topic="bao-gia" prefer="yeu-cau-mua-hang" \/>/, "board page links its guide");

// Trang công khai (17/12/2026): hiện mô tả/giá/chứng nhận/tần suất/phần làm rõ, nhưng luôn lọc lại email, điện thoại, link
const pub = read("app/(public)/buying-requests/page.tsx").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
assert.ok(!pub.includes("post.rfq_id"), "Trang công khai không lộ mã RFQ");
assert.ok(!/blur-\[|t\.locked/.test(pub), "Không còn che mờ mô tả");
assert.match(pub, /const clean = \(text: string \| null\) => text\?\.trim\(\) \? redactBoardText\(text\)/, "Lọc liên hệ ngay lúc hiển thị");
for (const field of ["description", "target_price_label", "certifications", "clarification", "frequency"])
  assert.ok(pub.includes(`clean(post.${field})`), `Trang công khai hiện ${field} đã lọc liên hệ`);
assert.ok(!/\{post\.(description|clarification|certifications|frequency|target_price_label)\}/.test(pub), "Không in thẳng trường chưa lọc");
assert.ok(!/buyer_contact|getRfq\(|rfqBuyerIdentity/.test(pub), "Trang công khai không đọc RFQ hay liên hệ người mua");
assert.match(pub, /listOpenBoardPosts\(store\)/, "Dùng cùng nguồn bài đang mở (thứ tự theo ngày đăng)");
assert.match(pub, /robots: !posts\?\.length \|\| sp\?\.cat \? \{ index: false/, "Trang rỗng hoặc đã lọc không lập chỉ mục");
assert.match(read("components/public-header-controls.tsx"), /href: isVi \? "\/buying-requests\?lang=vi" : "\/buying-requests"/);
assert.match(read("app/sitemap.ts"), /\/buying-requests`/);

console.log("✅ RFQ board: mọi RFQ chung lên bảng sau khi duyệt, bản nháp ẩn danh, chặn lộ liên hệ, số lượng theo khoảng, thứ tự theo ngày đăng, 8 suất mỗi bài, email 1 thư/ngày.");

/* Tổng quan cổng NCC (17/12/2026): yêu cầu mua hàng là thẻ số đầu tiên và có danh sách 5 bài mới nhất lên đầu trang */
{
  const overview = read("app/supplier/portal/page.tsx");
  assert.match(overview, /<Kpi href="\/supplier\/portal\/board"[\s\S]{0,160}label=\{boardCopy\.label\} value=\{boardPosts\.length\}/, "Thẻ số yêu cầu mua hàng mở trang bảng");
  assert.match(overview, /xl:grid-cols-5/, "Hàng thẻ số có 5 cột trên màn hình rộng");
  assert.match(overview, /boardPosts\.slice\(0, 5\)/, "Tổng quan liệt kê tối đa 5 yêu cầu mới");
  assert.match(overview, /\/supplier\/portal\/board#post-\$\{encodeURIComponent\(post\.id\)\}/, "Mỗi yêu cầu mở đúng bài trên bảng");
  assert.match(overview, /boardAccess\(supplier\) && <div className="mt-5"><Panel/, "Chỉ hiện danh sách khi được xem bảng");
}

/* Gian hàng tạm ngưng / tạm ẩn / lưu trữ: không xem bảng, không gửi quan tâm, không nhận email */
{
  const src = read("lib/supplier-portal/onboarding.ts");
  const mod = { exports: {} };
  new Function("module", "exports", ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(mod, mod.exports);
  const { boardAccess, storefrontSuspended } = mod.exports;
  for (const status of ["suspended", "paused", "archived"]) {
    assert.equal(storefrontSuspended({ status }), true, `${status} là tạm ngưng`);
    assert.equal(boardAccess({ onboarding_status: "approved", status }), false, `${status} không vào bảng`);
  }
  assert.equal(boardAccess({ onboarding_status: "approved", status: "published" }), true, "Gian hàng hoạt động vào được bảng");
  assert.equal(boardAccess({ onboarding_status: "approved", status: "in_verification" }), true, "Đã duyệt cổng, chưa công khai vẫn vào được");
  assert.equal(boardAccess({ onboarding_status: "pending", status: "published" }), false, "Chưa duyệt cổng không vào được");
  const boardPage = read("app/supplier/portal/board/page.tsx");
  assert.ok(boardPage.indexOf("storefrontSuspended(supplier)") > 0 && boardPage.indexOf("storefrontSuspended(supplier)") < boardPage.indexOf("listOpenBoardPosts(store)"), "Trang bảng chặn trước khi đọc bài");
  assert.equal((actions.match(/if \(!boardAccess\(access\.supplier\)\) redirect\(BASE\)/g) ?? []).length, 2, "Nhận suất và lưu theo dõi đều chặn");
  assert.match(read("app/supplier/portal/page.tsx"), /!boardAccess\(supplier\) \? \[\]/, "Thẻ Tổng quan không đếm bài khi tạm ngưng");
}

// Khu "Yêu cầu mua hàng mới" trên trang chủ: cùng nguồn và cùng giới hạn trường như trang công khai
{
  const home = read("components/public/home-buying-requests.tsx").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  for (const field of ["description", "target_price_label", "certifications", "clarification", "frequency", "rfq_id", "incoterm"])
    assert.ok(!home.includes(`post.${field}`), `Trang chủ không hiện ${field}`);
  assert.ok(!/buyer_contact|getRfq\(|rfqBuyerIdentity|staff_intake|staff_entry/.test(home), "Trang chủ không đọc RFQ hay liên hệ người mua");
  assert.match(home, /listOpenBoardPosts\(getStore\(\)\)/, "Dùng cùng nguồn bài đang mở");
  assert.match(home, /HOME_BOARD_MIN_POSTS = 3/, "Dưới 3 bài thì ẩn khu");
  assert.match(read("app/(public)/home.tsx"), /<HomeBuyingRequests lang=\{lang\}/);
  const actions = read("app/crm/rfqs/[id]/board-actions.ts");
  assert.equal((actions.match(/revalidatePublicBoard\(\)/g) ?? []).length, 1, "Đăng bài làm mới bảng công khai");
  assert.match(read("lib/public/revalidate-board.ts"), /revalidateHomeShell\(\)/, "Làm mới bảng công khai cũng làm mới trang chủ");
}

// Cờ quốc gia: SVG tự lưu (không emoji, không tải ngoài), tên tiếng Anh ngắn, không đoán cờ
{
  const src = read("lib/public/country.ts");
  const country = load("lib/public/country.ts", { "@/lib/countries": countries });
  assert.equal(country.countryCode("United Arab Emirates"), "AE");
  assert.equal(country.countryCode(" germany "), "DE");
  assert.equal(country.countryCode("EU"), null, "Khu vực không có cờ");
  assert.equal(country.countryCode("Middle East"), null);
  assert.equal(country.countryShortEn("United Arab Emirates"), "UAE");
  assert.equal(country.countryShortEn("United States"), "USA");
  assert.equal(country.countryShortEn("Germany"), "Germany");
  assert.equal(country.countryShortEn("Atlantis"), "Atlantis");
  const flags = read("lib/public/flag-svgs.ts");
  // Danh sách nước chung (tên tiếng Anh): mọi nước đều có cờ; dữ liệu cũ gõ tự do vẫn nhận ra khi đúng tên.
  assert.ok(countries.COUNTRIES.length >= 240, "Đủ các nước");
  for (const { code } of countries.COUNTRIES) assert.ok(flags.includes(`  ${code}: '<svg`), `Có cờ cho ${code}`);
  assert.equal(country.countryCode("Bangladesh "), "BD", "Tên có khoảng trắng thừa vẫn có cờ");
  assert.equal(country.countryCode("Chennai"), null, "Thành phố không có cờ");
  assert.equal(country.countryCode("Đức"), null, "Không nhận tên tiếng Việt");
  assert.equal(countries.canonicalCountryName("usa"), "United States");
  assert.equal(countries.canonicalCountryName(" viet nam "), "Vietnam");
  assert.equal(countries.canonicalCountryName("EU"), null);
  assert.equal(countries.COUNTRIES.find((c) => /[^\x20-\x7E\u00C0-\u024F]/.test(c.name)), undefined, "Tên nước chỉ dùng chữ Latin");
  assert.match(read("lib/countries.ts"), /không dùng tên tiếng Việt/);
  for (const file of ["lib/rfq/board.ts", "components/public/home-buying-requests.tsx", "app/(public)/buying-requests/page.tsx", "app/supplier/portal/board/page.tsx"])
    assert.doesNotMatch(read(file), /countryVi|COUNTRY_VI/, `${file} không dịch tên nước sang tiếng Việt`);
  for (const file of ["app/(public)/rfq/rfq-form.tsx", "app/crm/sourcing/new/staff-rfq-form.tsx", "app/crm/rfqs/[id]/board-panel.tsx"])
    assert.match(read(file), /<CountryInput /, `${file} dùng ô chọn nước chung`);
  // Thư hỏi hàng (12/2026): nước của công ty hỏi sau khi gửi, cùng ô chọn nước chung.
  assert.match(read("components/buyer-contact-prompt.tsx"), /<CountryInput name="country"/, "Người mua bổ sung nước của công ty bằng ô chọn nước chung");
  assert.match(read("lib/rfq/submit.ts"), /canonicalCountryName\(raw\.destination_country\)/, "Server lưu tên nước chuẩn");
  assert.match(read("app/crm/rfqs/[id]/board-actions.ts"), /back\("bad_country"\)/, "Thị trường trên bài phải là nước trong danh sách");
  assert.doesNotMatch(flags, /https?:\/\/(?!www\.w3\.org)/, "Cờ không tải tài nguyên ngoài");
  const flagComponent = read("components/public/country-flag.tsx");
  assert.match(flagComponent, /aria-hidden="true"/, "Cờ chỉ để trang trí");
  assert.doesNotMatch(flagComponent, /use client/, "Bảng cờ không vào gói trình duyệt");
  for (const file of ["components/public/home-buying-requests.tsx", "app/(public)/buying-requests/page.tsx", "app/supplier/portal/board/page.tsx"])
    assert.match(read(file), /<CountryFlag country=\{(?:named \? named\.country : )?post\.destination_country\}/, `${file} có cờ`);
}

// Số chỗ báo giá đổi màu theo mức: còn nhiều (navy), 1 đến 2 chỗ (đỏ), hết (xám); chữ đổi theo
{
  const src = ts.transpileModule(read("lib/rfq/slot-level.ts"), { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
  const { slotLevel } = await import(`data:text/javascript,${encodeURIComponent(src)}`);
  assert.deepEqual([8, 3, 2, 1, 0, -1].map(slotLevel), ["open", "open", "few", "few", "full", "full"]);
  const status = read("components/public/slot-status.tsx");
  assert.match(status, /few: "font-semibold text-red-700"/);
  assert.match(status, /labels\[level\]/, "Chữ đổi theo mức, không chỉ màu");
  assert.match(status, /aria-hidden="true" className="flex w-28/, "Thanh 8 vạch chỉ để nhìn");
  for (const file of ["components/public/home-buying-requests.tsx", "app/(public)/buying-requests/page.tsx", "app/supplier/portal/board/page.tsx"])
    assert.match(read(file), /<SlotStatus left=\{post\.slots\.left\}/, `${file} dùng SlotStatus`);
  assert.doesNotMatch(read("components/public/home-buying-requests.tsx"), /<SlotStatus[^>]*meter/, "Thẻ trang chủ không có thanh vạch");
}

// Cách hiện người mua (16/12/2026): ẩn danh mặc định; hiện tên chỉ khi người mua chọn VÀ Vexim đã kiểm tra công ty.
{
  const display = load("lib/rfq/board-display.ts", {});
  const contact = { company: "Acme Foods GmbH", contact_name: "Anna", email: "anna@acme.de", phone: "+49 30 1234567", country: "Germany", website: "https://www.acme.de/about", business_type: "Importer" };
  const base = { destination_country: "Germany", specs: { ...OPEN, buyer_contact: contact } };
  assert.equal(display.boardDisplayChoice(base), "anonymous", "Mặc định ẩn danh");
  assert.equal(display.parseBoardDisplay("public"), "anonymous", "Giá trị lạ coi như ẩn danh");
  assert.equal(display.namedBuyerProfile({ ...base, specs: { ...base.specs, board_display: "named" } }), null, "Chưa kiểm tra công ty thì vẫn ẩn danh");
  const checked = { by: "sale@vexim", at: "2026-12-16T00:00:00Z" };
  assert.equal(display.namedBuyerProfile({ ...base, specs: { ...base.specs, buyer_company_checked: checked } }), null, "Người mua chọn ẩn danh thì không hiện tên dù đã kiểm tra");
  const named = display.namedBuyerProfile({ ...base, specs: { ...base.specs, board_display: "named", buyer_company_checked: checked } });
  assert.deepEqual({ ...named }, { company: "Acme Foods GmbH", country: "Germany", website: "acme.de", businessType: "Importer" });
  assert.doesNotMatch(JSON.stringify(named), /anna|1234567|Anna/, "Không bao giờ có email, điện thoại hay người liên hệ");
  const abroad = display.namedBuyerProfile({ destination_country: "Germany", specs: { ...base.specs, buyer_contact: { ...contact, country: "Netherlands" }, board_display: "named", buyer_company_checked: checked } });
  assert.equal(abroad.country, "Netherlands", "Công khai: nước của công ty người mua, không phải nơi giao hàng");
  assert.equal(display.namedBuyerProfile({ destination_country: "Germany", specs: { ...base.specs, buyer_contact: { ...contact, country: "" }, board_display: "named", buyer_company_checked: checked } }).country, null, "Thiếu nước người mua thì không mượn nơi giao hàng");
  assert.equal(board.boardBuyerLabel("Importer / Distributor", "Netherlands"), "Nhà nhập khẩu tại Netherlands", "Tên nước tiếng Anh cả trên thẻ tiếng Việt");
  assert.equal(board.boardBuyerLabel(null, "United Arab Emirates"), "Người mua tại UAE");
  assert.match(read("app/supplier/portal/board/page.tsx"), /CountryFlag country=\{named \? named\.country : post\.destination_country\}/);
  assert.match(read("app/supplier/portal/board/page.tsx"), /boardBuyerLabel\(named\.businessType, named\.country\)/);
  assert.equal(display.namedBuyerProfile({ ...base, specs: { ...base.specs, buyer_contact: { ...contact, company: " " }, board_display: "named", buyer_company_checked: checked } }), null);
  assert.equal(display.cleanVolumeNote("  200 to 500 MT / year "), "200 to 500 MT / year");
  assert.equal(display.cleanVolumeNote("call +84 912 345 678"), null, "Ghi chú khối lượng không mang số điện thoại");
  assert.equal(display.cleanVolumeNote("see acme.com"), null);
  assert.equal(display.cleanVolumeNote("x".repeat(200)).length, display.BUYER_VOLUME_NOTE_MAX);
  // Trang công khai, trang chủ và email không đọc tên người mua.
  for (const file of ["app/(public)/buying-requests/page.tsx", "components/public/home-buying-requests.tsx", "lib/rfq/board-feed.ts"])
    assert.doesNotMatch(read(file), /namedBuyerProfile|board-display/, `${file} luôn ẩn danh`);
  // Chỉ RFQ chung mới lưu cách hiện; nhân viên chỉ đổi được ở RFQ nhân viên nhập.
  assert.match(read("lib/rfq/submit.ts"), /\.\.\.\(!direct \? \{\s*\.\.\.boardDisplaySpec\(parseBoardDisplay\(raw\.board_display\), "buyer_form"\)/);
  assert.match(read("app/crm/rfqs/[id]/board-actions.ts"), /if \(staffEntry && fd\.has\("board_display"\)/);
  assert.match(read("app/(public)/buyer/account/requests/[id]/actions.ts"), /requireOwnedBuyerEnquiry[\s\S]*if \(!rfqBoardEligible\(rfq\)\) redirect/);
}
console.log("RFQ board display checks passed.");

// Tín hiệu người mua trên cổng NCC (PR2): tên chỉ khi đã kiểm tra; lịch sử tính từ dữ liệu thật; trang công khai không gọi.
{
  const display = load("lib/rfq/board-display.ts", {});
  const signalsLib = load("lib/rfq/board-signals.ts", { "@/lib/rfq/board-display": display });
  const contact = { company: "Acme Foods GmbH", email: "anna@acme.de", phone: "+49 30 1234567", website: "acme.de", business_type: "Importer", country: "Germany" };
  const check = { by: "sale@vexim", at: "2026-12-16T00:00:00Z" };
  const rfqs = {
    r1: { id: "r1", buyer_id: "b1", destination_country: "Germany", specs: { ...OPEN, buyer_contact: contact, board_display: "named", buyer_company_checked: check, buyer_volume_note: "200 to 500 MT/year" } },
    r2: { id: "r2", buyer_id: "b2", destination_country: "France", specs: { ...OPEN, buyer_contact: { ...contact, company: "Hidden SARL" }, board_display: "named" } },
    old1: { id: "old1", buyer_id: "b1", closed_reason: "buyer_selected_quote", specs: {} },
  };
  const store = {
    getRfq: async (id) => rfqs[id] ?? null,
    listRfqBoardPosts: async () => [{ rfq_id: "r1", published_at: "2026-12-10" }, { rfq_id: "old1", published_at: "2026-11-01" }, { rfq_id: "r2", published_at: "2026-12-12" }],
    listRfqs: async ({ buyerId }) => Object.values(rfqs).filter((r) => r.buyer_id === buyerId),
  };
  const out = await signalsLib.boardBuyerSignals(store, [{ id: "p1", rfq_id: "r1" }, { id: "p2", rfq_id: "r2" }]);
  assert.equal(out.get("p1").named.company, "Acme Foods GmbH");
  assert.equal(out.get("p1").checked, true);
  assert.equal(out.get("p1").volume, "200 to 500 MT/year");
  assert.deepEqual({ ...out.get("p1").history }, { posted: 2, selected: 1 });
  assert.equal(out.get("p2").named, null, "Chưa kiểm tra công ty: vẫn ẩn danh");
  assert.equal(out.get("p2").checked, false);
  assert.equal(out.get("p2").history, null, "Một bài, chưa chọn báo giá: không hiện lịch sử");
  assert.doesNotMatch(JSON.stringify([...out.values()]), /anna@|1234567|Hidden SARL/);
  const portal = read("app/supplier/portal/board/page.tsx");
  assert.match(portal, /boardBuyerSignals\(store, posts\)/, "Cổng NCC đọc tín hiệu người mua");
  assert.match(portal, /named \? <>[\s\S]*named\.company/, "Thẻ hiện tên công ty khi được phép");
  assert.match(portal, /rel="nofollow noopener noreferrer"/);
  for (const file of ["app/(public)/buying-requests/page.tsx", "components/public/home-buying-requests.tsx", "lib/email/board.ts"].filter((f) => fs.existsSync(new URL(`../${f}`, import.meta.url))))
    assert.doesNotMatch(read(file), /board-signals|boardBuyerSignals/, `${file} không hiện tên người mua`);
}
console.log("RFQ board buyer signals checks passed.");
