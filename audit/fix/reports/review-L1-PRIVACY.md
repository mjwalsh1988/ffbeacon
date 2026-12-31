Review: L1-PRIVACY (#1107, #1108, #1109, #1110, #1111, #1112, #1113, #1114, #1564)

VERDICT
Approve after fixes. The code is sound. Three policy sentences are incomplete or untrue, one new
sentence is needed for the suspension history, and the release date must be set on the release day.
High 0, medium 2, low 4.

FINDINGS

1. Medium. app/privacy/page.tsx:363-364, "Other browser storage holds interface choices, such as a
   minimized bookmarks bar."
   False as a full description. Local storage also holds:
   - the Stripe checkout session id of a completed donation
     (components/donate/donation-complete-tracker.tsx:31-34)
   - an order id with the time it was paid (components/commerce/order-paid-tracker.tsx:26-29)
   - an unfinished draft tracker (app/my-beacon/draft-tracker/new/draft-wizard.tsx:157)
   - an On The Clock watchlist (app/tools/on-the-clock/draft-prefs.tsx:65)
   - a waiver budget (components/waiver-wire/budget-context.tsx:51)
   Failing case: a donor reads the page, then finds a payment session id kept with no end date.
   Fix: "Other browser storage holds interface choices, such as a minimized bookmarks bar, and work
   in progress, such as an unfinished draft tracker, a draft watchlist or your waiver budget. It also
   holds the id of a completed donation or order, so that we count it once in Google Analytics. Some
   of it lasts until you close the tab, and the rest until you clear it."

2. Medium. Suspension history (ruling asked for by the orchestrator). The policy needs it.
   app/privacy/page.tsx:454 says only that the record "says if we have suspended the account".
   Migration 0442 adds account_suspension_log, which keeps every suspension and lift, with the admin
   and the reason, after a suspension is lifted.
   Fix, place 1: end of the "To spot accounts made in bulk" paragraph (after "network number and
   user agent.", line 455):
   "If we suspend an account or lift a suspension, we keep a history of it: the date, which admin did
   it and the reason given for the suspension."
   Fix, place 2: section 6, the sign-in record item (line 789), after its first sentence:
   "Any history of suspensions is kept for the same time."
   This replaces the builder's wording, which says each entry has a reason. A lift row has none
   (0442:31, 0442:76). Deletion with the account is true: on delete cascade (0442:13) and
   deleteUser (lib/account-deletion/delete-account.ts:775). Ship it with 0442.

3. Low. app/privacy/page.tsx:234-235, "we write up trades, waiver claims and matchups".
   Free agent pickups are posted too: the waiver channel takes both "waiver" and "free_agent"
   (lib/league-relay/relay.ts:533).
   Fix: "we write up trades, waiver claims, free agent pickups and matchups and post them in Discord."

4. Low. app/privacy/page.tsx:336 and 360, "one year" for the theme cookie and the dismissed notice.
   Both are written by page script (components/edition/edition-provider.tsx:39,
   components/policy-notice.tsx:26). Safari drops script-written cookies after seven days, which
   lib/analytics-choice-renewal.ts:18-20 already records. In Safari the dismissed notice also comes
   back after a week, up to four times in its 30 days.
   Fix: add after the list "Some browsers remove some of these sooner." Setting the dismissal cookie
   from the server would also stop the repeat, but is optional for a 30 day notice.

5. Low, release step. lib/legal/policy-notice.ts:12, app/privacy/page.tsx:30, app/terms/page.tsx:37-38
   and lib/legal/membership-facts.test.ts:200-201 all say December 30, 2026.
   The notice window counts from that date, not from the deploy. If the release is January 3, the
   notice gives a wrong date and shows for 26 days while both pages promise 30.
   Fix: set all of them to the real release day just before the push.

6. Low, #1113 is not finished in code. app/privacy/page.tsx:501-503 says usernames typed into a search
   are stripped from addresses. That is untrue for /login?next=... until the owner adds "next" to the
   redacted keys in Google Analytics. The verifier chose the dashboard option, so no code is owed.
   Keep the DASHBOARD STEP in the wave report as open.

POLICY CLAIMS CHECKED AND TRUE
- #1107 stored items: draft trackers (app/my-beacon/draft-tracker/actions.ts), bookmarks
  (lib/bookmarks/load.ts:103), declines (lib/trade-finder-declines.ts:125), saves
  (lib/trade-finder-saves.ts:340). A trade check is written only when a save was asked for
  (lib/signal-check/run-manual.ts:117). Names and bio per the brief.
- #1108: bot request with the member's Discord id (lib/discord-membership.ts:92-93), in-memory map
  (49), 24 hours (45). "Any other Discord server" is right: only our guild is asked for. The one
  channel read is poll voters (lib/discord-poll-voters.ts:71).
- #1109: display name, then team name (lib/league-relay/load.ts:131). A roster with neither is
  "Team 4". Copy kept in league_relay_posts.payload (lib/league-relay/post.ts:163). No promise to
  leave a league out, as the verifier asked.
- #1110 lifetimes:
  - sign-in 400 days (@supabase/ssr DEFAULT_COOKIE_OPTIONS, not overridden); cleared at sign-out
    (app/auth/signout/route.ts:69)
  - theme 1 year (lib/edition.ts:22), format and source 1 year (lib/preferences.ts:44)
  - analytics choice 1 year, renewed on each page load (lib/analytics-choice-renewal.ts:27-29)
  - Would You Rather 1 year (lib/would-you-rather/identity.ts:48)
  - Signal Scout 1 year (lib/signal-scout/route-helpers.ts:58)
  - guest ranking board 30 days (lib/ranking-boards/guest.ts:28)
  - sign-in report 5 minutes (lib/auth/after-sign-in.ts:134)
  - connect return 10 minutes (app/my-beacon/account/identity-manager.tsx:103)
  - email link 1 hour (lib/auth/email-link.ts:38)
  - password reset 1 hour and 15 minutes (lib/password-reset.ts:42, 45)
  - sign-up form 1 day, with the stated contents (app/login/signup-signals.ts:40, 110-120)
  - dismissed notice 1 year (lib/legal/policy-notice.ts:18), so its storage is disclosed
  A search of every cookie write in app, lib, components and middleware found none missing.
- #1111: no ad script exists (next/script is used only for Google Analytics). The changed clauses are
  conditional and the third-party cookie and opt-out sentences are all still there.
- #1112: no BEAM text in app/privacy, app/terms or lib/legal.
- #1114 retention sentences:
  - "most within about two days": the nightly job passes 24 hours to both cleanup functions
    (app/api/cron/recalculate-derived/route.ts:192-199); live function bodies checked
  - "about nine days": SCOUT_COUNTER_RETENTION_DAYS = 8 (lib/signal-scout/counter-retention.ts:10)
  - "about 30 days": lib/visitor-hash-retention.ts:5, called at route.ts:228
  - league sync holds one row per visitor and claimed_at is renewed on each sync (0443:88-92), so
    "after your last sync" is right
  - Would You Rather guest votes keep an ip: key (30 rows) and it is counted with no time limit
    (lib/would-you-rather/identity.ts, guestVotesUsed)

THE NIGHTLY CLEANUP (#1114)
- signal_scout_rounds: sets ip_hash to null and nothing else, only where it is set and started_at is
  over 30 days old. The round, score and guest id stay, so game stats are untouched. The app never
  reads the column; the daily limit uses the counters table.
- league_sync_attempts: deletes rows claimed over 30 days ago. Those rows matter for at most the
  180 second lease. Deleting one while its visitor syncs is safe: the claim either holds the row lock
  with a new claimed_at, or inserts a new row.
- would_you_rather_votes, rate_limit_hits and account records are not touched. Neither table has a
  trigger.
- First run today (read-only count): 25 of 30 hashed rounds blanked, 1117 of 1261 sync rows deleted
  (39 of them for signed-in accounts). That is the intended backlog.
- Two statements with a date bound and no batching. Fine at this size. Non-fatal, reported as null on
  failure, and tested.

THE NOTICE (#1564)
- Plain text in a labeled section after the header, two links, no live region, no focus on arrival.
  The button's name starts with its visible word and it is 44 by 44 px. Theme tokens only, the same
  classes as the suspended account strip, so it follows both editions.
- Dismissing removes the button, so focus goes to #main. Every page has one, through its own file or
  its layout, shell or view component. This is a response to the press, not focus stealing.
- Decided on the server from the cookie, so a dismissed notice is not drawn first.
- The new promise is true for this change once finding 5 is done. For later changes it depends on
  someone editing lib/legal/policy-notice.ts. It no longer says readers are told before a change takes
  effect. That is accurate, and the owner should know the commitment is smaller. Both pages changed
  together.

CHECKS
vitest: 4 files, 33 tests passed (retention, notice, lib/legal, cron route). eslint clean on the unit's
files. No non-ASCII characters. No guard test touched. The terms date expectation is a real change,
not a weakened test.

NOT CHECKED
- Layout shift and both editions in a browser, and a screen reader pass.
- Whether each relay webhook points at our own Discord server ("post write-ups there").
- Whether Vercel Bot Protection sets a cookie, which would make "the one third party that sets
  cookies" (line 367, not this unit's text) untrue.

TYPECHECK
tsc has no error in this unit's files. It has three in lib/signal-scout/route-helpers.test.ts
(148, 149), which belongs to another builder.
