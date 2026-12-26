# AI SEO Master Plan – Content Studio

Tài liệu quản lý dự án. Phiên lập trình sau đọc file này trước khi triển khai tiếp, cùng với `docs/content-studio-ui-ux.md` (tiêu chuẩn UI/UX chính thức).

Cập nhật lần cuối: 18/12/2026 (sau giai đoạn 2).

## 1. Mục tiêu kinh doanh

- Đưa Vexim Trade tới người mua B2B quốc tế qua nội dung tiếng Anh có nguồn xác thực: hướng dẫn tìm nguồn hàng, so sánh quy cách, thông tin thị trường.
- Nội dung dẫn người đọc tới sản phẩm, nhà cung cấp và yêu cầu báo giá (RFQ) của sàn.
- Vận hành bởi đội nội bộ không cần kiến thức AI hay SEO. AI hỗ trợ soạn nháp; con người quyết định đăng.
- Chi phí AI được kiểm soát bằng ngân sách tháng và có nhật ký.

## 2. Nguyên tắc không thương lượng

1. AI không tự đăng bài. Ràng buộc ở CSDL (`auto_publish_enabled = FALSE`, `review_required = TRUE`) và ở mã nguồn.
2. Mọi nguồn trích dẫn phải có thật và được lưu. Không dùng trí nhớ của model cho số liệu.
3. Dừng khẩn cấp chặn mọi yêu cầu AI của Content Studio. Không ảnh hưởng dịch thuật, tin nhắn, kiểm tra chứng nhận.
4. Số 0 là số đo thật; dữ liệu chưa đo được hiện "Chưa có dữ liệu".
5. Bài viết cũ phải hoạt động bình thường khi module thay đổi.
6. Không dùng ảnh do AI tạo làm bằng chứng xác thực, cơ sở sản xuất thật hay tài liệu chứng nhận.

## 3. Kiến trúc hệ thống

**Đã có trước dự án (tái sử dụng):**
- CMS bài viết: bảng `posts`, trang `app/crm/posts/`, trình soạn `components/blog/post-editor.tsx`, server action `app/blog-actions.ts` (guard `blog.manage`).
- Kiểm tra SEO bài viết: `lib/blog/seo-check.ts`.
- Trang công khai blog, sitemap, IndexNow (`lib/seo/indexnow.ts`).
- Mẫu nghiên cứu có nguồn: `lib/ai/harvest-research.ts`, `lib/ai/harvest-research-runner.ts`.
- Cron có xác thực Bearer (`app/api/cron/*`, lên lịch bằng cron-job.org).
- DataStore hai triển khai: `lib/db/supabase.ts` (production) và `lib/db/local.ts` (demo).
- Quyền: `lib/auth/permissions.ts`, `guard()` và `requirePagePermission()` trong `lib/auth/session.ts`.

**Thêm trong giai đoạn 2:**

| Thành phần | Đường dẫn | Vai trò |
|---|---|---|
| Hằng số, bảng giá, ngân sách, cấu hình, lõi AI (thuần) | `lib/content-studio/` | Không phụ thuộc máy chủ, test được bằng node |
| Đọc dữ liệu cho giao diện (phân biệt có/không đo được) | `lib/content-studio/read.ts` | Server-only |
| Lớp gọi AI dùng chung | `lib/ai/studio-openai.ts` | Dừng khẩn cấp, giữ ngân sách, timeout, thử lại, quyết toán |
| Tổng quan | `app/crm/content-studio/page.tsx` | Việc cần xử lý, số liệu bài, tự động hóa, ngân sách |
| Cài đặt nội dung | `app/crm/content-studio/settings/` | Chung, dừng khẩn cấp, nâng cao (thu gọn) |
| Lịch sử chỉnh sửa | `components/content-studio/revision-history.tsx` | Hiện trong trang sửa bài |
| Kiểm tra tự động | `scripts/check-content-studio.mjs` (`npm run check:content-studio`) | 31 kiểm tra |

