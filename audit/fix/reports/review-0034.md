Review of issue #34, emailed sign-in links

VERDICT: Not safe to ship until findings 1 to 3 are fixed. No security hole found, and the token design is sound. The three are failures a real reader can hit on the new page.

How this was checked: code read, installed library source, Supabase's docs, and Supabase's auth server source on GitHub (read through a summarizing fetch tool, so short quotes and paraphrase, on its master branch, which may differ from the hosted version). Nothing was run in a browser and no email was sent.
Checks run: vitest on lib/auth, app/auth, app/login, app/reset-password and the suspension coverage test: 13 files, 91 passed. tsc: no errors. eslint on the changed folders: clean.

DOES IT WORK: settled as far as source allows
- verifyOtp with a token hash is a POST of token_hash and type. The server looks the hash up as stored and creates a session. It exchanges no code and needs no verifier (the PKCE branch is in the GET handler only). RESET_TOKEN_PATTERN accepts "pkce_" plus 56 characters.
- type=email is right for both templates: the server searches the confirmation and the recovery token, then treats the request as signup or magiclink. Supabase documents this template and type for the PKCE flow. A new address asking for a sign-in link gets the Confirm sign up template, so both templates matter.
- auth-js saves the session and fires SIGNED_IN; @supabase/ssr then writes the cookies, which a server action may do. The reset flow already uses the same call.
- Email bodies are rendered with html/template, so RedirectTo is percent-encoded in the button and only HTML-escaped in the printed address. emailLinkNext reads both forms.
- Not proven: the live reset flow asks with an implicit client, so its success does not prove a pkce_ token on this project. The comment in app/login/password-reset-actions.ts says a PKCE token only works in the asking browser. That is true of the ConfirmationURL link, not of the token hash.

MUST BE TESTED LIVE AT RELEASE
1. Existing account: ask on one device, open on another. The token starts with pkce_, the button signs in, a page reload keeps the session.
2. New address through the email link, and a new password sign-up, both opened on another device (Confirm sign up template).
3. A next path with a query, once by the button and once by pasting the printed address.
4. Signed in as A, open B's link: Stay signed in keeps A; signing in shows B; Sign out works.
5. An old-format email sent before the paste, in the same browser and in another one.
6. The result screen stays up after the page re-renders, and what a screen reader says there.
7. Google and Discord sign-in, and linking a provider.

FINDINGS

1. Should fix before shipping. The button can end in an error page.
app/auth/callback/confirm/page.tsx:19 and confirm-sign-in-form.tsx:38-43.
a) The page sets referrer "no-referrer" and the form posts to a server action. If the reader presses the button before the page's script has loaded (slow phone), or with scripts off, the browser submits the form itself, and under that policy it sends "Origin: null". app/auth/signout/route.ts documents the same browser behavior. The installed Next runs new URL(req.headers.origin) with no guard (node_modules/next/dist/server/app-render/action-handler.js:448), which throws on "null". From source, not reproduced in a browser.
b) With script loaded, a dropped connection rejects the action. useActionState rethrows it and app/error.tsx replaces the page. The reset form catches this; this one does not.
Change: remove `referrer: "no-referrer"` from this page's metadata (its address holds no token, and the email route sends its own header). Also wrap the action in the form:
  async () => { try { return await confirmEmailLink(); } catch { return { kind: "retry", message: EMAIL_LINK_UNREACHABLE_MESSAGE }; } }
A client function no longer works with scripts off, but React replays an early press. Add a test for the rejected call.

2. Should fix before shipping. The account name is not in what a screen reader hears first.
confirm-sign-in-form.tsx:71-83. Focus moves to a heading that says only "You are signed in". The address, which is the protection against a stranger's link, is in the next paragraph and is not announced. The reader can tab straight to Continue.
Change: put it in the focused heading: "You are signed in as {email}" (without an address: "You are signed in"), and drop the repeated paragraph. Keep the warning paragraph and tie it to the heading with aria-describedby.

3. Should fix before shipping. A signed-in reader is told the link cannot be used, with nothing else.
confirm-sign-in-form.tsx:53-68. After a good sign-in, reloading the page (or a phone restoring the tab) shows "This link cannot be used" and a link to sign in, although the reader is signed in. Opening the used email again and pressing the button ends the same way. signedInAs is known and ignored here.
Change: when initial.signedInAs is set, the expired view should say "You are still signed in as {email}." and offer Continue to initial.next, with the sign-in page second. Add tests for both routes into it.

4. Should fix. Two breadcrumb links on the new page are broken.
lib/breadcrumbs.ts. The trail for /auth/callback/confirm draws "Auth" linked to /auth (no page, 404) and "Callback" linked to /auth/callback, which redirects to /login?error=missing_code. The same addresses go into the structured data.
Change: add "/auth" and "/auth/callback" to NON_NAVIGABLE and a ROUTE_LABELS entry "/auth/callback/confirm": "Finish signing in", with a test.

