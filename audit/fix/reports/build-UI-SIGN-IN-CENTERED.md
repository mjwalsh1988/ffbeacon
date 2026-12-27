Build report: UI-SIGN-IN-CENTERED

Pages changed
- /login (sign in and register; the sign-in error, "check your email" and reset-sent messages are all on this page).
- /auth/callback/confirm (the page an emailed sign-in link opens).
- /reset-password (the only other auth page with the same layout).
There are no separate sign-up, check-your-email or error pages. The other auth paths are route handlers with no screen.

Why they sat at the left
All three are on the reading width tier (lib/page-width.ts). On that tier .ss-page adds right padding so the column stays at the left edge of the header, and each form was capped at max-w-md with no auto margins.

What changed
A new shared column, CenteredColumn, holds the masthead and the form on all three pages. It restores the ordinary right padding and centers one max-w-md (448 px, the width the forms already had) column. The text inside stays left aligned: the site has no centered single-purpose page to match (not-found and error are left aligned; the one centered thing is a sign-in box inside the Manager Pulse page).

What a sighted reader sees
- 1280 px, before: heading and form in a narrow strip against the left edge, with most of the screen empty to the right.
- 1280 px, after: heading, intro, form, buttons, links and messages in one 448 px column in the middle of the page, with equal space on both sides. A long title such as "Sign in or register" can now wrap to two lines.
- 360 px: no change. The column is the full width with the same 16 px side padding.
- The site header and footer are unchanged. Anything the shell draws above the page, such as a breadcrumb, stays at the left edge.
- Night and day colors are unchanged.

What a screen reader user notices
Nothing. One wrapper element was added. DOM order, headings, the single h1, labels, live regions, focus order, copy and form handling are the same.

Files
- components/app-shell/centered-column.tsx (new)
- app/login/page.tsx
- app/auth/callback/confirm/page.tsx
- app/reset-password/page.tsx
- app/login/page.test.tsx (new)
- app/auth/callback/confirm/page.test.tsx (one test added; the PageBody mock removed so the real column renders)
- app/reset-password/page.test.tsx (new)

Checks
- npm run typecheck: clean.
- eslint on the changed files: clean.
- npx vitest run app/login app/auth app/reset-password: 12 files, 88 tests passed.

Not checked
- No browser check at any width or in either edition. The tests assert classes and order, not rendered position.
- npm run build and the full test suite.
- progress.md was not updated (builder rules).

Noticed, not fixed
Nothing.

Review fixes
- lib/page-width.ts: the header comment now names the centered column exception on the three sign-in pages (comment only).
