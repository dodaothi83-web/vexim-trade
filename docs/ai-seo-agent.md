# AI SEO Manager – giai đoạn 2: nền móng & quản trị

Cập nhật 18/12/2026. Giai đoạn này **chưa viết bài, chưa có cron, chưa tự đăng**. Chỉ có nền móng để các giai đoạn sau gọi AI an toàn: client OpenAI dùng chung, ngân sách, dừng khẩn cấp, nhật ký chi phí, lịch sử phiên bản bài viết và trang quản trị trong CRM.

> Chỉ hoạt động sau khi chạy migration `supabase/migrations/20270115_ai_seo_foundation.sql`. Trước đó trang CRM hiện thông báo "Chưa áp dụng migration", còn blog chạy y như cũ.

## Kiến trúc

| Thành phần | File | Vai trò |
|---|---|---|
| Bảng giá có phiên bản | `lib/ai/pricing.ts` | Giá USD/1M token theo model, phí web search, `pricing_version`. Ghi đè bằng `OPENAI_PRICING_JSON`. Model không có giá → `null`, bên gọi phải từ chối. |
| Client OpenAI | `lib/ai/openai-client.ts` | Responses API: timeout từng lượt, thử lại có giới hạn (408/409/429/5xx, không thử lại `insufficient_quota`), Structured Outputs (`text.format.json_schema`), công cụ `web_search` (`max_tool_calls`, lọc tên miền), `store: false`, header `X-Client-Request-Id`, đọc `x-request-id`, đếm token / token cache / lượt web search, tính chi phí. |
| Governor (ngân sách + dừng) | `lib/seo-agent/store.ts` → `seoGovernor()` | Chỉ nhận tính năng `seo.*`. Gọi `ai_seo_reserve` trước và `ai_usage_settle` sau mỗi lời gọi. |
| Governor bộ nhớ | `lib/seo-agent/memory-governor.ts` | Cùng quy tắc, dùng cho kiểm thử và chế độ demo không có Supabase. |
| Cấu hình | `lib/seo-agent/settings-schema.ts` | Mặc định, kiểm tra form, đầu tháng theo múi giờ. |
| Quy tắc xuất bản | `lib/blog/post-governance.ts` | Bài AI chỉ con người đăng; tuỳ chọn tách người sửa và người đăng. |
| Lịch sử bài viết | `lib/blog/post-history.ts` | Ghi phiên bản, người tạo/sửa/đăng, audit_log. Lỗi chỉ ghi log, không chặn việc lưu. |
| CRM | `app/crm/seo/` (`page.tsx`, `usage/`, `settings/`, `seo-actions.ts`) | Tổng quan, Chi phí AI, Cài đặt agent, nút dừng khẩn cấp. |

Các tính năng AI đang chạy (dịch nội dung, dịch chat, quét chứng nhận, nghiên cứu mùa vụ, trợ lý soạn nháp) **không** dùng client mới và **không** bị nút dừng SEO ảnh hưởng. Prompt và model của chúng giữ nguyên.

### Cách một tính năng SEO sau này gọi AI

```ts
import { createOpenAiClient } from "@/lib/ai/openai-client";
import { seoGovernor } from "@/lib/seo-agent/store";

const ai = createOpenAiClient(seoGovernor());
const result = await ai.call({
  feature: "seo.research",          // bắt buộc tiền tố seo.
  jobId: "brief-123",
  model: settings.research_model,   // phải có trong bảng giá
  instructions: "...", input: "...",
  maxOutputTokens: 1500, timeoutMs: 90_000, maxRetries: 2,
  jsonSchema: { name: "brief", schema: { /* JSON Schema */ } },
  webSearch: { maxCalls: 5 },
});
if (!result.ok) { /* result.code: budget_exceeded | emergency_stop | timeout | ... */ }
```

## Thay đổi database (chỉ bổ sung)

`supabase/migrations/20270115_ai_seo_foundation.sql`:

