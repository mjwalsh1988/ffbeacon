# Review of batch M-Z12-5-1 (Brief Desk: 79, 80, 163, 216, 78, 162)

Verdict: fix findings 1 to 3 before the commit. Issues 79, 78, 216 and 162 do what
their briefs ask. 80 does what its brief asks, but the warning is too easy to miss for
the rule "never publish with a dataset silently missing". 163 is only partly fixed: real
stored wording still gives the wrong return week.

High 0, medium 5, low 8.

## Findings

1. Medium. #80. An admin can publish past a missing dataset without noticing.
   components/admin/brief-desk/edition-review.tsx (validation report, approve form);
   lib/brief-desk/publish.ts:116 (approveEdition); lib/beacon-brief/email.ts:563.
   - What the admin sees and hears today: near the top of the page, under the heading
     "Validation report", a count ("44 warnings, 0 errors") and then one tick box per
     warning. The new sentence is one of those boxes. The group label says the tick "is
     your own record and does not block approval". Nothing is announced: it is ordinary
     page text, not a live region. The approve form is the last section, and neither it
     nor its button mentions the missing data. The server never reads the validation
     report. The email gives only the number of warnings.
   - The new warnings are added after the "tier 3 relay not cited anywhere" warnings, so
     they come near the end of the list. Published editions carried 76 warnings (week 4),
     74 (week 10), 73 (week 5) and 44 (weeks 13 and 15).
   - Failure case: the week 5 game read times out. The edition arrives with its game
     cards, awards and projection report missing. The owner opens it, goes to the
     "Actions" heading and approves. Nothing there says so.
   - Fix: copy the pattern the page already has for retracted Relays. Store
     failed_datasets on the validation report. Beside the approve button show a heading
     and the missing items, with a required tick box tied to them by aria-describedby and
     an error that takes focus. Check the acknowledgment again in approveEdition. Put
     these warnings first in the list and name them in the email.
   - The brief asked only for a warning and a log line, so this is stricter than the brief
     and follows the rule given for this review.

2. Medium. #163. A missed or past week is still shown as the return week.
   lib/brief-desk/datasets.ts:500 (MISSED_WEEK) and :566.
   I ran parseReturnTimeline on stored Relay wording and on close variants:
   - "injured in the season opener and didn't play in Week 2" (Zay Flowers, stored, out,
     2026-09-23): returns week 2. Wrong.
   - "Since Week 6" (Drew Lock, stored, injured reserve, 2026-12-01): returns week 6.
     Wrong.
   - "after Week 12 vs Packers" (Davante Adams, stored, published in the week 10
     edition): returns week 12. The report says after it, so week 13 at the earliest.
   - "ruled out of Week 14", "out at least through week 14", "not expected to play in week
     14", "did not play in week 14": all return week 14. Wrong.
   - "won't play in week 14" with a curly apostrophe: week 14. Wrong. Only dashes are
     normalized.
   - "out weeks 14, 15 and 16": no return week, but the earliest week is 15, not 17.
   None of the eight stored injury reports naming a week uses "out for week N" or "miss
   week N", so the change alters none of them today.
   Fix: normalize curly apostrophes; accept "out of" and either order of "at least" and
   "through"; add did not, didn't, not expected to, won't and will not with "play"; read
   "since week N" as no return week and "after week N" as N + 1 at the earliest; take
   comma lists. Also ignore any week at or before the current week unless the words say
   return or back. That last guard must keep "Week 2" for TreVeyon Henderson (reported in
   week 1 for week 2). Add these stored wordings as tests.

3. Medium. #80. One new warning is untrue in the playoffs. validate-draft.ts:363-368.
   In a playoff week the report has game cards and awards but no projection_report,
   because nobody is projected (game-data.ts, the comment above weekRows.length). The
   warning then says "there are no box scores or finished games to build it from", in an
   edition full of box scores, every playoff week. Fix: when week_games was offered and
   projection_report was not, say "no projection was stored for this week", or give no
   warning in the post phase.

4. Medium. Season pages, not caused by this batch. lib/start-sit/clock.ts:82-103.
   The projection season read ignores its error, so a failure gives season null and week
   1. app/season/[week]/page.tsx then calls notFound() for /season/week-2 and later, so a
   database failure answers 404 to a search engine. /season shows an empty season. This
   breaks the rule of commit 2ba18b5f. Fix: throw on error in the clock. It has other
   callers (Start/Sit, the Breakdown), so do it as its own item.

5. Medium. Played game with null points, not caused by this batch. game-data.ts,
   "actualBy" (s.pts_ppr !== null). Null points in a played game mean zero here, but these
   weeks are dropped from the projection report, which hides the worst misses. Examples:
   Lamar Jackson week 8 (projected 20.52), Zay Flowers week 8 (18.46), Drake London week
   15 (18.05). There are 33 to 131 such rows a week. Fix: keep the gp > 0 test and use
   Number(s.pts_ppr ?? 0). I found no brief that covers it.

6. Low. #79. Only the game line read becomes "could not be loaded". Inside
   loadWeekResults (lib/season-pulse/data.ts:370) the finals, teams and performances reads
   still throw, as before, so the page fails whole. The answer is a server error, never a
   404 or an empty week, which suits a search engine. To meet "not a bare error page", the
   finals read could also give null.

7. Low. #79. The admin edition page does not check its reads
   (app/admin/brief-desk/editions/[id]/page.tsx:45-68). A failed read shows "not found",
   and a failed Relay read drops the retracted notice (the server still refuses to
   publish). No draft is lost. None of the new throws reaches this page. The builder
   listed it as noticed.