**Luồng gọi AI (giai đoạn 2, chưa có tính năng nào gọi):**
1. Dừng khẩn cấp đang bật → chặn, ghi nhật ký `blocked`.
2. Chưa có `OPENAI_API_KEY` → báo cấu hình.
3. Ước tính chi phí tối đa → `ai_budget_reserve` (RPC, khóa tư vấn) giữ chỗ trong ngân sách tháng.
4. Gọi Responses API: timeout 60 giây; thử lại tối đa 2 lần (chờ 1 và 3 giây) chỉ với lỗi tạm thời (408, 409, 429, 5xx, timeout, lỗi mạng).
5. Quyết toán: chi phí thật theo bảng giá; lỗi bị từ chối (4xx khác) không tính phí; timeout/mạng không rõ tính phí hay không thì tính theo mức ước tính.

## 4. Quyết định UI/UX

Xem `docs/content-studio-ui-ux.md`, đặc biệt mục 2 (điều hướng), mục 16 (quyết định đã chốt).

Tóm tắt:
- Năm mục điều hướng; giai đoạn 2 chỉ hiện ba mục có chức năng: Tổng quan, Bài viết, Cài đặt nội dung.
- Module dùng lại CMS bài viết hiện có, không tạo CMS thứ hai.
- Tên "Blog" trong module đổi thành "Bài viết" (route `/crm/posts` giữ nguyên).

## 5. Cấu hình mặc định

| Mục | Mặc định | Ghi chú |
|---|---|---|
| Tự động tạo bài | Tắt | Chưa mở trong giai đoạn 2 |
| Tự động đăng | Tắt | Ràng buộc CSDL |
| Duyệt trước khi đăng | Bắt buộc | Cố định |
| Số bài mỗi tuần | 3 | Cho phép 1–7 |
| Ngày tạo bài | Thứ Hai, Thứ Tư, Thứ Sáu | Số ngày phải bằng số bài mỗi tuần; tối đa một bài mỗi ngày |
| Giờ tạo bài | 07:00 | Asia/Ho_Chi_Minh |
| Múi giờ | Asia/Ho_Chi_Minh | Cố định; tháng ngân sách tính theo giờ này |
| Ngôn ngữ nội dung | English | Cố định trong giai đoạn này |
| Ngân sách AI | 20 USD/tháng | Cho phép 0–500 |
| Mô hình | gpt-4.1-mini | Đổi bằng `OPENAI_CONTENT_STUDIO_MODEL` |
| Bảng giá | 2026-12-18 | `lib/content-studio/pricing.ts` |
| Phiên bản prompt | cs-1 | `lib/content-studio/constants.ts` |
| Giới hạn nghiên cứu | 2–6 nguồn, tối đa 3 lượt tìm kiếm, 4000 token đầu ra | Chỉ đọc trong giao diện |

**Phân biệt hai khái niệm:** *tần suất hoạt động của Agent* (có thể chạy hằng ngày khi được bật) khác với *số bài được tạo* (giới hạn bởi số bài mỗi tuần, tối đa một bài mỗi ngày).

## 6. Sáu giai đoạn

| # | Giai đoạn | Nội dung | Trạng thái |
|---|---|---|---|
| 1 | Kiểm toán và lập kế hoạch | Đọc kiến trúc, đề xuất, rủi ro | Hoàn thành (chỉ đọc) |
| 2 | Nền tảng và giao diện quản trị | Migration, lớp AI dùng chung, dừng khẩn cấp, nhật ký, lịch sử bài, Tổng quan, Cài đặt, quyền `seo.manage` | Hoàn thành về mã; chờ duyệt giao diện và chạy migration |
| 3 | Cơ hội nội dung | Nhập CSV, phân loại, chấm ưu tiên, kiểm kê chỉ đọc, nhóm chủ đề, đề cương có kiểm tra, duyệt, chống gọi AI trùng, analytics readiness, kiểm kê ảnh (chỉ đọc) | Hoàn thành trong mã (3A–3D và bản sửa chống gọi AI trùng). Chờ: chạy migration trên Supabase, build đầy đủ, kiểm thử trình duyệt, gọi OpenAI thật. Chi tiết: `docs/content-studio-phase-3.md` |
| 4 | Nghiên cứu và viết bản nháp có nguồn | Research có trích dẫn, viết bản nháp, panel rà soát biên tập | Chưa bắt đầu |
| 5 | Tự động hóa | Cron theo lịch, lịch đăng, vận hành ngân sách, bật tự động tạo bài | Có lộ trình theo ngành và lịch tự viết bản nháp (`lib/content-opportunities/roadmap.ts`, `roadmap-run.ts`, `/api/cron/content-roadmap`); mặc định tắt, cron chưa kích hoạt |
| 6 | Liên kết nội bộ, thư viện ảnh, phân tích | Gợi ý liên kết sản phẩm/NCC, thư viện ảnh có quyền sử dụng, hiệu quả bài viết | Chưa bắt đầu |

