# Review: ranking board limit (free 2, Beacon Plus 25)

Reviewed 2026-12-25, uncommitted tree on main. Read-only review. No source file was edited.

## Owner answer

The board limit is built into the membership system, the same way the Game Plan lock is. It has its own on and off switch in the same membership settings page, right beside the Game Plan switch. It uses the same start date, the same answer to "is this person a member" (including grace days after a declined card, renewals being charged, and admins), and the same "are memberships on sale" setting to decide whether to offer Beacon Plus. There is no second hidden switch. It differs in four ways. It answers with a number of boards and not a yes or no. The two numbers are two extra boxes on that same settings page. If the site cannot check the settings, it stops changes to boards and says so, where the Game Plan uses the last settings it read. And the database keeps a last-resort ceiling of its own, which it reads from the same settings.

Verdict on this question: built in, with four named exceptions, none of which lets one part say "on" while another says "off" for longer than the shared one minute settings memory.

### Evidence

| Step | Game Plan | Board limit | Shared? |
|---|---|---|---|
| Stored settings | `membership_settings` row `global`, `features["game-plan"].premium` | same row, `features["ranking-boards"].premium` | Yes |
| Registry | `PREMIUM_FEATURES`, `lib/membership/features.ts:28` | second entry, same list | Yes |
| On right now? | `isFeaturePremium` | `isFeaturePremium`, `board-limit.ts:42` | Yes |
| Start date | `programStartsOn` | same field | Yes |
| Who is a member | `getMembershipAccess` | same call, `board-limit.ts:45` | Yes, so grace days, renewals underway and admins match |
| Admin switch, buyer view | drawn from the registry | drawn from the registry | Yes |
| Sales switch | `loadAdWindow` | `loadAdWindow(now, "ranking-boards")` | Yes. As with the Game Plan, sales off hides the offer and does not lift the limit |
| Default | on | off | Same mechanism, different default |

Exceptions:

1. The gate is `loadBoardLimit()`, not `hasFeatureAccess("ranking-boards")`. It repeats the short rule "admin or member" because it needs a number and a third answer for a failed read. The Game Plan's own reader (`game-plan-reader.ts:33-38`) repeats the same rule, so this follows the pattern.
2. Settings are read with the strict loader. The Game Plan uses the fallback loader. See finding 8.
3. Two extra settings, `rankingBoards.freeLimit` and `rankingBoards.memberLimit`, in the same row and form.
4. A database ceiling (migration 0419) reads `memberLimit` from the same row and falls back to a hardcoded 25, the same as the code default. It does not know who is a member. The free limit is passed in by the server.

No other hardcoded 2, 25 or 50 is left in the feature's code paths.

## Verdict

Safe to commit once findings 1 to 4 are fixed. No blocker and no high finding. Findings 5 to 16 are low. I would apply 5 to 9 in the same pass because they are small.

Counts: blocker 0, high 0, medium 4, low 12.

## Findings

### 1. Medium. A locked board cannot be opted out of the community rankings (fix already decided)

Where: the switch is `CommunityPanel`, `app/my-beacon/rankings/[boardId]/community-panel.tsx:42-54`. It calls `saveBoardMeta(boardId, { communityOptOut })`.

Blocked twice today:

- `app/my-beacon/rankings/actions.ts:297` runs `boardEditRefusal` for every field.
- `[boardId]/page.tsx:178` shows `ReadOnlyBoard` in place of the editor, and the switch exists only in the editor.

Scenario: a free account with 3 boards wants one out of the community rankings. The board keeps counting every night, and the only way out is to delete it. The privacy page (`app/privacy/page.tsx`, Ranking boards) says a board can be left out by turning off that switch, so that promise is false for a locked board.

Fix, server. In `saveBoardMeta`, replace lines 297 and 298 with:

```ts
  // Leaving the community rankings, or rejoining them, is a privacy choice and
  // not an edit, so it works on a locked board. Any other field in the same
  // patch brings the limit back.
  const fields = Object.keys(update);
  const onlyCommunity = fields.length === 1 && fields[0] === "community_opt_out";
  if (!onlyCommunity) {
    const locked = await boardEditRefusal(supabase, user.id);
    if (locked) return locked;
  }
```

Test the built `update` object, not the raw `patch`, so an unknown or undefined key cannot change the answer. Sign-in, suspension and ownership checks stay above it. Skipping the check also means the choice works when the limit cannot be read, which is right for a privacy choice.

