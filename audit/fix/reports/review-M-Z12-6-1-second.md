# Second review: M-Z12-6-1 (issues 81 and 82)

Verdict: CHANGES NEEDED on 81 before commit. 82 is good.

What each button does today is right: every card that would go out now is for a held, never
public report, and the Dec 6 report does not post. The rule still breaks one step later: a
report that was kept hidden and then published keeps looking never public.

Counts: 1 high, 1 medium, 3 low.

## Findings

1. HIGH. lib/relays/write.ts:343-349 (settleRelayReview) with 975-988 (heldAndNeverPublic).
   An already public Relay can look never public, because publishing only marks a review row
   approved when the row is still pending. A row already rejected stays rejected.

   Sequence, all with today's code:
   - A held report is kept hidden (or skipped on the Moderation page). Its row is rejected.
   - The owner publishes it by any of the three routes. settleRelayReview matches only
     status = pending, so the row stays rejected. The Relay is public, with no approved row.
   - No card is recorded: Discord was off, or the send failed, or the Relay was hidden again
     before the worker ran (the worker drops a job for a hidden Relay and marks it done).
   - Any time later the Relay is hidden and published again. heldAndNeverPublic returns true
     and the card is queued with no age limit.

   This is how the 10 September Relays got their rows, so it is not only old data, as the
   build report's DATABASE STEP implies. The 7 kept hidden reports with a rejected row
   (listed below) are the next candidates.

   Two smaller ways to the same wrong answer:
   - settleRelayReview fails on publish. It only logs. The row stays pending, and the next
     Hide marks it rejected.
   - Hide lands between the publish write (:884-889) and the settle (:901). Hide marks the
     row rejected and the publish then finds nothing pending.

   Fix, no schema change: record "was public" on the row at both ends.
   - On publish (setRelayStatus and updateRelayText), set every relay_grounding row of the
     post to approved, whether it is pending or rejected.
   - On hiding a Relay whose status was published (setRelayStatus, and the failed edit in
     updateRelayText), do the same: approved, not rejected. Keep hidden on a held report
     still marks it rejected.
   The second part also covers the 10 September Relays with no data write, and gives a second
   chance when the first write failed. If that write fails while hiding, return a warning.
   Tests to add, for all three routes: kept hidden, published with Discord off, hidden,
   Discord on, published again, old: no card. And: public with only a rejected row, hidden,
   published again, old: no card.

2. MEDIUM, not from this batch. lib/beacon-brief/worker.ts:1242, 1247-1254 and 1267-1285.
   Saving the edit form on a published update shown on another card, or hiding one, queues a
   refresh of that card. When the card was deleted in the channel (404), or the refresh fails
   on its last attempt, postUpdatesOnTheirOwn sends every published update on it as a new
   card, with no age check. An update from November 10 can go out this way.
   All 26 attached Relays have a story card on record, so it needs a deleted card or a
   Discord failure.
   Fix: skip an update that isTooOldForCard in postUpdatesOnTheirOwn and log it. worker.ts is
   also changed by another batch, so this can be its own small commit.

3. LOW. lib/beacon-brief/discord-send.test.ts:407-413. The "kept hidden" case stops after one
   publish and never checks the row. That is why finding 1 passed the tests.

4. LOW. components/admin/brief-desk/relays-manager.tsx:317-319 and the Unhide and Publish
   anyway buttons. Nothing says, before the press, that a held report's card will go to
   Discord however old it is. The edit form says it "patches its Discord card", which is not
   what happens for a report with no card. A sentence in the review panel is enough.

5. LOW. audit/fix/reports/build-M-Z12-6-1.md, first part. "Hiding and then unhiding any
   published Relay that never had a card now posts its card" is no longer true. The Review
   fixes section replaces it, but the old line is still there to be copied into a commit.

## (a) How "held back and never public" is decided

- Rows: beacon_brief_moderation for the post, type failed_task, detail job_type
  relay_grounding. True when no row is approved and at least one was not opened by a failed
  edit. A failed read gives null, which is treated as public for an old post and warns.
- Moment: after the Relay is written published and before settleRelayReview, in both
  functions. That order is right.
- Wrong answers in the unsafe direction: only finding 1.
- Checked and safe: hold then publish then hide then unhide with a pending row (approved,
  stays approved); a failed edit of a public Relay; a public Relay never held; a backfilled
  Relay; a Relay whose held row could not be saved (no row, so not never public).
- Retry on the Moderation page cannot approve one of these rows (it needs a queue job). Skip
  marks it rejected, which is finding 1's first step.
- Two presses at once: both may read never public and queue a job. The worker claims the post
  before sending, so one card goes out.

## (b) The 175 Relays with no card today (2026-12-26)

Method: the real setRelayStatus and updateRelayText were run for each Relay and each action
against live data. Every write was answered inside the test process, so nothing reached the
database or Discord. The edit form was run with the stored text unchanged.

Pressed today:
- Publish anyway: 16 post, all held and never public. The Dec 6 report does not.
- Unhide: 3 post. 13 are refused by the check. The Dec 6 report does not post.
- Edit form: 3 post. 13 stay hidden. The Dec 6 report does not post. Changed text that passes
  the check would post any of the 16.