## 7. Tiến độ giai đoạn 2

**Đã hoàn thành (trong mã):**
- Migration `supabase/migrations/20270120_content_studio_foundation.sql` (chưa chạy trên production).
- Quyền `seo.manage` (chỉ quản trị viên).
- Kiểu dữ liệu và DataStore mới: `getStudioSettings`, `saveStudioSettings`, `listAiUsage`, `reserveAiBudget`, `settleAiUsage`, `recordBlockedAiUsage`, `listPostRevisions`, `createPostRevision` (có triển khai cho Supabase và local).
- Lớp gọi AI dùng chung với đầy đủ các bước kiểm soát (mục 3).
- Ghi người tạo, người sửa, người đăng và lịch sử chỉnh sửa khi lưu bài (`app/blog-actions.ts`). Lỗi ghi lịch sử không chặn việc lưu bài.
- Tổng quan: việc cần xử lý, số bài đã đăng/bản nháp/chờ duyệt, bài gần đây, trạng thái tự động hóa, ngân sách tháng (đã dùng, còn lại).
- Cài đặt nội dung: khối dừng khẩn cấp (mở lại cần xác nhận), lịch và ngân sách (có kiểm tra đầu vào), nâng cao thu gọn (mô hình, chi phí, giới hạn, nhật ký, cấu hình kỹ thuật).
- Sidebar: nhóm "Quản lý nội dung" với ba mục.
- Nhật ký kiểm toán (`audit_log`) cho đổi cấu hình và dừng/mở khẩn cấp.
- Kiểm tra tự động: `npm run check:content-studio` (31 kiểm tra, gồm test store và fetch giả).

**Chưa hoàn thành (có chủ ý):**
- Cơ hội nội dung, Thư viện hình ảnh, quy trình ba bước, panel rà soát biên tập.
- AI viết bài, tạo đề cương, research có trích dẫn (chưa có tính năng nào gọi lớp AI).
- Cron, lịch chạy tự động, bật tự động tạo bài.
- Ảnh chụp giao diện trên môi trường preview (xem mục 9).

## 8. Migration cần thực hiện

| File | Nội dung | Trạng thái |
|---|---|---|
| `supabase/migrations/20270120_content_studio_foundation.sql` | Mở rộng `posts` (`origin`, `created_by`, `updated_by`, `published_by`, `ai_review`); bảng `seo_agent_settings`, `ai_usage_log`, `post_revisions`; RPC `ai_budget_reserve`; RLS và thu quyền | Chờ chạy trên Supabase. Đã chạy thử trên PostgreSQL 16 cục bộ |
| `supabase/migrations/20270121_content_opportunities.sql` | `seo_agent_settings.ai_model` (mặc định `gpt-6-luna`); bảng `seo_topics`, `seo_briefs`, `seo_brief_revisions`, `seo_jobs`; RLS, không policy công khai | Chờ chạy trên Supabase, sau 20270120. Đã chạy thử trên PostgreSQL 16 cục bộ (12 kiểm tra đạt). Chống gọi AI trùng (3D) không cần migration mới: dùng ràng buộc unique sẵn có trên `seo_jobs.idempotency_key` |