Fix, page. In the read-only branch of `[boardId]/page.tsx`, render `CommunityPanel` after `ReadOnlyBoard` with the same props the editor passes. Add a prop such as `canSetFormat` (default true) and pass false there: the panel also has a "Which format is this board for?" control that saves another field, which would be refused. Show the panel when the limit could not be read too.

Fix, copy. `lockedSentence` can stay. If it is changed, add: "You can still turn off Include in community rankings on each board."

Opting in: my recommendation is to allow both directions. The control is a switch, and a one-way switch would trap someone who pressed it by mistake. Rejoining gives the account nothing it is not already allowed, because a locked board that is included keeps counting today. The one side effect is that `updated_at` moves, which can change which of the account's boards counts for a format. That is harmless.

Tests:

- Over the limit, `saveBoardMeta(BOARD, { communityOptOut: true })` is ok and writes only `community_opt_out` and `updated_at`. The same for `false`.
- Over the limit, `{ communityOptOut: true, name: "x" }` is refused and nothing is written.
- With the count unread, opting out works.
- Someone else's board and a suspended account are still refused.
- The locked page contains "Include in community rankings" and not "Save format". The editor still has both.

### 2. Medium. Before the start date, the sales page says a free account has 2 boards

Where: `components/membership/plus-page-view.tsx:85-96`, and the "What stays free?" answer in `lib/membership/plus-page.ts:447-451`, which is also in the FAQ structured data.

Scenario: the owner turns the switch on in January. The notice says every account can have up to 25 boards until February 1. Further down the same page, the board section says "A free account has 2." and the FAQ says Beacon Plus "raises the limit on ranking boards from 2 to 25". Both are false until February 1, and a search engine can quote the FAQ answer.

Fix: put the state in the model, for example `boards: { freeLimit, memberLimit, from: string | null }` with `from` set to `paywallDate` when `boardState === "before"`. Then:

- Section: "A free account has 2." becomes "From February 1, 2027 a free account has 2." in the before state.
- FAQ: "From February 1, 2027 it also raises the limit on ranking boards from 2 to 25." as its own sentence in the before state.

Extend the before-state test in `plus-page-view.test.tsx`, which today checks only the notice sentence, to assert that "A free account has 2" is absent.

### 3. Medium. The usage bar is read twice, and disagrees with the count when over the limit

Where: `components/membership/board-usage-panel.tsx:44-55`.

The count is one real text node, which is right. The bar next to it is `role="progressbar"` named by that same text, so a screen reader reads "3 of 2 boards used" and then "3 of 2 boards used, progress bar", followed by the value. The value is clamped to the limit (`used`), so for 3 of 2 the bar reports 2 of 2, or 100 percent. `progressbar` is also the role for a task in progress, not for an amount used.

Fix: make the bar decoration. Remove the role and all `aria-` value attributes and `aria-labelledby`, and add `aria-hidden="true"`. The sentence above already gives the whole meaning, and no figure is drawn twice because the bar has no text. The site's Signal Scout meter already does this. The `id` on the count is then unused and can go. Update `page.test.tsx`, whose `bar()` helper matches `role="progressbar"`: assert the width and `aria-hidden`.

### 4. Medium. The signed-in home page pitch leaves out the boards

Where: `components/membership/plus-cockpit-line.tsx:31-38`.

The owner asked for the benefit everywhere Beacon Plus benefits are listed. This is the general Beacon Plus pitch for a signed-in free account, the reader the limit affects, and it says only "Beacon Plus opens the Game Plan for every league here, from $7.99 a month." The build report says it was left out on purpose. The home strip for guests does mention boards, so the two disagree.

Fix: in the "on" state, load `loadBoardBenefit()` and add `boardBenefitSentence(limit)` when it is not null. In the "before" state, add `loadBoardCost()`'s sentence. Add a test with the switch on and off. The ads inside a league page are about one team's Game Plan and are fine as they are.

### 5. Low. Canceling a delete drops keyboard focus

Where: `app/my-beacon/rankings/delete-board-button.tsx:95-102`. This was there before, but deleting is now the only way out of a lock.

The Cancel button takes itself off the page when pressed, so focus falls to the top of the document. Fix: on cancel, `setConfirming(false)` and then `requestAnimationFrame(() => triggerRef.current?.focus())`, as the failed delete already does. Add a test.

### 6. Low. Nothing says the boards are unlocked after the last needed delete

