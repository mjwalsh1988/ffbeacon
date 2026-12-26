# Ranking board limit: free 2, Beacon Plus 25

Status: built and tested in code. Nothing committed. No migration applied. No database writes.

The switch is OFF by default. The owner must turn on "The free ranking board limit is on" in Admin, Membership settings. Memberships are already on sale and the start date is February 1, 2027, so a default of on would have announced the limit at deploy.

## How the Game Plan lock works

- One settings row (`membership_settings`) holds `features["game-plan"].premium` and one shared start date, midnight Eastern.
- `PREMIUM_FEATURES` in `lib/membership/features.ts` draws the admin switch and the "what a buyer sees" view.
- The feature is premium when its switch is on and the date has arrived (`isFeaturePremium`).
- `getMembershipAccess()` says who is a member, with grace days, renewals underway and admins.

## How the board limit uses it

- `ranking-boards` is a second `FeatureKey` and registry entry. Same row, same admin form, same start date, same access function. No second flag and no new table.
- The two numbers are `rankingBoards.freeLimit` (2) and `rankingBoards.memberLimit` (25) in the membership settings. They are editable in admin, because the other membership numbers are. Allowed: 1 to 100, and the free limit cannot be above the member limit.
- `lib/membership/board-limit.ts` turns switch, date and membership into a number. `lib/membership/board-usage.ts` holds the pure rules and sentences.

What was extended:

- Registry entries now carry their own switch label, help text and buyer view words.
- `featureState()` gives free, before or on.
- `loadAdWindow`, `gamePlanNoticeStart` and `loadGamePlanNoticeDate` take an optional feature (Game Plan by default).
- `GamePlanAheadNotice` takes an optional sentence.
- `loadGamePlanCost` became `loadMembershipCost`, which adds the board sentence while its switch is on.

One deliberate difference from the Game Plan: a failed read is its own answer. It is never "free" and never "unlimited".

## Behavior

| State | Limit | My Rankings |
|---|---|---|
| Switch off | 25 for everyone, never locked | As before |
| Switch on, before the date | 25 for everyone | One notice with the date, if sales are on |
| Free account, date reached | 2 | Count, bar, pitch if sales are on |
| Member or admin | 25 | Count and bar, no pitch |
| Read failed | Nothing can be changed | A plain sentence, no create form |

Over the limit, boards open as a read only list with tiers, and can be deleted. Deleting down to the limit makes them editable again at once. A buyer with an unpaid order or a later start sees "Open your membership" in place of the pitch.

## DATABASE STEP and release order

1. Apply 0415 and 0416 as already planned. (0419 also works if 0416 is skipped.)
2. Apply `0419_ranking_board_membership_limit.sql` BEFORE the deploy. The new code cannot create a board without it. The old code keeps working with it, up to 25 boards.
3. Deploy the code.
4. Apply `0420_ranking_boards_created_by_server_only.sql` AFTER the deploy is live. Applied earlier, it would stop the old code from creating boards. Until it is applied, a person using the API directly can make up to 25 boards.
5. Regenerate `lib/database.types.ts`. `create_ranking_board` is typed by hand in `lib/membership/board-limit.ts` until then.
6. Turn the switch on in admin when wanted.

0419 adds `create_ranking_board` (service role only; revoked from public, anon and authenticated). It locks per account, counts, then inserts, so two creates at once cannot pass the limit. It refuses a suspended account. It also replaces the cap of 50 from 0416 with the member limit read from the settings, 25 when none is saved.

After applying, check that anon and authenticated cannot execute `create_ranking_board`, and that a signed-in insert into `user_ranking_boards` is refused after 0420.

## Every enforced path

My Rankings (`app/my-beacon/rankings/actions.ts`):

- `createBoard`: refused at the limit.
- `saveBoardPlayers`, `saveBoardMeta`, `replaceBoardFromImport`: refused over the limit.
- `deleteBoard`: always allowed.

Beacon Ranker (`app/tools/custom-rankings/actions.ts`):

- `startRunAction`, new board: refused at the limit. On an existing board: refused over it.
- `answerAction`, `undoAction`, `stopAction`, `finishAction`: refused over the limit for a run on a board.
- `resolveBoardChangeAction`: "ranker" refused over the limit, "board" allowed because it writes nothing.
- `discardRunAction`: refused only when it would write to the board. Dropping the run without saving is allowed.
- `claimGuestBoardAction`: refused at the limit. The guest board and its cookie stay.

