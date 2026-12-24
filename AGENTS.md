# Vexim UI implementation notes

Before changing identity, icons or business labels, read `docs/brand-identity.md`.

The user approved direction 02 in `docs/brand-preview/index.html`: soft, restrained duotone navy business icons. Direction 01 was rejected as generic. Reuse `components/brand/vexim-icons.tsx`; do not independently replace it with default library business icons.

Keep the original V logo and existing navy palette. Typography is Inter (owner switched from Be Vietnam Pro on 2026-11-25; headings/buttons ~600, body/labels 400-500, see docs/brand-identity.md). Standard search/close/edit/navigation icons stay familiar. Supplier business type is not verification. Preserve semantic success/warning/error colours and actual verification scopes. Small circular shield pips in CRM lists and their existing borders/backgrounds remain intentionally unchanged for legibility. Verification is by attribute everywhere users read it (public pages, CRM, supplier portal, emails, PDF; 12/2026): no L1/L2/L3 or "Level N" in visible text. Use `VerifiedAttributeBadge` ("Verified ✓", shown only when Business Verified), `lib/verification-attributes.ts` names, and in Vietnamese "Xác thực doanh nghiệp / lịch sử xuất khẩu / nhà máy / nhà máy đối tác / chứng nhận", "Đã xác thực / Chưa xác thực". Write "xác thực", not "xác minh" (keep "xác minh" only for sign-in/email/security). Verification never affects ranking (see docs/brand-identity.md, "Attribute verification" sections).

No design sample company, number or approved state is real production data. Design changes must not alter authentication, approval rules, pricing, buyer contact disclosure or stored records.

## Content Studio (quản lý nội dung)

Module nội dung của CRM (tổng quan, bài viết, cài đặt nội dung) có tiêu chuẩn riêng. Trước khi sửa hoặc mở rộng, đọc `docs/content-studio-ui-ux.md` (tiêu chuẩn chính thức) và `docs/AI_SEO_MASTER_PLAN.md` (tiến độ, quyết định, migration cần chạy). AI của module không tự đăng bài; mọi bài cần người duyệt.

## UX Writing and user-facing content

All user-facing content (UI, toasts, errors, emails, i18n strings, backend messages shown to users) follows these rules. Full terminology and examples: `docs/ux-writing.md`. Vietnamese microcopy details (length, units, number format): `docs/copy-style.md`.

1. Write for users, not developers. Never expose internal mechanisms, table or column names, permission logic, feature flags, or approval workflow steps unless the user needs them to act.
2. Show only what the user needs at this step (progressive disclosure). Put instructions where the user has to act, not on the first screen.
3. Do not explain obvious actions or repeat what the interface already shows (title, description, field, button).
4. Use short, direct, active language. One main idea per sentence. Cut filler ("thực hiện", "tiến hành", "nhằm mục đích", "vui lòng lưu ý rằng").
5. Button labels name the resulting action ("Tạo tài khoản", "Lưu thay đổi"), 1 to 3 words.
6. Error messages say what went wrong and how to fix it. Empty states say the current situation and the next useful action.
7. Never invent approval times, guarantees, prices, or product capabilities. Use only what the owner has documented.
8. Keep required legal text, consent, security warnings and transaction conditions. Do not change their legal meaning.
9. Use the terms in `docs/ux-writing.md` (người mua, nhà cung cấp, xác thực vs duyệt, lưu nháp vs gửi duyệt, đăng ký vs đăng nhập). Do not mix terms for different concepts.
10. Localize, do not translate word by word. Every key in every supported locale must exist; no i18n key may show in the UI.
11. Do not use "Quý khách", "Quý doanh nghiệp" or "Bạn vui lòng" in every sentence. Keep one consistent form of address per surface.
12. Avoid AI-style filler: slogans, exclamation marks, emoji in business UI, praise for routine actions, "chào mừng" boilerplate.

State-based copy (applies to every screen and flow):

13. Write copy for the state the system is actually in, and check the real logic before writing it. Never write hedges about behaviour the system itself decides: no "nếu có thư xác nhận", "nếu hệ thống yêu cầu", "nếu tài khoản đã kích hoạt", "nếu thành công, bạn sẽ được chuyển". Read the auth config, the API response and the stored status first. If a behaviour is not decided yet, handle it in code or show one honest instruction; do not guess.
14. Do not expose sensitive account facts in copy or URLs. Keep responses the same for new and existing emails (no account enumeration), so copy must be true in both cases (for example "Yêu cầu đã được ghi nhận", not "Đã tạo tài khoản").
15. Each screen has one main goal and each state has one next action. After a state change, re-check every visible element (title, body, CTA, footer, secondary links, hints). Hide what no longer applies. Do not keep the previous step's layout and only add a success box in the middle; move to a dedicated screen.
16. Required states to cover in supplier and buyer flows: before sign-up, after sign-up, awaiting email confirmation, email confirmed, signed in, profile incomplete, profile submitted, under review, approved, changes requested. For each state, the copy must match what the system will actually do next.

User journeys and account states (supplier registration, onboarding and later flows):

17. Decide the next screen from the real state: the session, the server response and the project configuration. Never from a guess. Keep the server response identical for new and existing emails. Anything that differs per account (such as "we sent a confirmation email") must not reach the browser unless the account owner already knows it.
18. The "confirmation email sent" message is allowed only when the server reports it. Confirmation status comes from `SUPPLIER_SIGNUP_EMAIL_CONFIRMATION` (`required` when Supabase Confirm email is on, default `none` matching production with `mailer_autoconfirm = true`). Set the variable whenever that Supabase setting changes.
19. A screen replaces the previous one. Do not keep the earlier form and add a success box. Use a dedicated screen for each state: verify email, sign in with context, complete profile, under review, approved, changes requested.
20. Keep the email being verified out of URLs. The signup form stores it in sessionStorage (`app/(auth)/supplier/register/verify-storage.ts`) only when the server confirms a verification email was sent.
21. Resend actions need a cooldown in the UI and rate limits on the server (`supplier-resend` flow). A successful resend means the request was accepted by Supabase, not that the mail has arrived.
22. Google sign-up creates a session, so it goes straight to the next step. Do not ask a Google-verified user to verify email again, and do not add a success screen in between.
23. A logged-in user never sees a sign-up, login or verify screen (redirect to the role home). Each redirect target must be a page that does not redirect back, to avoid loops.
24. New suppliers start on the profile form itself. Do not add a welcome screen or a "Bắt đầu" button that gives no value. Call the step "Hoàn thiện hồ sơ doanh nghiệp", not "Khai hồ sơ".

Before finishing a UI task, check: would a real user say or understand this; does it help now; can it be shorter; does it repeat something visible; does it expose internals; does it match actual behaviour; are terms consistent; are disclosures kept. Revise or remove anything that fails. Run `npm run check:copy` and the i18n checks.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
