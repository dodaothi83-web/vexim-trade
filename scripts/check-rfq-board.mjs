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
    { module: mod, exports: mod.exports, Date, Number, Set, Map, Math, RegExp, console, process,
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
const buyerContacted = load("lib/crm/buyer-contacted-core.ts", {});
const demoLib = load("lib/rfq/demo.ts", { "@/lib/crm/buyer-contacted-core": buyerContacted });
const feed = load("lib/rfq/board-feed.ts", { "@/lib/rfq/board": board, "@/lib/rfq/buyer-contact": contactLib, "@/lib/rfq/slots": slotsLib, "@/lib/rfq/demo": demoLib });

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
for (const leak of ["Hamburg Foods", "Anna Weber", "anna@", "hamburgfoods", "1234", "5678", "www.", "[đã ẩn]"]) assert.ok(!redacted.includes(leak), `Còn lộ "${leak}"`);
// Che bằng ***, giữ lại một chút (17/12/2026): chữ đầu, loại hình công ty, đuôi tên miền, mã nước và 2 số cuối.
assert.equal(redacted, "H*** F*** GmbH needs cashew. Call +49 *** 78, a***@h***.de, h***.de. A*** W***");
assert.equal(board.maskCompany("Golden Nuts Trading GmbH"), "G*** N*** T*** GmbH");
assert.equal(board.maskPersonName("John  Smith"), "J*** S***");
assert.equal(board.maskEmail("john.smith@goldennuts.de"), "j***@g***.de");
assert.equal(board.maskPhone("+49 30 1234 5678"), "+49 *** 78");
assert.equal(board.maskPhone("0912 345 678"), "*** 78");
assert.equal(board.maskPhone("12"), null, "Số quá ngắn thì không hiện");
assert.deepEqual({ ...board.maskedBuyerContact({ company: "Golden Nuts Trading GmbH", contact_name: "John Smith", email: "john.smith@goldennuts.de", phone: "+49 30 1234 5678", website: "goldennuts.de" }) },
  { company: "G*** N*** T*** GmbH", contact: "J*** S***", email: "j***@g***.de", phone: "+49 *** 78" }, "Chỉ trả bản che, không có website");
assert.equal(board.maskedBuyerContact({}), null);
assert.equal(board.boardTextLeaks(["Cashew W320, 20 MT"], identity), false);
assert.equal(board.boardTextLeaks(["Contact anna@x.de"], identity), true);
// Bản nháp hệ thống tự che phải đăng được ngay; liên hệ thật nằm cạnh bản che vẫn bị chặn.
for (const text of ["Mail anna@secretco.com or +49 151 23456789.", "(anna.b@foods.co.uk), www.secretco.com/contact", "a@b.vn; c@d.de"]) {
  assert.equal(board.boardTextLeaks([board.redactBoardText(text)]), false, `Đã che thì đăng được: ${board.redactBoardText(text)}`);
}
for (const text of ["a***@s***.com anna@x.de", "a***@secretco.com", "anna@s***.com", "a***@s***.com.secretco.com"]) {
  assert.equal(board.boardTextLeaks([text]), true, `Vẫn chặn: ${text}`);
}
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

// RFQ demo (18/12/2026): không hiện cho NCC thật hay người mua; NCC demo và VEXIM_SHOW_DEMO vẫn thấy.
{
  assert.equal(demoLib.hasDemoTag("[DEMO] Cashew W240"), true);
  assert.equal(demoLib.hasDemoTag("  [demo]Cashew"), true);
  assert.equal(demoLib.hasDemoTag("[Urgent] [DEMO] Pepper"), true);
  assert.equal(demoLib.hasDemoTag("Demo cashew grade"), false, "Chỉ nhãn trong ngoặc vuông");
  assert.equal(demoLib.hasDemoTag("Cashew [DEMO]"), false);
  const demoPosts = [
    { id: "d1", rfq_id: "rd1", title: "[DEMO] Cashew kernels W240", status: "published", published_at: "2026-12-14T00:00:00Z", expires_at: "2027-01-12T00:00:00Z", category_slug: "cashew" },
    { id: "d2", rfq_id: "rd2", title: "Robusta coffee", status: "published", published_at: "2026-12-13T00:00:00Z", expires_at: "2027-01-12T00:00:00Z", category_slug: "cashew" },
    { id: "d3", rfq_id: "rd3", title: "Black pepper 500 g/l", status: "published", published_at: "2026-12-12T00:00:00Z", expires_at: "2027-01-12T00:00:00Z", category_slug: "cashew" },
  ];
  const demoStore = {
    listRfqBoardPosts: async () => demoPosts,
    getRfq: async (id) => ({ id, buyer_id: id === "rd2" ? "demo-buyer" : "real-buyer", status: "matching", product_text: "", specs: { ...OPEN } }),
    getBuyer: async (id) => ({ id, source: id === "demo-buyer" ? "demo" : "/rfq" }),
    listRfqMatches: async () => [],
    listSupplierBoardFollows: async () => [],
    listRfqMatchesBySupplier: async () => [],
  };
  const pub = await feed.listOpenBoardPosts(demoStore, now);
  assert.deepEqual([...pub.map((p) => p.id)], ["d3"], "Ẩn bài có nhãn [DEMO] và bài của hồ sơ người mua demo");
  const withDemo = await feed.listOpenBoardPosts(demoStore, now, { includeDemo: true });
  assert.equal(withDemo.length, 3, "Cổng NCC demo vẫn thấy bài demo để thử");
  const realSupplier = await feed.recentBoardPostsForSupplier(demoStore, { id: "s1", requested_category_slugs: ["cashew"] }, now);
  assert.deepEqual([...realSupplier.map((p) => p.id)], ["d3"], "Số bài mới trên menu NCC không đếm bài demo");
  const demoSupplier = await feed.recentBoardPostsForSupplier(demoStore, { id: "s2", requested_category_slugs: ["cashew"], is_demo: true }, now);
  assert.equal(demoSupplier.length, 3);
  const prev = process.env.VEXIM_SHOW_DEMO;
  process.env.VEXIM_SHOW_DEMO = "true";
  assert.equal((await feed.listOpenBoardPosts(demoStore, now)).length, 3, "Môi trường preview (VEXIM_SHOW_DEMO) hiện đủ");
  if (prev === undefined) delete process.env.VEXIM_SHOW_DEMO; else process.env.VEXIM_SHOW_DEMO = prev;
  const boardActions = read("app/supplier/portal/board/actions.ts");
  assert.match(boardActions, /!access\.supplier\.is_demo && !showDemoEverywhere\(\) && \(await demoRfqIds\(/, "NCC thật không mở được bài demo theo id");
  const rfqPage = read("app/(public)/rfq/page.tsx");
  assert.match(rfqPage, /!similarDemo \? similarRequestPrefill/, "Bài demo không làm nguồn 'Đăng yêu cầu tương tự'");
  assert.match(read("app/supplier/portal/board/page.tsx"), /includeDemo: !!supplier\.is_demo/);
}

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
assert.match(crm, /intent === "reject" && !isBoardRejectReason\(reason\)\) back\("missing_reason"\)/, "Không đăng phải chọn lý do cho người mua");
assert.match(crm, /if \(publish\) await afterResponse\("buyer board notice"/, "Chỉ báo người mua khi duyệt đăng, không báo khi lưu nháp");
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

// Cảng đến và tần suất (24/12/2026): ô riêng ngoài "Xem thêm", trống thì ẩn; bài đang mở chỉ sửa được hai ô này
{
  const src = read("app/(public)/buying-requests/page.tsx");
  assert.match(src, /clean\(post\.destination_port \?\? null\)/, "Cảng đến được lọc liên hệ");
  assert.match(src, /\.\.\.keyFacts, \.\.\.extraFacts\.filter\(\(\[, v\]\) => v\)/, "Ô trống tự ẩn");
  assert.doesNotMatch(src.match(/const moreFacts[\s\S]*?\];/)[0], /t\.frequency/, "Tần suất không còn nằm trong Xem thêm");
  assert.match(crm, /patch\.destination_port, patch\.frequency\], identity\)\) back\("leak"\)/);
  const extra = read("app/crm/rfqs/[id]/board-extra-action.ts");
  assert.match(extra, /guard\("rfq\.manage"\)/);
  assert.match(extra, /assertStaffMayProcessRfq/);
  assert.match(extra, /!boardPostOpen\(post, rfq\.status\)\) return back/, "Chỉ bài đang mở");
  assert.match(extra, /boardTextLeaks/);
  assert.match(extra, /revalidatePublicBoard\(\)/);
  assert.match(extra, /const after = \{ destination_port: [^\n]+, frequency: [^\n]+ \};/, "Chỉ sửa hai ô");
  assert.match(extra, /saveRfqBoardPost\(rfqId, after\)/);
}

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
  assert.ok(boardPage.indexOf("storefrontSuspended(supplier)") > 0 && boardPage.indexOf("storefrontSuspended(supplier)") < boardPage.indexOf("listOpenBoardPosts(store"), "Trang bảng chặn trước khi đọc bài");
  assert.equal((actions.match(/if \(!boardAccess\(access\.supplier\)\) redirect\(BASE\)/g) ?? []).length, 3, "Mở RFQ, lưu theo dõi và lưu email ngay đều chặn");
  assert.match(read("app/supplier/portal/page.tsx"), /!boardAccess\(supplier\) \? \[\]/, "Thẻ Tổng quan không đếm bài khi tạm ngưng");
}

