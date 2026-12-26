Reviewed: 123 files, 15255 lines. Skipped: nothing.

### Z01-2-SEC-01
- Category: Security
- Severity: Medium
- Title: A member can put a name of any length or content on the public leaderboards
- What is wrong: The profile form trims the display name to 80 characters, but that rule lives only in our own form and its server action. A signed-in member can send a name straight to the sign-in service from their browser and skip our form. The leaderboards then print whatever is stored, with no length limit and no cleaning. A single free account that reaches a board could make it unreadable, or use hidden characters to look like somebody else, and a screen reader would have to read all of it.
- Location: lib/user-identity.ts:83-84 and lib/user-identity.ts:147-151; the only limit is at app/my-beacon/profile/actions.ts:37-40; shown through lib/long-shot/leaderboards.ts:173, components/long-shot/board-row.tsx:12 and lib/signal-scout/leaderboards.ts:292
- Evidence: The name is used as stored: `const metaDisplayName = input.metaDisplayName?.trim() ?? "";` then `if (metaDisplayName) return metaDisplayName;`. It comes from user_metadata, which Supabase lets the account holder write with the publishable key. First and last name have an 80 character database check (supabase/migrations/0057_user_profile_fields.sql:21-24); display name lives on the auth user and has none. React escapes the text, so this is not script injection.
- How checked: code trace only
- Proposed fix: Clean the name in deriveDisplayName, the one place every board goes through: remove control, zero-width and text-direction characters, collapse spaces, cut to 80 characters (40 may suit a board better), and fall through to the next step when nothing is left. Apply the same cleaning to first and last name.
- What the fix could break: A name with an emoji built from joined characters could change shape if the joiner is removed. Existing long names would show shortened. Tests in lib/user-identity.test.ts may need new cases.
- Needs database change: no
- Effort: small
- Confidence: medium (the missing limit in our code is certain; that Supabase accepts very long names here was not tested, and it may have its own size limit)

### Z01-2-SEC-02
- Category: Security
- Severity: Low
- Title: A member's first name and last initial can appear in public without being told
- What is wrong: The profile form says "Shown publicly" only beside Display name. If that box is empty and the member filled in their first and last name, the leaderboards show the first name and last initial instead. A member who left Display name empty to stay private gets the opposite result.
- Location: lib/user-identity.ts:86-90; form at app/my-beacon/profile/profile-form.tsx:73-99
- Evidence: For the public surface the code returns `lastName ? `${firstName} ${lastName.charAt(0)}.` : firstName`. The First name and Last name fields have no hint, and the only public hint is on Display name (profile-form.tsx:98). Searches of the privacy, terms, login and My Beacon pages found no sentence that explains it.
- How checked: code trace only
- Proposed fix: Smallest step: add a hint under First name saying that the first name and last initial appear on leaderboards when there is no display name. Safer step: on the public surface skip the first name step, so those members show as the existing Scout label or masked email.
- What the fix could break: The hint breaks nothing. Skipping the step changes how some members already on a board are named.
- Needs database change: no
- Effort: small
- Confidence: high (both the rule and the form text are plain in the code)

### Z01-2-SEC-03
- Category: Security
- Severity: Low
- Title: The browser rule that limits which scripts can run is only a trial, and nobody receives its reports
- What is wrong: The site sends a Content Security Policy, a browser rule that limits where scripts and data may go. It is in report-only mode, so it blocks nothing. It also names no address for reports, so problems show only in each visitor's own browser console and the evidence the plan needs to turn it on is never collected. If a script injection bug ever slipped in, this safety net would not catch it. The sign-in cookies can be read by page script, which makes the net worth having.
- Location: lib/security-headers.ts:83-100 and lib/security-headers.ts:114-119; the written plan at lib/security-headers.ts:106-112
- Evidence: The header key is `Content-Security-Policy-Report-Only` and the directive list has no report-uri or report-to. A search of app, lib and components found no report endpoint. The sign-in cookies use the library default `httpOnly: false` (node_modules/@supabase/ssr/dist/main/utils/constants.js:7). Framing protection is separate and is enforced through X-Frame-Options.
- How checked: code trace only
- Proposed fix: In two steps. First, enforce a small policy made of the directives least likely to affect pages (base-uri 'self', object-src 'none', frame-ancestors 'none') and keep the full one in report-only. Second, add a rate-limited report address, watch it for a few weeks, then enforce the rest. A nonce for scripts can come later.
- What the fix could break: Enforcing the full policy too early could stop analytics, images or sign-in. The three small directives should not affect current pages, but that needs checking. lib/security/security-headers.test.ts:60 expects no enforced policy and would need to change with the owner's approval.
- Needs database change: no (yes only if reports are stored in a table)
- Effort: medium
- Confidence: high (the header and the missing report address are certain; no script injection hole was found in this piece)