There is no duplicate action. The My Rankings actions had no rate limit before and I added none.

## Where the benefit appears

All of these follow the switch:

- Sales page: masthead, its own section, "What stays free?", a new question (also in the FAQ structured data), the notice before the date, the meta description
- Membership page, for a reader with no plan
- Home page strip
- Locked Game Plan page
- Terms section 9
- About and Contact answers
- `llms.txt` and `llms-full.txt`
- Beacon Ranker "Is it free?" answer
- My Rankings, and the Ranker page at or over the limit

Checkout, emails and guides list no Beacon Plus benefits, so nothing was added there. The signed-in home line and the ads inside a league are about the Game Plan only and were left. The terms date was already December 25, 2026.

## New sentences

Numbers and dates follow the settings.

Limits:

- "1 of 2 boards used"
- "You have 2 boards, and a free account can have 2. Delete 1 board on My Rankings to make room for another."
- "You have 3 boards, and a free account can have 2. Your boards are locked until you delete 1 board on My Rankings. You can still open and read every board."
- In those two, "a free account" becomes "a Beacon Plus member" or, with the switch off, "an account".
- "This is the most boards an account can have. Delete one to make room for another."
- "You have 2 boards, and a free account can have 2. Delete 1 board on My Rankings, then come back here to keep your guest board. It is still deleted 48 hours after your last change."
- "This browser also has a guest board named X. To keep it, make room for one more board, then come back here. It is deleted 48 hours after your last change to it."

Failures:

- "We could not check your board limit right now, so nothing was changed. Try again in a moment."
- "We could not check your board limit right now. Reload this page to try again."
- "Your boards did not load"
- "We could not read your boards right now. Nothing has been deleted. Reload this page to try again."

Panel and read only board:

- Heading "Your board limit"; links "Open your membership", "Open My Rankings"
- "Up to 25 boards with Beacon Plus"
- "A free account has 2. With Beacon Plus you can keep a board for each league format and each position you rank, up to 25. Plans start at $7.99 a month."
- "Get Beacon Plus"
- "This board has no players on it."
- The board page's browser title is now "Ranking board" (was "Edit board").

Benefit copy:

- "Beacon Plus also gives you up to 25 ranking boards."
- "A free account can have 2 ranking boards. Beacon Plus has up to 25."
- "An account can have up to 25 ranking boards until February 1, 2027. From that date a free account can have 2, and Beacon Plus has up to 25."
- "If a membership ends, no board is deleted. An account with more than 2 can read and delete them, and can edit them again once it is down to 2."
- "Every account can have up to 25 ranking boards until February 1, 2027."
- "Up to 25 ranking boards" (section heading)
- "A ranking board is your own list of players, in your order. With Beacon Plus you can keep one for each league format and each position you rank, up to 25. A free account has 2."
- "Beacon Plus covers the Game Plan and raises the limit on ranking boards from 2 to 25."
- "How many ranking boards can I have?" Its answer adds "A ranking board is a list you build in My Rankings or Beacon Ranker."
- Terms, when the settings cannot be read: "There is a limit on how many ranking boards one account can have."
- `llms.txt`, the /plus link: "and raises the limit on ranking boards"

Two texts changed whether the switch is on or off: both llms files now say the Game Plan "belongs to Beacon Plus", where they said it "is the one feature that belongs to Beacon Plus".

Admin:

- "The free ranking board limit is on"
- "When on, a free account is held to the free limit below from the paywall start date, and My Rankings shows the limit and offers Beacon Plus. When off, everyone can have as many boards as a member."
- "Ranking boards with a free account": "Used only while the ranking board switch above is on and the start date has arrived. Lowering it deletes nothing: an account over the limit can read and delete its boards, and edit them again once it is down to the limit."
- "Ranking boards with Beacon Plus": "The most any account can have. While the switch above is off, everyone has this limit."
- Errors: "Enter a whole number from 1 to 100." and "Enter a whole number from 1 to 100, no lower than the free limit."
- Buyer view: "Ranking boards today", "Up to 25 for everyone", "2 with a free account, up to 25 for members"

## Files

Created:

- `lib/membership/board-limit.ts`, `board-limit.test.ts`, `board-usage.ts`
- `components/membership/board-usage-panel.tsx`, `get-plus-link.tsx`
- `components/ranking-boards/read-only-board.tsx`
- `app/my-beacon/rankings/page.test.tsx`, `delete-board-button.test.tsx`, `[boardId]/page.test.tsx`
- `supabase/migrations/0419_ranking_board_membership_limit.sql`, `0420_ranking_boards_created_by_server_only.sql`