- The 158 public Relays: none queues a new card. An edit of the 26 attached ones queues a
  refresh of the story card.

The 16 that would post. The date is the post's. (U) also posts by Unhide and the edit form as
the text stands:
- 2026-09-27 giants-quarterback-options-garoppolo-minshew-mccarthy-jones-fields (U), rejected
- 2026-09-29 six-teams-undefeated-non-week-1-qbs-three-weeks (U), rejected
- 2026-10-15 david-bell-lawsuit-300-million-damages, rejected
- 2026-10-21 nflpa-investigation-jalen-hurts-medical-care, rejected
- 2026-10-25 nfl-nflpa-jalen-hurts-blood-clots-investigation, rejected
- 2026-10-27 colts-trade-deforest-buckner-49ers, rejected
- 2026-11-01 jordyn-tyson-return-hamstring-browns, pending
- 2026-11-10 nfl-in-season-trades-josh-downs-kirk-cousins-keenan-allen, rejected
- 2026-11-12 ty-schmit-done-dallas-cowboys (U), pending
- 2026-11-29 will-anderson-jr-eye-injury-texans, pending
- 2026-12-04 chim-dike-season-ending-surgery, pending
- 2026-12-17 bucky-irving-retirement, pending
- 2026-12-20 patriots-downgrade-treveyon-henderson-out-chiefs, pending
- 2026-12-21 carson-beck-start-cardinals-saints-slovis-injury, pending
- 2026-12-21 ty-benefield-declares-nfl-draft, pending
- 2026-12-24 amon-ra-st-brown-rib-injury-lions-giants, pending

Never public is supported by the records: each has its held row, no approved row, no row from
a failed edit and no Discord log line. The database keeps no status history, so this is
evidence and not proof.

The Dec 6 report (jaylen-waddle-traded-broncos-dolphins): its log says its card was posted at
13:13 UTC on 2026-12-06, and its message id and marker are both empty. All three actions
answer "The post is more than 24 hours old, so no Discord card was sent."

If a public one is hidden first and then published again:
- 122 of the 132 not on another card: no card by any action.
- 10 post. These are the September Relays in (c).
- 26 attached: no card, and they stay attached.

## (c) The 10 public September Relays

All 10 would post after a hide: all 10 by Publish anyway, 8 of them also by Unhide and the
edit form (not eagles-sign-zach-ertz or puka-nacua-doubtful-groin-injury, whose stored text
fails the check). No log line shows a card was ever sent for any of them, so it would be the
first card, about three months late.

josh-allen-mvp-start, nacua-whittington-injury-status-rams-giants, eagles-sign-zach-ertz,
penix-robinson-london-falcons-tnf-stats, puka-nacua-return-eagles-mcvay,
puka-nacua-doubtful-groin-injury, 49ers-nick-bosa-calf-injury-ir,
de-von-achane-torn-acl-out-season-0338a3, purdy-qbr-first-three-games-elite-company,
leo-chenal-neck-surgery.

Leaving the rows alone is not safe with the code as it is. It takes two deliberate presses,
but the result cannot be taken back. With the "on hide" half of finding 1's fix, the rows can
be left alone. With only the "on publish" half they must be set to approved.

## (d) The card itself

- Never twice when the send is on record: queueFirstCard stops on a message id, on a marker
  with no id, and on a waiting job. The worker checks both columns again and claims the post
  with an update that matches only while both are empty.
- Discord off: nothing is queued, and the worker checks again before sending. Discord is on
  now. No discord_post or discord_patch job is waiting or failed.
- Unreadable or missing post: a warning and no job. The worker also sends nothing.
- No link: the renderer builds only a kind label, title, body and footer, and is given no
  source address. render.test.ts asserts no address in the output, and it passes.

## (e) app/admin/brief-desk/actions.ts

- This batch: the two hunks at EditRelayResult (:295) and editRelay's return (:314).
- The other two hunks, the checkNumberSetting import (:15) and its use in
  updateBriefDeskSetting (:346-348), belong to M-WF14-1, not M-SEO-04-1. M-WF14-1's build
  report names this file; M-SEO-04-1's reports do not.
- The hunks do not touch each other. lib/admin-number-setting-check.ts and
  lib/admin-number-setting.ts are untracked, so committing the whole file with this batch
  would break the build. Stage only this batch's two hunks, or commit M-WF14-1 first.
- lib/beacon-brief/worker.ts, lib/beacon-brief/deletion.ts and lib/relays/load.ts are also
  modified and are not this batch's.

## Also confirmed

- npx tsc: clean. eslint on the five changed files: clean. vitest on discord-send, lib/relays
  and brief desk components: 12 files, 193 tests passed.
- Issue 82: the script is deleted, and its line is the only change in package.json.
- The edit form's note and warning reach the same status announcement as the other actions.
- The discord: false path of the backfill script still queues nothing.
- No guard test, allow list or migration was touched. Punctuation is plain ASCII.

## Not checked

- Nothing was sent to Discord and no admin button was pressed.
- The Discord channel was not looked at.
- Finding 1's sequence was traced in the code. The 10 live rows show its result. It was not
  run from start to finish.
