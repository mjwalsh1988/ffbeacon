# MD-T046 review: mock draft settings

Findings only. Counts: 1 high, 5 medium, 9 low.

## High

### 1. Guard failure: a second position noun map (pass 4)
- lib/mock-draft/announce-lines.ts:106 and lib/mock-draft/settings.ts:64.
- lib/site.test.ts:124 fails, so the gate fails. The guard refuses any file but
  lib/site.ts that holds a map from a position code to its English noun.
- Fix in announce-lines.ts: delete the literal and build it from the helper.
  Every spoken word stays the same ("wide receiver", "defense").

```ts
import { positionNounMap } from "@/lib/site";

const POSITION_WORDS = positionNounMap(["QB", "RB", "WR", "TE", "K", "DEF"] as const, { short: ["DEF"] });
```

- Fix in settings.ts: the same, with the two lineup-only words kept.

```ts
import { positionNounMap } from "@/lib/site";

const SLOT_NAMES: Record<LineupSlotKey, string> = {
  ...positionNounMap(["QB", "RB", "WR", "TE", "K", "DEF"] as const, { short: ["DEF"] }),
  FLEX: "flex",
  SUPER_FLEX: "superflex",
};
```

- `short: ["DEF"]` matters: without it the word becomes "team defense", and no
  test I found would catch that. lib/site.ts has only a type import, so both files
  stay safe in the browser. Do not edit the test or its allow list.

## Medium

### 2. The reason a save failed is never announced (accessibility)
- app/admin/mock-draft/mock-draft-settings-manager.tsx:108-112 and :201.
- `failure` holds the reason but is a plain paragraph. Only "Settings were not
  saved. Try again." is announced, and with no field error focus stays put.
- Case: the page is open in two tabs. The second save is refused because the row
  changed, and the visible text says to reload. A screen reader user hears only
  "Try again", which can never work. The same happens for a lost connection.
- Fix: when `res.errors` is empty, announce the reason and drop "Try again" from
  that message. When there are field errors keep the short line, because focus
  reads the field's own error.

### 3. All three chances at 0 gives an error tied to no field (accessibility)
- mock-draft-settings-manager.tsx:86 and :187, lib/mock-draft/cpu-weights.ts:179.
- The error path is `cpuWeights.topPickOdds`, but the inputs are `topPickOdds.0`,
  `.1` and `.2`. No element has that id, so focus does not move, no box is marked
  invalid and the reason is not announced.
- Fix: treat the group path as belonging to `topPickOdds.0` in `errorFor` and in
  the focus effect, or report the error on `topPickOdds.0`.

### 4. The save result is far from the Save buttons
- mock-draft-settings-manager.tsx:197-201, buttons at :289 and
  blocked-words-form.tsx:51.
- The only visible result ("Last saved" or the failure line) is above more than
  40 fields. A sighted or zoomed-in user who presses either button sees nothing
  change. The design spec 18.3 asks for the text in the save bar.
- Fix: show the result beside the button that was pressed, visible text only,
  keeping the one announcer so it is not spoken twice.

### 5. Two of the plan 9.5 rules have no setting
- lib/mock-draft/cpu.ts, LINEUP_GRACE_ROUNDS and MAX_ROOKIE_PICKS_IN_A_ROW.
- Plan 9.5 says each rule there is an admin-tunable weight. "Never more than 3 in
  a row" and "full by its size plus three rounds" are constants. The rookie
  share, rookie picks while open and 80 percent rules do have settings.
- Case: the owner wants 2 rookie picks in a row at most and cannot set it.
- Fix: add both to RoomCpuWeights and CPU_WEIGHT_RULES with help lines and a form
  group, or have the lead record that they stay fixed. cpu.ts is another task's file.

### 6. The per-room chat ceiling has no setting
- lib/mock-draft/settings-rules.ts:79-80. Plan 13.1 names a per-room ceiling
  beside the per-member limit. The builder reported the gap.
- Case: 16 members and any watchers can each send 8 messages per 30 seconds, and
  the chat builder has no number to read.
- Fix: add `chat.messagesPerRoom` with a code default, such as 60 per window. No
  migration is needed.

## Low

