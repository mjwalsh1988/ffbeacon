Issue #34, full fix, code side. Not committed. Not checked in a browser or against live Supabase.

Files changed
- app/auth/callback/route.ts (calls the shared helper)
- app/auth/callback/email/route.ts, route.test.ts (new: where the emailed link lands)
- app/auth/callback/confirm/page.tsx, confirm-sign-in-form.tsx, page.test.tsx (new: the button page)
- app/auth/callback/route.test.ts (new)
- app/login/email-link-actions.ts and test (new: the server action that spends the token)
- app/login/actions.test.ts (a source-reading test pinned the moved code; now points at the helper)
- app/login/signup-signals.ts (comments only)
- app/reset-password/actions.ts (uses the shared refusal check)
- lib/auth/after-sign-in.ts (new: record, signals cookie, analytics cookie, preference cookies)
- lib/auth/email-link.ts and test (new: paths, cookies, type list, parsing, messages)
- lib/auth/login-errors.ts and test (other_browser message)
- lib/page-width.ts (the new page is reading width)
- scripts/build-auth-email-templates.ts
- data/auth-email-templates/confirm-sign-up.html and magic-link-or-otp.html (regenerated)

login-form.tsx is unchanged. emailRedirectTo stays: the templates pass it on as {{ .RedirectTo }}, which is how next survives.

Design
- Same shape as the reset flow. The link goes to a route that moves token and type into an httpOnly cookie (path /auth/callback/confirm) and the return path into a second one, then 303s to the page. It never spends the token. Only page navigations get a cookie. no-referrer and no-store.
- The page shows one button. The action validates the cookie, claims a slot (bucket email-link-confirm, 10 per 10 minutes), then calls verifyOtp.
- Naming the account: the address is not known before the token is spent, so, as reset does, the result screen names it, with Sign out and Continue. The reader does not go on to next without seeing it.
- Already signed in: the page names the current account and offers "Sign in with this link" or "Stay signed in". The link's account cannot be compared before spending, so this shows for any signed-in reader.
- Templates send type=email (what Supabase documents for both emails). magiclink and signup are also accepted.
- The action is in app/login/ because the suspension coverage test treats that folder as open for signing in. No allow-list was edited.
- One behavior change in reset: the shared refusal check now treats a 429 from Supabase as "not spent", so the reset token is kept and can be retried. Before, it was thrown away.

New visitor-facing sentences
- "Finish signing in" (title and h1)
- "Finish signing in to FF Beacon from your emailed link." (meta description)
- "Use the button to sign in with your emailed link. The next screen names the account."
- "You are already signed in as {email}. This link may be for a different account. Signing in with it replaces the account in this browser."
- "Sign in with this link"
- "Signing in..."
- "Stay signed in"
- "This link cannot be used"
- "Go to the sign-in page"
- "You are signed in" (heading)
- "You are signed in as {email}."
- "You are signed in."
- "If that is not your account, sign out now and do not use it."
- "Continue"
- "Sign out"
- "We cannot sign you in right now. Wait a few minutes and try again."
- "We could not check your sign-in link just now. Please try again in a moment."
- "That sign-in only works in the browser that started it. If you followed an emailed link, open it in the browser you asked for it in, or request a new one below. If you just confirmed a new account, you can sign in with your password."
- "another account" (stands in for a missing address in the already signed in sentence)
- Reused on the new page: "That sign-in link has expired or was already used. Request a new one below."

Templates and subjects
- C:\Users\mjwal\OneDrive\Desktop\ffbeacon\data\auth-email-templates\magic-link-or-otp.html
  Subject: Your FF Beacon sign-in link
- C:\Users\mjwal\OneDrive\Desktop\ffbeacon\data\auth-email-templates\confirm-sign-up.html
  Subject: Confirm your FF Beacon account

Release steps, in order
1. Push and wait for the deploy. Before this, the new link would 404, so do not paste first.
2. Supabase dashboard, Authentication, Emails: paste magic-link-or-otp.html into Magic Link.
3. Paste confirm-sign-up.html into Confirm signup. Subjects are unchanged.
4. Live test on a second device: an email link for an existing account, and a new password sign-up. This also proves that verifyOtp accepts the pkce_ token these requests produce (documented by Supabase, not tested here).
Old emails keep working through /auth/callback.

Tests
- npx vitest run lib/auth app/auth app/login app/reset-password lib/account-tracking/suspension-coverage.test.ts: 13 files, 91 passed.
- npx tsc --noEmit -p .: clean for this work. A last rerun showed one error in lib/calculate-projection-accuracy.ts line 451 ('unfinishedFrom' is possibly null), a file this task did not touch, apparently changed by other work in the tree while this ran.
- npx eslint on changed files: clean.
- Full suite and build not run.

