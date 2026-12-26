# Review: BUG-DEPTH-ROLE

Reviewed 2026-12-26. Read-only selects. No source file or row was changed.

## Verdict

PASS AFTER FIXES. The role logic is right and the Bijan Robinson case is fixed. The new status chip is too wide for the page header on a phone, which must be fixed before the push.

Findings: 0 high, 1 medium, 4 low.

## Findings

### 1. MEDIUM. The status chip runs off the screen on a phone
components/player-profile/player-hero.tsx:115, and components/player-profile/depth-chart-card.tsx:46.

.ss-tag is one line that never wraps (app/globals.css:388). At 360 px the header column beside the photo is 136 px: 360, less 32 page padding, 176 photo and 16 gap. I measured the tags in headless Chrome with the site's own built font:

- Depth Piece (the old widest role, before its icon): 106 px
- Listed as out: 122 px, fits
- On the COVID list: 154 px
- On injured reserve: 163 px, ends about 11 px past the screen edge
- Not on the active roster: 211 px
- On the physically unable to perform list: 342 px, also too wide at 390 and 430 px

What a reader sees: a clipped chip and a page that scrolls sideways. This is common: 115 charted QB, RB, WR, TE and K players are on IR today, among them Puka Nacua, Lamar Jackson, Jalen Hurts, A.J. Brown, Saquon Barkley and De'Von Achane. Robinson's own chip fits, so checking only his page would miss it.

Fix: let the chip wrap. On line 115 use
`<span className="ss-tag ss-tag-flare max-w-full whitespace-normal leading-tight">{roleStatus}</span>`
The utilities layer wins over .ss-tag. In the section header (depth-chart-card.tsx:46) only the 342 px chip is wider than the 328 px column. It stays on the screen but passes the column edge. Panel's action wrapper does not shrink, so use `max-w-[calc(100vw-2*var(--page-pad))] whitespace-normal leading-tight` there. Check a player on IR and one on PUP at 360 px.

### 2. LOW. The comparison tool can mark an unavailable player "Best" on a slot it no longer shows
lib/breakdown/metrics.ts:263 to 270.

No wrong role label is shown there now. The score still uses the slot, so the text and the badge can disagree. Kyle Monangai (Out, slot 2) against Bijan Robinson (Out, slot 5): both cells say "Listed as out", yet Monangai is scored above Robinson and gets the "Best" badge. Lamar Jackson (IR, slot 2) beats a healthy third quarterback with "On injured reserve" marked "Best". The note "Depth chart slot 5" is true and can stay.

Is slot scoring right? For This week it does little harm, since an unavailable player should lose. For Dynasty (weight 0.03) and Win now (0.08) it is wrong: it scores the displaced slot as the role, and the Health row already counts the injury.

Fix, which changes scores and so needs the owner's approval: give the row no weight for an unavailable player, the same way an uncharted player is handled.
```ts
const playingRole = (s: MetricSide) =>
  notPlayingWords(s.player.injuryStatus) ? null : s.player.depthRole;
share: (a, b) => shareHigh(roleWeight(playingRole(a)), roleWeight(playingRole(b))),
scalar: (s) => roleWeight(playingRole(s)),
```
This does not need to hold the push.

### 3. LOW. The strip sentence reads badly for a team defense
components/player-profile/ranker-strip.tsx:17.

A team defense is stored with a last name such as "Cardinals" or "49ers", so its profile says "Think Cardinals belongs higher or lower?". There are 32 of these. The old link was also shown there, so the show condition is right.

Fix: when player.position is "DEF", write "Think the Cardinals belong higher or lower?". Pass a flag from overview-tab.tsx:267 and add one test.

### 4. LOW. Nothing fails if a page stops passing the status
components/player-profile/player-hero.tsx:31, depth-chart-card.tsx:19, app/players/[slug]/page.tsx:398, overview-tab.tsx:286, defender-tabs.tsx:199.

roleStatus and viewedStatus are optional with a null default, and the tests hand them to the components directly. If one of the three callers dropped the prop, the chip would vanish with no type error and no failing test.

Fix: make both props required (`string | null`, no default). Typecheck then guards every caller.

### 5. LOW. Two header comments are out of date
components/player-profile/depth-chart-card.tsx:4 says every player is tagged with a role. player-hero.tsx:4 lists only "depth-role tags". Fix: say a player who is not playing shows a status in place of the role.

## Confirmed

- Robinson, live data: ATL, slot 5, status Out. His row shows "Out" and no role. The section header and page header show "Listed as out". The room stays Brian Robinson Jr., Khalil Herbert, Jam Miller, Trey Sermon (IR, no role), Bijan Robinson.
- No depth chart history: no column or table in the public schema holds one, and none of 3,000 rows each of market snapshots, weekly projections and weekly stats has a depth chart field in its metadata. The slot is only on players.metadata.sleeper. Status alone is correct.
- Statuses: Out, IR, PUP, NA, Sus, COV and DNR count as unavailable. Questionable, Doubtful, null and unknown count as available. Every status stored today for a player with a team is covered. No existing helper covered Out with the reserve lists, so building on LONG_TERM_INJURY_STATUSES and injuryWords is right, not a second rule.
- Readers of the role: depthRoleLabel is read only by lib/player-profile.ts and lib/beacon-breakdown.ts, and the second reaches a reader only through the Opportunity row. Page metadata and structured data hold no role. The search of app, components and lib found no role in the summary, sitemap, OG images or AI text.
- FAAB uses the slot for "the man behind him on the depth chart". It shows no role label and is outside this piece.
- Healthy labels and the list order are unchanged. An uncharted player still gets no chip.
- Failed read: the panel still says it could not load, and the existing tests pass.
- Cache: the key is now player-depth-chart-v2, so no old object without viewedStatus, or with an old label, reaches the new code. The nightly player sync still clears it by tag. The page header reads the player row, not this cache.
- Last names from live rows: "St. Brown", "Robinson Jr.", "Walker III". No player with a team lacks a last name, and a missing one falls back to the last word of the full name.
- Pronouns: no "him" or "his" in the new text a reader sees.
- Strip: one link, one tab stop, name starts with "Beacon Ranker" (the product name used across the site), same target, shown on every offensive overview as before. Taller than 44 px, visible focus, theme tokens only, rules above and below, square, no gradient, stacks below 640 px with nothing hidden.
- Accessibility: no heading added, the status is words and not color alone, each chip is one text node.
- Copy: ASCII, American English, matches the approved wording.
- Tests: they check the row, both chips, the order, the available statuses and the strip's full name, and would fail on the old behavior. The strip's "always shown" test matches source text and indentation, so a reformat would break it. That is acceptable.

## Checks run

- npm run typecheck: clean. It covers the whole tree, including the two unrelated changed files.
- eslint on the changed files and components/player-profile: clean.
- Tests for components/player-profile, lib/player-profile, lib/injury-reserve, lib/breakdown and app/players: 31 files, 361 passed.

## Not checked

- The running site, a screen reader, npm run build and the full suite. The chip widths were measured on a test page. The 136 px column is worked out from the classes.
- Day and night contrast was not measured. The chips and strip use existing token pairs.