- **`ai_usage_log`**: feature, job_id, request_id (duy nhất), openai_request_id, model, input/cached/output tokens, web_search_calls, reserved_cost_usd, estimated_cost_usd, pricing_version, status (`reserved | succeeded | failed | refused`), error_code, attempts, duration_ms, created_at, settled_at. **Không có cột nào chứa prompt, câu trả lời, khoá API hay dữ liệu khách hàng.**
- **`seo_agent_settings`**: một dòng (`id = true`). enabled, auto_research, auto_generation, auto_publish (CHECK luôn false), daily_article_limit (0–1), weekly_article_limit (0–3), monthly_budget_usd (0–100, mặc định 20), timezone (mặc định Asia/Ho_Chi_Minh), emergency_stop, require_separate_publisher, research/writer/reviewer_model, updated_by, updated_at. Mọi cờ tự động mặc định **tắt**, agent mặc định **tắt**.
- **`post_revisions`**: post_id (xoá theo bài), revision_number (duy nhất theo bài), snapshot, actor_id, actor_type (`human | ai | system`), change_reason, created_at.
- **`posts`** thêm: `origin` (mặc định `human`, CHECK `human|ai`), `created_by`, `updated_by`, `published_by`, `ai_review`. Bài cũ thành `human`, các cột người để trống.
- Hàm: `ai_seo_reserve`, `ai_usage_settle`, `add_post_revision`. Trigger `posts_ai_publish_guard`: bài `origin = 'ai'` chuyển sang published phải có `published_by` là người (không bắt đầu bằng `ai:` / `system:`), và không đổi được `origin` từ `ai` về `human`.
- RLS bật trên mọi bảng mới, không có policy; quyền bảng và hàm chỉ cấp cho `service_role`.

## Quyền

- `seo.manage` (mới): chỉ **admin**. Mở AI SEO Manager, đổi cấu hình, bật/tắt dừng khẩn cấp, xem chi phí. Biên tập viên và kinh doanh **không** được cấp tự động.
- `blog.manage` giữ nguyên: admin, kinh doanh, biên tập viên vẫn viết/sửa/đăng bài như trước.
- Kiểm tra ở máy chủ: trang dùng `requirePagePermission("seo.manage")`, action dùng `guard("seo.manage")`.
- Bài do AI tạo: chỉ nhân viên đã đăng nhập đăng được (kiểm ở `savePostAction` và chốt lại bằng trigger trong database). Khi bật "người đăng phải khác người sửa cuối", người sửa nháp cuối không tự đăng và lần đăng không được sửa nội dung cùng lúc. Mặc định tắt để một quản trị viên vẫn tự duyệt và đăng được. Bài do người viết không bị ảnh hưởng.

## Ngân sách

1. Client tính **chi phí trần** của một lượt: token đầu vào ước lượng (≈ 3 ký tự/token) + toàn bộ `max_output_tokens` + số lượt web search tối đa (phí lượt + khối 8.000 token nội dung). Nhân với số lượt có thể thử.
2. `ai_seo_reserve` khoá dòng cấu hình (`FOR UPDATE`), cộng mọi chi phí SEO của tháng (dòng `reserved` tính theo mức giữ chỗ, dòng đã xong tính theo chi phí ước tính), rồi chỉ giữ chỗ khi tổng mới ≤ ngân sách. Các yêu cầu song song chạy nối tiếp nên không thể cùng vượt ngân sách.
3. Sau khi gọi, `ai_usage_settle` thay phần giữ chỗ bằng chi phí thật. Lượt bị timeout/mất kết nối được tính theo mức trần vì không biết OpenAI đã tính phí hay chưa.
4. Model chưa có giá → từ chối trước khi gọi (`pricing_unknown`). Bảng giá lỗi → dùng bảng mặc định.
5. Đầu tháng tính theo `timezone` trong cấu hình.

Chi phí là **ước tính** theo bảng giá trong code, không phải hoá đơn. Đối chiếu định kỳ với trang Usage của OpenAI.

## Dừng khẩn cấp

Có hai cách, chỉ chặn tính năng `seo.*`:

- Nút **Dừng khẩn cấp AI SEO** trên trang Tổng quan (ghi `seo.emergency_stop_on/off` vào audit_log).
- Biến môi trường `SEO_AGENT_EMERGENCY_STOP=true`: có tác dụng ngay cả khi database lỗi hoặc chưa chạy migration.

Tắt "Bật AI SEO Manager" cũng làm mọi lời gọi SEO bị từ chối (`agent_disabled`).

## Cấu hình mặc định

| Mục | Giá trị |
|---|---|
| Agent | Tắt |
| Tự nghiên cứu / tự viết / tự đăng | Tắt / tắt (khoá) / tắt (không hỗ trợ) |
| Bài mới | tối đa 1/ngày, 3/tuần |
| Ngân sách | 20 USD/tháng |
| Múi giờ | Asia/Ho_Chi_Minh |
| Model | gpt-4.1-mini cho cả ba vai trò |
| Ưu tiên nội dung (giai đoạn 3) | Cashew Kernels → Black Pepper → Cinnamon & Star Anise |

