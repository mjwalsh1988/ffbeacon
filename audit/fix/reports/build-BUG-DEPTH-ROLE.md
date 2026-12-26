Build report: BUG-DEPTH-ROLE (with the Beacon Ranker strip added by the owner)

Nothing committed or staged. No database writes, no migration, no database step.

Depth chart history

We store no history. information_schema has no depth chart column or table. The slot is only
in players.metadata.sleeper.depth_chart_order, which each sync overwrites. The stored data of
the market snapshots, weekly projections and weekly stats (sampled for Bijan Robinson) has no
depth chart field. So the "no history" case applies: an unavailable player shows his status
and no role. Live data confirmed the case: Robinson is slot 5 with status Out.

What "not playing" means

notPlayingWords in lib/injury-reserve.ts: Out, or any status in the existing
LONG_TERM_INJURY_STATUSES (IR, PUP, NA, Sus, COV, DNR). The words come from the existing
injuryWords. No single shared helper covered Out and the reserve lists together, so this one
composes the two existing pieces. Questionable, Doubtful, no status and unknown statuses
count as available. SUSPENDED is not included: the stored value is Sus.

What changed

- lib/player-profile.ts: an unavailable player gets no role from his slot, in every row.
  The viewed player gets a status in place of the role (header and section chip), only where
  a role chip would have appeared. depthRoleForPlayer is now depthChipForPlayer.
- components/player-profile/depth-chart-card.tsx: the status chip and the new line under the
  section heading. The order of the list is unchanged.
- components/player-profile/player-hero.tsx, app/players/[slug]/page.tsx,
  overview-tab.tsx, defender-tabs.tsx: pass the status through (offense and defense).
- lib/player-profile-cache.ts: depth chart cache key is now v2, so day-old entries with the
  old labels are not served.
- lib/breakdown/metrics.ts: the comparison tool's Opportunity row shows the status in place
  of the role for an unavailable player. The scoring is unchanged (see follow-ups).
- components/player-profile/ranker-strip.tsx (new), overview-tab.tsx: the bare "Rank him
  yourself" link is now one full-width link with a rule above and below, stacked on narrow
  screens. Same target (/tools/custom-rankings, which had no query parameters). The old link
  had no show conditions, and the strip has none. The community rank link stays above it.

The role label is not used in the summary sentence, metadata, structured data, the OG image
or AI text (searched; nothing to change).

Text for the owner to see

- "Current depth chart. The order changes while a player is out."
- Chip in place of the role (existing wording): "Listed as out", "On injured reserve",
  "On the physically unable to perform list", "Suspended", "Not on the active roster",
  "On the COVID list". The same words appear in the comparison tool's Opportunity row.
- Strip label: "Beacon Ranker" (shown in capitals)
- Strip sentence: "Think <Player last name> belongs higher or lower? Build your own rankings
  and see how they compare."
- Strip action: "Start your rankings"

Tests and checks

- New: components/player-profile/depth-role.test.tsx (unavailable 5th running back, healthy
  5th, Questionable, Doubtful and unknown statuses, other rows, the new line, the comparison
  row) and ranker-strip.test.tsx (one link, full name, old text gone, always shown).
- "Without history" is the only case that exists, so there is no with-history test.
- npm run typecheck: passed.
- eslint on the changed files, app/players and components/player-profile: clean.
- Tests for components/player-profile, lib/player-profile, app/players: 21 files, 159 passed.
  A wider run including lib/breakdown, lib/faab, lib/league-relay and who-should-i-start
  passed all but one new assertion, which was wrong (it counted the healthy 3rd back's
  "Depth Piece") and was corrected before the narrower rerun.
- The existing failed-read tests for the depth chart still pass.

Not checked

Full test suite, npm run build, browser, screen reader, 360 px layout, day and night
contrast. No review sub-agents were run.

Follow-ups

- Other teammates keep their slot labels, as asked. While Robinson is out the Falcons list
  still labels the third back "Depth Piece" and the first "Starter".
- The comparison tool still scores Opportunity from the slot, so an unavailable starter is
  weighed as a Depth Piece there. Its note also still says "Depth chart slot 5". Changing
  the scoring changes verdicts, so it needs the owner's decision.
- Other links to the builder, left alone: app/guides/fantasy-football-draft-guide,
  app/my-beacon/rankings (two, plus the board page), app/rankings, app/rankings/community
  (two). The "Rank him yourself" wording appears nowhere else.

## Review fixes

Findings from review-BUG-DEPTH-ROLE.md:

1. MEDIUM, chip too wide on a phone: fixed. Both status chips now wrap (header: max-w-full
   whitespace-normal leading-tight; section: max-w-[calc(100vw-2*var(--page-pad))]
   whitespace-normal leading-tight). A test checks both chips with the PUP wording. The
   360 px check of an IR and a PUP player in a browser was not done.
2. LOW, comparison tool can mark an unavailable player "Best" on the slot: not changed, by
   ruling (scoring is an owner decision for a later round). The tool shows no role label for
   an unavailable player; the cell shows his status.
3. LOW, team defense grammar: fixed. New sentence for a defense: "Think the <name> belong
   higher or lower? Build your own rankings and see how they compare." One test added.
4. LOW, optional status props: roleStatus and viewedStatus are now required, so typecheck
   fails if a caller drops one.
5. LOW, stale header comments in depth-chart-card.tsx and player-hero.tsx: corrected.

Checks after the fixes: npm run typecheck passed; eslint on the changed files clean; tests
for components/player-profile, lib/player-profile, lib/injury-reserve, lib/breakdown and
app/players: 31 files, 363 passed.