**Thứ tự triển khai bắt buộc:** chạy migration trước, rồi mới đưa mã giai đoạn 2 lên production. Mã mới ghi các cột `origin`, `created_by`, `updated_by`, `published_by` trên bảng `posts`; nếu thiếu cột, lưu bài sẽ lỗi.

Sau khi chạy, kiểm tra ở Cài đặt › "Tình trạng hệ thống": mục "Cấu trúc bảng" phải hiện "Đầy đủ".

Migration không được chạy trên production trong phiên lập trình; chỉ người phụ trách chạy.

## 9. Trạng thái kiểm thử và xác minh

**Giai đoạn 3 (cập nhật sau bản sửa chống gọi AI trùng):**

| Kiểm tra | Kết quả |
|---|---|
| `npx tsc --noEmit` | Đạt |
| `npm run test:content-opportunities` | 98/98 đạt (gồm logic, brief, ai-mock, kb, freshness, models-pricing, topic-input, store, service, analytics, idempotency 14 ca) |
| Chống gọi AI trùng (`idempotency.test.ts`) | Đạt: bấm đúp đồng thời chỉ một lần gọi; tải lại không gọi; lỗi mạng và cửa sổ 10 phút; job treo được phục hồi, giữ chỗ ngân sách không bị giải phóng; giữ chỗ đồng thời; nghiên cứu lại thủ công; dữ liệu/KB đổi. Toàn bộ dùng fetch giả |
| `npm run check:content-studio` | 31/31 đạt |
| `npm run check:copy` | Đạt (6727 chuỗi) |
| `npx tsx scripts/kb-manifest.ts --check` | KB 1.0 khớp manifest (10 tệp) |
| Migration 20270120 + 20270121 trên PostgreSQL 16 cục bộ | Đạt; chạy lại idempotent; RLS bật, không policy, anon không quyền; ràng buộc 23505 hoạt động |
| `npm run build` | **Chưa hoàn tất trong sandbox này.** Tiến trình bị kill khi tạo bản production (RAM 3.9 GB, không swap). Đã thử Turbopack (lỗi font mock), webpack với heap 2–3.4 GB, `NEXT_CPU_COUNT=1`. Cần build trên máy nhiều RAM hơn hoặc CI |
| Sửa cảnh báo đóng gói | `lib/seo-kb/kb-loader.ts` dùng đường dẫn tĩnh `docs/seo-knowledge-base` (trước đó Turbopack cảnh báo kéo cả dự án vào máy chủ) |

**Chưa kiểm thử giai đoạn 3:** Supabase thật; trình duyệt (chưa có ảnh chụp); gọi OpenAI thật (không gọi API trả phí trong test); build đầy đủ (xem bảng trên); `check-navigation-priority` vẫn lỗi có sẵn trên `main`. Giữ chỗ ngân sách đồng thời: RPC `ai_budget_reserve` tuần tự hóa bằng `pg_advisory_xact_lock`; test đồng thời hiện chỉ chạy trên kho local (JS), chưa kiểm trên PostgreSQL hay Supabase thật.

**Giai đoạn 2 (18/12/2026):**

| Kiểm tra | Kết quả |
|---|---|
| `npx tsc --noEmit` | Đạt |
| `npm run check:content-studio` | Đạt, 31 kiểm tra |
| `npm run check:copy` | Đạt (6726 chuỗi) |
| `check-blog-images`, `check-blog-vi` | Đạt |
| `npm run build` | Đạt. Sandbox không tải được Google Fonts nên build dùng bản mock qua `NEXT_FONT_GOOGLE_MOCKED_RESPONSES` (ngoài repo, chỉ cho môi trường kiểm tra) |
| Route build | `/crm/content-studio`, `/crm/content-studio/settings`, `/crm/posts`, `/crm/posts/[id]`, `/crm/posts/new` có trong bản build |
| Smoke test server production | Chưa đăng nhập: `/crm/content-studio`, `/crm/content-studio/settings`, `/crm/posts` chuyển hướng 307 về `/login`; trang chủ 200 |
| `scripts/check-navigation-priority.mjs` | Lỗi có sẵn trên `main` (assertion `NAV_GROUPS`, kiểm tra nhóm nhà cung cấp, không liên quan giai đoạn 2). Đã cập nhật phần thứ tự mục để khớp nhóm mới |

