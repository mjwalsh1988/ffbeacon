Verdict: two small changes needed before commit (findings 1 and 2). No high findings, 2 medium, 4 low.
Nine of the ten first-review fixes hold; the fix for finding 2 of that review is incomplete.

Method: code read, 16 test files with 137 tests pass, one read-only select on cron_runs. No browser,
no screen reader, no full typecheck.

## When a second email can go out (the point the builder left open)

Normal case: one email per outage. The alert time is stored on the community rankings row, stored
first so shortening a large result cannot drop it, and later mornings stay quiet until cron-health
has a newer finished run (success, error or skipped). A new outage after that alerts again. A
health check killed on several days running, with no finished run between, is one outage and sends
one email.

A second email for the same outage can go out in these cases:

A. The rankings build throws on the morning the alert is sent. The watch has emailed, then the throw
   discards its answer. Repeats EVERY morning the build also throws, plus once on the first morning
   it works. No limit. This is finding 1.
B. The send is accepted but we do not see the answer (Resend answers after its 10 second limit, or
   the 15 second cap ends while the send is in flight). One extra email per morning on which that
   happens. The run is recorded as failed, so it is visible.
C. The earlier-alert lookup fails. It sends on purpose. One extra per failed lookup.
D. The final write of the rankings row fails or takes over 10 seconds. One extra the next morning.
E. The rankings job is run twice at the same moment by hand. One extra.

B to E need a separate fault on that same morning and err toward telling the owner. Leave them.
Only A repeats because of our own code.

## Findings

1. MEDIUM, #38. A failed rankings build loses the alert record and hides a failed watch.
   app/api/cron/community-rankings/route.ts:41-46.
   Scenario one: the health check has stopped and the rankings build fails each morning for five
   days. The owner gets the same "did not run" email five times, and once more when the build works.
   Scenario two: the build throws and the watch also could not read the log. watch.error is dropped
   with the throw, so the row names only the build error. The watch's own failure reaches only a
   console warning, and a cap or refused send does not reach even that from the watch.
   Fix: catch the build error, always return the watch result, and keep the 500 answer.
   Export errMsg from lib/cron-runs.ts so a database error object stays readable.

       let formats: Awaited<ReturnType<typeof buildCommunityRankings>> | null = null;
       let buildError: string | null = null;
       try {
         const settings = await loadRankingBuilderSettings(admin);
         formats = await buildCommunityRankings(admin, settings, new Date());
       } catch (err) {
         buildError = errMsg(err);
         console.error("[cron/community-rankings] build failed", buildError);
       }
       const watch = await watchHealthCheck(admin);
       const failedSteps = [
         buildError && `rankings build: ${buildError}`,
         watch.error && `health check watch: ${watch.error}`,
       ].filter((step): step is string => Boolean(step));
       return {
         ...(watch.alertedAt ? { [WATCH_MARKER_KEY]: watch.alertedAt } : {}),
         ...(failedSteps.length > 0 ? { failedSteps } : {}),
         buildFailed: buildError !== null,
         formats,
       };

   Then answer with status 500 when result.buildFailed is true. recordCronRun already records a
   non-empty failedSteps as an error and sends the instant email, so the build failure stays as
   loud as now. Its subject becomes "finished with a failed step", with the build error listed.
   Tests: build throws and the watch alerted, assert status 500, the marker and the build step in
   the recorded result. Build throws and the watch failed, assert both steps. The present test at
   route.test.ts:49 checks only that the watch was called. Update the first test for buildFailed.

