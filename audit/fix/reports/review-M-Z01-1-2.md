# Review M-Z01-1-2

Verdict: the seven issues are done as briefed. Fix findings 1 and 2 before the cleanup script runs and before this group is closed. Findings: 0 high, 2 medium, 6 low.

## Findings

1. Medium. scripts/backfill-avatar-strip.ts lines 41 to 66. The script trusts avatar_path, which a member can write to any text (authenticated has UPDATE on the column, and no check constraint covers it). With the service key it downloads that path, then deletes it.
   Failure: member A saves avatar_path = "B-id/avatar-1.jpg" (B's path is visible in the signed picture address on a leaderboard). With --apply, B's file is copied into A's folder and B's own picture is deleted.
   Today 1 row has a path and 0 rows point outside their own folder, so a run right now would do no harm.
   Also, the script prints only totals. It does not say which picture it will change, before or after, and the original is deleted with no copy.
   Fix: skip and report any path that does not start with `${user_id}/`. Print old path, old size, new size and new path for each picture, in the dry run and before each write. Re-read the new file (it decodes, 256 or less a side) before removing the old one.

2. Medium. No limit outside the browser (migrations 0057 and 0138, bucket user-avatars). See "Direct upload" below.
   Fix: one small migration, described there.

3. Low. app/my-beacon/profile/avatar-uploader.tsx lines 48 to 70 and 168 to 171. Remove now says "Avatar removed." when the file could not be deleted, and the Remove button then disappears. The photo stays in storage and the member has no way to try again. Before this change a failed delete gave an error. The brief asks for success after a failed cleanup only when replacing.
   Fix: have removeOtherFiles return whether it worked. On a failed removal, say the picture is no longer shown but the file could not be deleted, and keep the button.

4. Low. lib/avatar-image.ts line 18. imageOrientation "from-image" is accepted from Chrome 112, Firefox 111 and Safari 16 (MDN compatibility data). An older browser should reject an unknown value with a TypeError, so on iOS 15 every photo would give "We could not read that image" and nobody there could upload. Not tried on such a device.
   Fix: when that call fails, decode through an img element, which applies the rotation flag, and draw that.

5. Low. components/admin/deliverable-editor.tsx (switchTo dialog). Press Save section, then Edit on another section before the save answers. The dialog opens, the save succeeds and the form closes behind it, and the dialog now reads: What you typed in "undefined" is not saved. That is also untrue. articles-manager.tsx has the same false sentence, with the right title, when a save answers while its dialog is open.
   Fix: when unsaved turns false while switchTo is set, finish the switch without the question.

6. Low. components/admin/deliverable-editor.tsx, SectionForm. The fields stay editable during a save, and the form closes when the save answers. Text typed in between is lost without a word. This was there before, but it is the loss #97 is about.
   Fix: make the fields read only while the save is pending.

7. Low. components/confirm-dialog.tsx puts first focus on the confirm button, which here is "Discard changes". Enter pressed twice on Edit throws the writing away. This is the shared dialog's existing behavior.
   Fix: an optional prop to focus the cancel button first, used by these two dialogs.

8. Low. lib/avatar-strip.ts line 19. The "already clean" test looks at EXIF, XMP and IPTC only. I built a small PNG with a text comment holding a position: sharp reports it under metadata().comments, and the test calls the file clean. The one stored file is a JPEG, so this matters little.
   Fix: also require no comments.

## Direct upload: how serious

Read from the live database:
- The bucket is private. There is no public picture address. Other visitors get a signed address, valid for 1 hour, made by the server.
- Size limit 10 MB. Allowed types JPEG, PNG, WebP, GIF.
- A member can read, write and delete only inside a folder named with their own id. Suspended accounts are blocked by restrictive policies. Signed-out visitors have no policy, so no access.

What a member who skips the form can do, and what another visitor would then load:
- A file up to 10 MB, twice the form's own limit, shown at leaderboard size. This is the real cost: slow pages and data use on phones.
- A small file that opens to a very large picture, which can strain a phone browser. A size limit does not stop this.
- A file that is not an image, labeled as one. As I understand Supabase, it checks the declared type and not the contents. It is shown in an img tag, so it does not run, and the usual placeholder appears. SVG and HTML types are refused.
- A picture with location data. It is only the uploader's own data, and they went around the form to do it.
- Any number of files in their own folder, which uses storage.
- By editing avatar_path, another member's picture shown beside their own name.

Overall medium to low: nobody else's private data is exposed, and no code runs.

Smallest safe limit, one migration applied AFTER the deploy (the old form still sends JPEG and GIF originals):
- file_size_limit 524288 (512 KB). The worst 256 by 256 picture I could make, random noise, was 262,953 bytes as PNG and 121,618 as WebP.
- allowed_mime_types: image/webp and image/png only.
- A check constraint on user_preferences: avatar_path is null, or starts with the row's own user_id and a slash. 0 rows break it today. It also closes the cause of finding 1.
The test for migration 0138 reads only that file, so it is not affected. The cleanup script writes WebP and fits these limits. A server upload route is the only full guarantee. Both verifiers accept the browser step first and the owner's note on #1047 asks for the browser, so I would not require it.

## Confirmed per issue

- #98: already fixed. app/login/login-form.tsx line 611 has Check{" "} before the address.
- #233: the claim is gone and the new sentence is true.
- #323: the session id comes from getClaims on the server client. With no match, no count is given, and one lone row offers no button. Server side, a member can end only their own sessions: revokeOtherSessions takes no arguments, checks getUser, and calls signOut with scope others on the caller's own session. get_my_active_sessions filters by auth.uid(), has an empty search_path, and only authenticated and service_role can run it.
- The "sign out this device only, scope local" note is NOT #323. It is the owner's note on #1323 (audit/DECISIONS.txt line 188). #323 has no owner note. app/auth/signout/route.ts line 31 still calls signOut() with no scope, which signs out every device. #1323 is not in this batch and was not built here. Make sure it is scheduled.
- #232 and #1047: the original file is never uploaded, including when the redraw fails. Rotation is asked for before drawing, output is at most 256 by 256, and the form says a GIF becomes still and that the picture is shown on leaderboards.
- #256: the order is upload, save the path, remove the others. A failed upload deletes nothing, and the new file is never in the delete list.
- #97: opening another section or article asks first, and Publish is disabled with a stated reason. The brief does NOT ask for a confirmation on Cancel: it says to ask before switching and to block Publish. Cancel is an explicit choice, so leaving it is within the brief.
- The lost connection handling in both editors was there before this batch. This batch keeps it: a lost answer leaves the form open and the text in place.
- The articles-manager.tsx diff holds only this batch's unsaved-changes work.

Cleanup script: dry run is the default, --apply is needed to write, reads are paged in a stable order, it works only in user-avatars, and it is not scheduled. It is idempotent: a redrawn picture passed the "clean" test on a second look. If the member uploads during the run, their new picture is kept. The old file is removed only after the new one is saved.

## Checks run

- vitest on the batch's test files plus the 0138 migration test: 8 files, 71 tests passed.
- tsc: no errors. eslint on the batch's files: no errors or warnings.
- No guard test or allow list was changed. The longer settle time in order-dialogs.test.tsx covers the dialog's exit delay and weakens nothing.

## Not checked

- Nothing was run in a browser, with a screen reader, or with a real phone photo.
- The cleanup script was not run, in dry run or otherwise.
- The stored picture was not opened: whether it holds location data is unknown.
- That Supabase skips the file contents when it checks the type is from my knowledge, not tested here.