**Chưa kiểm thử:**
- Ảnh chụp 5 màn hình (Tổng quan, Danh sách bài viết, Cài đặt chung, Cài đặt nâng cao, mobile): không chụp được. Sandbox không có trình duyệt và không tải được Chromium của Playwright (chỉ cho phép npm, GitHub, PyPI).
- Kiểm thử trình duyệt desktop, tablet, mobile.
- Quyền Admin và Editor trên trình duyệt (mới kiểm tra qua mã và guard).
- Luồng bài viết hiện có trên trình duyệt (tạo, sửa, xuất bản, xóa).
- Ngân sách đồng thời (`ai_budget_reserve`) và migration trên Postgres thật.

## 10. Rủi ro và việc mở

| Rủi ro | Mức | Xử lý |
|---|---|---|
| Model gpt-4.1-mini được trang OpenAI ghi là "Deprecated" | Cao | Content Studio đã dùng `gpt-6-luna`. Các chức năng AI khác đã chuyển sang `gpt-6-luna` ngày 26/12/2026 (`lib/ai/models.ts`), xem mục 13 |
| Giả định về API chưa kiểm chứng trên tài khoản thật (mục 11) | Cao | Thử một lệnh nhỏ trước khi mở tính năng; không chạy trong phiên này để tránh phát sinh chi phí |
| Quyền tài khoản OpenAI cho `gpt-6-luna` chưa xác minh | Cao | Chỉ dùng sau khi xác minh; chưa xác minh thì báo rõ, không đổi âm thầm sang model khác |
| Lệnh tạo đề cương tốn chi phí thật, chưa đo | Trung bình | Giữ chỗ ngân sách trước mỗi lượt; chống gọi trùng; không retry vô hạn |
| Bản ghi `reserved` bị treo (tiến trình chết giữa chừng) vẫn tính vào ngân sách | Trung bình | Chấp nhận có chủ ý (an toàn cho ngân sách): không giải phóng khi chi phí chưa rõ. Job treo quá 15 phút được đánh dấu `interrupted` và chủ đề không bị khóa. Bản ghi giữ chỗ mồ côi chưa có công cụ dọn; cần xử lý ở giai đoạn 5 |
| Build production chưa xác nhận | Cao | Chạy `npm run build` trên máy đủ RAM hoặc CI trước khi triển khai |
| `loadMonthlyAiSpend` đọc tối đa 1000 dòng/tháng | Thấp | Đủ cho lịch hiện tại; cần tổng hợp SQL khi tăng lượng |
| Lịch sử bài lưu toàn bộ nội dung mỗi lần lưu, chưa có chính sách dọn | Thấp | Thêm giới hạn số phiên bản ở giai đoạn 6 |
| Lỗi có sẵn: `check-permissions` cảnh báo 4 action RFQ không tìm thấy | Thấp | Không thuộc phạm vi giai đoạn 2 |
| Bảng `posts` có cột mới, mã cũ không ghi các cột này | Thấp | Đã chạy được với mặc định `origin = manual` |

## 11. Giả định về API OpenAI (chưa kiểm chứng trên tài khoản thật)

- Endpoint `POST https://api.openai.com/v1/responses`, xác thực `Authorization: Bearer`.
- `text.format` với `type: "json_schema"` và `strict: true` (Structured Outputs).
- `store: false` để không lưu phía OpenAI.
- Web search: `tools: [{ type: "web_search" }]` (công cụ hiện hành; `web_search_preview` chỉ là bản cũ). Số lượt tính từ các mục `web_search_call` trong phản hồi. Chưa xác nhận trên tài khoản thật.
- Phản hồi có `usage.input_tokens`, `usage.output_tokens`, và chi tiết cached tokens để tính chi phí.
- `gpt-6-luna` (Standard, đối chiếu trang model và bảng giá OpenAI, ghi nhận 18/12/2026): 0.10 USD/1M đầu vào, 0.01 cached, 0.50 USD/1M đầu ra; cửa sổ ngữ cảnh 1.05M; hỗ trợ Structured outputs, web search, function calling.
- Chi phí gpt-4.1-mini (đã cũ, chỉ để tra nhật ký chi phí): 0.40 USD/1M đầu vào, 1.60 USD/1M đầu ra.

