Build report: M-LOGIN (#173, #220, #222, #223, #337, #338; #221 skipped)

#221
Already built (commit 8c97f210). Nothing changed.

#173 sign-in errors
Files: lib/auth/login-errors.ts (+test), app/login/login-form.tsx.
All four places now use loginFormErrorMessage, read off error.code (lost connection read off the error class name AuthRetryableFetchError).
Sentences:
- "We could not reach the sign-in service. Check your connection and try again."
- "Too many tries. Wait a few minutes and try again."
- "Enter a valid email address."
- "Your email address is not confirmed yet. Open the confirmation link we sent you, then sign in."
- weak password: the two existing sentences from account-error-messages.ts ("That password has appeared in a known data breach. Choose a different one." / "That password is too weak. Choose a longer or more varied one.")
- "We could not start the sign-in. Try again in a minute."
- "We could not send the sign-in link. Try again in a minute."
- "We could not sign you in. Check your email and password and try again."
- "We could not create your account. Try again in a minute."
The brief's "lines above" are not in the brief, so the four fallback lines are mine.

#337 sign-up with a taken address
File: app/login/login-form.tsx.
Sentence added after "Click it to activate your account.": "If you already have an account, sign in or reset your password."
Also: if Supabase answers user_already_exists or email_exists (it does when Confirm phone is off), the form now shows the same "sent" message, so the answer is the same for everyone.

#220 passwords
Files: app/privacy/page.tsx, app/terms/page.tsx.
Privacy, account information: "We never receive your Google or Discord password." and "You can also make an account with an email address and a password. Supabase, our sign-in provider, stores that password in protected form, and we do not keep a copy in our own tables. When you reset or change it, the new password passes through our server on its way to Supabase."
Privacy, security: "No system is perfectly secure. If you use a password here, make it a strong one you use nowhere else. If you sign in with Google or Discord, turn on their two-factor authentication."
Terms section 2: "providers (currently Google and Discord), via an email link, or with an email address and a password. For Google and Discord we rely on those providers' own terms and security; their handling of your credentials is governed by their respective terms and privacy policies. A password for FF Beacon is stored in protected form by Supabase, our sign-in provider." and "which means your password, your email inbox, your Google account, or your Discord account."
Both pages were already dated December 25, 2026.

#222 Sleeper
File: app/privacy/page.tsx. Sleeper has its own entry: "Sleeper. Our servers read public league, player and statistics data from it, and send it a username you enter so it can be looked up. Player photos, team logos and Sleeper avatars load from Sleeper's image server straight into your browser, so Sleeper sees what any website sees: your IP address, your browser details and that the request came from our site." The old sentence stays for KeepTradeCut, FantasyCalc, DynastyProcess and odds providers. Referrer policy is strict-origin-when-cross-origin, so only the site address is sent.

#223 links to Terms and Privacy
Files: app/login/login-form.tsx, components/contact-panel.tsx.
Above the provider buttons: "By signing in or creating an account you agree to the Terms of Service. What we collect is in the Privacy Policy."
Above the contact send button: "What we keep from this form is in the Privacy Policy."
Links are 44px tall (inline-flex min-h-11).

#338 "Where you're signed in"
Check (read-only SELECT on auth.sessions, grouped by user agent): 273 sessions. 166 say "Vercel Edge Functions" (106 members, all refreshed, 166 different addresses), 103 say "node" (67 members, never refreshed), 1 says "Next.js Middleware", 3 name a real browser. CONFIRMED: 270 of 273 rows show our server, not the member's device, and the addresses are server addresses. The verifier was also right that a refresh rewrites the stored name. Not looked at in a signed-in browser.
Fix:
- New lib/supabase/visitor-user-agent.ts (+test): adds the visitor's User-Agent only to /auth/v1/token and /auth/v1/verify. Used by lib/supabase/server.ts and lib/supabase/middleware.ts, so sign-in and refresh both send it. Database requests are unchanged.
- app/my-beacon/account/page.tsx, sessions-list.tsx (+test): the address is no longer shown or sent to the browser. No address forwarding (not verified that Supabase would accept it).
- A row with no recognizable device reads "Unknown device", with "Unknown device means we did not record which browser it was." above the list.
- Also fixed in the same parser, because real names now arrive: an iPhone read as macOS; Opera and Chrome on iOS were misnamed.
- Privacy page: "Our sign-in provider, Supabase, keeps a browser name and an IP address for each active session. The address is often our own server's and not yours, so your account page does not show it."
NOT VERIFIED: that the Vercel Edge runtime lets the middleware set User-Agent on its request. After deploy: sign in, wait for a refresh (about an hour), check the list names the real browser. Old rows correct themselves only when they next refresh.

DATABASE STEP
None.

Checks
- vitest (lib/auth, lib/supabase, app/login, app/auth, app/my-beacon/account, lib/legal, app/reset-password, privacy prune and login check tests): 26 files, 248 tests passed.
- eslint on changed files: clean.
- tsc: errors only in lib/membership/renewals.ts, not touched by this batch (another builder).
- Not checked in a browser or with a screen reader.

Skipped
None.

Noticed, not fixed
- app/my-beacon/account/page.tsx says "End-to-end encrypted sessions", which is not true as worded.
- Same page: getCurrentSessionId skips chunked auth cookies, so "This device" may never show for large tokens.
- The Signal Guide question form also asks for name and email with no privacy link (the brief's fix names only the contact form).
- login-form.tsx: if loading the sign-in library fails (offline), nothing is shown.

Review fixes (review-M-LOGIN.md, findings 1 to 7)

1. app/login/login-form.tsx: all four ways in (provider, link, password sign-in, sign-up) load and call through one helper with try/catch, so a failed library load or call shows the lost connection sentence and keeps the form. Tests in app/login/login-form.test.tsx (new), by a throwing client call; a rejected import itself is not simulated.
2. lib/auth/login-errors.ts: "Check your email and password" only for invalid_credentials and user_banned. Anything else: "We could not sign you in. Try again in a minute." Tested.
3. lib/supabase/visitor-user-agent.ts: header built inside try, falls back to the unchanged call. Tests for newline, null, a character above 255, and a 2000 character value.
4. app/privacy/page.tsx: "When you reset or change it, the new password, and your current one if we ask for it, passes through our server on its way to Supabase." Test in lib/legal/membership-facts.test.ts.
5. components/contact-panel.tsx: link opens in a new tab, text "Privacy Policy (opens in a new tab)". Test in components/contact-panel.test.tsx (new).
6. app/login/login-form.tsx: email_address_invalid and validation_failed mark the email field invalid, focus it, and tie the alert to it with aria-describedby. emailMissing renamed emailRefused. Tested.
7. Form test: a taken-address error and a new sign-up show identical text.

Checks: 26 test files, 225 tests passed (same folders as before minus lib/league-read, plus contact panel). eslint clean on changed files. tsc: no errors in this batch's files; errors in lib/manager-pulse and app/tools/manager-pulse belong to another builder. No browser check.