### Z01-2-SEC-04
- Category: Security
- Severity: Low
- Title: Sign-in cookies are not marked as encrypted-connection only
- What is wrong: A cookie can carry a Secure mark that tells the browser never to send it over an unencrypted connection. The site's other sensitive cookies set it, but the sign-in cookies do not. In practice the host's own forced encryption setting should cover this, so the risk is small, but the sign-in cookie is the most valuable one and should not depend on a second system.
- Location: lib/supabase/server.ts:34-54; lib/supabase/middleware.ts:8-27; lib/supabase/client.ts:4-9
- Evidence: None of the three clients passes cookieOptions, and the library default is only `path: "/", sameSite: "lax", httpOnly: false` plus a 400 day life (node_modules/@supabase/ssr/dist/main/utils/constants.js:4-11). Compare lib/preferences.ts:49 and app/auth/reset/route.ts:47, which set secure in production.
- How checked: code trace only
- Proposed fix: Pass one shared `cookieOptions: { secure: process.env.NODE_ENV === "production" }` to all three clients.
- What the fix could break: If the three clients do not match, cookies could be written inconsistently, so change them together. A production build opened over plain http on a local network address would not stay signed in. Existing sessions should carry on and pick up the mark at the next refresh, which should be tested.
- Needs database change: no
- Effort: small
- Confidence: medium (the missing mark is clear in code; the live cookie and the host's forced encryption header were not checked)

### Z01-2-SEC-05
- Category: Security
- Severity: Suggestion
- Title: The leaderboard shows whatever photo file a member's profile points to, without checking it is theirs
- What is wrong: The profile stores the location of the member's photo, and members can write that field themselves. The leaderboard code uses full server rights to make a working link for that location and never checks that the file sits in the member's own folder. A member who learns another member's photo location could show that photo as their own, and it would follow the other member's file. This is the same gap noted inside Z01-1-SEC-02; the cause is in this piece, so it should be fixed once.
- Location: lib/user-identity.ts:158-170
- Evidence: Paths go from user_preferences straight into `admin.storage.from("user-avatars").createSignedUrls(avatarPaths, ...)`. Members hold the update right on avatar_path (supabase/migrations/0133_user_preferences_is_admin_write_hardening.sql:108-119), while storage rules keep each member to their own folder (supabase/migrations/0057_user_profile_fields.sql:33-39). Only the user-avatars bucket can be reached this way.
- How checked: code trace only
- Proposed fix: Before signing, drop any path that does not start with that row's own user id and a slash. Do the same at app/admin/page.tsx:171-174.
- What the fix could break: Any old photo stored outside its owner's folder would stop showing. The storage rules require the owner's folder, so none are expected. Test data in lib/user-identity.test.ts:265-266 and the Signal Scout leaderboard tests uses paths such as "avatars/user-1.png" and would need realistic paths.
- Needs database change: no
- Effort: small
- Confidence: high (the missing check is plain; the harm is small, because a public photo can be copied anyway)

### Z01-2-SEC-06
- Category: Security
- Severity: Suggestion
- Title: Limits on signed-out visitors count each newer-style internet address separately
- What is wrong: Signed-out visitors are limited by internet address. With the newer address type (IPv6), one home or server usually controls a huge block of addresses, not one. The code counts each full address by itself, so a caller on that kind of connection could switch address to get a fresh limit every time. This matters only if the site is reachable over IPv6, which was not checked.
- Location: lib/client-ip.ts:27-47; used by lib/rate-limit-actor.ts:57-61 and lib/rate-limit-actor.ts:69-73; also lib/account-tracking/signals.ts:51-57
- Evidence: getTrustedClientIp returns the header value as it arrives and the callers hash that whole value. A search of lib for IPv6 or /64 handling found nothing.
- How checked: code trace only
- Proposed fix: First check whether ffbeacon.com accepts IPv6 connections. If it does, or as a precaution, reduce an IPv6 address to its first 64 bits in one helper before it is used as a limit key. Leave IPv4 addresses as they are.
- What the fix could break: People sharing one IPv6 block would share a limit, as people behind one IPv4 address do today. Address hashes stored before the change would not match new ones for IPv6 visitors.
- Needs database change: no
- Effort: small
- Confidence: low (the code behavior is certain, but whether an IPv6 address ever reaches it is unknown)

Outside my piece:
- app/api/guide/submit/route.ts:43 and app/api/on-the-clock/report-format/route.ts:39 hash the visitor's internet address with no salt, unlike lib/rate-limit-actor.ts, so the original address could be worked out from the hash. What those routes do with the hash was not traced.
