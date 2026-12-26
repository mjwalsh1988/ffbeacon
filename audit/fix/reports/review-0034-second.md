Second review of issue #34, emailed sign-in links

VERDICT: Not safe to commit until findings 1 to 3 are fixed. None is a security hole and the sign-in path itself is sound; all three tell a real reader something false about their link or account, and each is a small change.

How this was checked: code, installed next, react-dom and auth-js source, and Supabase's auth server source on GitHub (master branch, read through a summarizing fetch tool, so paraphrase; the hosted version may differ). No browser, no email, no live Supabase.
Checks run: vitest on lib/auth, app/auth, app/login, app/reset-password, lib/breadcrumbs and suspension coverage: 16 files, 111 passed. tsc: no errors in the whole project. eslint on the change's files: clean.

LIVE TESTS AT RELEASE
Keep the builder's list of 10. Add:
11. Open the link inside a mail app's own browser (Gmail on a phone), then use "Open in Safari" or "Open in Chrome" at the button screen. Check the sentence shown there (finding 2), then open the email link again in that browser: it must still work.
12. Open the same email link in two tabs, press in the first, then in the second (finding 3).
13. Run 1 and 8 on the live site. The project's notes say Vercel Bot Protection is set to Challenge. Confirm neither the link nor the button's POST is challenged for an ordinary phone browser. A reader with scripts off cannot pass a challenge if one is shown, whatever this code does.
14. Press Sign out on the result screen: it should end on the home page.
Release order: deploy, then paste the templates. If the code is ever rolled back, put the old templates back FIRST, or every new email links to a 404.

FINDINGS

1. Should fix. The new "wrong browser" message sends the reader to a dead end.
lib/auth/login-errors.ts:23-24 (other_browser).
It says "open it in the browser you asked for it in". This error only appears after an old-style link has passed through Supabase's own verify address. There, confirming the user happens in the same transaction that issues the ?code=, before the redirect to us, and the source's Confirm and Recover functions clear the account's one-time tokens. So the link is already spent when the reader sees this sentence. Opening it again in the right browser comes back with an error and no code, and /login then says "That sign-in link was incomplete". The first review called this message true; it is not. It also outlives the old emails, because the change-email and invite templates still use that kind of link.
Change the sentence to: "That sign-in only works in the browser that started it. If you followed an emailed link, request a new one below. If you just confirmed a new account, you can sign in with your password." Update the "browser you asked for it in" assertion in lib/auth/login-errors.test.ts:28 to match.

2. Should fix. A browser that holds no link is told the link "has expired or was already used".
app/auth/callback/confirm/confirm-sign-in-form.tsx:50-55 (first state when canConfirm is false) and app/login/email-link-actions.ts:62-66 (no usable cookie).
The address of the button screen holds no token. A reader who opens the email in a mail app's built-in browser and moves to their real browser at the button screen arrives without the cookie. So does a reader whose browser refuses cookies. Both are told the link is dead, though it has not been spent and opening the email again would work. Changing browser is the case this issue is about.
Change: add to lib/auth/email-link.ts
  EMAIL_LINK_MISSING_MESSAGE = "There is no sign-in link waiting in this browser. Open the link in your email again, or ask for a new one on the sign-in page."
Use it in those two places, and keep the expired sentence for when Supabase refuses the token. It is also true after a reload, where the account is named below it. The heading "This link cannot be used" should follow: "No sign-in link here" for this case. Add a test for each place.

3. Should fix. After a press, the "cannot be used" screen names the account from when the page loaded, not the one in the browser now.
confirm-sign-in-form.tsx:94 (initial.signedIn), email-link-actions.ts:63-65 and :85-87.
The account is read on the server from the session, but only at page load. Two ways to go wrong, from the code:
a) Signed out, the same link open in two tabs. Press in the first: signed in, cookies cleared. Press in the second: "This link cannot be used", with only "Go to the sign-in page", although the reader is signed in.
b) A tab loaded as account A, then B signs in from another tab. Press in the first tab: "You are still signed in as A", with Continue going into B. Naming the right account is this flow's protection.
Change: have the action answer { kind: "expired", message, signedIn } where signedIn comes from supabase.auth.getUser() at that moment ({ email } or null), on both expired returns. In the form use result.signedIn for an answered press and the page's value only for the first load. Skip the getUser call when no auth cookie exists if the cost matters. Test both cases.

4. Minor. No test would fail if the no-script press stopped working.
confirm-sign-in-form.tsx:139 (action={formAction}). Every form test goes through onSubmit, and the page test replaces the action with a plain function, so removing the action prop passes all 111 tests. This prop is the whole fix for a press before the script loads.
Change: in page.test.tsx give the mocked action a $$FORM_ACTION and a bind that keeps it, and assert the rendered form has method="POST". If that is too tied to React internals, assert in a source test that the form has both action={formAction} and onSubmit={submit}.