Changed in `lib/`:

- `lib/membership/`: `types.ts`, `default-settings.ts`, `features.ts`, `copy.ts`, `ad-state.ts`, `game-plan-notice.ts`, `plus-page.ts`, and the tests for default-settings, features, ad-state and game-plan-notice
- `lib/legal/membership-facts.ts` and its test
- `lib/llms/context.ts`, `llms-txt.ts`, `llms-full-txt.ts`
- `lib/ranking-boards.ts` (the old cap of 50 and its message removed)
- `lib/security/migrations-0415-0416.test.ts` (also covers 0419 and 0420)

Changed in `components/`:

- `components/admin/membership-settings-form.tsx`
- `components/membership/`: `game-plan-ahead-notice.tsx`, `locked-game-plan.tsx`, `member-status-panel.tsx`, `plus-home-offer.tsx`, `plus-home-strip.tsx`, `plus-page-view.tsx`, `plus-ads.test.tsx`, `plus-page-view.test.tsx`

Changed in `app/`:

- `app/my-beacon/rankings/`: `actions.ts`, `actions.test.ts`, `page.tsx`, `create-board-form.tsx`, `delete-board-button.tsx`, `[boardId]/page.tsx`
- `app/my-beacon/membership/page.tsx`, `app/my-beacon/account-error-actions.test.ts`
- `app/tools/custom-rankings/`: `actions.ts`, `actions.test.ts`, `page.tsx`, `ranker-app.tsx`, `wizard.tsx`, `written-sections.tsx`
- `app/admin/membership/settings/`: `buyer-view.ts`, `form-model.ts`, `form-model.test.ts`
- `app/leagues/[league_id]/game-plan/page.tsx`
- `app/plus/page.tsx`, `app/terms/page.tsx`, `app/about/page.tsx`, `app/contact/page.tsx`
- `app/llms.txt/route.ts`, `app/llms.txt/route.test.ts`, `app/llms-full.txt/route.ts`

Two small fixes on My Rankings came with this work. A failed read of the list no longer says "No boards yet." After a delete, focus moves to the list heading, where it was lost before.

## Checks

- `npx tsc --noEmit -p .`: clean.
- `npx eslint --max-warnings 0` on the touched files and folders: clean.
- `npx vitest run` on the touched areas: 153 files, 2,336 tests, all pass. A second run matching guard, naming, migrations, about, contact, site-layout and home: 15 files, 131 tests, all pass. No guard or naming test was edited.
- Not run: the full suite and the build.

## Not checked

- The SQL has not been run anywhere. The tests read its text only, so the lock, the grants and the ceiling are unproven until it is applied.
- Nothing was opened in a browser or with a screen reader. The 360 px layout, the bar's look in both editions and the spoken count after a delete need a look.

## Known gaps

- The database does not stop an over-limit account from editing its own boards by calling the API directly. The site's actions do. The number of boards is held by the database.
- A settings change can take up to a minute to reach every server.
- On the Ranker's run screen, a tab left open past the limit shows the sentence without the "Get Beacon Plus" link.

## Noticed, not fixed

- A locked board cannot be opted out of the community rankings, because that is a board edit. Deleting the board does remove it. Owner may want that one switch left open.
- `getIsAdmin` answers "not an admin" when its read fails.
- The share picture for /plus names only the Game Plan.
- The help text for My Rankings is stored in the database and was not reviewed for the limit.

## Review fixes

Applied findings 1-8, 10-14 and 16 of review-board-limit.md on 2026-12-25. 9 and 15 were not applied, as instructed. Nothing committed, no database step.

1. Community switch on a locked board. A patch whose built update holds only community_opt_out skips the limit check, in both directions. Sign-in, suspension and ownership checks stay. The read only board page shows CommunityPanel with canSetFormat false, also when the limit is unread. Files: app/my-beacon/rankings/actions.ts, [boardId]/page.tsx, [boardId]/community-panel.tsx. Tests: actions.test.ts (opt out and in, mixed patch, unread count, other owner, suspended), [boardId]/page.test.tsx.
2. Before the start date. The model's boards now carry `from`. Files: lib/membership/plus-page.ts, components/membership/plus-page-view.tsx and its test.
   - "From February 1, 2027 a free account has 2."
   - "Beacon Plus covers the Game Plan. From February 1, 2027 it also raises the limit on ranking boards from 2 to 25."