## 12. Quyết định cần giữ cho các phiên sau

- AI không tự đăng; `auto_publish_enabled` và `review_required` không được đổi bằng mã.
- Dừng khẩn cấp chỉ áp dụng cho Content Studio; không đưa lớp này vào dịch thuật, tin nhắn hay chứng nhận.
- Tên mục sidebar: "Tổng quan", "Bài viết", "Cài đặt nội dung"; không thêm mục khi chưa có chức năng.
- Chờ duyệt = bản nháp do AI soạn (`origin = 'ai'`).
- Mọi thay đổi ghi bảng `posts` qua `savePostAction` để giữ người tạo/sửa/đăng và lịch sử.
- Tiêu chuẩn UI/UX: `docs/content-studio-ui-ux.md`; văn phong: `docs/ux-writing.md`, `docs/copy-style.md`.

## 13. Quy trình cho phiên sau

1. Đọc `AGENTS.md`, file này, `docs/content-studio-ui-ux.md`.
2. Chạy `npm run check:content-studio` và `npm run typecheck` để xác nhận trạng thái.
3. Không chạy migration hay gọi API thật khi chưa có chỉ đạo rõ ràng.
4. Cập nhật mục 7 và mục 9 của file này sau mỗi giai đoạn.

## 13. Phase 3 – quyết định và danh sách chức năng AI cũ

**Quyết định Phase 3 (giữ cho các phiên sau):**
- Model Content Studio: `gpt-6-luna` làm mặc định; chỉ dùng sau khi xác minh tương thích và quyền tài khoản; không hardcode ngoài `lib/content-studio/models.ts`; không fallback sang model đắt hơn; người dùng đổi trong Cài đặt nâng cao (chỉ model đã có giá và tương thích).
- KB 1.0 là chuẩn chính thức; không tự sửa nội dung nghiệp vụ khi chưa có yêu cầu.
- Đề cương lưu KB version, băm KB, phiên bản prompt (`co-1`) và băm prompt.
- Chống gọi AI trùng: khóa thao tác theo chủ đề, vân tay đầu vào (revision, bằng chứng công khai không gồm ngày kiểm tra, KB, prompt, model) và số lần yêu cầu. Không dùng UUID ngẫu nhiên. Nghiên cứu lại thủ công được phép sau cửa sổ 10 phút; dữ liệu đổi được phép ngay.
- Phase 3 không tự tạo hay đăng bài; liên kết nội bộ chỉ tới đích công khai hợp lệ.
- Analytics: chỉ sẵn sàng (hợp đồng sự kiện), chưa ghi dữ liệu.

**Chức năng AI khác còn dùng model cũ (liệt kê, chưa sửa theo yêu cầu):**

| Chức năng | Tệp | Model trong mã |
|---|---|---|
| Dịch nội dung nhà cung cấp | `lib/ai/translate-supplier.ts` | gpt-6-luna |
| Dịch nội dung chung | `lib/ai/translate-content.ts` | gpt-6-luna |
| Dịch A+ | `lib/ai/translate-aplus.ts`, `lib/ai/aplus-alt.ts` | gpt-6-luna |
| Dịch tin nhắn chat | `lib/chat/translate.ts` | gpt-6-luna |
| Dịch bảng RFQ | `lib/rfq/board-translate.ts` | gpt-6-luna |
| Trích xuất RFQ | `lib/rfq/ai-extract.ts` | gpt-6-luna |
| Nghiên cứu thu hoạch | `lib/ai/harvest-research.ts` | gpt-6-luna |
| Rà soát bằng chứng xác thực | `lib/ai/evidence-review.ts`, `app/api/verifications/[id]/ai-review/route.ts` | gpt-6-luna |
| Sản phẩm và giới thiệu công ty | `lib/ai/company-products.ts`, `lib/ai/company-introduction.ts` | gpt-6-luna |
| Quét chứng chỉ | `lib/ai/certificate-scan.ts` | gpt-6-luna |
| Soạn thảo biên tập | `app/api/ai/editor-draft/route.ts` | gpt-6-luna |