Bảng giá 17/12/2026 (Standard, USD/1M token: vào / cache / ra): gpt-4.1-mini 0.40 / 0.10 / 1.60; gpt-4.1 2.00 / 0.50 / 8.00; gpt-5.4-mini 0.75 / 0.075 / 4.50; gpt-6.2-sol 2.00 / 0.10 / 10.00. Web search 10 USD/1.000 lượt. Nguồn: https://developers.openai.com/api/docs/pricing.

## Áp dụng migration

Thứ tự: `20270115_ai_seo_foundation.sql` rồi `20270116_ai_seo_phase3.sql`. Sau migration 3: `select count(*) from seo_keywords;` trả 0, trang `/crm/seo/keywords` hết thông báo thiếu migration.

1. Sao lưu (Supabase → Database → Backups) hoặc chạy trên nhánh staging trước.
2. Chạy toàn bộ `supabase/migrations/20270115_ai_seo_foundation.sql` trong SQL Editor (chạy lại nhiều lần vẫn an toàn).
3. Kiểm tra: `select * from seo_agent_settings;` trả một dòng, mọi cờ `false`.
4. Mở `/crm/seo` bằng tài khoản admin: thông báo "Chưa áp dụng migration" biến mất.
5. Sửa và lưu một bài blog: phần "Lịch sử phiên bản" xuất hiện ở trang sửa bài.

Kiểm thử cục bộ: `npm run check:ai-seo` (AI giả lập, không gọi OpenAI). Kiểm thử SQL trên Postgres thử nghiệm: `AI_SEO_TEST_DATABASE_URL=postgres://… node scripts/check-ai-seo-migration.mjs` (script từ chối URL Supabase thật).

## Gỡ bỏ (rollback)

- **Code**: revert PR. Code cũ không đọc các bảng/cột mới nên chạy bình thường dù migration vẫn còn.
- **Database** (chỉ khi thật cần, dữ liệu nhật ký sẽ mất):

```sql
drop trigger if exists posts_ai_publish_guard on public.posts;
drop function if exists public.posts_ai_publish_guard();
drop function if exists public.add_post_revision(uuid, jsonb, text, text, text);
drop function if exists public.ai_usage_settle(uuid, text, text, integer, integer, integer, integer, numeric, integer, text, integer);
drop function if exists public.ai_seo_reserve(text, text, uuid, text, numeric, text);
drop table if exists public.post_revisions;
drop table if exists public.seo_agent_settings;
drop table if exists public.ai_usage_log;
-- Giai đoạn 3 (gỡ trước giai đoạn 2):
drop function if exists public.ai_usage_reconcile(uuid, numeric, text, text);
drop function if exists public.ai_usage_mark_stale(interval);
drop function if exists public.seo_add_brief(uuid, text, text, jsonb, jsonb, jsonb, text, text, text, text, text, uuid, uuid, text);
drop function if exists public.seo_expire_stale_jobs(interval);
drop table if exists public.seo_briefs;
drop table if exists public.seo_jobs;
drop table if exists public.seo_keywords;
drop table if exists public.seo_clusters;
drop table if exists public.seo_sources;
drop function if exists public.seo_briefs_immutable();
drop function if exists public.seo_touch_updated_at();
alter table public.ai_usage_log drop column if exists reconcile_note, drop column if exists reconciled_at, drop column if exists reconciled_by;
-- Sau khi gỡ giai đoạn 3 mà giữ giai đoạn 2: chạy lại phần ai_usage_settle của 20270115 để về bản cũ.
-- Các cột của posts là tuỳ chọn và vô hại; chỉ xoá nếu chắc chắn:
-- alter table public.posts drop constraint if exists posts_origin_ck;
-- alter table public.posts drop column if exists ai_review, drop column if exists published_by,
--   drop column if exists updated_by, drop column if exists created_by, drop column if exists origin;
```

## Giai đoạn 3: SEO Intelligence, Knowledge Base và Brief Engine

### Knowledge Base