5. Should fix. The expired sentence points at something that is not there.
Reused from /login: "Request a new one below." On this page the only thing below is a link to another page.
Replace, on this page and in the action, with: "This link has expired or was already used. You can ask for a new one on the sign-in page."

6. Should fix. Missing test cases.
- The action passes the sign-up signals cookie value to completeSignIn. Nothing fails today if it is left out: the edited source test only looks for the call, and the action test only checks isLinking. The callback route's own test does cover it.
- A 429 keeps the token, in the sign-in action test and the reset action test. Only the helper is tested.
- Cookies are cleared at path /auth/callback/confirm. The mock ignores options, so a wrong path passes.
- The form after an answer: done, retry, expired, focus, and Sign out posting to /auth/signout.
- completeSignIn on the new path with a returning account ("login.email"), and with signals for another account.

7. Minor. The rate limit is per network for signed-out readers.
app/login/email-link-actions.ts:33. 10 per 10 minutes is counted by address, and many phones share one. It delays a person and does not lock them out: the token is kept, and Supabase is not asked. A token cannot be guessed, so the limit only guards cost. Change: raise the maximum to 30.

8. Minor. The other account's saved source and format are written to this browser when the token is spent, before the reader has seen the account.
lib/auth/after-sign-in.ts:141-162. They stay after Sign out. Nothing of the reader's goes to the other account. This is what every sign-in does today. Acceptable; no change needed for this issue.

9. Minor. Error announcements are doubled.
confirm-sign-in-form.tsx:60 and :147. role="alert" sits inside an aria-live region, and in the expired view it fires while focus moves to the heading. Change: drop role="alert" from the expired paragraph and use aria-describedby from the heading; keep only one of the two on the retry message. The reset form has the same nesting.

10. Minor. Stale comments that name /auth/callback as the only path: app/login/password-reset-actions.ts:24-30, lib/account-tracking/record.ts:8-12, components/analytics-events.tsx:23-28, lib/analytics.ts:225.

11. Minor, not from this change. app/login/login-form.tsx, the sent message: "Check" runs into the address with no space ("Checkyou@example.com"). It is the message readers of this flow see. Add {" "} after "Check".

WORDING
- "Use the button to sign in with your emailed link. The next screen names the account." Replace with: "Press the button to sign in. You will then see which account you are in."
- The other_browser message is true and clear. The rest of the new sentences are plain and true.

LOOKED AND FOUND NOTHING WRONG
- Spending on GET: neither the route nor the page calls verifyOtp. A scanner or prefetch that only loads pages costs nothing.
- Token leaks: not in props, analytics calls, our logs or the address after the hop. The host's own request log will hold the first address, as with reset.
- Cookies: httpOnly, secure in production, lax, scoped to the page, one hour. A second link replaces the first, and pressing the button in either tab uses the newer one and names its account. Missing or altered cookies are refused before any work. Cleared on success and refusal, kept on a retryable failure.
- Login CSRF: a stranger can only bring a reader to the button. It needs a press, the site refuses framing, and the account is shown (see finding 2). The sign-up signals are applied only to the account the cookie names. The return path stays in the browser. I found no code on this page that saves a visitor's browser data to the new account; I checked browser storage reads, not every loader.
- A different account already signed in: Stay signed in changes nothing, though the unused token waits in its cookie for up to an hour. Signing in replaces the session in this browser and does not end the first account's session elsewhere.
- Suspension: app/login/ is exempt as "Signing in and password reset stay open", which is what this action is. Intended use, no list edited. Suspended accounts can sign in, as before. Deleted and banned accounts get the expired answer.
- Order: validate, claim, spend. The answer is the same for a wrong, used or expired token, so nothing is revealed about an address.
- Open redirect: next goes through safeRedirectPath in the route, the page and the action. Protocol-relative and encoded forms are refused, and the host in redirect_to is never used.
- /auth/callback against git: same order, conditions, cookies and options for Google, Discord, old email links and linking. The code moved unchanged.
- Sign-up signals: the cookie path /auth/callback covers the page the action posts to. Read once and cleared.
- actions.test.ts: the helper assertions are as strict as before and the callback route gained a behavior test. No guard test weakened. Tests would fail if a GET spent the token, if validation were skipped, if the limit moved after verifyOtp, or if next were unsafe.
- Reset on a 429: correct and safe, since the token has not been spent. No other reset behavior changed.
- Templates: right variables, right escaping, subjects unchanged, no plain text part in this project. Invite and email change still use ConfirmationURL, which is right. Deploy before pasting, as the builder says.
- One h1, visible focus, and clear button names on both screens. Target size was not measured.