// Trang chủ, nhà cung cấp đã đăng nhập (18/12/2026): bài đúng ngành họ theo dõi lên trước, ngành khác lấp chỗ.
{
  const { orderHomeBoard } = load("lib/rfq/home-board-order.ts", {});
  const slugs = ["coffee", "rice", "pepper", "coffee", null, "cashew"];
  assert.equal(JSON.stringify(orderHomeBoard(slugs, [], 4)), "[0,1,2,3]", "Khách: 4 bài mới nhất");
  assert.equal(JSON.stringify(orderHomeBoard(slugs, ["cashew", "coffee"], 4)), "[0,3,5,1]", "Đúng ngành trước, giữ mới đăng trước, rồi lấp bằng ngành khác");
  assert.equal(JSON.stringify(orderHomeBoard(slugs, ["durian"], 4)), "[0,1,2,3]", "Không có bài đúng ngành: như khách");
  const cards = read("components/public/home-board-cards.tsx");
  assert.match(cards, /usePublicSession\(\)/, "Thứ tự đọc từ phiên phía trình duyệt, trang vẫn dựng sẵn");
  assert.match(read("app/api/public/session/route.ts"), /followedCategories\(supplier\.requested_category_slugs/, "Ngành theo dõi dùng cùng quy tắc với email bài mới");
  assert.match(read("components/public/home-buying-requests.tsx"), /HOME_BOARD_MIN_POSTS \? \[\] : shown\.slice\(0, HOME_BOARD_POOL\)/, "Vẫn ẩn khu khi dưới 3 bài");
}

// "Đăng yêu cầu tương tự": chỉ điền phần thẻ đã công khai, để trống giá, hạn và mô tả
{
  const { similarRequestPrefill } = load("lib/rfq/similar-request.ts", {});
  const base = { category_slug: "cashew-kernels", title: "Cashew kernels W240", incoterm: "cif", certifications: "BRC or IFS" };
  const a = similarRequestPrefill({ ...base, quantity_label: "20–50 MT" });
  assert.equal(JSON.stringify(a), JSON.stringify({ category: "cashew-kernels", product: "Cashew kernels W240", quantity: "20", incoterm: "CIF" }), "Không điền chứng nhận: người mua tự ghi");
  assert.equal(similarRequestPrefill({ ...base, quantity_label: "Trên 500 MT" }).quantity, "500");
  assert.equal(similarRequestPrefill({ ...base, title: "[DEMO] Cashew kernels W320", quantity_label: null }).product, "Cashew kernels W320", "Bỏ nhãn [DEMO] ở đầu tên");
  assert.equal(similarRequestPrefill({ ...base, quantity_label: "Dưới 1 MT" }).quantity, "", "Dưới 1 MT: để người mua tự nhập");
  for (const key of Object.keys(a)) assert.ok(!["target_price", "shipment_month", "description", "destination", "certifications"].some((k) => key.includes(k)), "Không điền giá, hạn, mô tả, nước nhận, chứng nhận");
  const rfqPage = read("app/(public)/rfq/page.tsx");
  assert.match(rfqPage, /similarPost\?\.status === "published" && !similarDemo \? similarRequestPrefill\(similarPost\)/, "Chỉ bài đang đăng, không phải demo, chỉ các ô công khai");
}

// Người mua đã đăng nhập: không thấy nút dành cho nhà cung cấp, được mời đăng yêu cầu tương tự
{
  const viewer = read("components/public/supplier-aware-link.tsx");
  assert.match(viewer, /buyerEmail && !portalHref\) return "buyer"/, "Người mua = có phiên người mua, không có cổng NCC/CRM");
  const pubSrc = read("app/(public)/buying-requests/page.tsx");
  assert.match(pubSrc, /buyerHref=\{similarRfqHref\(post\.id, post\.category_slug, lang\)\} buyerLabel=\{t\.similar\}/, "Nút thẻ của người mua mở form RFQ cùng ngành");
  assert.match(pubSrc, /q\.set\("category", slug\)/, "Form RFQ điền sẵn ngành");
  assert.match(pubSrc, /<HideForViewer hideFor=\{\["buyer"\]\}><div className="mt-5 flex/, "Ẩn nút đăng nhập/đăng ký NCC với người mua");
  assert.match(read("components/public/home-buying-requests.tsx"), /<HideForViewer hideFor=\{\["buyer"\]\}><p className="text-sm text-white\/75">/, "Ẩn lời mời NCC trên banner trang chủ với người mua");
}

// Khu "Yêu cầu mua hàng mới" trên trang chủ: cùng nguồn và cùng giới hạn trường như trang công khai
{
  const home = read("components/public/home-buying-requests.tsx").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  for (const field of ["certifications", "clarification", "frequency", "rfq_id", "buyer_masked"])
    assert.ok(!home.includes(`post.${field}`), `Trang chủ không hiện ${field}`);
  // Từ 17/12/2026 thẻ trang chủ có thêm điều kiện giao, giá mục tiêu và 2 dòng mô tả, luôn lọc liên hệ.
  for (const field of ["description", "target_price_label"])
    assert.ok(home.includes(`clean(post.${field})`), `Trang chủ lọc liên hệ trong ${field}`);
  assert.ok(!/\{post\.(description|target_price_label)\}/.test(home), "Không in thẳng trường chưa lọc");
  assert.match(home, /q\.set\("cat", post\.category_slug\)/, "Bấm thẻ mở bảng đã lọc đúng ngành");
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
    assert.match(read(file), /<CountryFlag country=\{post\.destination_country\}/, `${file} có cờ`);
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

// Cách hiện người mua (17/12/2026): chỉ còn "ẩn danh"; liên hệ hiện dạng che *** ở mọi nơi, không bao giờ giá trị gốc.
{
  const display = load("lib/rfq/board-display.ts", {});
  assert.equal(display.parseBoardDisplay("public"), "anonymous", "Giá trị lạ coi như ẩn danh");
  assert.equal("namedBuyerProfile" in display, false, "Đã bỏ chế độ công khai tên");
  assert.equal(board.boardBuyerLabel("Importer / Distributor", "Netherlands"), "Nhà nhập khẩu tại Netherlands", "Tên nước tiếng Anh cả trên thẻ tiếng Việt");
  assert.equal(board.boardBuyerLabel(null, "United Arab Emirates"), "Người mua tại UAE");
  assert.equal(display.cleanVolumeNote("  200 to 500 MT / year "), "200 to 500 MT / year");
  assert.equal(display.cleanVolumeNote("call +84 912 345 678"), null, "Ghi chú khối lượng không mang số điện thoại");
  assert.equal(display.cleanVolumeNote("see acme.com"), null);
  assert.equal(display.cleanVolumeNote("x".repeat(200)).length, display.BUYER_VOLUME_NOTE_MAX);
  // Bảng công khai và cổng NCC dùng cùng dòng liên hệ đã che từ board-feed.
  const feedSrc = read("lib/rfq/board-feed.ts");
  assert.match(feedSrc, /buyer_masked: maskedBuyerContact\(/, "Feed chỉ trả liên hệ đã che");
  for (const file of ["app/(public)/buying-requests/page.tsx", "app/supplier/portal/board/page.tsx"])
    assert.match(read(file), /<MaskedBuyerLine buyer=\{post\.buyer_masked\}/, `${file} hiện liên hệ đã che`);
  assert.doesNotMatch(read("components/public/masked-buyer.tsx"), /buyer_contact|maskedBuyerContact\(/, "Thành phần chỉ nhận bản đã che");
  // Không còn chỗ chọn "Công khai": form người mua, trang yêu cầu, CRM.
  assert.doesNotMatch(read("components/buyer-board-display.tsx"), /type="radio"|name="board_display"/);
  assert.doesNotMatch(read("app/(public)/buyer/account/requests/[id]/actions.ts"), /buyerBoardDisplayAction/);
  assert.doesNotMatch(read("app/crm/rfqs/[id]/board-panel.tsx"), /name="board_display"/);
  assert.doesNotMatch(read("app/crm/sourcing/new/staff-rfq-form.tsx"), /name="board_display"/);
  assert.doesNotMatch(read("app/crm/rfqs/[id]/board-actions.ts"), /board_display/);
  // Feed: bản che lấy từ liên hệ của RFQ, không lộ giá trị gốc.
  const contact = { company: "Acme Foods GmbH", contact_name: "Anna Weber", email: "anna@acme.de", phone: "+49 30 1234567", website: "acme.de" };
  const posts = await feed.listOpenBoardPosts({
    listRfqBoardPosts: async () => [{ id: "p1", rfq_id: "r1", status: "published", published_at: "2026-12-14", expires_at: "2026-12-30T00:00:00Z" }],
    getRfq: async () => ({ id: "r1", status: "matching", specs: { ...OPEN, buyer_contact: contact } }),
    listRfqMatches: async () => [],
  }, now);
  assert.deepEqual({ ...posts[0].buyer_masked }, { company: "A*** F*** GmbH", contact: "A*** W***", email: "a***@a***.de", phone: "+49 *** 67" });
  assert.doesNotMatch(JSON.stringify(posts), /Acme|Anna|anna@|1234567|acme\.de/, "Feed không mang giá trị gốc");
}
console.log("RFQ board display checks passed.");

// Tín hiệu người mua trên cổng NCC: đã kiểm tra, lịch sử, khối lượng; không còn tên công ty.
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
  assert.equal("named" in out.get("p1"), false, "Bài cũ chọn công khai cũng không hiện tên");
  assert.equal(out.get("p1").checked, true);
  assert.equal(out.get("p1").volume, "200 to 500 MT/year");
  assert.deepEqual({ ...out.get("p1").history }, { posted: 2, selected: 1 });
  assert.equal(out.get("p2").checked, false);
  assert.equal(out.get("p2").history, null, "Một bài, chưa chọn báo giá: không hiện lịch sử");
  assert.doesNotMatch(JSON.stringify([...out.values()]), /Acme|anna@|1234567|Hidden SARL/);
  const portal = read("app/supplier/portal/board/page.tsx");
  assert.match(portal, /boardBuyerSignals\(store, posts\)/, "Cổng NCC đọc tín hiệu người mua");
  assert.doesNotMatch(portal, /named\.company|buyer-company/, "Cổng không hiện tên công ty gốc");
  for (const file of ["app/(public)/buying-requests/page.tsx", "components/public/home-buying-requests.tsx", "lib/email/board.ts"].filter((f) => fs.existsSync(new URL(`../${f}`, import.meta.url))))
    assert.doesNotMatch(read(file), /board-signals|boardBuyerSignals/, `${file} không đọc tín hiệu người mua`);
}
console.log("RFQ board buyer signals checks passed.");

// Menu dưới trên điện thoại (17/12/2026): nút RFQ thay nút Sản phẩm, mở bảng yêu cầu mua hàng;
// nút giữa "Báo giá" vẫn mở form RFQ nên hai nút không trùng việc.
{
  const tab = read("components/public/mobile-tab-bar.tsx");
  assert.match(tab, /href=\{`\/buying-requests\$\{lang\}`\}[^>]*data-testid="mobile-tab-rfqs"/, "Nút RFQ mở bảng yêu cầu mua hàng");
  assert.doesNotMatch(tab, /products: "Sản phẩm"|#categories/, "Bỏ nút Sản phẩm");
  assert.match(tab, /href=\{`\$\{SOURCING_FORM_HREF\}\$\{lang\}`\}/, "Nút giữa vẫn mở form RFQ (giữ ?lang=vi)");
  const board = read("app/(public)/buying-requests/page.tsx");
  const buyerText = board.match(/buyerText: "([^"]+)"/g) ?? [];
  assert.equal(buyerText.length, 2);
  for (const text of buyerText) assert.doesNotMatch(text, /8/, "Khung người mua không lặp lại câu 8 nhà cung cấp ở trên");
}

// Văn phong trang bảng (17/12/2026, mô hình CLEAR): không hứa "ẩn danh" khi đã hiện liên hệ che một phần,
// không gắn nhãn "tiếng Việt" cho tiêu đề người mua viết, không lặp dòng tiêu đề trong mô tả.
{
  const board = read("app/(public)/buying-requests/page.tsx");
  const home = read("components/public/home-buying-requests.tsx");
  for (const [name, src] of [["board", board], ["home", home]]) {
    assert.doesNotMatch(src, /ẩn danh|stay anonymous|—/, `${name}: không có "ẩn danh" hay dấu gạch dài`);
  }
  assert.doesNotMatch(board, /Original request/, "Bỏ nhãn tiêu đề gốc tiếng Việt");
  assert.match(board, /if \(lines\[0\]\?\.trim\(\) === title\.trim\(\)\) lines\.shift\(\)/, "Mô tả bỏ dòng trùng tiêu đề");
  assert.match(board, /frequencyEn\(clean\(post\.frequency\)\)/, "Trang tiếng Anh hiện tần suất tiếng Anh");
}
