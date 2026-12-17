// node --experimental-strip-types scripts/check-rfq-form-compact.mjs
//
// Form 3 bước (17/12/2026: gộp Sản phẩm và Số lượng thành "Your request"; Liên hệ; Xem lại).
// Người mua đã có liên hệ từ RFQ trước thì bỏ qua bước Liên hệ. Chặn tái phát lỗi của wizard cũ:
// `validateStep(2)` kiểm company/contact/email/consent trong khi các ô đó chỉ render ở bước 3
// → bấm Continue không đi được và không có thông báo lỗi. Từ nay mỗi ô bắt buộc gắn với đúng
// một bước (FIELD_STEP), Continue chỉ kiểm ô của bước đang hiện, và ô đó PHẢI nằm trong bước đó.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'app/(public)/rfq/rfq-form.tsx');
const form = readFileSync(file, 'utf8');

/* 1. Ba bước, một hàm validate duy nhất */
assert.match(form, /function validateQuote\(\)/, 'Có đúng một hàm validate cho chế độ báo giá');
assert.doesNotMatch(form, /function validateStep\(/, 'Không có hàm validate riêng cho từng bước (nguồn lỗi cũ)');
assert.match(form, /return Object\.fromEntries\(Object\.entries\(all\)\.filter\(\(\[key\]\) => FIELD_STEP\[key\] === target\)\)/, 'Lỗi từng bước lọc từ validateQuote theo FIELD_STEP');
assert.match(form, /const found = errorsForStep\(step\);/, 'Continue chỉ kiểm ô của bước đang hiện');
assert.match(form, /if \(step < 3\) \{ next\(\); return; \}/, 'Enter ở bước 1–2 là Continue, không gửi');
assert.match(form, /goTo\(skipContact && step === 1 \? 3 : \(step \+ 1\) as Step\)/, 'Đã có liên hệ thì Continue nhảy thẳng tới Xem lại');
assert.match(form, /const skipContact = contactKnown && !editContact;/, 'Bỏ qua bước Liên hệ chỉ khi đã có liên hệ và chưa bấm sửa');
assert.match(form, /fetch\("\/api\/buyer\/rfq\/profile"/, 'Liên hệ cũ lấy từ route riêng của phiên người mua');
assert.match(form, /company: d\.company \|\| profile\.company/, 'Chỉ điền vào ô còn trống, không đè chữ người mua đã gõ');
assert.doesNotMatch(form, /function validateQuestion\(\)|mode === "question"/, 'Câu hỏi cho nhà cung cấp đã chuyển sang chat');

/* 2. Mỗi ô bị validate phải có trên màn hình (đúng lỗi cũ) */
function validatedKeys(source, fnName) {
  const start = source.indexOf(`function ${fnName}(`);
  assert.ok(start > 0, `Thiếu ${fnName}`);
  const end = source.indexOf('\n  }', start);
  const body = source.slice(start, end);
  return [...body.matchAll(/e\.([a-z_]+)\s*=/g)].map((m) => m[1]);
}

for (const [fn, keys] of [
  ['validateQuote', validatedKeys(form, 'validateQuote')],
]) {
  assert.ok(keys.length >= 4, `${fn} phải kiểm các ô bắt buộc`);
  for (const key of keys) {
    // id phải gắn trên chính control (input/select/textarea), không chỉ trên <Field>,
    // nếu không `focusFirstError()` không tìm thấy phần tử để cuộn tới.
    assert.match(
      form,
      new RegExp(`<(?:input|select|textarea|CountryInput)[^>]*id="rfq-${key}"|<(?:input|select|textarea)\\s*\\n\\s*id="rfq-${key}"`),
      `${fn}: control của "${key}" phải có id="rfq-${key}" để cuộn/focus tới được`,
    );
  }
}
const quoteKeys = validatedKeys(form, 'validateQuote');
for (const required of ['product_text', 'quantity', 'destination_country', 'company', 'contact_name', 'email', 'consent']) {
  assert.ok(quoteKeys.includes(required), `Báo giá vẫn phải bắt buộc "${required}"`);
}
assert.ok(!quoteKeys.includes('phone'), 'Số điện thoại không được bắt buộc (không dùng cho email NCC)');

/* 3. Ô bắt buộc nằm đúng bước của nó; trường nặng nằm trong mục chi tiết của bước */
const stepAt = [1, 2, 3].map((n) => form.indexOf(`{/* Bước ${n}:`));
const stepsEnd = form.indexOf('{honeypotControl}', stepAt[2]);
assert.ok(stepAt.every((at, i) => at > 0 && (i === 0 || at > stepAt[i - 1])) && stepsEnd > stepAt[2], 'Có đủ 3 khối bước theo thứ tự');
const stepBlock = (n) => form.slice(stepAt[n - 1], n < 3 ? stepAt[n] : stepsEnd);
const fieldStepSource = form.slice(form.indexOf('const FIELD_STEP'), form.indexOf('};', form.indexOf('const FIELD_STEP')));
const fieldStep = Object.fromEntries([...fieldStepSource.matchAll(/([a-z_]+): ([123])/g)].map((m) => [m[1], Number(m[2])]));
for (const key of validatedKeys(form, 'validateQuote')) {
  assert.ok(fieldStep[key], `"${key}" phải được gán vào một bước trong FIELD_STEP`);
  assert.ok(stepBlock(fieldStep[key]).includes(`id="rfq-${key}"`), `"${key}" phải render trong bước ${fieldStep[key]}`);
}
const detailsIn = (n) => stepBlock(n).indexOf('detailsSection(');
assert.ok([1, 2].every((n) => detailsIn(n) > 0), 'Bước nhập nào cũng có mục "Add details" riêng');
assert.ok(form.indexOf('<div id="rfq-details"') > 0, 'Có mục chi tiết thu gọn');
for (const [n, heavy] of [
  [1, 'label="Grade / spec"'], [1, 'label="Packaging / labelling"'],
  [1, 'label="Destination port"'], [1, 'label="Purchase frequency"'], [1, 'label="Required certificates (optional)"'],
  [1, 'label="Incoterm (optional)"'], [1, 'label="When do you need it? (optional)"'], [1, 'label="Target price (optional)"'],
  [2, 'label="Website"'], [2, 'label="Business type"'], [2, 'label="Additional notes"'],
]) {
  const at = stepBlock(n).indexOf(heavy);
  assert.ok(at > detailsIn(n), `${heavy} phải nằm trong mục chi tiết của bước ${n}`);
}
assert.match(form, /aria-expanded=\{detailsOpen\}/, 'Nút chi tiết phải công bố trạng thái cho trình đọc màn hình');
assert.match(form, /const \[detailsOpen, setDetailsOpen\] = useState\(false\)/, 'Mục "Add details" luôn đóng khi mở trang, chỉ mở khi người mua bấm');
assert.match(form, /setStep\(target\);\s*setDetailsOpen\(false\);/, 'Sang bước khác thì mục chi tiết đóng lại');
assert.doesNotMatch(form, /useState\(Boolean\(initialGrade\)/, 'Không tự mở mục chi tiết theo dữ liệu điền sẵn');

/* 4. Trường lõi hiện ngay trong bước của nó, không cần mở chi tiết */
for (const [n, core] of [
  [1, 'What do you need?'], [1, 'label="Spec sheet or photos (optional)"'],
  [1, 'label="Quantity"'], [1, 'label="Destination"'],
  [2, 'label="Company"'], [2, 'label="Your name"'], [2, 'label="Work email"'], [2, 'label="Phone / WhatsApp (optional)"'],
]) {
  const at = stepBlock(n).indexOf(core);
  assert.ok(at > 0 && at < detailsIn(n), `${core} phải hiện ngay ở bước ${n}, không nằm trong mục chi tiết`);
}

/* 4b. Khách chưa đăng nhập: form hiện ngay, xác minh email bằng mã 6 số NGAY TRONG form */
assert.match(form, /if \(!verifiedEmail\) \{[\s\S]*?requestCode\(\);/, 'Chưa đăng nhập: bấm gửi thì xin mã 6 số');
assert.match(form, /requestBuyerSignInAction\(\{ email: data\.email, challengeToken: signInToken/, 'Xin mã qua đúng action đăng nhập người mua, có challenge chống bot');
assert.match(form, /<FormChallenge key=\{signInRound\} purpose="buyer-sign-in"/, 'Challenge đăng nhập riêng, đổi sau mỗi lần xin mã');
assert.match(form, /verifyBuyerCodeAction\(\{ email: data\.email, code/, 'Xác minh mã bằng action sẵn có (server đặt phiên)');
assert.match(form, /setSignedIn\(email\);[\s\S]*?send\(email\);/, 'Mã đúng thì báo phiên cho header rồi gửi bằng email vừa xác minh');
assert.match(form, /readOnly=\{Boolean\(verifiedEmail\) \|\| codeSent\}/, 'Khoá ô email khi đã có phiên hoặc đã gửi mã');
assert.doesNotMatch(form, /requireBuyer\(/, 'Không còn mở hộp đăng nhập riêng');
assert.match(form, /email,\n/, 'Payload gửi email đã xác minh');
assert.match(form, /key === "websiteHp" \|\| !\(key in draft\.data\)/, 'Khôi phục bản nháp không bao giờ lấy honeypot');
assert.match(form, /draft\.path !== here/, 'Bản nháp chỉ khớp đúng URL');
assert.match(form, /DRAFT_TTL_MS = 24 \* 60 \* 60 \* 1000/, 'Bản nháp hết hạn sau 1 ngày');
assert.match(form, /onClick=\{\(\) => saveDraft\(draftData\(\)\)\}/, 'Đi qua Google thì lưu nháp trước');
assert.match(form, /attachment_names: attachments\.map\(\(file\) => file\.name\)/, 'Nháp chỉ giữ tên tệp, không giữ tệp');
assert.match(form, /setStep\(3\);\s*setRestoredMsg\(true\)/, 'Khôi phục nháp mở thẳng bước Xem lại');

/* 4c. Bước 3 Xem lại: tóm tắt có nút sửa, MỘT ô đồng ý, xác thực email và gửi */
const review = stepBlock(3);
assert.match(review, /reviewSections\.map/, 'Bước 4 tóm tắt từng phần');
assert.match(review, /onClick=\{\(\) => goTo\(section\.step\)\}/, 'Mỗi phần có nút Edit quay về đúng bước');
assert.equal((review.match(/type="checkbox"/g) ?? []).length, 2, 'Bước 4: ô đồng ý bắt buộc và ô nhận tin tuỳ chọn; RFQ chung luôn lên bảng, không còn ô chọn');
assert.doesNotMatch(form, /board_opt_in/, 'Không còn ô chọn đăng bảng');
assert.match(review, /\{!directForm && \(\s*<fieldset[\s\S]*?before it goes on the buying requests board\./, 'RFQ chung nói rõ sẽ lên bảng');
assert.ok(review.indexOf('<fieldset') < review.indexOf('id="rfq-consent"'), 'Chọn cách hiện trước, ô đồng ý sau');
assert.doesNotMatch(review, /rfq-buyer_volume_note|Typical volume|Up to 8 suppliers/, 'Không trùng ý, không còn ô sản lượng');
assert.match(review, /Your email and phone are never shown/, 'Không lộ liên hệ trên bảng');
assert.match(form, /board_display: !directForm && data\.board_display === "named" \? "named" : "anonymous"/, 'RFQ gửi thẳng NCC luôn ẩn danh trên dữ liệu bảng');
assert.match(review, /consent: e\.target\.checked, share_contact_consent: e\.target\.checked/, 'Ô đồng ý duy nhất bật cả hai cờ server đòi');
assert.match(review, /\{verifiedEmail \? "Send request" : "Verify email and send"\}/, 'Khách chưa đăng nhập thấy rõ bước xác thực email');
assert.match(review, /Your request is sent after you enter it\./, 'Nói rõ yêu cầu chỉ gửi sau khi nhập mã');
assert.match(review, /id="rfq-code"/, 'Ô nhập mã nằm ở bước Xem lại');
assert.doesNotMatch(form, /id="rfq-share_contact_consent"/, 'Không còn ô đồng ý thứ hai');

/* 4d. Tệp đính kèm: chỉ RFQ chung, giới hạn khớp server, tải lên sau khi RFQ được tạo */
assert.match(stepBlock(1), /\{!directForm && \(\s*<Field label="Spec sheet or photos \(optional\)"/, 'Chỉ RFQ chung có ô đính kèm');
assert.match(form, /const MAX_FILES = 3;/);
assert.match(form, /const MAX_FILE_BYTES = 2 \* 1024 \* 1024;/);
assert.match(form, /fetch\(`\/api\/buyer\/rfq\/\$\{encodeURIComponent\(rfqId\)\}\/files`, \{ method: "POST", body \}\)/, 'Tải tệp lên route của RFQ vừa tạo');
assert.match(form, /if \(!uploaded\) \{ setUploadFailedUrl\(res\.statusPageUrl\); return; \}/, 'Tải tệp lỗi thì không chuyển trang, báo rõ');
const buyerFiles = readFileSync(path.join(root, 'lib/rfq/buyer-files.ts'), 'utf8');
assert.match(buyerFiles, /RFQ_MAX_FILES = 3/);
assert.match(buyerFiles, /RFQ_MAX_FILE_BYTES = 2 \* 1024 \* 1024/);
assert.match(buyerFiles, /rfqChannel\(rfq\) !== "sourcing" \|\| rfq\.status === "spam"/, 'Chỉ RFQ chung, không phải spam, mới nhận tệp');
const uploadRoute = readFileSync(path.join(root, 'app/api/buyer/rfq/[id]/files/route.ts'), 'utf8');
assert.match(uploadRoute, /getBuyerSession\(\)/, 'Tải tệp cần phiên người mua');
assert.match(uploadRoute, /\(buyer\.email \?\? ""\)\.trim\(\)\.toLowerCase\(\) !== session\.email\.trim\(\)\.toLowerCase\(\)/, 'Chỉ chủ RFQ mới tải tệp');
assert.match(uploadRoute, /rfqAcceptsBuyerFiles\(rfq\)/, 'Route kiểm loại RFQ và hạn 1 giờ');
assert.match(uploadRoute, /uploadMime\(data\)/, 'Kiểm loại tệp theo nội dung, không tin tên tệp');
const downloadRoute = readFileSync(path.join(root, 'app/api/buyer/rfq/[id]/files/[fileId]/route.ts'), 'utf8');
assert.match(downloadRoute, /hasPermission\(staff\.role, "rfq\.view"\)/, 'Nhân viên cần quyền rfq.view để tải tệp');
assert.match(downloadRoute, /"Content-Security-Policy": "sandbox"/, 'Tệp tải về chạy trong sandbox');

/* 5. Không mất dữ liệu khi submit: mọi trường vẫn được gửi dù bị ẩn */
const submitPayload = form.slice(form.indexOf('submitRfqAction({'), form.indexOf('});', form.indexOf('submitRfqAction({')));
for (const field of ['quantity', 'unit', 'frequency', 'incoterm', 'destination_country', 'destination_port', 'needed_by', 'shipment_month', 'marketing_opt_in', 'packaging', 'certifications', 'message', 'phone', 'website', 'business_type', 'wants_samples', 'wants_inspection', 'wants_video_call', 'preferred_supplier_ids', 'honeypot', 'challenge_token']) {
  assert.ok(new RegExp(`\\b${field}:`).test(submitPayload), `Payload còn gửi "${field}"`);
}

// 24/11/2026 (chủ dự án): giá mục tiêu và phương thức vận chuyển quay lại form chính, luôn chia sẻ cho NCC.
assert.match(submitPayload, /\.\.\.targetPricePayload\(data\.target_price, data\.target_price_basis\)/, 'Payload gửi giá mục tiêu');
assert.match(submitPayload, /shipping_method: data\.shipping_method \|\| null/, 'Payload gửi phương thức vận chuyển');
assert.match(form, /share_target_price: true \}/, 'Có giá mục tiêu thì luôn chia sẻ cho NCC');
assert.match(form, /target_price: null, target_price_currency: null, target_price_unit: null, share_target_price: false/, 'Bỏ trống giá thì không gửi gì');

/* 6. Chống spam và prefill không bị mất */
assert.match(form, /<FormChallenge purpose="rfq"/);
assert.match(form, /challenge_token: challengeToken/);
assert.match(form, /data\.websiteHp/, 'Honeypot vẫn được gửi');
assert.match(form, /preferred_supplier_ids: initialSupplierIds/, 'NCC buyer chỉ định vẫn được giữ');
assert.match(form, /source_product_id/, 'Liên kết sản phẩm nguồn vẫn được gửi');

/* 7. Gọn thật: đếm số Field hiển thị ngay ở mỗi bước (trước mục chi tiết) */
const visibleFields = [1, 2].map((n) => (stepBlock(n).slice(0, detailsIn(n)).match(/<Field\b/g) ?? []).length);
// 17/12/2026: bước 1 chỉ còn mô tả, số lượng, nơi giao và tệp; mọi ô tuỳ chọn khác trong Add details.
assert.ok(visibleFields[0] <= 4 && visibleFields[1] <= 6, `Bước 1 tối đa 4 ô hiện ngay, bước Liên hệ 6; đang có ${visibleFields.join('/')}`);

/* 8b. Bố cục cột: trang rộng 1120px, sidebar 280-300px, hàng số lượng theo container query */
const rfqPublicPage = readFileSync(path.join(root, 'app/(public)/rfq/page.tsx'), 'utf8');
assert.match(rfqPublicPage, /max-w-\[1120px\]/, 'Khung trang RFQ rộng 1120px');
assert.match(form, /lg:grid-cols-\[minmax\(0,1fr\)_290px\]/, 'Cột "Your request" rộng 290px');
assert.match(form, /className="@container"/, 'Nhóm số lượng/điểm đến dùng container query, không dùng breakpoint màn hình');
assert.match(form, /@min-\[640px\]:grid-cols-2/, 'Container ≥640px mới chia hai cột Destination | Port');
assert.doesNotMatch(form, /grid gap-4 sm:grid-cols-3">\s*<Field label="Quantity"/, 'Không xếp Quantity/Destination/Port thành ba cột');

/* 8c. Không điền sẵn tiêu đề sản phẩm vào ô mô tả */
assert.match(form, /product_text: "",/, 'Ô "What do you need?" bắt đầu trống, không nhét tiêu đề sản phẩm vào');
assert.doesNotMatch(form, /product_text: initialProduct/, 'Không prefill tiêu đề sản phẩm');

/* 9. Hai trạng thái: có thẻ sản phẩm (từ PDP) và vào từ menu */
assert.match(form, /label=\{contextProduct \? "Your requirements" : "What do you need\?"\}/, 'Có thẻ sản phẩm thì nhãn là "Your requirements", vào từ menu là "What do you need?"');
assert.match(form, /required=\{!contextProduct\}/, 'Ô yêu cầu chỉ bắt buộc khi KHÔNG có thẻ sản phẩm');
assert.match(form, /if \(!contextProduct && !data\.product_text\.trim\(\)\)/, 'Validate bỏ qua mô tả khi server đã biết sản phẩm');
assert.match(form, /\{ key: "product", label: "Product", step: 1, done: true \}/, 'Checklist tự tick dòng "Product" khi có thẻ ngữ cảnh');
assert.match(form, /ContextProduct\.checks|contextProduct\.checks/, 'Hiện tên bước xác minh đã duyệt');
assert.doesNotMatch(form, /\d\/3 approved/, 'Không hiện "x/3 approved" trên thẻ sản phẩm');
assert.match(form, /Supplier holds:/, 'Có chip chứng nhận của nhà cung cấp');
assert.match(form, /See certificates/, 'Có link xem chứng nhận trên hồ sơ nhà cung cấp');
assert.match(form, /<details[^>]*>\s*<summary[^>]*>Packaging and lead time/, 'Đóng gói và lead time nằm trong <details>');
assert.doesNotMatch(form, /preview=1|Opened from a product page/, 'Không có thanh chuyển trạng thái trong production');

const productPage = readFileSync(path.join(root, 'app/(public)/products/[slug]/[productId]/page.tsx'), 'utf8');
assert.match(productPage, /rfqGrade/ , 'Trang sản phẩm truyền grade sang form');
assert.match(productPage, /&grade=\$\{encodeURIComponent\(rfqGrade\)\}/, 'Link RFQ từ trang sản phẩm mang theo grade');

/* 8. Thanh tiến độ + giá mục tiêu mặc định riêng tư (chính sách, không chỉ giao diện) */
assert.match(form, /const requiredChecks = \[/, 'Có danh sách ô bắt buộc cho thanh tiến độ');
for (const key of ['product_text', 'quantity', 'destination_country', 'company', 'contact_name', 'email']) {
  assert.match(form, new RegExp(`key: "${key}"`), `Thanh tiến độ theo dõi "${key}"`);
}
assert.match(form, /\{completed\}\/\{requiredChecks\.length\} required/, 'Hiện số ô đã điền trên tổng số');
// 17/12/2026 (chủ dự án duyệt): giá mục tiêu, Incoterm, tháng cần hàng và vận chuyển vào Add details của bước 1.
const targetAt = form.indexOf('label="Target price (optional)"');
const shippingAt = form.indexOf('label="Shipping method (optional)"');
const incotermAt = form.indexOf('label="Incoterm (optional)"');
for (const [label, at] of [['Target price', targetAt], ['Incoterm', incotermAt], ['Shipping method', shippingAt]]) {
  assert.ok(at > stepAt[0] + detailsIn(1) && at < stepAt[1], `${label} nằm trong Add details của bước 1`);
}
assert.ok(incotermAt > targetAt, 'Incoterm đứng ngay sau Target price');
assert.match(form, /const DETAIL_FIELDS = new Set\(\["target_price"\]\)/, 'Lỗi giá mục tiêu mở mục chi tiết');
assert.match(form, /if \(DETAIL_FIELDS\.has\(first\)\) setDetailsOpen\(true\);/);

/* 8a. Danh mục tự đoán, gợi ý theo danh mục, không điền sẵn giá trị */
assert.match(form, /detectCategory\(d\.product_text, categories\)/, 'Danh mục đoán theo chữ người mua gõ');
assert.match(form, /if \(categoryTouched \|\| contextProduct \|\| initialProductId\) return;/, 'Không đoán đè khi người mua đã chọn hoặc hỏi về một sản phẩm');
assert.match(form, /setCategoryTouched\(true\); update\("category_slug"/, 'Chọn danh mục bằng tay thì thôi tự đoán');
assert.match(form, /Suppliers usually need: \{hintText\}/, 'Gợi ý nên ghi gì theo danh mục');
assert.doesNotMatch(form, /product_text: categoryHint|setData\([^)]*product_text: .*hint/, 'Không điền gợi ý vào ô mô tả');
assert.doesNotMatch(form, /Share my target price/, 'Không có ô tích chia sẻ: giá mục tiêu luôn hiện cho NCC');
// RFQ gửi thẳng NCC không qua Vexim: không có ô ghi chú chỉ Vexim đọc.
assert.match(form, /\{!directForm && \(\s*<Field label="Additional notes"/, 'Form gửi thẳng NCC không có ghi chú riêng');
assert.match(form, /message: directForm \? null : data\.message \|\| null/, 'Form gửi thẳng NCC không gửi ghi chú riêng');
assert.match(form, /maxLength=\{4000\}/, 'Mô tả sản phẩm bị giới hạn 4.000 ký tự');

/* 10. Ô tháng giao hàng và câu chú thích giá mục tiêu */
// Chốt theo yêu cầu: giữ ô chọn tháng của trình duyệt. Placeholder ("---- month ----" /
// "---- năm ----") do ngôn ngữ máy người dùng quyết định, không do trang — đây là đánh đổi
// đã được chấp nhận, nên guard chỉ kiểm giá trị vẫn ở định dạng YYYY-MM.
assert.match(form, /<input type="month"[^>]*value=\{data\.shipment_month\}/, 'Shipment month là ô chọn tháng của trình duyệt');
assert.doesNotMatch(form, /shipmentMonths/, 'Không còn danh sách tháng tự dựng');
assert.doesNotMatch(form, /Only Vexim sees it unless you tick this box/, 'Đã bỏ câu chú thích dưới ô chia sẻ giá mục tiêu');

/* 11. Ẩn thông minh khi hỏi về một sản phẩm cụ thể */
assert.match(form, /const productTargeted = Boolean\(contextProduct\) \|\| Boolean\(initialProductId && initialCategory\)/, 'Nhận biết RFQ theo sản phẩm');
assert.match(form, /\{showCategory && \(\s*<Field label="Category">/, 'Ô Category chỉ hiện ở RFQ chung');
assert.match(form, /\{showGrade && \(\s*<Field\s+label="Grade \/ spec"/, 'Ô Grade / spec ẩn khi sản phẩm đã có grade');
assert.match(form, /category_slug: initialCategory \?\? ""/, 'Danh mục của sản phẩm vẫn được gửi dù ô bị ẩn');
assert.match(form, /relevantGradeTags\(/, 'Chip grade được lọc theo đúng ngành hàng');
assert.doesNotMatch(form, /categorySpecs\[data\.category_slug\]\.grades\.map/, 'Không render thẳng toàn bộ grade của danh mục');
assert.doesNotMatch(form, /W320, WW240, LP/, 'Placeholder grade không còn thiên về hạt điều');

/* 12. Placeholder: ghi chú riêng không lặp "target port" (đã có ô Port) */
assert.doesNotMatch(form, /target port/i, 'Private note không nhắc target port nữa');
const phoneAt = stepBlock(2).indexOf('id="rfq-phone"');
assert.ok(phoneAt > 0 && phoneAt < detailsIn(2), 'Phone / WhatsApp ở bước Liên hệ, ngoài mục chi tiết');

console.log(`✅ RFQ form 3 bước: ${visibleFields.join('/')} ô hiện ngay mỗi bước, mọi ô bắt buộc nằm đúng bước, chi tiết đóng mặc định, khách xác minh email bằng mã ngay trong form.`);