Where: `board-usage-panel.tsx:44-63`, `lib/membership/board-usage.ts:46`.

Going from 3 boards to 2, the count is announced and the paragraph changes to "You have 2 boards, and a free account can have 2. Delete 1 board on My Rankings to make room for another." It reads as if more must be deleted. Fix: on My Rankings at exactly the limit, add "You can edit the boards you have." Put it in the panel, not in `createRefusal`, which is also an error message.

### 7. Low. "Create your first ranking board above" when there is no form

Where: `app/my-beacon/rankings/page.tsx:143-160`. With no boards and an unread limit, the create form is hidden but this text still points to it. Fix: show that paragraph only when `canCreate`.

### 8. Low. With the switch off, a settings failure still locks every board

Where: `lib/membership/board-limit.ts:38-53`.

The limit depends on the strict settings read even while the feature is off. If the stored settings row ever fails validation, no one on the site can create or edit a board until it is repaired, while the Game Plan keeps working from the last good copy. A short database failure would usually stop board saves anyway.

Fix, optional: fall back to the last settings this server read successfully, and refuse only when there are none. A last known answer is neither "free" nor "unlimited", so it keeps the rule. That needs `lastGood` exposed from `settings.ts`. Do not use `loadMembershipSettings` here: its closed defaults would answer for a row it never read.

### 9. Low. An admin is held to 2 boards when the admin check fails

Where: `lib/admin-auth.ts:25-36` ignores a read error, so `access.ts:153` reports "not an admin" with no `checkFailed`, and `board-limit.ts:47` treats the account as free. The admin sees a lock and a sales pitch for one request, and nothing is lost. The Game Plan has the same fault. Fix: have `getMembershipAccess` read the flag with its error and set `checkFailed` when that read failed and the person is not a member. Fine to leave for a later batch because it is shared code.

### 10. Low. The guest board claim can tell someone to delete a board for no reason

Where: `app/tools/custom-rankings/actions.ts:871-884`. Two tabs open on the claim link, with room for one more board: the first tab saves the board, the second is told to delete a board to keep the guest board that is already saved. Nothing is lost. Fix: on a refusal, read the guest row again, and if it is gone return `{ ok: true, boardId: null }`, as line 961 does.

### 11. Low. The locked board page never offers "Open your membership"

Where: `[boardId]/page.tsx:95`. A buyer with an unpaid order or a later start gets that link on My Rankings but nothing on the board page. Fix: keep the `loadBoardOffer` answer and show the same link for `"membership"`.

### 12. Low. Equal limits read oddly

Where: `lib/membership/default-settings.ts:145`. The free limit may equal the member limit. The sales copy then says "from 25 to 25". Fix: require free to be lower than member while the switch is on, or treat equal limits as `free` in the copy.

### 13. Low. The admin intro is not true of this switch

Where: `components/admin/membership-settings-form.tsx:145`. "A feature is for members only when its switch is on" does not describe a limit. Fix: "A feature is paid only when its switch is on and the paywall start date has arrived."

### 14. Low. `docs/beacon-plus-plan.md` does not mention the feature

Line 9 says Beacon Plus gates the Game Plan first. Add a short decision entry with the two numbers, the switch and its off default.

### 15. Low. The help text for My Rankings has no entry on limits

Checked in the database (`guide_entries`, page `my-rankings`). Nothing there is false in any state, except that "you can turn that off on the board" fails on a locked board until finding 1 is fixed. The text cannot follow the switch, so add an entry only when the owner turns it on. Suggested question: "How many boards can I have?" Answer: "My Rankings shows how many boards you have used and how many your account can have."

### 16. Low. The "membership has ended" email does not say boards may lock

Where: `lib/email/membership-emails.ts:95-121`. The email lists no features, so it is not false. A member with 10 boards finds out only on My Rankings. Optional: add `boardsKeptSentence` when the switch is on.

## Checked and found correct

- `loadGamePlanCost` is gone and has no callers left. The old cap of 50 and its message are gone from the app code.
- Game Plan behavior is unchanged. New parameters default to the Game Plan, and `featureState` gives the same three answers the old inline code gave.
- No `guard.test.ts` or `naming.test.ts` was edited.
- Identity comes from the session on every path. The account id and the limit sent to the database function are worked out on the server.
- No cached object changed shape, so no cache key needed a bump. The home ad and settings values are held in memory only.
- `npx tsc --noEmit`: clean. `npx vitest run` on the touched areas: 78 files, 1,416 tests, all pass. I did not run lint, the full suite or the build.
- Tests assert behavior for the limits, refusals and pages. The SQL tests check text only, which the database test below makes up for.