2. MEDIUM, #96. Two messages still say to reload while typed text can be open beside them.
   components/admin/attachment-uploader.tsx:29-30 and :75; articles-manager.tsx:85 and :97.
   Scenario one: the owner has a section open in the order editor (deliverable-editor.tsx:196 and
   :266) with a long unsaved body, and attaches a file below it. The upload drops. The message says
   "Reload the page and press Retry on that file." Doing so deletes the section text.
   Scenario two: the owner has unsaved changes in an article body or its tags, presses Delete or
   Archive, and the answer is lost. LOST says to reload, which deletes them.
   Fix:
   - UPLOAD_DROPPED: "The upload did not finish. Save any open section, then reload the page and
     press Retry on that file."
   - Upload with no answer, and Remove in the uploader, in place of OUTCOME_UNKNOWN and LOST: "The
     answer did not arrive, so the change may or may not have been made. Save any open section, then
     reload the page to check." Keep both out of router.refresh() as now, by comparing against the
     new constants.
   - Article delete and archive: "The answer did not arrive, so the change may or may not have been
     made. Check in a new tab before you try again."
   Add an assertion for each sentence. LOST for the toggles and deletes in the category, source and
   webhook lists has the same weakness only if the short Add form is half filled in. Using the
   new-tab sentence there too costs nothing.

3. LOW, #38. The email about a killed health check contradicts itself.
   lib/email/cron-health-emails.ts:95-98 and :120.
   Scenario: the watch reports a killed run. The opening says "The row is still marked running" and
   the row below says "each run has now been recorded as failed". For this caller the second is
   false: cron-health skips its own rows and the watch closes nothing. For the daily digest the
   first is false, because it does close them.
   Fix: drop ", so each run has now been recorded as failed" from line 97 and "The row is still
   marked running." from line 120. Both callers are then truthful.

4. LOW, #96. The edition page calls every action a save.
   components/admin/brief-desk/edition-review.tsx:539.
   Scenario: the answer to Approve is lost. The message says "this may or may not be saved" and
   "Check in a new tab before you save again", when the question is whether the Brief was published.
   The same words appear for Reject, Archive and Apply.
   Fix: make the default sentence for run() "The answer did not arrive, so the change may or may not
   have been made. What you typed is still here. Check in a new tab before you try again." Keep
   LOST_SAVE on the text editors.

5. LOW, #96, older than this batch. An article whose details do not load stays on "Loading...".
   components/admin/beacon-brief/articles-manager.tsx:130.
   Scenario: the connection drops as the editor opens. getArticleDetail rejects with no catch, so
   nothing is announced and Save assignments stays disabled with no reason given.
   Fix: wrap it in answerOr(..., null). On null, set the alert line to "The teams, players and
   history did not load. Close this article and open it again." and leave detailLoaded false, so
   empty lists cannot be saved over the real ones.

6. LOW, comment only. lib/cron-health-watch.ts:8 and :21 contain a backslash before each backtick.
   Fix: remove the backslashes.

## Checked and correct

- #38: a stale running row is emailed and a fresh one is left alone. The watch never throws and is
  capped at 15 seconds after rankings that take at most 3.5 seconds, so it can delay the job's
  answer but cannot stop the rankings from being written. It reads only cron_runs and no leagues. A
  watch that fails does mark the rankings run as failed; that is how it is reported, as the first
  review asked, and the rankings are saved by then.
- #96: all seven Beacon Brief files are wrapped. Typed text stays, because fields clear only on
  success. Both player searches keep "no answer" apart from "no players found". A dropped upload
  does not refresh.
- articles-manager.tsx: both sets of changes are intact. The other batch's archive wording ("no
  admin page can put it back"), aria-disabled on Archive and Delete with the pending guard, focus
  kept on the button after a failed archive and moved to the notice after a good one are all there,
  and its tests pass with the answerOr changes in place.
- #258: a failed exchange, and a return with no code and no error, bring a signed-in connecting
  member to the account page with "We could not connect that account. Try again." and clear the
  linking cookie. A signed-out reader goes to sign in. The notice takes focus once and has no alert
  role, so it should be read once. Only fixed sentences are shown. No sentence concerns an email
  address. "already connected to an FF Beacon account" is shown only to a signed-in member who has
  just authorized that provider account, so it tells a stranger nothing.
- "Idle": out of season shows "Off season"; before kickoff and after the regular season show "Idle"
  with the reason in the sentence below. Both true. Failed, stale and empty tables are tagged first.
- Tests assert behavior. No guard.test.ts or naming.test.ts was changed.