8. Low. #80. The bundle can differ between the run's fetch and its submit, because the
   memo is per process. If the fetch lacked the cards and the submit built them, the run
   gets a 422 naming blocks its bundle never offered, with no hint to fetch again. In the
   other direction the errors say the dataset is not in datasets, and a run that removes
   the blocks and resubmits passes with warnings only. This makes finding 1 matter more.
   Fix: add "fetch the bundle again" to that error.

9. Low. #163. A player "out for week 14" now sits under the visible heading "No timeline
   given", and the summary says "reports gave no timeline"
   (components/brief-desk/blocks/injury-timeline.tsx). The report did give one.
   "No return week given" is true for every row in the group.

10. Low. #162. For an edition approved before this change, the review page still prints
    the old title and address under "Title" while the edit box holds the live title
    (edition-review.tsx:737-738). No stored edition is affected today: all 15 are weekly,
    and every live title equals its stored title.

11. Low. #78. In approveEdition a failed brief_editions write is logged but not added to
    the warnings the admin sees (publish.ts:233). The page says "Approved and published."
    while the picked title, the reviewer stamp and the notes are missing. Fix: push a
    warning.

12. Low. Tests. edit-edition.test.ts replaces clearBriefArticleCache with an empty
    function, so nothing proves the clear on the restore path, and no test covers a failed
    restore or its message. Nothing tests the title box or the two page sentences.

13. Low. types.ts:141-150. failed_datasets was placed between game_index and its comment,
    so the comment now describes the wrong field.

## Write order for #78, read line by line (edition-pair.ts)

- Edition write fails: nothing changed. The public page is unchanged. The admin sees
  "Failed: Nothing was saved: <reason>".
- Edition written, article write fails or matches no row: the old edition values are put
  back and the cache is cleared again. The public page may show the new words for a
  moment, then the old ones. The admin sees "Failed: Nothing was saved: <reason>".
- The restore also fails: the public page shows the new summary, sections and recaps with
  the old title, description, feed and plain copy. The admin sees "The save failed part
  way ... Check the page and save again." Saving again repairs it.
- Article written, edition not: cannot happen in this helper. In approveEdition it can
  (finding 11). The public page is then right, and a later edit copies the live title in.
- The process dies between the two writes: the new draft stays with the old article, and
  the cache may not be cleared. Saving again repairs it.
- Message focus: the result line is a polite live region and takes focus.

Cache: clearBriefArticleCache runs right after the first live write and again after the
restore. Next sends the clear when the server action finishes, also when it throws
(action-handler.js, executeActionAndPrepareForRender), so a reader who lands between the
two writes cannot leave an old copy for 24 hours. The approval clears after its first
write, and its later draft write is covered the same way. The Season page's recap
headlines have their own five minute copy, as before.

## #163 worked by hand

The brief is about the words of a report, not about stat rows. Zay Flowers, 2026, read
only: played week 1 (26.0 PPR), no row for week 2, played week 3 (15.4). Week 8 is a
played game with null points, which means zero. His report of 2026-09-23 says he "didn't
play in Week 2". By hand: missed week 2, no return week stated, week 3 at the earliest.
The code says he returns in week 2 (finding 2). Newer reports, ending with
"active" on 2026-09-27, replaced it before the week closed, so readers did not see it.
No stored pts column is used for a defender in this code. In the bundle a defender ranks
on pts_idp123, and the game cards take offense positions only.

## #216, the skipped database function, in plain words for the owner

What happens now: to write the "points left on the bench" figure for one week, the desk
loads every league's whole season of weekly grades and keeps one week. Today that is 7,120
rows from 555 leagues, about 6.5 MB stored. It grows with every league and every week. If
it fails, the edition loses only that figure, and the review page says so.
Choices:
- Leave it. Nothing to do. The figure may go missing one week if the site grows a lot.
- Add a small database function that hands back only the one week. Readers see no
  difference. It is one database change, closed to the public.
My pick: leave it for this season and add it before next season.

## Commit dependency

Confirmed. bundle.ts and game-data.ts import getAvailableSourcesStrict from lib/source.ts,
which is not in the last commit. It is M-Z01-2-1's uncommitted change, and that file needs
memoTtlKeepingLast from lib/memo-ttl.ts, also uncommitted. Commit both with or before this
batch. bundle.ts also imports bustMemo and memoTtl from lib/memo-ttl.ts, and both files
import getActiveFormatsStrict from lib/source.ts; those exist in the last commit. No other
import comes from another batch. edition-pair.ts is new and belongs to this batch, so it
must be added to the commit.

## Confirmed

- #79: every read named in the brief throws. Both desk routes catch, log and answer 500.
  Nothing throws after a write. The backfill script's checks throw before it deletes or
  inserts anything.
- Season pages: a failed line read shows "The week N results could not be loaded. Reload
  the page to try again." under its own heading, with a matching section link, no finals
  count and no "Nothing from week N yet" panel. The page still answers 200 with its other
  content.
- #80: failures are logged, and an incomplete bundle is dropped from the memo.
- #216: the bench read has its own catch, and the awards accept a null bench.
- #162: approval stores the picked title and slug, an edit without a title leaves the
  article title alone, and the form sends a title only when it changed.
- No prompt text was added in code. The run's instructions are now read strictly from the
  database. Changed reads are paged with a unique order, or are bounded. Projection reads
  resolve one source.
- No guard test or allow list was touched. No migration.
- tsc: clean on the last run. An earlier run showed three errors in
  lib/beacon-brief/curate.ts, another batch being edited at the time. The error reported in
  components/admin/brief-desk/edition-review.test.tsx is gone.
- Tests: 25 files, 230 tests passed, default reporter. eslint on the batch folders: clean.

## Could not check

- The pages in a browser or with a screen reader, and a real failed read on the live site.
- The off-season title pick on real data: no off-season edition is stored yet.