## Database test

One `execute_sql` call, `begin` to `rollback`, answered the first time. The SQL of 0415, 0416, 0419 and 0420 was run in that order, with the files' header comments left out and whitespace condensed. Real accounts with no boards were used inside the transaction.

| Check | Result |
|---|---|
| Execute on `create_ranking_board`: anon, authenticated, public, service_role | no, no, no, yes |
| Execute on the trigger function: anon, authenticated | no, no |
| Execute on `replace_ranking_board`: anon, authenticated | no, yes (as its header says) |
| Create board 1 and 2 with limit 2 | allowed |
| Create board 3 with limit 2 | refused, 23514 `board_limit` |
| Limit of 0 | refused, 22023 |
| Suspended account | refused, 42501 |
| Signed-in role calls the create function | refused, 42501 |
| Old code path (plain insert) after 0415, 0416, 0419 | allowed up to 25, the 26th refused |
| Signed-in insert for another account | refused by the row policy |
| Setting `memberLimit` 3 | third board allowed, fourth refused at 3 |
| `memberLimit` that is not a number | falls back to 25 |
| Import on own board | 3 rows |
| Import with an unknown player | refused, the old 3 rows kept |
| Import on a board the caller cannot see | `board_not_found` |
| After 0420, insert right for anon, authenticated, service_role | no, no, yes, and no column-level right is left |
| After 0420, direct insert as authenticated and as anon | refused, 42501 |
| After 0420, own rows: select, update, delete | work |
| After 0420, another account's rows: select, update, delete | 0 rows each |
| After 0420, add players and import on own board | work |
| After 0420, create through the server function | works |
| Policies on `user_ranking_boards` | the 8 existing policies, unchanged, matching the access matrix |

Persistence check after the call: none of the three functions or the trigger exists, the settings row is unchanged, 12 boards in total, no account suspended.

Free and member limits: the database takes the free limit from the server and reads only the member limit itself. The free limit's settings and fallback are covered by unit tests, not by SQL.

Not proven by running: two creates at the same instant, because one call is one session. By inspection it holds. Both functions take the same advisory lock key for the account, hold it to the end of the transaction, and count in a separate statement after the lock, which sees the other's committed row. The test confirmed the lock is held after a create. That 0419 works without 0416 was read, not run.

Live data today: one account has 3 boards and would lock when the limit starts, unless it is a member or an admin. No account is near 25.

## Paths that create or edit a board

Tables: `user_ranking_boards`, `user_ranking_board_players`, `ranking_builder_runs`, `ranking_guest_boards`. No script, cron, API route or admin tool creates or edits an account's board. The community job only reads. The guest cleanup job deletes guest boards only. Bookmarks do not touch boards.

"Unread" means the limit or the count could not be read.

| Path | Server check | When | Unread | Direct call bypass |
|---|---|---|---|---|
| `createBoard` | room for one more | after validation, before the insert | refused | no, and the database counts again under a lock |
| `saveBoardPlayers` | not over the limit | after validation, before the first write | refused | no |
| `saveBoardMeta` (name, tiers, labels, format, opt out) | not over the limit | before the write | refused | no. Opt out must be let through, finding 1 |
| `replaceBoardFromImport` | not over the limit | before the database call | refused | no |
| `deleteBoard` | none, on purpose | - | still works | owner only |
| `startRunAction`, new board | room for one more | before the rate limit and the seed read | refused | no, counted again in the database |
| `startRunAction`, existing board | not over the limit | before any read or write of the board | refused | no |
| `answerAction`, `undoAction`, `stopAction`, `finishAction` | not over the limit, in `loadRunFor` | before the write | refused | no |
| `discardRunAction` | only when it would write to the board | before that write | refused, with the option to drop the run | no |
| `resolveBoardChangeAction` | "ranker" checked, "board" writes nothing to the board | before the write | "ranker" refused | no |
| `claimGuestBoardAction` | room for one more | before the copy | refused, guest board kept | no, counted again in the database |
| Guest runs | no account, so no limit | - | - | one board per browser |
| Account deletion | removes boards with the account | - | - | admin only |

Check, then write: creating is safe because the database counts again. For edits the gap exists but gains nothing, because an account can only go over its limit when a membership ends or a setting changes.

Paths not enforced by the server: direct database API calls with a person's own session. See question (b).

