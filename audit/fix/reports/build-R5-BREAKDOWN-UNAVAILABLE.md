R5-BREAKDOWN-UNAVAILABLE: a player who is not playing is no longer scored on his depth slot

Built as item 1 of investigate-R5-MISC.md, with no departure. No migration.

What changed
- lib/breakdown/metrics.ts: new scoredRole(), null when notPlayingWords() (lib/injury-reserve.ts,
  the BUGFIX-DEPTH-ROLE rule) reports the player is not playing: Out, IR, PUP, NA, DNR, Sus, COV.
  The Opportunity row's share and scalar read it, in all three views. Display, note, leftOut
  and weights are unchanged. Questionable and Doubtful keep their role.
- Effect: in a pair with such a player the Opportunity row is not scored and its weight is
  shared among the other rows. In a group of three or more he has no Opportunity score and no
  Best badge on it, and the others are still compared with each other.

Visitor-facing sentences: none added or changed.

Cache keys: none. lib/beacon-breakdown.ts has no unstable_cache and no score is stored. The
share image (app/api/og/breakdown, not touched) has its own HTTP cache (s-maxage up to 1 hour,
stale-while-revalidate 1 day), so an already cached picture ages out by itself.

Tests
- lib/breakdown/edge.test.ts, behavior change the design asks for. The test "still scores both
  rows for a player who is not pending" expected Health AND Opportunity to be scored for a
  player listed Out. It is now "scores Health but not the depth slot for a player who is out and
  not pending": Health scored as before (share 0.05 / 1.05), Opportunity has share null, weight 0,
  winner "na", cells "Listed as out" and "Starter".
- edge.test.ts: added a three player group test in each view (IR player has no Opportunity
  contribution, healthy starter is Best).
- metrics.test.ts: added the seven not-playing statuses (not scored in any view) and
  Questionable, Doubtful and no status (still scored).
- npx vitest run lib/breakdown lib/start-sit app/tools/who-should-i-start
  components/player-profile/depth-role.test.tsx: 48 files, 642 tests passed.
- npx tsc --noEmit -p . clean. eslint on the three changed files clean.

Before and after on real data (read-only, 2026-12-30)
Method: the real loadBreakdown loader with the service client, format dynasty-ppr-std, source
ffbeacon (the site default), no connected league. Each pair was scored twice, once with the old
Opportunity share and scalar swapped back in and once with the new ones. The figure is the
player's composite out of 100. The same format was used for all three views.
96 unavailable players in the top 450 ranks have a role label; 87 of them sit below the
Starter slot. The 12 highest ranked of those 87 were each paired with a healthy starter at
the same position.

Unavailable player, then his healthy partner: Dynasty / Win Now / This Week (old -> new)

- Puka Nacua (WR, IR, Dart Throw): 43.8->44.8 / 30.8->32.6 / 14.1->15.3
  Malik Nabers: 56.2->55.2 / 69.2->67.4 / 85.9->84.7
- De'Von Achane (RB, IR, Depth Piece): 47.2->48.0 / 26.4->26.9 / 13.2->12.2
  Chuba Hubbard: 52.8->52.0 / 73.6->73.1 / 86.8->87.8
- Drake Maye (QB, Out, Dart Throw): 47.6->48.7 / 40.4->42.9 / 15.0->16.3
  Caleb Williams: 52.4->51.3 / 59.6->57.1 / 85.0->83.7
- Lamar Jackson (QB, IR, Backup): 35.6->35.7 / 29.8->29.6 / 16.7->14.4
  C.J. Stroud: 64.4->64.3 / 70.2->70.4 / 83.3->85.6
- Bucky Irving (RB, Out, Depth Piece): 44.9->45.5 / 34.8->35.9 / 16.4->15.9
  Quinshon Judkins: 55.1->54.5 / 65.2->64.1 / 83.6->84.1
- Jadarian Price (RB, IR, Depth Piece): 52.5->53.4 / 28.1->28.7 / 15.1->14.4
  Tony Pollard: 47.5->46.6 / 71.9->71.3 / 84.9->85.6
- Michael Wilson (WR, IR, Dart Throw): 40.7->41.6 / 30.3->32.1 / 12.5->13.3
  Antonio Williams: 59.3->58.4 / 69.7->67.9 / 87.5->86.7
