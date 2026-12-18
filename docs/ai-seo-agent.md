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
-- Các cột của posts là tuỳ chọn và vô hại; chỉ xoá nếu chắc chắn:
-- alter table public.posts drop constraint if exists posts_origin_ck;
-- alter table public.posts drop column if exists ai_review, drop column if exists published_by,
--   drop column if exists updated_by, drop column if exists created_by, drop column if exists origin;
```

## Mục "Sourcing Guides"

Chưa thêm trong giai đoạn này. Thêm được an toàn nhưng cần trọn gói: route riêng (ví dụ `app/blog/sourcing-guides/`), truy vấn danh sách, sitemap, IndexNow, `refreshPublicPages`, quyết định có vào thư tuần cho người mua không, và kiểm tra không có bài Tin tức nào dùng slug `sourcing-guides`. Không đổi URL hay bài hiện có. Nên làm cùng bài đầu tiên ở giai đoạn 3 để không có trang danh mục rỗng.

## Các giai đoạn còn lại

3. Keyword & brief: bảng keyword/cluster, AI tạo brief có nguồn (theo mẫu `harvest-research`), bắt đầu với Cashew Kernels.
4. AI viết nháp theo yêu cầu (nút trong CRM), bước tự kiểm duyệt, `ai_review`.
5. Lịch tự động (cron-job.org + `CRON_SECRET`), giới hạn 1 bài/ngày, 3 bài/tuần, hàng chờ duyệt.
6. Search Console, liên kết nội bộ, cập nhật bài cũ, chuyển dần tính năng AI cũ sang client chung.