- Bản gốc: `docs/seo-knowledge-base/v1.0/` (10 file của KB v1.0). `manifest.json` gán từng mục cho loại (policy, glossary, operations, reference) và tác vụ (select, research, brief, write, review), kèm mã ngành C/P/K/S và slug danh mục.
- `node scripts/build-seo-kb.mjs` sinh `lib/seo-kb/generated/kb.ts` (chỉ máy chủ). `--check` báo lỗi khi file sinh ra cũ hơn bản gốc; `npm run check:ai-seo` chạy bước này.
- `selectKbContext(kb, {task, industry})` chỉ lấy chính sách và từ điển cho đúng tác vụ, đúng ngành. Không bao giờ gửi cả KB; ví dụ 06 (C01), 07, 08, 09 và danh sách trang tham chiếu không vào prompt. Ví dụ chỉ dùng làm fixture kiểm thử, không phải dữ liệu sản phẩm.
- Mỗi brief ghi `kb_version`, `prompt_version`, `prompt_hash` (sha256 của lời nhắc, phần KB đã chọn và schema) và `evidence_hash`.
- Thêm bản KB mới: tạo `docs/seo-knowledge-base/v1.1/`, cập nhật `manifest.json` (`active_version`, quy tắc mục, ngành), chạy lại generator. Bản cũ vẫn giữ để đọc lại brief cũ.

### Bảng mới (`supabase/migrations/20270116_ai_seo_phase3.sql`, chạy SAU migration giai đoạn 2)

| Bảng / hàm | Vai trò |
|---|---|
| `seo_keywords` | Chủ đề ứng viên. Duy nhất theo (project, topic_id) và (project, truy vấn chuẩn hoá, ngôn ngữ, quốc gia). Không có cột volume/KD/CPC. `assigned_url` chỉ nhận URL www.veximtrade.com. |
| `seo_clusters` | Cluster: trang trụ cột, danh mục. Xoá cluster chỉ bỏ gán keyword. |
| `seo_sources` | Nguồn ngoài do admin thêm; trạng thái do máy chủ đặt sau khi tải qua lớp URL an toàn. |
| `seo_jobs` | Tác vụ tạo brief. Partial unique index: một tác vụ `running` cho mỗi keyword; `idempotency_key` duy nhất chống gửi lặp. `seo_expire_stale_jobs()` mở khoá tác vụ treo quá 15 phút. |
| `seo_briefs` | Brief theo revision, tách khỏi `posts`. Nội dung bất biến (trigger). CHECK: HOLD phải có blockers, UPDATE phải có `existing_url`, chỉ READY/UPDATE mới được duyệt và phải có người duyệt. `seo_add_brief()` cấp số revision dưới khoá. |
| `ai_usage_mark_stale()`, `ai_usage_reconcile()` | Xử lý giữ chỗ ngân sách treo (xem dưới). |

Mọi bảng: RLS bật, không policy, chỉ `service_role`. Thao tác của nhân viên ghi `audit_log` (`seo.keyword_*`, `seo.keywords_imported`, `seo.cluster_*`, `seo.source_checked`, `seo.brief_generated/failed/submitted/approved/rejected`, `seo.usage_marked_stale`, `seo.usage_reconciled`).

### Giữ chỗ ngân sách bị treo

Rà soát giai đoạn 2: nếu máy chủ dừng giữa lời gọi (Vercel timeout, deploy), dòng `reserved` ở lại mãi và tiếp tục chiếm ngân sách ở mức trần. Đây là hướng an toàn (không chi vượt), nhưng cần cách xử lý có kiểm soát:

1. `ai_usage_mark_stale(30 phút)` (nút "Đánh dấu là treo" ở trang Chi phí AI) đổi dòng sang `failed / stale_reservation` và GIỮ chi phí bằng mức trần. Không tự nhả phần chi phí chưa chắc chắn.
2. Nếu kết quả thật về muộn, `ai_usage_settle` vẫn nhận dòng treo và ghi số thật.
3. Admin chỉ đối soát tay (`ai_usage_reconcile`) sau khi đối chiếu trang Usage của OpenAI; bắt buộc ghi người và ghi chú; mỗi dòng một lần; sau đó không ghi đè nữa.

### Thiếu migration

Code chạy được khi chưa áp dụng migration 3 (hoặc cả 2): trang đọc báo "Chưa áp dụng migration giai đoạn 3", không lưu được gì; action trả thông báo rõ; không có đường lùi âm thầm sang bộ nhớ khi đang dùng Supabase. Chế độ demo (không có Supabase) giữ dữ liệu trong bộ nhớ tiến trình.

### Keyword Manager (`/crm/seo/keywords`)

