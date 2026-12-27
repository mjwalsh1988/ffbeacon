Review report: UI-SIGN-IN-CENTERED

Verdict: pass. No required fix. Two low notes.

Method: read the code and the CSS, and compiled app/globals.css with Tailwind to a temp folder to check rule order. Positions below are worked out from the CSS, not seen in a browser.

Findings

1. Low, optional. lib/page-width.ts lines 12-13 and app/globals.css lines 233-237
   The comments say a page uses .ss-page "and nothing else", and that the reading column stays at the left edge. The three account pages are now an exception. A site reader sees nothing; a later developer could undo the centering as a mistake.
   Fix: add to the lib/page-width.ts comment: "The single-form account pages center a narrower column inside it (components/app-shell/centered-column.tsx)."

2. Low, no fix needed. app/login/page.tsx line 28 and app/reset-password/page.tsx line 33
   The large title used to have up to 804 px and now has 448 px. On a computer it is set at 60 px, so "Sign in or register" and "Reset your password" probably take two lines. This is a visual change only; the heading text is the same. The builder reported it.

Checks

1. Centering: correct, and centered in the window, not inside a left-aligned parent.
   - AppShell is full width, and .ss-shell-body becomes a sidebar grid only when a section sub menu is present. These routes are not expected to have one (likelyHasSubmenu is false for them), and they register no sections.
   - .ss-page is centered with a 1304 px maximum. Its reading-tier right padding is what held the content left. In the compiled CSS the pr utility (line 4895) comes after .ss-page (line 702) with equal specificity, so it wins and both sides get the same padding.
   - 1280 px: form column from 416 to 864 px. Before: 40 to 488.
   - 1920 px: form column from 736 to 1184 px. Before: 348 to 796.
   - A visible scrollbar moves these a few pixels left. The header, breadcrumb and footer keep their place, so the breadcrumb does not line up with the form.

2. Coverage: complete.
   - Centered: /login, /auth/callback/confirm, /reset-password.
   - Sign up, check your email, reset sent and sign-in errors are states inside /login. The expired and success states are inside the other two forms. All are centered.
   - /auth/callback, /auth/callback/email, /auth/reset and /auth/signout are route handlers with no screen.
   - Admin has no sign-in page; signed-out readers go to /login.
   - Still at the left, and not auth pages: /join and /plus/checkout. Both are outside the request.

3. Screen reader and keyboard: no change. One plain div was added. DOM order, the single h1, the h2 in each form, labels, live regions, error links, focus moves and focus outlines are the same. The form components were not edited.

4. Copy, auth and forms: no change. The page diffs touch only the wrapper, its import, one removed comment and the max-w-md class. searchParams still goes to LoginForm as the same promise. No Suspense boundary existed on the page and none was removed. The pages use no useSearchParams, so that rule does not apply. Metadata and cookie reads are unchanged.

5. Phone at 360 px: 16 px padding each side and a 328 px column, the same as before. Nothing is hidden, no fixed width was added, and no control changed size.

6. Design: no color, radius, card or gradient added. The padding uses the --page-pad token, and both editions are unaffected. No shared narrow centered column existed to reuse; the other centered max-w-md uses are one-off blocks inside other pages. File name and one component per file are correct.

7. Tests: they assert something real. Each renders the page and checks the padding class, the centered column, that the heading and submit button come after it in order, and that there is one h1. They would fail on the old markup. They cannot prove the position on screen. Removing the PageBody mock from the confirm test is right, since the real column now renders.

Commands
- npm run typecheck: clean.
- npx eslint on the seven files: clean.
- npx vitest run app/login app/auth app/reset-password: 12 files, 88 tests passed.

Not checked: a real browser at any width, npm run build, the full test suite.
