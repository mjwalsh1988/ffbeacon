Verdict: safe once finding 1 is fixed. No security hole found. 0 blocker, 0 high, 1 medium, 6 low.

Scope: #173, #220, #222, #223, #337, #338. Read the diff, the new files, the callers (auth callback, email link, reset and account actions, middleware) and the installed auth library.
Checks run: vitest on lib/auth, lib/supabase, app/login, app/auth, app/my-beacon/account, app/reset-password: 21 files, 168 tests passed. eslint on the batch files: clean. tsc: errors only in lib/manager-pulse test files, outside this batch. No browser check. The builder's figures from auth.sessions were not re-run.

FINDINGS

1. Medium. #173, app/login/login-form.tsx lines 150, 187, 270. A lost connection on the first press still has no plain message.
Scenario: a visitor opens /login, the connection drops, and they press Email me a sign-in link. The sign-in library is loaded on that press with import("@/lib/supabase/client"). The import rejects inside an async startTransition. React 19 hands a rejected transition to the nearest error boundary, so app/error.tsx replaces the whole form and the typed address is gone. The new "We could not reach the sign-in service" sentence only shows when the library was already loaded. The verifier asked for a lost connection line. The builder's note that "nothing is shown" understates this. (Traced in code, not reproduced in a browser.)
Fix: wrap the body of each of the three transitions in try/catch. In the catch, set the error status to loginFormErrorMessage({ name: "AuthRetryableFetchError" }, method). Put the catch so it covers the import and the auth call. Add a test where the import or the client call rejects.

2. Low. lib/auth/login-errors.ts line 67 (signin fallback). Every unknown failure of a password sign-in says "Check your email and password".
Scenario: Supabase answers 500 with code unexpected_failure, or request_timeout, or a page that is not JSON (AuthUnknownError, no code). The member is told to check a correct password.
Fix: show the credentials sentence only for invalid_credentials and user_banned (the same sentence for both, so a banned account is not revealed). For anything else use "We could not sign you in. Try again in a minute." Extend the test for both cases.

3. Low. lib/supabase/visitor-user-agent.ts lines 42 to 43. The header is built outside the try block.
Scenario: Headers.set throws on a character above 255, a newline or a null (confirmed in node). If a value like that ever arrived, the auth library would read the throw as a network failure, retry the refresh with growing waits, and the sign-in or refresh would fail. A real request header should never hold such a value, so this is hardening only.
Fix: move the Headers build and the set inside the try, and fall back to baseFetch(input, init) on a throw. Add tests for a malformed value and for a value longer than 512 characters; neither is tested now.

4. Low. app/privacy/page.tsx lines 144 to 145. "When you reset or change it, the new password passes through our server" leaves out the current password.
Scenario: changePassword (app/my-beacon/account/actions.ts, near line 137) also receives the current password on our server and sends it to Supabase.
Fix: "When you reset or change it, the new password, and your current one if we ask for it, passes through our server on its way to Supabase."

5. Low. components/contact-panel.tsx lines 201 to 210. The Privacy Policy link sits between the message box and Send, and opens in the same tab.
Scenario: a person types a long message, follows the link, comes back, and the message is gone, because the form keeps it only in component state.
Fix: open this one link in a new tab (target="_blank" rel="noopener noreferrer") and say so in the link text, "Privacy Policy (opens in a new tab)".

6. Low. app/login/login-form.tsx, error handling in sendMagicLink and submitPassword. When Supabase refuses the address, "Enter a valid email address." is announced, but the email field is not marked invalid and focus stays on the button. The same form already does both for an empty address on a password reset.
Fix: for email_address_invalid and validation_failed, also call setEmailMissing(true) (rename it emailRefused) and focus emailRef.

7. Low. app/login/login-form.tsx line 317. The #337 branch for a taken address has no test that covers the form. The tests cover only isExistingAccountError.
Fix: add a form test that a user_already_exists error and a user with no session produce the same status text.

SECURITY CHECKS THAT PASSED

#337
- The page shows the same words for a new address, the stand-in user, and user_already_exists or email_exists. The owner's sentence is present word for word.
- Limit that this batch cannot remove: sign-up goes from the browser straight to Supabase. Anyone reading the network response, its status, its timing, or the answer to a quick second try (a send limit applies only when an email is really sent) may still be able to tell. With the error answer, the sign-up signals cookie and report are also skipped, which only that same browser can see. Hiding this fully needs the Supabase settings (Confirm email and Confirm phone both on) or a sign-up through our server.
- email_not_confirmed is not used to guess accounts by the form: from my knowledge of Supabase it is returned only after the password matches. Not tested here.

#338
- Only /auth/v1/token and /auth/v1/verify carry the browser name. That covers the code exchange, the emailed link, the reset token, the password re-check and every refresh. /auth/v1/user, sign-out, the signing keys and all database, rpc and storage requests go out unchanged.
- The admin client, the cached read client and the password reset request client do not use the wrapper, so no secret key travels with a browser name.
- A visitor can send a false browser name. It is cut to 512 characters, stored on their own session, and shown as one of our fixed labels, so the raw text never reaches the page. An intruder can still pose as a common browser; that is true of any such list.
- A missing name, or no request to read from, leaves the call as it was. The wrapper logs nothing.
- Middleware: Next's local edge sandbox keeps a user-agent that is already set and adds its own only when there is none. The wrapper uses only URL and Headers, which both runtimes have.
- The network address is no longer sent to the browser by the page.

#34: nothing regressed. The callback, the emailed link action, the reset action and the middleware ?code= forward are unchanged, their tests pass, and old style links still go through exchangeCodeForSession.

COPY AND ACCESSIBILITY THAT PASSED
- #222: Sleeper has its own entry, and the old sentence stays for the other sources, as the verifier asked.
- #220: privacy and terms both describe password accounts. Finding 4 is the one gap.
- #223: the line is before the provider buttons, and all three links are 44 px tall with real text. The policy does cover the contact form.
- Errors use role="alert" and are cleared before each try, so a repeat is announced again.
- No guard or naming test was edited and no test was weakened.

ONLY A BROWSER OR THE LIVE SITE CAN CONFIRM
- That the live Vercel middleware lets us set User-Agent. After the deploy: sign in, wait about an hour for a refresh, and check that the account page still names the real browser.
- That Supabase stores the forwarded name on sign-in and on refresh.
- Which answer Supabase gives for a taken address on this project.
- How the new line and links read in a screen reader, and the layout at 360 px.
- Finding 1, by going offline on /login before the first press.