- Thêm tay (luôn là Ứng viên), sửa, duyệt, gán cluster, danh mục, URL đích.
- Nhập CSV: xem trước toàn bộ (lỗi, cảnh báo, trùng trong file, trùng với dữ liệu có sẵn), chọn từng dòng. Nút "Xem trước 03-Topics.csv từ KB" nạp 24 chủ đề v1.0. Máy chủ xem trước lại khi nhập nên dòng lỗi/trùng không lọt vào dù client gửi gì. Cột search volume, KD, CPC, traffic, ranking bị bỏ qua và báo ra. Trạng thái trong file bị bỏ qua.
- Danh mục chỉ ghép theo URL chuẩn `https://www.veximtrade.com/products/<slug>` của danh mục đã công khai.
- Ý định ban đầu là gợi ý theo quy tắc (ghi "(gợi ý)"), người biên tập sửa được.
- Keyword dạng update phải có URL đích thật trước khi duyệt.
- Nhóm gần trùng và bộ lọc theo danh mục, ưu tiên, ý định, trạng thái.

### Topic Cluster (`/crm/seo/clusters`)

Cây trụ cột → chủ đề → bài đang trả lời; độ phủ; chủ đề còn thiếu; gợi ý liên kết nội bộ (bài hỗ trợ chưa trỏ về trụ cột, bài cùng cluster chưa trỏ nhau). Gợi ý cluster từ KB tạo khi người dùng bấm và gán keyword cùng ngành.

### Content Inventory (`/crm/seo/inventory`)

Chỉ đọc, quy tắc cố định, không gọi AI. Gợi ý theo thứ tự ưu tiên: REVIEW (không đọc được nội dung, hoặc chủ đề theo thời điểm đã cũ), MERGE (gần trùng ý định: Jaccard ≥ 0,6 và ≥ 3 từ có nghĩa chung, bỏ tên nước, năm, tháng và chữ chung như "buyer guide"), EXPAND (< 300 từ hoặc < 2 H2), OPTIMIZE (thiếu meta/từ khoá, thiếu liên kết sản phẩm, chưa gắn ngành, chủ đề theo thời điểm cũ dần), KEEP. Khối CTA `/rfq` có sẵn ở cuối mọi bài Tin tức được tính. Không sửa, gỡ, gộp hay redirect bài nào. Phân tích bằng AI chưa bật.

### Brief Engine (`/crm/seo/briefs`)

1. Chỉ keyword đã duyệt (approved / hold / briefed). Nút "Tạo brief…" ước tính chi phí tối đa (gồm 1 lần thử lại) và ngân sách còn, người dùng xác nhận.
2. Gói bằng chứng do máy chủ dựng từ lớp public catalog (giống trang /products): trang danh mục (V0), tối đa 8 listing không phải demo (V1…), nhãn xác thực tính bằng `verifiedAttributes` (không dùng `verified_at` của NCC), chứng nhận đã công khai còn hạn. Nguồn ngoài (E1…) do admin thêm, được tải lại ngay lúc tạo, cắt đoạn liên quan; nguồn có câu lệnh nhắm vào AI bị cách ly; link hỏng được ghi lại.
3. Lớp chặn dữ liệu riêng chạy TRƯỚC khi gọi model (email, số điện thoại, khoá bí mật, trường rfq/message/certificate/contact…). Có dữ liệu riêng → tác vụ `blocked`, không tốn tiền, log chỉ ghi vị trí.
4. Gọi `seo.brief` qua client chung và governor SEO (ngân sách, nút dừng). Không web search. Structured Outputs strict; schema gửi đi bỏ minLength/maxItems, máy chủ kiểm lại đủ bằng zod.
5. Model chỉ đề xuất dàn ý, claim (kèm trích đoạn nguyên văn), CTA, blockers. Máy chủ đối chiếu trích đoạn với dữ liệu nguồn, tự đặt trạng thái nguồn (model không đặt `checked`), soát claim theo ca 08, kiểm CTA trong danh sách trang công khai đã duyệt, đánh giá trùng ý định (bài đã xuất bản → UPDATE về trang chuẩn; nháp/hàng chờ → HOLD), áp quy tắc READY của 09 §5.
6. Lỗi nghiêm trọng (BLOCK) → không lưu brief. Lỗi cần sửa (REVISE) → lưu dạng HOLD kèm lý do. Sạch → HUMAN_REVIEW. Ba kết quả này lưu ở `validation.review_outcome`, không ghi vào `status`.
7. Duyệt theo revision: Bản nháp → Gửi duyệt → Duyệt / Từ chối (bắt buộc lý do). Duyệt chỉ với READY/UPDATE, revision mới nhất, và bằng chứng công khai hiện tại phải trùng `evidence_hash` (đổi → tạo revision mới rồi duyệt lại). Duyệt chỉ đổi keyword sang "Đã có brief duyệt"; không có đường từ brief tới bài viết hay xuất bản.