`gpt-4.1-mini` và `gpt-4o-mini` bị OpenAI tắt ngày 14/01/2027. Model mặc định nằm ở `lib/ai/models.ts`; biến môi trường còn trỏ tới hai model này sẽ tự dùng model mặc định.

**Đề xuất Phase 4 (chưa triển khai):** Nghiên cứu và viết bản nháp có nguồn, kèm panel rà soát biên tập; thư viện ảnh (kiểm kê đã có ở 3D, còn lại là quản lý và quyền sử dụng); chỉ bắt đầu sau khi duyệt migration 20270121 và kiểm thử trình duyệt Phase 3.



## Cập nhật Phase 4B
- Engine kiểm duyệt biên tập: lớp 1 xác định, lớp 2 AI có budget, quyết định BLOCK/REVISE/HUMAN_REVIEW, không có trạng thái xuất bản.
- Chống trùng bản nháp ở tầng dữ liệu; UPDATE không ghi đè bài công khai.
- 4B.1: chiều sâu theo mục đích được tính trong pipeline kiểm duyệt; AI Reviewer chạy qua `runStudioAi` có ngân sách và chỉ được gọi khi lớp xác định không có lỗi chặn. 4B.2 và 4B.3 chưa làm; 4C chưa làm.

Quyết định 4B.1 đã chốt (áp dụng ở 4B.2D):
- AI Reviewer dùng truy xuất có chọn lọc: quy tắc biên tập toàn cục, quy tắc bằng chứng và quyền riêng tư toàn cục, kiến thức B2B liên quan, kiến thức ngành đã duyệt và kế thừa áp dụng được, thuộc tính kỹ thuật liên quan, nội dung bài, bằng chứng theo từng claim và ngữ cảnh nguồn. Không gửi toàn bộ KB của mọi ngành, không gửi toàn bộ cơ sở dữ liệu sản phẩm. Khi vượt giới hạn ngữ cảnh thì chia nhỏ theo nhóm claim hoặc đánh dấu phần chưa kiểm tra; không tự đánh dấu thông tin đã xác nhận.
- Tách quyền: biên tập nội dung, duyệt biên tập, xác nhận chuyên môn, xuất bản, quản lý kiến thức, quản trị ngân sách AI. Tái dùng quyền có sẵn. Hiện trạng: quản lý kiến thức = seo.manage; duyệt kiến thức = blog.expert_review (dùng chung với xác nhận chuyên môn, chưa tách được; cần quyền mới nếu muốn tách, chưa thêm). Không bắt buộc hai người cho mọi bài thường; vẫn cần xác nhận chuyên môn riêng cho nội dung có yêu cầu chuyên môn.
- Trạng thái 4B.2C: duyệt kiến thức nguyên tử đã có ở cả Local và Supabase (RPC, migration 20270124, chưa chạy production). Giao diện quản trị kiến thức, đề xuất AI thủ công và hiển thị "kiến thức được sử dụng" CHƯA làm.
- Chi tiết: `docs/content-studio-phase-4.md`. Kiến trúc tri thức: `docs/content-studio-knowledge-architecture.md`.

## Cập nhật tiến độ Phase 4B.2C (nghiệm thu)

- Đã triển khai: đề xuất tri thức bằng AI (thủ công, có xác nhận chi phí, kiểm lại ở server, không tự duyệt); kiến thức đã dùng trong đề cương với ba mức A/B/C; nghiệm thu Kraft Paper Bags 14 bước ở lớp service.
- Chưa: nghiệm thu trình duyệt; kiểm chứng Supabase thật; build font giả lập đạt; triển khai staging và production.
- Chưa triển khai Phase 4B.2D, 4B.3, 4C. Không deploy, không merge, không bật cron hay auto publish.