Notes and unfinished
- The working tree holds many other modified files from other work; none of them are part of this.
- The template links are fixed to https://ffbeacon.com, like the reset link, so a link asked for on a local dev server opens the live site.
- The Sign out button uses the existing /auth/signout route, which ends every session of that account.
- The dashboard paste (release steps 2 and 3) is not done.

## Review fixes

Applied findings 1, 2, 3, 4, 5, 6, 7, 9, 10 and 11 of review-0034.md. This section replaces the sentence list, the rate limit, the file list additions and the test results above. Not committed, not run in a browser.

Unchanged: no GET spends the token; validate, then rate limit, then verifyOtp; /auth/callback behavior; the templates.

Finding 1
- Removed the referrer setting from the confirm page. A test pins it.
- Referer: the only address that holds the token is /auth/callback/email, a route handler that answers 303 with no body, so it renders no link, image or script. /auth/callback/confirm has no query; the token is in an httpOnly cookie. A redirect does not send the redirecting address as Referer. The route still sends its own no-referrer header.
- Next: action-handler.js line 448 runs new URL(origin) with no guard, so "Origin: null" would throw. Confirmed as cited. With the default policy the browser sends the real origin.
- Without script: the server renders a client component's server action with $$FORM_ACTION (react-server-dom-webpack client.edge, registerBoundServerReference), so React emits a real POST form. The action stays on the form, so a press with no script or before it loads posts natively.
- With script: onSubmit prevents the native send and calls the action inside try/catch. A failed call shows the "could not check" sentence and the button works again. A wrapper function as the form action, as the review sketched, would have lost the no-script press.
- Both paths rest on source reading and the fake DOM tests. See live tests 8 and 9.

Other findings
- 2: the focused heading is "You are signed in as {email}", with the warning tied to it by aria-describedby.
- 3: the expired view names the account already in this browser and offers Continue, Sign out and the sign-in page.
- 4: "/auth" and "/auth/callback" are plain text in the trail (lib/breadcrumbs.ts, which another builder also has changes in; only these lines are mine). Label "Finish signing in" added.
- 5: new expired sentence in the action and the page, followed by the sign-in page link. /login keeps its own "Request a new one below."
- 6: tests added for the sign-up signals cookie on the new path, 429 in both actions, every cookie clear (with path) and keep case, the form's result states and failed call, and completeSignIn for a returning account with another account's signals (lib/auth/after-sign-in.test.ts, confirm-sign-in-form.test.tsx).
- 7: 30 per 10 minutes.
- 9: the expired view and the result are announced by focus and description only; the retry message by the live region only. No role="alert".
- 10: comments fixed in password-reset-actions.ts, record.ts (two places), analytics-events.tsx, analytics.ts.
- 11: space added after "Check" in login-form.tsx.

Every final visitor-facing sentence
- "Finish signing in" (title, h1, breadcrumb)
- "Finish signing in to FF Beacon from your emailed link."
- "Use the button to sign in with your emailed link. The next screen names the account."
- "You are already signed in as {email}. This link may be for a different account. Signing in with it replaces the account in this browser."
- "You are already signed in." (in place of the first sentence above when the account has no address)
- "Sign in with this link"
- "Signing in..."
- "Stay signed in"
- "This link cannot be used"
- "This link has expired or was already used. You can ask for a new one on the sign-in page."
- "You are still signed in as {email}."
- "You are still signed in."
- "Go to the sign-in page"
- "You are signed in as {email}" (heading)
- "You are signed in" (heading without an address)
- "If that is not your account, sign out now and do not use it."
- "Continue"
- "Sign out"
- "We cannot sign you in right now. Wait a few minutes and try again."
- "We could not check your sign-in link just now. Please try again in a moment."
- On /login: "That sign-in only works in the browser that started it. If you followed an emailed link, open it in the browser you asked for it in, or request a new one below. If you just confirmed a new account, you can sign in with your password."
- On /login, spacing fix only: "Check {email} for a sign-in link."

Live tests at release (after deploy and after pasting both templates)
1. Existing account: ask on one device, open on another. The token starts with pkce_, the button signs in, a reload keeps the session.
2. New address through the email link, and a new password sign-up, both opened on another device.
3. A next path with a query, once by the button and once by pasting the printed address.
4. Signed in as A, open B's link: Stay signed in keeps A; signing in shows B; Sign out works.
5. An old-format email sent before the paste, in the same browser and in another one.
6. The result screen stays up after the page re-renders; a screen reader says the address first.
7. Google and Discord sign-in, and linking a provider.
8. With scripts off, the button signs in and shows the result. On a slow connection, press before the page finishes loading.
9. Go offline, press the button: the sentence appears on the same page. Go online and press again.
10. After signing in, reload, and reopen the used email: both name the account.

