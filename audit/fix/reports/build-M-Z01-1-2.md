# Build M-Z01-1-2

## 98 Missing space in the sign-in message
Already fixed. app/login/login-form.tsx line 611 reads `Check{" "}`. Nothing changed.

## 233 Encryption claim
app/my-beacon/account/page.tsx. "End-to-end encrypted sessions" is now "Your connection to FF Beacon is encrypted".

## 323 This device with a split sign-in cookie
- page.tsx: the hand-written cookie decoder is gone. The session id comes from supabase.auth.getClaims().
- sessions-list.tsx: with no row marked as this device, no count of other sessions is given. With two or more rows the button stays, under "We could not tell which session is this device." With one row and no match there is no button.

## 232, 256 and 1047 Profile pictures
- New lib/avatar-image.ts: the browser redraws the picture (rotation flag applied, middle square, 256 by 256 at most, WebP or PNG). Small pictures are not enlarged. A GIF becomes its first frame.
- avatar-uploader.tsx: the original file is never uploaded. Order is now upload, save the path, then remove the other files. Remove now clears the path before deleting. A failed cleanup is logged and success is still reported.
- Stored pictures: checked with a SELECT. There is 1 file (JPEG, 57 KB, in use). Its pixel size and hidden data were not inspected. New lib/avatar-strip.ts (sharp, already a dependency) and one-time scripts/backfill-avatar-strip.ts redraw it. NOT RUN.
- Not done: a server upload route and removing the direct upload right. A member can still send a raw file straight to their own folder by hand, which exposes only their own data. No migration.

New sentences:
- "An animated GIF is saved as a still picture."
- "We could not read that image. Try a different one."
The form already said "Shown next to your name on game leaderboards."

## 97 Unsaved writing
- components/admin/deliverable-editor.tsx: opening another section or Add section asks first when the open form has changes. Publish is disabled while it has changes. A save that answers late no longer closes a form opened since.
- components/admin/beacon-brief/articles-manager.tsx: opening another article, or Close, asks first when content, category, tags, teams or players differ from what was last saved. It has no separate Publish button.
- The Cancel button still discards without asking.

New sentences:
- "Discard unsaved changes?"
- "What you typed in the new section is not saved."
- "What you typed in \"{section title}\" is not saved."
- "What you changed in \"{article title}\" is not saved."
- "Discard changes", "Keep editing"
- "Save or cancel the section you are editing first."

## DATABASE STEP
No schema change. After the deploy, run the one-time cleanup (it writes to storage and user_preferences). Dry run first, then apply:
- npx tsx --env-file=.env.local scripts/backfill-avatar-strip.ts
- npx tsx --env-file=.env.local scripts/backfill-avatar-strip.ts --apply

## Tests
New: lib/avatar-image.test.ts, app/my-beacon/profile/avatar-uploader.test.tsx, app/my-beacon/account/page.test.tsx. Extended: sessions-list.test.tsx, order-dialogs.test.tsx, articles-manager.test.tsx. Not checked in a browser or with a screen reader. The redraw has not been tried on a real phone photo in a browser.

## Noticed, not fixed
- A failed get_my_active_sessions read shows "No active sessions visible" and a count of 0.
- Leaving the admin page (a link, a filter, closing the tab) still drops unsaved writing without asking.
- app/my-beacon/draft-tracker/[trackerId]/roster-sheet.test.tsx (another batch's new file) failed in one run.
- The privacy page does not say the picture is resized.

## Review fixes

All eight findings in review-M-Z01-1-2.md are applied. The "Tests" and "DATABASE STEP" notes above are superseded where they differ from this section.

1. Cleanup script: acts only on a path that is one file name inside the member's own id folder; anything else is printed as SKIPPED. Each picture is printed with old path, old pixel size and bytes, new path and new size, in the dry run and before each change. The new file is read back and checked before the old one is removed. Dry run is still the default. Not run. New test scripts/backfill-avatar-strip.test.ts.

2. New supabase/migrations/0426_user_avatar_limits.sql, not applied: bucket limit 524288 bytes, WebP and PNG only, and a check that avatar_path is null or one file inside the member's own id folder (slightly stricter than "starts with": no further slash).
   Read-only check today: 1 stored file, 0 over 512 KB, 1 of another type (the JPEG in use); 1 profile row with a path, 0 failing the new rule. Bucket limits apply to uploads only, so the JPEG keeps being served until the script rewrites it. A row failing the rule would make the migration fail to apply; there is none.
   The redraw writes only WebP or PNG (it throws otherwise), at most 256 by 256, so at most about 263,000 bytes.

3. A failed file delete no longer says "Avatar removed." and a "Delete the file" button stays for a retry (until the page is reloaded).
4. Where createImageBitmap or its rotation option is refused, the picture is decoded through an img element (the content security policy already allows blob: images). Not tried on a real old device.
5. A save that answers while the discard question is open closes the question and finishes the switch.
6. Section fields are read only while a save is pending.
7. Both discard dialogs put first focus on "Keep editing" (new focusCancel prop on components/confirm-dialog.tsx).
8. A picture with PNG text comments is no longer treated as clean.

New or changed sentences:
- "Your photo is no longer shown, but the file could not be deleted. Try deleting it again."
- "Delete the file" (button)
- "We could not read that image. Try a different one, or a newer browser."

DATABASE STEP, in this order:
1. Deploy. The old form uploads JPEG and GIF originals, which 0426 refuses.
2. npx tsx --env-file=.env.local scripts/backfill-avatar-strip.ts, read the list, then run it again with --apply. It rewrites the 1 stored picture.
3. Apply 0426, so that every stored picture already meets the limits when they start.

Checks: 21 test files, 200 tests passed; eslint clean; no type errors in these files.

Noticed, not fixed: app/auth/signout/route.ts still signs out every device. That is issue 1323, not in this batch.