Reading an over-limit board works, and every board stays listed and deletable.

## Accessibility summary

| Item | Result |
|---|---|
| One text node for the count | Pass |
| Bar | Finding 3 |
| Headings | Pass. h2 for the panel and board name, h3 for the pitch and tiers, no level skipped |
| Get Beacon Plus link | Pass. Clear name, at least 44 px high, full width on a phone |
| Lock said in words | Pass. The create form is removed and the sentence says why, so there is no unexplained disabled control |
| Focus after a delete | Pass. It goes to the list heading, which has the new count |
| Announcement after a delete | The heading ("2 boards") and then the status ("2 of 2 boards used"). Two different facts, so acceptable. Finding 6 on the missing unlock message |
| Announcement after a create | Not needed. The page moves to the new board |
| Focus after Cancel | Finding 5 |
| Colors, corners, gradients | Pass. Theme tokens and shared classes only |
| 360 px | Pass by reading. One column until `lg`, nothing hidden |

## Where Beacon Plus benefits are listed

"Before" is switch on with the date ahead. With sales off, each place keeps true limit sentences and drops its offer.

| Place | Switch off | Before | On | Result |
|---|---|---|---|---|
| /plus masthead, meta description | silent | mentions | mentions | OK |
| /plus notice | silent | correct | silent | OK |
| /plus board section | silent | false | correct | Finding 2 |
| /plus "What stays free?" and its structured data | silent | false | correct | Finding 2 |
| /plus "How many ranking boards can I have?" | silent | correct | correct | OK |
| Membership page, no plan | silent | mentions | mentions | OK |
| Home strip for guests | silent | mentions | mentions | OK. Hidden if the Game Plan switch is off, even with this one on |
| Signed-in home line | silent | silent | silent | Finding 4 |
| Ads inside a league | silent | silent | silent | OK, one team's Game Plan |
| Locked Game Plan page | silent | not shown | mentions | OK |
| Checkout, order emails | no benefits listed | same | same | OK |
| Membership ended email | no benefits listed | same | same | Finding 16, optional |
| Terms section 9 | silent | correct | correct | OK. The sentence used when settings cannot be read is true in every state |
| Privacy | no limit | same | promise broken on a locked board | Finding 1 |
| About, Contact | silent | correct | correct | OK. Contact can lag up to an hour |
| llms.txt, llms-full.txt | silent | correct | correct | OK, up to an hour late |
| Ranker "Is it free?" | silent | correct | correct | OK |
| My Rankings, Ranker page | silent | notice on My Rankings | count, bar, offer | OK |
| /plus share picture | Game Plan only | same | same | Checked. True in every state. It is one fixed picture with no settings read, so leave it |
| My Rankings help text (database) | true | true | true but silent | Finding 15 |
| Plan rows in `products` (database) | Game Plan only | same | same | The feature list is not shown on /plus or at checkout. No change needed |
| Settings with stored copy (beacon, commerce, site layout) | no mention | same | same | OK |
| Admin buyer view | correct | correct | correct | OK. Finding 13 on the intro |
| docs/beacon-plus-plan.md | - | - | - | Finding 14 |

Writing rules: the new customer copy is plain ASCII and American English, with no stock phrases or contrast frames. No sentence breaks the rules.

## Answers for the orchestrator

(a) Release order: correct and safe. 0415, 0416 and 0419 before the deploy, and 0420 after it is live. The test confirmed the live site's plain insert works after the first three and is refused after 0420. After 0420, rolling back to the old code would stop board creation, so a rollback must first run `grant insert on public.user_ranking_boards to authenticated;`. Record that in the handoff.

(b) Editing over the limit through the database API: low. The person can change only their own existing boards, cannot add one after 0420, and reaches nobody else's data. Closing it would mean moving every board write behind the server or copying the membership rules into SQL. Neither is warranted now. No change.

(c) Start date: keep the shared date. The settings page says one date covers every feature, the notices are written around it, and a second date could disagree with the first. One caution for the owner: turned on after February 1, 2027, the limit applies within a minute with no advance notice. Turning it on before that date shows members the notice first.

## Only a browser or screen reader can confirm

- What is read out after a delete, and in what order.
- Whether pressing Delete, which turns into "Confirm delete" in the same place, is announced.
- The focus outline on the list heading.
- The bar in both editions, including the over-limit color.
- The layout at 360 px, with a long board name and the full-width button.
- The read-only list with tiers on a long board.
