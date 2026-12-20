# Vexim UI implementation notes

Before changing identity, icons or business labels, read `docs/brand-identity.md`.

The user approved direction 02 in `docs/brand-preview/index.html`: soft, restrained duotone navy business icons. Direction 01 was rejected as generic. Reuse `components/brand/vexim-icons.tsx`; do not independently replace it with default library business icons.

Keep the original V logo and existing navy palette. Typography is Inter (owner switched from Be Vietnam Pro on 2026-11-25; headings/buttons ~600, body/labels 400-500, see docs/brand-identity.md). Standard search/close/edit/navigation icons stay familiar. Supplier business type is not verification. Preserve semantic success/warning/error colours and actual verification scopes. Small circular shield pips in CRM lists and their existing borders/backgrounds remain intentionally unchanged for legibility. Verification is by attribute everywhere users read it (public pages, CRM, supplier portal, emails, PDF; 12/2026): no L1/L2/L3 or "Level N" in visible text. Use `VerifiedAttributeBadge` ("Verified ✓", shown only when Business Verified), `lib/verification-attributes.ts` names, and in Vietnamese "Xác thực doanh nghiệp / lịch sử xuất khẩu / nhà máy / nhà máy đối tác / chứng nhận", "Đã xác thực / Chưa xác thực". Write "xác thực", not "xác minh" (keep "xác minh" only for sign-in/email/security). Verification never affects ranking (see docs/brand-identity.md, "Attribute verification" sections).

No design sample company, number or approved state is real production data. Design changes must not alter authentication, approval rules, pricing, buyer contact disclosure or stored records.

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

Before finishing a UI task, check: would a real user say or understand this; does it help now; can it be shorter; does it repeat something visible; does it expose internals; does it match actual behaviour; are terms consistent; are disclosures kept. Revise or remove anything that fails. Run `npm run check:copy` and the i18n checks.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
