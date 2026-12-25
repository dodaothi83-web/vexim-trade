// node --experimental-strip-types scripts/check-rfq-form-compact.mjs
//
// Form thư hỏi hàng (17/12/2026, chủ dự án duyệt): MỘT màn hình như một lá thư hỏi hàng.
// Người mua chỉ để lại tên sản phẩm, yêu cầu bằng lời của họ, số lượng, nơi giao và email đã
// xác minh; quy cách, đóng gói, giá... hệ thống tách từ thư sau khi gửi (lib/rfq/enrich.ts).
// Công ty và tên bổ sung sau trên trang yêu cầu, không chặn việc gửi.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const form = read('app/(public)/rfq/rfq-form.tsx');

/* 1. Một màn hình: không còn bước, không còn mục "Add details" */
assert.doesNotMatch(form, /const STEPS|FIELD_STEP|goTo\(|initialStep|Continue <ArrowRight/, 'Không còn wizard nhiều bước');
assert.doesNotMatch(form, /detailsSection\(|id="rfq-details"|Review and send/, 'Không còn mục chi tiết hay bước Xem lại');
assert.match(form, /function validateQuote\(\)/, 'Một hàm validate duy nhất');

/* 2. Ô bắt buộc đúng như đã duyệt, và mỗi ô bị validate có control đúng id để cuộn tới */
const start = form.indexOf('function validateQuote(');
const body = form.slice(start, form.indexOf('\n  }', start));
const keys = [...body.matchAll(/e\.([a-z_]+)\s*=/g)].map((m) => m[1]);
assert.deepEqual([...new Set(keys)].sort(), ['consent', 'destination_country', 'email', 'phone', 'product_name', 'product_text', 'quantity'].sort(),
  'Chỉ đòi tên sản phẩm, yêu cầu, số lượng, nơi giao, email và ô đồng ý; số điện thoại chỉ đòi khi nhờ Vexim tìm');
assert.match(body, /if \(managed\) e\.phone = t\.errors\.phoneRequired;\s*else if \(phone && phone !== profile\?\.phone\) e\.phone/, 'RFQ công khai và đích danh không đòi số, có nhập thì cần mã nước');
for (const key of keys) {
  assert.match(form, new RegExp(`<(?:input|select|textarea|CountryInput)[^>]*id="rfq-${key}"|<(?:input|select|textarea)\\s*\\n\\s*id="rfq-${key}"`),
    `control của "${key}" phải có id="rfq-${key}"`);
}
assert.match(body, /!contextProduct && !data\.product_name\.trim\(\)/, 'Có thẻ sản phẩm thì không đòi tên sản phẩm');
assert.match(body, /!contextProduct && data\.product_text\.trim\(\)\.length < MIN_DETAILS/, 'Thư quá ngắn bị nhắc viết thêm');
// Chứng nhận từ \"Đăng yêu cầu tương tự\" nằm ngoài ô yêu cầu, chỉ nối vào khi gửi.
assert.match(form, /product_text: \"\",/, 'Ô yêu cầu luôn bắt đầu trống');
assert.match(form, /const MIN_DETAILS = 20;/, 'Ngưỡng khớp cờ too_short của scoreSpam');

/* 3. Ô đã bỏ khỏi form: không hiện, nhưng payload gửi null để hệ thống tách từ thư */
for (const gone of ['label="Company"', 'label="Your name"', 'Phone / WhatsApp', 'label="Company country"', 'label="Website"', 'label="Business type"',
  'Target price (optional)', 'Shipping method', 'Packaging / labelling', 'Required certificates', 'Purchase frequency',
  'Grade / spec', 'Additional notes', 'Pre-shipment inspection', 'Video factory call', 'How suppliers see your request']) {
  assert.ok(!form.includes(gone), `Form không còn ô "${gone}"`);
}
const payload = form.slice(form.indexOf('submitRfqAction({'), form.indexOf('}).catch', form.indexOf('submitRfqAction({')));
for (const field of ['frequency', 'target_price', 'shipping_method', 'packaging', 'certifications', 'message']) {
  assert.match(payload, new RegExp(`\\b${field}: null,`), `Payload gửi "${field}: null" để enrich chỉ điền ô trống`);
}
for (const field of ['product_name', 'product_text', 'source_product_id', 'category_slug', 'grade', 'quantity', 'unit', 'incoterm', 'destination_country', 'destination_port', 'payment_terms',
  'shipment_month', 'wants_samples', 'preferred_supplier_ids', 'marketing_opt_in', 'honeypot', 'challenge_token', 'email', 'consent', 'share_contact_consent']) {
  assert.ok(new RegExp(`\\b${field}[:,]`).test(payload), `Payload còn gửi "${field}"`);
}
assert.match(payload, /share_contact_consent: data\.consent,/, 'Một ô đồng ý bật cả hai cờ server đòi');
assert.match(payload, /board_display: "anonymous",/, 'RFQ chung lên bảng ẩn danh; đổi trên trang yêu cầu');
assert.match(payload, /company: profile\?\.company \?\? ""/, 'Chỉ gửi công ty người mua đã tự nhập ở RFQ trước');
assert.match(form, /fetch\("\/api\/buyer\/rfq\/profile"/, 'Liên hệ cũ lấy từ route riêng của phiên người mua');
assert.match(form, /router\.push\(rfqHref\(`\$\{res\.statusPageUrl\}\?sent=1`, lang\)\)/, 'Gửi xong mở trang yêu cầu, có ô bổ sung công ty và tên');

/* 4. Mẫu thư chỉ điền khi người mua bấm, không xoá chữ đã gõ */
assert.match(form, /onClick=\{applyTemplate\}/, 'Có nút "Use a template"');
assert.match(form, />\s*\{t\.form\.useTemplate\}\s*</);
assert.match(read("lib/i18n/rfq-form.ts"), /useTemplate: "Use a template"/);
assert.match(form, /current \? `\$\{current\}\\n\\n\$\{template\}` : template/, 'Ô đã có chữ thì nối mẫu bên dưới');
assert.doesNotMatch(form, /useEffect\([^)]*product_text: categoryHint/, 'Không tự điền gợi ý vào thư');
assert.doesNotMatch(form, /Write with AI|AI-powered|✨/, 'Không dùng chữ quảng cáo AI trên form');

/* 5. Xác minh email bằng mã 6 số ngay trong form (khách chưa đăng nhập) */
assert.match(form, /if \(!verifiedEmail\) \{[\s\S]*?requestCode\(\);/);
assert.match(form, /requestBuyerSignInAction\(\{ email: data\.email, challengeToken: signInToken/);
assert.match(form, /<FormChallenge key=\{signInRound\} purpose="buyer-sign-in"/);
assert.match(form, /await verifyCode\(data\.email, code\)/);
assert.doesNotMatch(form, /verifyBuyerCodeAction/, 'Server Action đặt cookie làm /rfq dựng lại form, mất nội dung và thông báo lỗi');
assert.doesNotMatch(form.slice(form.indexOf('function confirmCode'), form.indexOf('function send(')), /clearDraft/, 'Chưa gửi được thì giữ bản nháp');
assert.match(form, /setSignedIn\(email\);[\s\S]*?send\(email\);/);
assert.match(form, /readOnly=\{codeSent\}/, 'Đã gửi mã thì khoá ô email');
assert.match(form, /key === "websiteHp" \|\| !\(key in draft\.data\)/, 'Khôi phục nháp không lấy honeypot');
assert.match(form, /draft\.path !== here/);
assert.match(form, /DRAFT_TTL_MS = 24 \* 60 \* 60 \* 1000/);
assert.match(form, /onClick=\{\(\) => saveDraft\(draftData\(\)\)\}/, 'Đi qua Google thì lưu nháp trước');
assert.match(form, /attachment_names: attachments\.map\(\(file\) => file\.name\)/);
assert.match(form, /<FormChallenge purpose="rfq"/);
assert.match(form, /challenge_token: challengeToken/);
assert.match(form, /preferred_supplier_ids: initialSupplierIds/);

/* 6. Tệp đính kèm: chỉ RFQ chung, giới hạn khớp server */
assert.match(form, /\{!directForm && \(\s*<Field label=\{t\.form\.files\}/);
assert.match(read("lib/i18n/rfq-form.ts"), /files: "Spec sheet or photos \(optional\)"/);
assert.match(form, /const MAX_FILES = 3;/);
assert.match(form, /const MAX_FILE_BYTES = 2 \* 1024 \* 1024;/);
assert.match(form, /if \(!uploaded\) \{ setUploadFailedUrl\(res\.statusPageUrl\); return; \}/);
const buyerFiles = read('lib/rfq/buyer-files.ts');
assert.match(buyerFiles, /RFQ_MAX_FILES = 3/);
assert.match(buyerFiles, /RFQ_MAX_FILE_BYTES = 2 \* 1024 \* 1024/);

/* 7. Gọn thật: số ô <Field> trên form */
const fields = (form.match(/<Field\b/g) ?? []).length;
assert.ok(fields <= 10, `Form tối đa 10 ô (tên, tệp, số lượng, quốc gia nhập khẩu, cảng đích, tháng, Incoterm, thanh toán, email, điện thoại); đang có ${fields}`);
assert.match(form, /<Field label=\{t\.form\.phone\} required=\{managed\}/, 'Một ô điện thoại cạnh email, chỉ bắt buộc khi nhờ Vexim tìm');
assert.doesNotMatch(form, /<aside|requiredChecks/, 'Một cột: bỏ thẻ tiến độ cạnh form (chủ sàn 23/12/2026)');
assert.match(form, /@min-\[640px\]:grid-cols-2/);

/* 8. Danh mục tự đoán, đổi tại chỗ */
assert.match(form, /detectCategory\(`\$\{d\.product_name\}\\n\$\{d\.product_text\}`, categories\)/, 'Đoán danh mục từ tên và thư');
assert.match(form, /if \(categoryTouched \|\| contextProduct \|\| initialProductId\) return;/);
assert.match(form, /setCategoryTouched\(true\); update\("category_slug"/);
assert.match(form, /fill\(t\.form\.suppliersNeed, \{ hint: hintText \}\)/);
assert.match(read("lib/i18n/rfq-form.ts"), /suppliersNeed: "Suppliers usually need: \{hint\}\."/);

/* 9. Server: chỉ email là bắt buộc, không xoá liên hệ CRM đang có */
const submit = read('lib/rfq/submit.ts');
assert.doesNotMatch(submit, /Please enter your company name, contact name and email\./, 'Server không còn đòi công ty và tên');
assert.match(submit, /contactLater: true,/, 'Thiếu công ty/tên chỉ là cờ, không giữ RFQ lại');
assert.match(submit, /contact_name: typed\(buyerInput\.contact_name, buyer\.contact_name\)/, 'Ô trống không xoá tên trong CRM');
assert.match(read('lib/rfq/buyer-contact.ts'), /typeof obj\.company !== "string" \|\| typeof obj\.email !== "string"/,
  'RFQ trực tiếp chưa có công ty vẫn tới được nhà cung cấp (email đã xác minh là đủ)');

/* 10. Trang yêu cầu: ô bổ sung liên hệ */
const page = read('app/(public)/buyer/account/requests/[id]/page.tsx');
const actions = read('app/(public)/buyer/account/requests/[id]/actions.ts');
assert.match(page, /<BuyerContactPrompt /);
assert.match(page, /buyer_contact_consent_source === "rfq_form"/, 'Chỉ bản liên hệ người mua tự nhập');
assert.match(actions, /export async function buyerContactAction/);
assert.match(actions, /requireOwnedBuyerEnquiry\(\{ id: rfqId, next: back \}\)/, 'Chỉ chủ RFQ mới sửa liên hệ');
assert.match(actions, /snapshotBuyerContact\(\{ company, contact_name: contactName, email,/, 'Email luôn là email của tài khoản');
assert.match(actions, /action: "buyer_contact_completed"/, 'Có nhật ký thay đổi');

console.log(`✅ RFQ thư hỏi hàng: một màn hình, ${fields} ô, chỉ đòi sản phẩm, yêu cầu, số lượng, nơi giao và email; công ty bổ sung sau khi gửi.`);