5. Minor. After a no-script press the result is not where a screen reader starts.
confirm-sign-in-form.tsx:81-84. That press reloads the page, so the reader starts at the top: the tab title and h1 still say "Finish signing in" and the account is in the h2 after them. It is reachable and correct, and focus is right on the ordinary path. No change required; listen for it in live test 8.

6. Minor. The visible breadcrumb reads "Auth / Callback / Finish signing in".
lib/breadcrumbs.ts:98-99. The broken links are gone, but two technical words are still read out before the page's name.
Change: in buildBreadcrumbs, return only the last crumb for this path, for example a HIDDEN_PARENTS set holding "/auth" and "/auth/callback" whose crumbs are skipped. The structured data already leaves them out.

PART 1: THE FIRST REVIEW'S FIXES
- Finding 1, fixed.
  No-script press: Next's action wrapper hands the server render a reference that carries $$FORM_ACTION; React's useActionState on the server keeps it through bind and adds the state key, and the form renders as a multipart POST. Next accepts it as a page action, runs it, and renders the page again with the answer matched back to this form by key and signature, so "done" wins over the now-cleared cookies.
  Origin: Next compares the Origin host with x-forwarded-host, then host. The page now has the site-wide policy strict-origin-when-cross-origin (lib/security-headers.ts), under which a same-site POST sends the real origin. next.config.ts sets no allowedOrigins and needs none while the public host is the forwarded host. The content policy is report-only and allows same-site forms. Middleware only refreshes the session for these paths.
  Leaks: none found. The only address with the token is /auth/callback/email, which always answers 303 to our own origin with no body. The site-wide referrer header is set there too, and the route's no-referrer is appended after it; browsers use the last one, and a redirect does not send its own address as Referer in any case. Adding ?code= to the link makes middleware redirect to /auth/callback on our origin, also with no body. If Vercel challenges the link, its challenge page is shown at that address; that is Vercel's page on our origin and applies to /auth/reset today.
  Failed call with script: caught, announced once, button usable again.
- Finding 2, fixed. The focused heading has the address and its description has the warning. The address comes from Supabase's answer to the token, on the server.
- Finding 3, fixed for a reload and a reopened used link. Not for an answer that arrives after the session changed: finding 3 above.
- Finding 4, links fixed, wording left: finding 6 above.
- Finding 5, fixed as asked, but the sentence is used too widely: finding 2 above.
- Finding 6, tests do what they claim (cookie paths, 429 in both actions, signals value, form states). Gaps: findings 3 and 4 above.
- Finding 7, fixed. Bucket email-link-confirm, 30 per 600 seconds, keyed by a salted hash of the network address when signed out and by account id when signed in, as the comment says. It fails closed and keeps the token.
- Finding 9, fixed: one announcement per result.
- Findings 10 and 11, fixed.
- Still right after the fixes: no GET calls verifyOtp; validate, claim, spend; /auth/callback does the same work in the same order as before; templates match the script and the token pattern.

PART 2: LOOKED AND FOUND NOTHING WRONG
- Caching: the email route sends no-store and reads the request, the page reads cookies, and an action answer is no-store. I found nothing that lets a CDN or the Next data cache keep a response with Set-Cookie.
- Search: the page is noindex, /auth/ is disallowed in robots.txt, and neither path is in the sitemap code.
- Two different links in a row: the later one replaces the earlier in the cookie, and a link that names no return path clears the old one.
- Back after success: a reload names the account and offers Continue.
- Double press with script: the second is ignored while the first runs. The Supabase POST is never retried by our fetch wrapper (reads only), so one press cannot spend the token twice.
- Without script, a second press before the first answers can end on "cannot be used", because the browser drops the first answer. Not fixable in a sensible way here; a new link works.
- Token types: with type "email" Supabase looks at the confirmation and recovery tokens only. So a reset or invite token put into this address by hand would sign in. Its holder could already do that with the original link, so nothing is gained. An email change token is not matched, and recovery, invite and email_change are refused as types before any work.
- Email changed after the link was sent: completing the change clears the account's one-time tokens, so the old link is refused.
- Suspended accounts can sign in and meet the usual refusals elsewhere, as before. Banned accounts get the refused answer.
- Return path: same-site only at the route, page and action. A hostile value can only name one of our own pages.
- Sign out from the result: the POST has a real Origin, and /auth is on the locked list, so the reader lands on the home page and not back on this one.
- Layout: nothing between the root layout and the form is swapped by sign-in state, so the result should survive the refresh that follows the action. Live test 6 still covers it.
- Keyboard and screen reader, first load to Continue: skip link reaches #main, one h1, then h2, a named button, focus kept while it runs, visible focus on the result heading, buttons 48 px high in the shared button class. Not listened to with a screen reader.