3. The bar is aria-hidden decoration with no role or values. components/membership/board-usage-panel.tsx; page.test.tsx updated.
4. Signed-in home line adds the board sentence. components/membership/plus-cockpit-line.tsx, new plus-cockpit-line.test.tsx.
   - On: "Beacon Plus also gives you up to 25 ranking boards."
   - Before: "An account can have up to 25 ranking boards until February 1, 2027. From that date a free account can have 2, and Beacon Plus has up to 25."
5. Cancel returns focus to the delete button. delete-board-button.tsx and its test.
6. On My Rankings at exactly the limit: "You can edit the boards you have." The panel takes onBoardList, so the Ranker page does not show it. board-usage-panel.tsx, rankings/page.tsx, page.test.tsx.
7. "Create your first ranking board above." and the sentence under it show only when the create form does. rankings/page.tsx, page.test.tsx.
8. The board limit uses the last settings row this server read when the strict read fails, and refuses when there is none. The closed defaults loader is not used. lib/membership/settings.ts (lastGoodMembershipSettings), board-limit.ts, board-limit.test.ts (both cases).
10. A refused guest claim reads the guest row again; if it is gone it returns ok with no board and clears the cookie. app/tools/custom-rankings/actions.ts and test.
11. The locked board page shows "Open your membership" for a buyer with an order under way. [boardId]/page.tsx and test.
12. While the switch is on the free limit must be lower than the member limit. Admin error: "While the ranking board switch is on, enter a number higher than the free limit." Equal limits are also not sold by the copy (boardLimitsDiffer). lib/membership/default-settings.ts, copy.ts, plus-page.ts, ad-state.ts, board-limit.ts, app/my-beacon/membership/page.tsx, app/admin/membership/settings/form-model.ts. Tests: default-settings, form-model, ad-state, plus-page-view.
13. Admin intro now starts "A feature is paid only when its switch is on and the paywall start date has arrived." components/admin/membership-settings-form.tsx.
14. Decision entry added to docs/beacon-plus-plan.md.
16. The membership ended email adds, only with the switch on and the date arrived: "If a membership ends, no board is deleted. An account with more than 2 can read and delete them, and can edit them again once it is down to 2." Not added when a season pass follows. lib/email/membership-emails.ts, lib/membership/renewals.ts, membership-emails.test.ts.

Checks: tsc clean; eslint with zero warnings on the changed files and folders; vitest on the listed folders, 89 files, 1591 tests, all pass. Full suite and build not run. Nothing checked in a browser or with a screen reader.

## Second review fixes

Applied findings 1-6 of review-board-limit-second.md on 2026-12-25. Nothing committed, no database step.

1. boardsKeptSentence takes the start date while it is ahead. lib/membership/copy.ts, plus-page.ts, lib/legal/membership-facts.ts; membership-facts, membership-emails and plus-page-view tests.
   - Before: "If a membership ends, no board is deleted. From February 1, 2027, a free account with more than 2 can read and delete them, and can edit them again once it is down to 2."
   - In force (page, terms, email): "If a membership ends, no board is deleted. A free account with more than 2 can read and delete them, and can edit them again once it is down to 2."
2. The community switch and Save format catch a request with no reply, put the switch back and announce "We could not confirm that change. Reload this page to see the current setting." The status is cleared first, so a repeated message is announced again. community-panel.tsx; new community-panel.test.tsx (saved, refused, thrown).
3. Target is 46 px (before:-inset-y-2.5), and aria-disabled replaces disabled so focus stays while saving. Same files; test checks focus and no second press. The height is not tested in a browser.
4. settings.test.ts asserts lastGoodMembershipSettings is null after closed defaults and the read row after a later failure.
5. Admin error: "Enter a whole number from 1 to 100. It cannot be lower than the free limit, and must be higher while the ranking board switch is on." form-model.ts and test.
6. At exactly the limit on My Rankings the status reads "2 of 2 boards used. You can edit the boards you have." and the sentence is no longer in the paragraph below. board-usage-panel.tsx, page.test.tsx.

Checks: tsc clean; eslint with zero warnings on the changed folders; vitest on the listed folders, 90 files, 1596 tests, all pass. Full suite and build not run.