- Kyle Monangai (RB, Out, Depth Piece): 55.2->56.2 / 32.0->32.9 / 16.0->15.5
  Jaylen Warren: 44.8->43.8 / 68.0->67.1 / 84.0->84.5
- A.J. Brown (WR, IR, Dart Throw): 36.7->37.5 / 28.1->29.7 / 12.3->13.2
  Rashee Rice: 63.3->62.5 / 71.9->70.3 / 87.7->86.8
- Saquon Barkley (RB, IR, Depth Piece): 34.7->35.1 / 29.7->30.4 / 13.7->12.8
  Braelon Allen: 65.3->64.9 / 70.3->69.6 / 86.3->87.2
- Tucker Kraft (TE, IR, Dart Throw): 52.6->53.8 / 29.0->30.7 / 11.4->12.1
  T.J. Hockenson: 47.4->46.2 / 71.0->69.3 / 88.6->87.9
- Jaxson Dart (QB, IR, Dart Throw): 52.7->54.0 / 28.1->29.7 / 14.4->15.6
  Jared Goff: 47.3->46.0 / 71.9->70.3 / 85.6->84.4

Available players compared with each other (six pairs): no figure moved in any view.
Dynasty / Win Now / This Week, identical old and new
- Josh Allen 56.1 / 56.0 / 50.5, Joe Burrow 43.9 / 44.0 / 49.5
- Kenneth Walker III 50.6 / 57.3 / 53.2, Ashton Jeanty 49.4 / 42.7 / 46.8
- James Cook III 48.2 / 60.6 / 55.6, Jeremiyah Love 51.8 / 39.4 / 44.4
- Jaxon Smith-Njigba 56.3 / 55.6 / 52.3, Ja'Marr Chase 43.7 / 44.4 / 47.7
- Justin Jefferson 49.8 / 47.4 / 47.5, Amon-Ra St. Brown 50.2 / 52.6 / 52.5
- Brock Bowers 59.9 / 53.1 / 52.2, Trey McBride 40.1 / 46.9 / 47.8

Reading the table
- A healthy player's figure does move when the comparison includes an unavailable one. The
  two figures of a pair total 100, and the row drops out for both. Nothing moves when everyone
  compared is available (a group that includes an unavailable player changes the same way).
- The 12 pairs above are a sample: in them figures move by at most 2.5 points and one label
  changed (Maye v Williams in Dynasty, Slight Edge to Toss-Up). The wider effect is larger. The
  review scored all 2,227 same-position pairs of one unavailable and one available player in the
  top 200: Dynasty moves up to 2 points and the unavailable player newly leads 35 pairs; Win Now
  moves up to 8 points and he newly leads 3 pairs (Drake Maye against Herbert, Darnold and
  Richardson); This Week moves up to 8 points with no label or leader change.
- A few unavailable players now score slightly lower (mostly This Week): the old Opportunity
  share, small as it was, sat above their score on the other rows, so dropping it lowers them.

Owner decision
The investigation listed a possible owner question (BUGFIX-DEPTH-ROLE left this as an owner
decision). It was built here because the task and ROUND5-COMMON say the decisions are made.

Noticed, not fixed
- Teammates of an unavailable player are still labeled and scored on their current slot
  (already recorded under BUGFIX-DEPTH-ROLE).

DATABASE STEP: none. DASHBOARD STEP: none.

Review fixes (review-R5-BREAKDOWN-UNAVAILABLE.md findings 1, 3 and 4)
- 1: lib/breakdown/metrics.ts comment above scoredRole now says a displaced slot cannot be told
  from a real one and that some not-playing players still hold the Starter slot. Rule unchanged.
- 2: no code change. The effect statement above is corrected with the reviewer figures.
- 3: app/tools/who-should-i-start/breakdown-table.tsx. In a group where Opportunity counts for
  others, the unavailable player cell reads "Context only", with ", not counted toward the
  verdict" for screen readers, in the wide table and the phone layout. These are the words the
  row header already uses in two-player views; no new sentence. A pair shows them on the row
  header only, as before.
- 4: edge.test.ts covers a pending player listed Out in Dynasty and Win Now.
  breakdown-table.test.tsx covers the new cell words.
- 48 test files, 646 tests passed. tsc and eslint clean. Not checked in a browser or with a
  screen reader.
