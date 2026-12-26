Reviewed: 77 files, 15436 lines. Skipped: nothing.

### Z01-1-SEC-01
- Category: Security
- Severity: Medium
- Title: Profile photos are published with their hidden data, which can include where the photo was taken
- What is wrong: When a member uploads a profile photo, the site stores the original file exactly as it came off their device. Photo files often carry hidden details such as the GPS position and the phone model. That same file is then shown to other visitors on the game leaderboards, so anyone can download it and read those details. The upload form does not tell the member that the photo is public or that hidden details stay in it.
- Location: app/my-beacon/profile/avatar-uploader.tsx:93-98; form text at app/my-beacon/profile/avatar-uploader.tsx:182-184; shown to others through lib/user-identity.ts:165-170, app/games/signal-scout/leaderboard-panel.tsx:133, components/long-shot/podium.tsx:41, components/long-shot/board-row.tsx:34
- Evidence: The chosen file goes straight to storage: `.upload(path, file, { contentType: file.type, upsert: true })`. Nothing redraws it or removes metadata before or after. The image is rendered with a plain img tag from the signed storage address (components/image-with-fallback.tsx), so the original bytes reach the visitor. The site already treats this as a requirement elsewhere: supabase/migrations/0060_signal_media_bucket.sql:6-7 says other member images are re-encoded with the hidden data stripped "so raw user files" are not stored.
- How checked: code trace only
- Proposed fix: Redraw the picture in the browser before upload (draw to a canvas at a sensible maximum size, export as WebP or JPEG) and upload the result. For a guarantee that does not depend on the browser, send the file through a server route that re-encodes it, and remove the direct upload right. Re-process or strip the photos already stored. Add one sentence saying the photo appears on leaderboards.
- What the fix could break: An animated GIF would become a still picture. A photo that relies on its hidden rotation flag must be rotated before the flag is dropped, or it will show sideways.
- Needs database change: yes (a one-time clean-up of existing photo files; moving to a server-only upload would also change the bucket policies. The browser-side fix alone needs none)
- Effort: medium
- Confidence: high (the upload and display path is clear in code; not measured on a real stored file, and some phones remove location themselves when a photo is picked on the web)

### Z01-1-SEC-02
- Category: Security
- Severity: Low
- Title: A leaderboard photo's web address reveals the member's internal account id
- What is wrong: Each profile photo is stored in a folder named after the member's internal account id. The address of the photo includes that folder, so anyone looking at a leaderboard with photos can read the id. The site's own rule is that this id never goes to a browser. The id does not open an account by itself, but it gives an attacker a permanent handle that ties a member's entries together even after a name change.
- Location: app/my-beacon/profile/avatar-uploader.tsx:94; rule stated at lib/user-identity.ts:10-12; signed at lib/user-identity.ts:167-170; sent out by app/api/games/signal-scout/leaderboards/route.ts:112-120
- Evidence: The path is built as `${user.id}/avatar-${Date.now()}.${ext}`, and a storage signed address contains the object path. lib/user-identity.ts says callers must "never serialize the raw auth user id to a client". Related gap: the stored path is not checked against its owner before the service role signs it (lib/user-identity.ts:158-170, app/admin/page.tsx:171-174), and members may write that column themselves (supabase/migrations/0133_user_preferences_is_admin_write_hardening.sql:116). A member who reads another member's path from a leaderboard can therefore point their own profile at that photo.
- How checked: code trace only
- Proposed fix: Serve leaderboard photos through a small site route keyed by an opaque value, or store a public copy under a random name with no id in it. In both places that sign, refuse any path that does not start with that row's own user id and a slash.
- What the fix could break: Existing photo addresses would change, and cached leaderboard data holding old addresses would need to expire. A proxy route adds server traffic for each photo.
- Needs database change: no for the ownership check and the proxy route; yes if files are renamed
- Effort: medium
- Confidence: medium (the path is clear in code; that the id appears in the signed address comes from how Supabase builds signed addresses, not from a live check)

### Z01-1-SEC-03
- Category: Security
- Severity: Low
- Title: The change password form has no limit of its own on wrong guesses
- What is wrong: The form asks for the current password so that someone who gets hold of a signed-in browser cannot take over the account. The site puts no limit on how many times that check can be tried. A person with a stolen session could keep guessing, held back only by whatever limit Supabase applies. The password reset form does have a limit, so the two are inconsistent.
- Location: app/my-beacon/account/actions.ts:114-132; compare app/reset-password/actions.ts:68-79
- Evidence: changePassword calls `supabase.auth.signInWithPassword` with the supplied current password and never calls claimRateLimitSlot. updateEmail (app/my-beacon/account/actions.ts:37-60), which sends emails, has no site limit either.
- How checked: code trace only
- Proposed fix: After the strength and empty-field checks, claim a slot keyed on the signed-in account (for example 5 tries in 10 minutes) before calling Supabase, using the existing claimRateLimitSlot helper. Add a similar small limit to updateEmail.
- What the fix could break: A member who mistypes several times has to wait a few minutes. The helper refuses when it cannot reach the database, so a database outage would also block password changes.
- Needs database change: no
- Effort: small
- Confidence: medium (the missing site limit is certain; Supabase's own limit exists but its size on this project was not checked)

### Z01-1-SEC-04
- Category: Security
- Severity: Suggestion
- Title: A first password can be added to a Google or Discord account with no extra check
- What is wrong: A member who signs in with Google or Discord has no password, so the site lets them set one without proving who they are again. Someone who briefly gets a signed-in browser could add a password and keep a way in later. Asking for a current password is impossible here, but an emailed code would close the gap.
- Location: app/my-beacon/account/actions.ts:96-140
- Evidence: When `account_has_password` returns false the check is skipped and the action runs `updateUser({ password: newPassword })`. The comment at lines 65-66 says a live session alone should never be enough to take an account over, and this path is the exception.
- How checked: code trace only
- Proposed fix: For accounts with no password, send a one-time code to the account's email (Supabase reauthenticate) and require it with the new password. A smaller step is to make sure an email goes out whenever a password is first set.
- What the fix could break: Adds a step for honest members, and blocks anyone who cannot reach their account email.
- Needs database change: no (a Supabase Auth setting may need changing)
- Effort: medium
- Confidence: medium (the path is clear; a Supabase Auth setting that asks for recent sign-in may already soften it, and that setting was not checked)

### Z01-1-SEC-05
- Category: Security
- Severity: Suggestion
- Title: The account page makes an encryption claim that is not accurate
- What is wrong: The account page says "End-to-end encrypted sessions". End-to-end encryption means the service itself cannot read the data, which is not how a website sign-in works. The connection is encrypted in transit only. A wrong security claim can mislead members and is easy to challenge.
- Location: app/my-beacon/account/page.tsx:235
- Evidence: The line is fixed text beside a shield icon. Sessions are ordinary Supabase sign-in cookies that the server reads on each request.
- How checked: code trace only
- Proposed fix: Remove the line, or say "Your connection to FF Beacon is encrypted".
- What the fix could break: Nothing beyond a test that looks for the old words, if one exists.
- Needs database change: no
- Effort: small
- Confidence: high (it follows from how the sign-in works)

Outside my piece: none.