### 7. Computer numbers inside their ranges can block room creation
- lib/mock-draft/cpu-weights.ts:93 with lineupProblem in lib/mock-draft/settings.ts:120.
- Case: "Largest share of a roster at one position" at 0.2 saves without comment.
  A 10 to 14 round room then allows 2 per position, so the standard lineup with 3
  wide receivers is refused for every member. The 20 round default still works.
- No illegal pick follows: every extreme I traced through chooseCpuPick still
  gives a player on the board and in the pool.
- Fix: refuse a save whose weights fail lineupProblem for the standard lineup at
  MIN_ROUNDS, in both superflex cases, or raise that minimum to 0.3.

### 8. An unusable word list turns the filter off silently
- settings-rules.ts:200-205. If blockedWords is not a list, it becomes empty while
  the feature stays on, so chat runs unfiltered. Only the admin page says so.
- Fix: log an error in getMockDraftSettings when `invalid` is true, and give the
  chat route a way to refuse messages when the list could not be read.

### 9. Hidden characters can leave a double space in a blocked phrase
- settings-rules.ts:112-116. Spaces are collapsed before hidden characters are
  removed, so "bad", space, zero width space, space, "word" keeps two spaces and
  never matches. Fix: remove hidden characters first (turn control characters
  into a space), then collapse.

### 10. No rule that blocked words are plain text
- settings-rules.ts:35 and :108. Nothing compiles the list today. If the chat
  filter puts a line into a RegExp unescaped, "(a+)+$" can hang a request.
- Fix: say in the header and on `blockedWords` that lines are literal text, to be
  matched with includes or escaped first. The chat reviewer should check it.

### 11. The injury build reads the thresholds under looser rules
- lib/injury-history/levels.ts:180-191 accepts any whole number from 1 up, while
  NUMBER_RULES caps them at 18, 3 and 54.
- Case: a stored highRiskGames of 500 shows as 12 in admin while the build uses
  500. Only a direct database edit can cause it. Fix: use the same ranges.

### 12. "Seasons for the repeat injuries flag" at 3 removes the flag
- settings-rules.ts:83. Three seasons is already high risk (levels.ts:155), so at
  3 no player can get "Repeat injuries". Fix: maximum 2, or say so in the help.

### 13. Rookie year: a mistyped year clears the override, and a wrong one is silent
- mock-draft-settings-manager.tsx:126 and :268. A number box holding text it
  cannot read, such as "2027-", reports an empty value. The form has noValidate,
  so it saves "use the calendar" and announces "Settings saved."
- A year with no stored pick values, such as 2072, is accepted, and every rookie
  pick then has no value (pool-loader.ts loadRookieBuckets returns none).
- Fix: check `validity.badInput` before saving, use a narrower range around the
  current year, and state the range in the help line as the other fields do.

### 14. A new computer pick number can go missing from the form
- app/admin/mock-draft/cpu-help.ts:2 and mock-draft-settings-manager.tsx:26-42.
  Fields are grouped by pattern and help is a loose Record. A rule added later
  could match no group, or show "undefined" as its help. All current rules are
  covered. Fix: a test that every CPU_WEIGHT_RULES path has help and exactly one
  group. Finding 5 adds rules, so it is worth having.

### 15. "Read once per request" does not hold in route handlers
- lib/mock-draft/settings-store.ts:27-36. React cache shares a read within a page
  render only. In an API route, calling isMockDraftEnabled and then
  getMockDraftSettings makes two database reads.
- There is no staleness: nothing is kept between requests, so the off switch
  works from the next request. A page already open needs its next API call.
- Fix: correct the comment and have routes call getMockDraftSettings once and
  read `feature.enabled` from it. If a memo is added for the busy room routes,
  keep it to a few seconds.

## Checks run

- npx tsc --noEmit: clean.
- npx eslint on the task's files: clean.
- npx vitest run (settings-store, lib/site, nav-tree, every guard and naming
  test): 124 passed, 1 failed, which is finding 1.
- Live row, read only: columns match, switch off, anon and authenticated have no
  select, one service role policy. `retention.pausedRoomHours` is not stored and
  the code default of 72 applies.

## Not verified

- No browser or screen reader pass, and no live save.
- The fixes in finding 1 were not run, because reviewers do not edit code.
- The action calls requireAdmin before validating, the reverse of the order in
  the brief. That matches On The Clock and is the safer order, so it is not a finding.