Checks
- vitest (lib/auth, app/auth, app/login, app/reset-password, lib/breadcrumbs, suspension coverage): 16 files, 111 passed.
- tsc --noEmit: no errors (the earlier one in another builder's file is gone).
- eslint on changed files: clean.
- Full suite and build not run.

Noticed, not fixed
- The reset password form has the same alert inside a live region.
- The review's suggested rewording of "Use the button to sign in..." is in its wording section, not a numbered finding, so it was not applied.

## Second review fixes

Applied findings 1, 2, 3, 4 and 6 of review-0034-second.md. This section replaces the sentence list, the live test list and the test results above. Not committed, not run in a browser.

- 1: the other_browser message no longer says to reopen the old link.
- 2: a browser with no link cookie gets its own answer (kind "missing"), heading "No sign-in link here". The expired sentence is now only for a token Supabase refused. A reload after signing in shows the missing sentence with the account under it.
- 3: the action reads the account from the session when it answers "expired" or "missing", and the form shows that one after a press. The page's value is used on first load only.
- 4: page.test.tsx renders the mocked action as a server action and requires method="POST". Checked: with action={formAction} removed, that test fails.
- 6: "/auth" and "/auth/callback" are left out of the trail, which is now "Finish signing in" after the home logo. Only the auth entries in lib/breadcrumbs.ts were touched.
Unchanged: no GET spends the token; validate, rate limit, then verifyOtp; /auth/callback; templates; the no-script post.

Every final visitor-facing sentence
- "Finish signing in" (title, h1, breadcrumb)
- "Finish signing in to FF Beacon from your emailed link."
- "Use the button to sign in with your emailed link. The next screen names the account."
- "You are already signed in as {email}. This link may be for a different account. Signing in with it replaces the account in this browser."
- "You are already signed in."
- "Sign in with this link"
- "Signing in..."
- "Stay signed in"
- "No sign-in link here"
- "There is no sign-in link waiting in this browser. That can happen when the link was opened in a different browser or app. Open the link in your email again in the browser you want to use, or ask for a new one on the sign-in page."
- "This link cannot be used"
- "This link has expired or was already used. You can ask for a new one on the sign-in page."
- "You are still signed in as {email}."
- "You are still signed in."
- "Go to the sign-in page"
- "You are signed in as {email}"
- "You are signed in"
- "If that is not your account, sign out now and do not use it."
- "Continue"
- "Sign out"
- "We cannot sign you in right now. Wait a few minutes and try again."
- "We could not check your sign-in link just now. Please try again in a moment."
- On /login: "That sign-in only works in the browser that started it. If you followed an emailed link, request a new one below. If you just confirmed a new account, you can sign in with your password."
- On /login: "Check {email} for a sign-in link."

Release order
Deploy, then paste magic-link-or-otp.html and confirm-sign-up.html into Supabase.

Rollback
Put the old email templates back in Supabase FIRST, then roll the code back. Otherwise every new email links to a 404.

Live tests at release
1. Existing account: ask on one device, open on another. The token starts with pkce_, the button signs in, a reload keeps the session.
2. New address through the email link, and a new password sign-up, both opened on another device.
3. A next path with a query, once by the button and once by pasting the printed address.
4. Signed in as A, open B's link: Stay signed in keeps A; signing in shows B; Sign out works.
5. An old-format email sent before the paste, in the same browser and in another one.
6. The result screen stays up after the page re-renders; a screen reader says the address first.
7. Google and Discord sign-in, and linking a provider.
8. With scripts off, the button signs in and shows the result (listen for where reading starts). On a slow connection, press before the page finishes loading.
9. Go offline, press the button: the sentence appears on the same page. Go online and press again.
10. After signing in, reload, and reopen the used email: both name the account.
11. Open the link inside a mail app's own browser (Gmail on a phone), then use "Open in Safari" or "Open in Chrome" at the button screen. It should show "No sign-in link here". Open the email link again in that browser: it must still work.
12. Open the same email link in two tabs, press in the first, then in the second.
13. Run 1 and 8 on the live site. Confirm Vercel Bot Protection challenges neither the link nor the button's POST for an ordinary phone browser. With scripts off a challenge cannot be passed.
14. Press Sign out on the result screen: it ends on the home page.

Checks
- vitest (lib/auth, app/auth, app/login, app/reset-password, lib/breadcrumbs, suspension coverage): 16 files, 114 passed.
- tsc --noEmit: no errors. eslint on changed files: clean.
- Full suite and build not run.