### GA4

| Sự kiện | Khi nào | Tham số |
|---|---|---|
| `seo_article_view` | Mở bài blog (EN và VI), một lần mỗi lượt xem | `article_slug`, `article_category`, `content_language` |
| `seo_product_click` / `seo_supplier_click` | Bấm liên kết `/products/…` hoặc `/suppliers/…` trong bài | `article_slug`, `article_category`, `link_path` |
| `rfq_start` | Lần đầu người mua bắt đầu nhập form `/rfq` | `form_type`, `item_category`, `has_product_context` |
| `generate_lead` | Chỉ sau khi gửi RFQ thành công và không bị giữ lại; landing cashew sau khi gửi thành công | `lead_source`, `form_type`/`grade`/`destination` (landing cashew giữ tham số cũ), UTM |

- Mọi sự kiện đi qua `lib/analytics/events.ts`: chỉ gửi khi gtag đã tải (người xem đã bật Analytics) và cờ `ga-disable` tắt; tham số theo danh sách cho phép, chuỗi giống email/số điện thoại bị bỏ.
- `generate_lead` chống trùng theo mã lần gửi trong sessionStorage (`rfq-<id>` / mã của form cashew); mã này không gửi lên GA. Không gửi email, tên, công ty, nội dung, mã RFQ hay chi tiết RFQ riêng.
- Form ở `components/landing-site.tsx` chưa gửi `generate_lead` (giữ nguyên như trước).

**`qualified_rfq` (thiết kế, chưa làm):** RFQ chỉ "đạt" sau bước phân loại nội bộ của sale (ví dụ `rfq_lead_ratings` ở mức tốt, hoặc chuyển sang trạng thái đã ghép NCC). Đề xuất gửi qua GA4 Measurement Protocol từ máy chủ khi trạng thái đổi, với `client_id` lưu lúc gửi RFQ (chỉ khi người mua đã đồng ý Analytics), không kèm dữ liệu cá nhân. Cần `GA4_API_SECRET` (do chủ dự án tạo trong GA4, không tạo trong code).

**Giới hạn ghi nhận:** không có đồng ý thì không có sự kiện (con số thấp hơn thực tế); chặn quảng cáo, nhiều thiết bị, trễ giữa đọc bài và gửi RFQ làm mất liên kết bài → lead; GA4 chỉ là ước lượng, CRM mới là nguồn số lead thật.

**Search Console:** layout chỉ có thẻ xác minh Bing; chưa có thẻ Google. Có thể site đã xác minh bằng DNS (không kiểm được từ môi trường này). Không tạo thông tin xác thực nào; việc cần làm ghi ở báo cáo.

## Mục "Sourcing Guides"

Đã chuẩn bị, chưa bật: `PLANNED_BLOG_CATEGORIES` trong `lib/blog/blog-categories.ts` (slug `sourcing-guides`, tiếng Anh, `/blog/sourcing-guides`). Slug `sourcing-guides` và `xuat-khau` được giữ riêng (`RESERVED_BLOG_SLUGS`): bài mới không thể lấy các slug này. Đã kiểm production: không có bài nào dùng slug `sourcing-guides`.

Bật khi có bài đầu tiên đã được duyệt:
1. Chuyển mục từ `PLANNED_BLOG_CATEGORIES` sang `BLOG_CATEGORIES`.
2. Tạo `app/blog/sourcing-guides/page.tsx` (gọi `notFound()` khi chưa có bài đã xuất bản) và `[slug]/page.tsx` theo mẫu `xuat-khau`, gắn `SeoArticleTracker`.
3. Sitemap: chỉ thêm trang danh mục khi có ít nhất một bài. `refreshPublicPages` và `indexNowPaths` thêm đường dẫn mục. `lib/traffic/site-path.ts` thêm khoá.
4. Bài Tin tức hiện có giữ nguyên URL `/blog/<slug>`.

## Các giai đoạn còn lại

3. ✓ Keyword, cluster, kiểm kê nội dung, brief có kiểm chứng (giai đoạn này).
4. AI viết nháp theo yêu cầu (nút trong CRM), bước tự kiểm duyệt, `ai_review`.
5. Lịch tự động (cron-job.org + `CRON_SECRET`), giới hạn 1 bài/ngày, 3 bài/tuần, hàng chờ duyệt.
6. Search Console, liên kết nội bộ, cập nhật bài cũ, chuyển dần tính năng AI cũ sang client chung.
