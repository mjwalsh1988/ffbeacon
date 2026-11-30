# Rookie Class Rankings: build plan

Status: PLAN ONLY, not built. Written 2026-11-13 and revised the same day
with the owner's answers (revision 2). Section 1 is final. The builder makes
no product decisions: every choice below is fixed, and where the code
disagrees with a path or line number in this file, the code wins and the
builder notes the difference in handoff.md.

Task prefix: RC-T001 and up.
Public route: /rankings/rookies and /rankings/rookies/[year].
Admin route: /admin/rookie-class.
Code home: lib/rookie-class/, components/rookie-class/, app/rankings/rookies/.

What changed in revision 2 (all from the owner's review):

- KeepTradeCut is a ranking input, which also brings a TE premium view.
- Writeups are written and published by the model automatically. No approval
  step. The editorial policy page is not touched.
- The public page does not name outside sources or show their weights.
- Classes freeze after their first NFL season ends and are never read or
  written again.
- The real draft pick shows round, pick in round and overall number.
- Class strength is automatic and ships at launch.
- Pick prices are a small, quiet section.
- "Your picks" has a league switcher and an all-leagues view, color coded.
- A declaration tracker ships at launch.
- Board change emails ship in this build.
- The owner's first name links to /about in a new tab.
- The build runs without the CollegeFootballData key and ends with a
  reminder to the owner (section 24A).
- Defensive prospects, prospect pages and a mock draft tool are later work.

## 0. Build agent protocol

- Read CLAUDE.md first. Read .env.local variable names only.
- Work the tasks in section 23 in order. One task is one atomic change.
- After every task: add a progress.md entry (format in section 23), update
  handoff.md.
- Gate before the final commit, in order: npm run typecheck, npm run lint
  (0 errors, 0 warnings), npm test, npm run build.
- Migrations go through the Supabase MCP apply_migration, are saved as the
  next numbered file in supabase/migrations/ (0379 was next on 2026-11-13,
  confirm), then types are regenerated into lib/database.types.ts.
- After each table migration: confirm pg_policies and test anon and
  authenticated reads and writes inside a begin/rollback.
- ASCII punctuation everywhere. American English. No AI attribution in the
  commit. Commit on the current branch.
- After the build: review sub-agents for implementation, accessibility and
  security, fix what they find, then the device pass in section 23A.
- Add a row for this plan to docs/README.md at RC-T001, and move this file to
  docs/completed/rookie-class/ at the last task.
- Do not copy scouting text, grades or analysis prose from any outside source
  onto the page or into a model prompt. Ranks, measurements and statistics
  only.
- Do not edit app/editorial-policy/page.tsx (D2).
- CFBD_API_KEY will not exist during the build (D10). Everything that needs
  it is built against saved fixtures and must skip cleanly without the key.
- The final message of the build session must include the reminder in
  section 24A.

## 1. Owner decisions (final, 2026-11-13)

- D1 KeepTradeCut is a ranking input. The site already reads KeepTradeCut
  for player values (lib/sync-ktc.ts), and the owner accepts the same
  footing here. Its adapter is built and enabled (5.1).
- D2 Writeups are written by a language model from our own structured facts
  and published automatically when they pass the grounding check (section
  11). The owner does not approve each one. He can edit or lock any writeup
  in admin. The editorial policy page is left exactly as it is.
- D3 The owner's board is named "Michael's Board" (setting
  rc_owner_board_name). Wherever the board name is shown as a heading, the
  word "Michael" is a link to /about that opens in a new tab (18A.7).
- D4 The visual direction in section 18A is approved and locked. It is
  meant to differ from the rest of the site.
- D5 Defensive prospects (IDP) are later work (phase 5). Nothing defensive
  is read, stored or ranked in this build. The schema leaves room.
- D6 Formats offered: superflex, 1QB and superflex TE premium. The TE
  premium view exists because KeepTradeCut provides a TE premium order. If
  RC-T018 finds that order identical to superflex, TE premium is switched
  off (rc_tep_enabled = false) and the builder reports it.
- D7 URL: /rankings/rookies always shows the current class.
  /rankings/rookies/[year] shows any other class. The current class year URL
  redirects (307) to /rankings/rookies.
- D8 Rollover: a class is current until September 1 of its own year (the
  same rule as upcomingRookieClass in lib/guides/rookie-draft-data.ts), and
  the next class takes over only if it has at least 24 listed prospects.
  Otherwise the old class stays current.
- D9 No player photos and no school logos. Nothing we can license.
- D10 The owner creates the free CollegeFootballData key after the build.
  The build does not wait for it. Until the key is set, college statistics
  and writeups are absent and the page says "No statistics yet".
- D11 The owner ranks superflex first. 1QB and TE premium owner boards are
  optional. A view with no published owner board says "Michael has not
  published a {format} board for this class" and never shows a copy of
  another board.
- D12 A page for each prospect (/rankings/rookies/[year]/[slug]) is later
  work (phase 5), to be decided after the owner sees how the page performs.
- D13 The model runs from a daily cron with a hard cap per run (section
  11.2). It never runs for a frozen class.
- D14 FantasyPros stays in as a ranking input.
- D15 The public page never names an outside ranking source, its weight or
  when it was read. It says how many sources rank a player and the range.
  Source names, weights and run results are admin only.
- D16 A class freezes after its first NFL season ends (section 7.1). After
  that no job reads or writes it.
- D17 Signed-in readers can turn on an email that is sent when the board
  changes, at most once a day (section 14A).

## 2. What it is

One page per incoming NFL rookie class, live before the NFL draft. It lists
the college players who matter for fantasy football, ranks them by a
consensus built from outside boards, shows each player's college career, and
carries the owner's own board with his comments. The newest class is shown
first. Older classes stay reachable as an archive, and after the draft each
class gains the real pick, the NFL team and what the player is worth.

Search demand (Google Keyword Planner, US, monthly average, read 2026-11-13;
a free account shows ranges only):

| Keyword | Range |
| --- | --- |
| dynasty rookie rankings | 10K to 100K |
| 2026 dynasty rookie rankings | 10K to 100K |
| 2027 nfl draft prospects | 10K to 100K |
| 2027 nfl mock draft | 10K to 100K |
| 2027 dynasty rookie rankings | 1K to 10K |
| 2027 dynasty rookie mock draft | 1K to 10K |
| dynasty rookie mock draft | 1K to 10K |
| fantasy football rookie rankings | 1K to 10K |
| devy rankings | 1K to 10K |
| 2027 qb class | 1K to 10K |
| 2027 nfl draft big board | 1K to 10K |
| 2027 rookie rankings | 100 to 1K |
| 2028 dynasty rookie rankings | 100 to 1K |
| superflex rookie rankings | 100 to 1K |
| dynasty rookie tiers | 100 to 1K |
| dynasty rookie sleepers | 100 to 1K |
| dynasty idp rookie rankings | 100 to 1K |
| dynasty rookie adp | 100 to 1K |
| jeremiah smith draft year, arch manning draft year | 100 to 1K each |

The year-stamped head term moves to 10K to 100K in season (the 2026 term is
there now), so the title and h1 carry the class year while the URL does not.

Competitor gaps this page fills: no competitor keeps one URL per class with
an archive, none charts rank movement, none tracks who has declared, one
publishes its board as an image, most hide everything past the top 10 behind
a signup.

## 3. Vocabulary (locked)

- class, class year: the NFL draft year a prospect enters (2027 class).
- prospect: a college player we track. Becomes a "player" once linked to a
  players row.
- listed: a prospect shown on the public board (fantasy relevant).
- board source: an outside ranking we read (table prospect_rank_sources).
  Kind "draft board" (NFL draft order) or "fantasy board" (fantasy order).
  Admin vocabulary only (D15).
- consensus: our computed order. Public name: "Consensus".
- lens: 1qb, sflex or tep. Maps to format slugs in section 6.
- owner board: the owner's published order and comments. Public name from
  rc_owner_board_name.
- dossier: the expanded panel for one prospect.
- agreement ruler: the strip that plots every source's rank, the consensus
  and the owner's rank for one prospect (18A.5).
- phase: early, declared, drafted, archived, frozen (section 7).
- Never write "devy" as a product name. It may appear in FAQ copy and
  keywords.
- "WAR" is not used anywhere in this feature.

## 4. Precedents the builder copies

- Page shell, metadata, JSON-LD, FAQ: app/guides/dynasty-rookie-draft/page.tsx.
- Cached data loader with settle(): lib/guides/rookie-draft-data.ts.
- Charts: components/chart-kit.tsx (ChartFigure, DataTable, makeScale,
  linePath). No chart library is added.
- Source sync triple (lib/sync-x.ts, scripts/sync-x.ts,
  app/api/cron/sync-x/route.ts): lib/sync-dynastyprocess.ts and its route.
- KeepTradeCut page reading: lib/ktc-page.ts (extractKtcPlayers, both page
  layouts), lib/sync-ktc.ts (request headers and pacing), lib/ktc-tep.ts
  (TE premium fields).
- Cron registration: CRON_JOBS in lib/cron-runs.ts, vercel.json,
  lib/cron-schedule-sync.test.ts, lib/derived-tables-scheduled.test.ts.
- Admin page with save action: app/admin/long-shot/ (requireAdmin, zod
  validation, createAdminClient, revalidatePath).
- Settings in beacon_settings with an admin form: lib/brief-desk/settings.ts,
  components/admin/settings-form-kit.tsx, components/admin/ai-model-field.tsx.
- Drag and keyboard reorder: app/my-beacon/rankings/[boardId]/board-editor.tsx
  and the accessibility rules in
  docs/completed/ranking-boards/board-builder-plan.md lines 460 to 470.
- Model call: runStructuredCall in lib/beacon-brief/ai.ts.
- Email: lib/email/layout.ts (buildBrandedEmail, esc, the standard header
  and footer), lib/email/send.ts (sendEmail, EMAIL_FROM), and
  lib/email/guide-emails.ts as the shape of a feature email module.
- A reader's synced leagues: lib/league-switcher-data.ts
  (loadUserOtherLeagues). Picks a roster holds: PickAsset and
  rosters.draft_pick_assets (lib/league-pulse.ts lines 1905 to 1915 and
  buildRosterPicks at 2014). Early, mid or late for a pick with no slot:
  buildPickPositionResolver in lib/league-pick-position.ts.
- Copy link: components/copy-link-button.tsx, components/share-strip.tsx.
- Share image: app/api/og/guide/[slug]/route.tsx, lib/og/brand.tsx.
- Literal route beside a dynamic one: app/rankings/idp.
- Paged reads: lib/supabase/fetch-all.ts.
- Time: lib/datetime.ts. Cache tags: lib/cache-tags.ts.

## 5. Outside sources (verified 2026-11-13)

None of the ranking sources is a licensed API. All are undocumented JSON or
HTML and can change without notice, so every adapter has a canary and a
failure keeps yesterday's rows (section 9.6).

### 5.1 Board sources

| slug | display_name | kind | lenses | weight | Access |
| --- | --- | --- | --- | --- | --- |
| espn | ESPN | draft board | none | 1.0 | JSON |
| pff | PFF | draft board | none | 1.0 | JSON |
| tankathon | Tankathon | draft board | none | 1.0 | HTML |
| drafttek | Drafttek | draft board | none | 1.0 | HTML, seeded disabled |
| ktc | KTC | fantasy board | 1qb, sflex, tep | 2.0 | JSON in HTML |
| fantasypros_devy | FantasyPros | fantasy board | 1qb, sflex | 2.0 | JSON in HTML |
| fantasypros_rookie | FantasyPros Rookie ECR | fantasy board | 1qb, sflex | 2.0 | CSV |
| league_drafts | FF Beacon rookie drafts | fantasy board | 1qb, sflex | 3.0 | our tables |

display_name is used in admin only (D15).

Endpoints and fields:

- espn: GET
  https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/seasons/{year}/draft/athletes?limit=1000
  returns { count, items: [{ $ref }] }. Each $ref is fetched (concurrency 4).
  Fields used: id, fullName, height (inches), weight, position.abbreviation,
  attributes (overall rank, position rank), athlete.$ref (the college athlete
  id is the last path segment). 2027 had 50 athletes, 2026 had 689, 2028 had
  0. Canary: count >= 20 for the current class.
- pff: GET https://www.pff.com/api/college/big_board?season={year}&version=4
  Fields used: pff_rank, position (HB, ED, DI naming), class, height, weight,
  age, college, current_eligible_year. 328 players for 2027. RC-T011 confirms
  whether current_eligible_year equals the draft year. If it does not, class
  membership for pff comes from the season parameter alone. Canary: 100 rows
  or more.
- tankathon: GET https://www.tankathon.com/nfl/big-board, server-rendered.
  Rows are div.mock-row with data-pos, rank, name, school. The page heading
  carries the draft year ("2027 NFL Draft Big Board"). Parse the year from
  the heading and skip the run if it is not a tracked class. Canary: 60 rows
  or more.
- drafttek: adapter built, row seeded with is_enabled = false.
- ktc: GET https://keeptradecut.com/devy-rankings, one request per day,
  sent with the headers and pacing lib/sync-ktc.ts uses. The player list is
  read with extractKtcPlayers from lib/ktc-page.ts. If the devy page keeps
  its list under a different element id, extend lib/ktc-page.ts to read it
  (never a second parser). Fields expected, confirmed against a saved
  fixture at RC-T018: playerName, position, team (the school), draftYear,
  age, oneQBValues and superflexValues, each with value and rank and a TE
  premium variant read the way lib/ktc-tep.ts reads it. Rows are grouped by
  draftYear. For a class and lens, order the class's offensive players by
  that lens's value, descending, ties by the page's rank. That order is the
  source's overall_rank. A ktc row for a tracked class with no match creates
  a prospect (it carries the class year). Canary: 100 rows or more in total
  and 20 or more for the current class. At RC-T018 compare the tep order to
  the sflex order for the current class: if the top 50 are identical, set
  rc_tep_enabled false.
- fantasypros_devy: GET
  https://www.fantasypros.com/nfl/rankings/devy-overall.php (1qb) and
  devy-superflex.php (sflex). Data is the JSON assigned to "var ecrData" in
  the HTML. Fields: player_name, player_position_id, rank_ecr, pos_rank,
  tier, player_age, player_team_id (school). No class year: rows are matched
  only to prospects that already exist (section 9.3). Honor crawl-delay 5:
  one request per lens per day with 6 seconds between. Canary: 100 rows or
  more.
- fantasypros_rookie: the DynastyProcess open file
  https://raw.githubusercontent.com/dynastyprocess/data/master/files/db_fpecr_latest.csv
  already read by lib/sync-rookie-adp.ts. Reuse its fetch and page_type
  handling for the dynasty rookie pages (1QB and superflex). It flips to the
  new class around January to February. Active for a class only when at least
  60 percent of its names match prospects of that class.
- league_drafts: our own draft_market_adp rows with player_pool = 'rookies'
  for the class season, read through the existing loader in
  lib/guides/rookie-draft-data.ts. Active after the NFL draft once
  MIN_DRAFTS_FOR_BOARD (20) is met. Requires prospects linked to players.

Requests send the User-Agent the existing syncs send. No request carries any
personal data.

### 5.2 College data: CollegeFootballData (CFBD)

- Base https://api.collegefootballdata.com. Header "Authorization: Bearer
  {CFBD_API_KEY}". Free tier 1,000 calls a month. GET /info returns
  remainingCalls.
- No key during the build (D10). lib/rookie-class/cfbd.ts returns a typed
  "not configured" result when CFBD_API_KEY is unset. The weekly job then
  records a successful run with the note "CFBD_API_KEY not set, skipped" and
  writes nothing. Parsers are tested against fixtures the builder writes
  from the documented response shapes at
  https://api.collegefootballdata.com (the public API docs need no key).
- Calls used, one per season S unless noted:
  - /stats/player/season?year=S (season, playerId, player, position, team,
    conference, category, statType, stat). If one call does not return all
    of FBS, call once per category (passing, rushing, receiving).
  - /stats/season?year=S (team totals, for share of team production).
  - /records?year=S (team wins and losses).
  - /coaches?year=S (head coach per team and season).
  - /games?year=S&seasonType=postseason (bowl and playoff results).
  - /recruiting/players?year=Y for Y = class_year - 4 and class_year - 3
    (stars, rating, ranking, athleteId, school, hometown).
- Budget: the weekly run for one class covers seasons class_year - 4 through
  class_year - 1. Completed seasons are fetched once and never again (stored
  in rookie_class_source_cache, section 15.10). Only the live season is
  refetched. Ceiling 30 calls per run. The run reads /info first and stops
  with a thrown error if remainingCalls is under 100.
- No awards endpoint exists. Honors are section 12.

### 5.3 Bio fallback

ESPN college athlete (no key):
https://sports.core.api.espn.com/v2/sports/football/leagues/college-football/athletes/{id}
gives birthPlace, experience.displayValue (Freshman to Senior), jersey.
Fetched once per new prospect that has an espn id. The headshot field is
ignored (D9).

### 5.4 Draft picks and after the draft

- Live picks: from nfl_draft_start on, the daily job reads
  https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/seasons/{year}/draft/rounds
  (not fetched on 2026-11-13: RC-T064 confirms the shape against the 2026
  draft). Wanted per pick: round, pick in round, overall pick, team, athlete
  id. Matched to prospects by external_ids.espn.
- Fallback and final check: the nflverse open file
  https://github.com/nflverse/nflverse-data/releases/download/draft_picks/draft_picks.csv
  (season, round, pick = overall number, team, player name, position,
  college). Pick in round is the pick's position inside its round when the
  round's picks are ordered by overall number. If the ESPN shape cannot be
  confirmed, this file is the only pick source.
- history_players (nflverse, synced monthly by /api/cron/long-shot-history)
  supplies sleeper_id for linking.
- DynastyProcess db_playerids.csv maps espn_id to sleeper_id.
- Linking order in section 9.7.

## 6. Lens and format mapping

The reader's format is resolved with resolveFormatSlug (lib/preferences.ts),
then mapped to a lens:

| Reader format slug | Lens |
| --- | --- |
| contains sflex and tep, and rc_tep_enabled | tep |
| contains sflex | sflex |
| anything else | 1qb |

- The tep lens means superflex TE premium. A 1QB TE premium format maps to
  1qb.
- The page's own toggle writes ?format= with the format slug for the lens,
  so the existing preference chain keeps working: dynasty-ppr-sflex,
  dynasty-ppr-std, and for tep the registry's dynasty PPR superflex TE
  premium slug (formatSlugForLens looks it up from the format list, never a
  hardcoded string, and the tep toggle is not rendered if no such format
  exists).
- The value source chooser does not change the consensus. It applies only to
  the pick price line (section 10.7) and the "Worth now" column on archived
  classes, both resolved with resolveSourceForFormat. The page says which
  value source those figures use by display_name (a value source, not a
  board source, so D15 does not apply).
- Module: lib/rookie-class/lens.ts exports
  type RookieLens = "1qb" | "sflex" | "tep";
  lensForFormat(formatSlug: string, tepEnabled: boolean): RookieLens;
  formatSlugForLens(lens: RookieLens, formats: FormatRow[]): string | null.

## 7. Class lifecycle

Stored in rookie_classes.phase, advanced by the daily sync from dates:

| Phase | Starts | Page shows | Jobs that touch the class |
| --- | --- | --- | --- |
| early | class row created | consensus, college careers, projected round, declaration tracker | all |
| declared | declaration_deadline passes | the same, with declared status settled | all |
| drafted | day after nfl_draft_end | NFL team and pick replace the projection; league_drafts input turns on | all except college |
| archived | September 1 of class_year | final board beside pick and worth now | daily job: player linking only |
| frozen | freeze_on | the same, with worth fixed at the freeze | none, ever |

- Dates live on the rookie_classes row and are edited in admin. Seed for
  2027: declaration_deadline 2027-01-13 (tentative, the owner confirms),
  combine_start 2027-03-01, nfl_draft_start 2027-04-29, nfl_draft_end
  2027-05-01, freeze_on 2028-02-15.
- A prospect who returns to school is moved to the next class (section
  9.8).
- The pre-draft consensus is frozen at 23:59 Eastern on the day before
  nfl_draft_start: that day's prospect_consensus rows are flagged
  is_final_predraft = true and are what the archive shows as "pre-draft
  rank".
- A real pick is shown as soon as it is known, from nfl_draft_start on,
  even though the phase changes only after the draft ends.
- Current class: lib/rookie-class/current.ts exports
  currentRookieClass(now, classes): number. Candidate = year(now) if now is
  before September 1 Eastern, else year(now) + 1. If the candidate has fewer
  than 24 listed prospects, return the newest class that has at least 24.
- Tracked classes (the only classes any job selects): phase early,
  declared or drafted, limited to the current class and current + 1, plus
  classes in phase archived for player linking. The daily sync creates the
  current + 1 row when espn returns count > 0 for that year. One function,
  trackedClasses(classes, now) in lib/rookie-class/current.ts, is the only
  place this is decided, and it never returns a frozen class.

### 7.1 Freeze (D16)

freeze_on defaults to February 15 of class_year + 1, which is after the
Super Bowl that ends the class's first NFL season. On the first daily run
on or after freeze_on, runRookieClassFreeze(supabase, classYear) in
lib/rookie-class/freeze.ts does this once:

1. Worth snapshot: for every linked prospect, every active value source and
   each format that source supports, write the player's current value to
   prospect_final_values (null when the source has none). Read through the
   same loader the archived page uses for "Worth now".
2. History thinning: in prospect_consensus for the class, keep rows whose
   captured_on is a Monday, rows with is_final_predraft = true, and the
   rows of the newest captured_on. Delete the rest in chunks of 500 with a
   where clause on the primary key columns.
3. Set phase = 'frozen' and frozen_at = now(). Write one
   rookie_class_changes row ("The {year} class is final.").
4. revalidateTag(CACHE_TAGS.rookieClass).

After the freeze the page for that class reads prospect_final_values in
place of live values and labels the column "Worth at the end of the {year}
season". Nothing else changes on the page. No cron, email, writeup or sync
selects the class again. Admin edits to a frozen class are still allowed
(a typo fix), through the same actions.

## 8. Fantasy relevance (who is listed)

A prospect is listed when all of these hold:

1. class_year is the class.
2. declare_status is not 'withdrawn'.
3. list_override is not 'force_out'.
4. position is QB, RB, WR or TE.
5. One of: list_override = 'force_in'; ranked by 2 or more enabled sources;
   top 100 overall on any draft board; top 60 on any fantasy board.

A listed prospect is unlisted after he is missing from every enabled source
on 2 consecutive successful daily runs (prospects.missed_runs counts them).
Position mapping from source labels: HB, FB to RB; QB, WR, TE unchanged.
Every other position is skipped at the adapter and never stored (D5).

## 9. Data pipeline

### 9.1 Daily job: sync-rookie-class (cron 12:00 UTC)

lib/sync-rookie-class.ts exports runRookieClassSync(supabase). Steps, for
each tracked class in phase early, declared or drafted:

1. Load enabled prospect_rank_sources.
2. For each source, run its adapter (section 20). An adapter returns
   SourceBoard = { sourceSlug, classYear, lens: RookieLens | null,
   rows: SourceRow[] }, where SourceRow = { name, position, school,
   overallRank, externalId: string | null, heightInches?, weightLbs?, age?,
   raw: unknown }. A page that serves several classes or lenses is fetched
   once per run and shared (ktc, tankathon).
3. Canary per section 5. A failed adapter writes a prospect_source_runs row
   with ok = false and the error, and its previous ranks stay in force.
4. Match rows to prospects (9.3). Draft board rows and ktc rows with no
   match create a prospect. Other fantasy board rows with no match go to
   prospect_match_queue.
5. Write prospect_rank_inputs (9.4).
6. Advance phase (section 7). From nfl_draft_start on, read draft picks
   (5.4) and link players (9.7).
7. Apply the declaration rules (9.8).
8. Recompute is_listed and missed_runs (section 8).
9. Call runRookieConsensus(supabase, classYear) from
   lib/calculate-rookie-consensus.ts (9.5).
10. Write rookie_class_changes rows (15.9).
11. revalidateTag(CACHE_TAGS.rookieClass).

For a tracked class in phase archived the job runs only player linking
(9.7), then the freeze check (7.1). When a class enters archived the job
writes its real draft counts to rookie_class_history (13.1).

The job throws if every enabled adapter failed for the current class. A
run that writes zero input rows throws.

### 9.2 Weekly job: sync-rookie-college (cron Tuesday 11:30 UTC)

lib/sync-rookie-college.ts exports runRookieCollegeSync(supabase). Covers
classes in phase early or declared. Steps:

1. If CFBD_API_KEY is unset, record the skip (5.2) and return.
2. Read /info. Stop below 100 remaining calls.
3. For each season needed, fetch per 5.2 (completed seasons from cache).
4. For each prospect of those classes: find his stat rows. Join by
   external_ids.cfbd, else by normalized name + team + position group
   within that season, then store the id found. On the first run with a
   key, the builder's code also tries external_ids.espn as the CFBD player
   id and keeps that join only when name and team agree.
5. Build one prospect_college_seasons row per prospect, season and school
   (section 15.3), with team record, head coach, postseason result and team
   totals joined on school and season.
6. Fill recruiting fields and bio gaps on prospects.
7. Write derived team honors (section 12).
8. revalidateTag(CACHE_TAGS.rookieClass).

### 9.3 Matching

lib/rookie-class/match.ts:

- normalizeName(name): lowercase, strip accents, remove punctuation, drop
  suffixes (jr, sr, ii, iii, iv, v), collapse spaces.
- normalizeSchool(school): map through SCHOOL_ALIASES (a constant seeded with
  the abbreviations seen: OSU, MISS, OKST and the like, to full names) then
  normalizeName.
- positionGroup(position): the mapping in section 8.
- Order: (1) external id for that source in prospects.external_ids;
  (2) prospect_aliases row for (source_slug, normalized name);
  (3) normalized name + position group + normalized school;
  (4) normalized name + position group when exactly one prospect of a
  tracked class matches (covers transfers);
  otherwise no match.
- A match by (3) or (4) stores the source's external id on the prospect.
- Known traps to cover in tests: "Ryan Coleman-Williams" against "Ryan
  Williams"; "KC Concepcion Jr."; a transfer listed at two schools; two
  players with one name at different positions.
- prospect_match_queue holds unmatched fantasy board rows. Admin links one
  to a prospect (creates the alias), creates a new prospect from it, or
  ignores it.

### 9.4 Input rows

prospect_rank_inputs gets a new row for (source_slug, lens, prospect_id)
only when the rank differs from that key's newest row, or there is none.
"Still ranked there today" is read from prospect_source_runs.ran_at. When a
source that succeeded no longer lists a prospect, a row with overall_rank
null is written (dropped).

### 9.5 Consensus (lib/rookie-class/consensus.ts, pure, fully unit tested)

For one class and one lens:

1. For each enabled source that succeeded within the last 7 days, take the
   newest non-null input per listed prospect. A lens-less source (draft
   board) feeds every lens. For the tep lens, a fantasy board with no tep
   order feeds its sflex order at half its weight.
2. Within each source, re-rank the listed prospects 1..n by overall_rank.
   This is class_rank. n is the source's depth.
3. Points: points = 100 * exp(-0.07 * (class_rank - 1)).
4. Draft boards only: multiply by the lens position factor (settings
   rc_factor_1qb, rc_factor_sflex, rc_factor_tep). Defaults: 1qb { QB 0.55,
   RB 1.10, WR 1.00, TE 0.80 }, sflex { QB 1.15, RB 1.05, WR 1.00, TE 0.80 },
   tep { QB 1.15, RB 1.05, WR 1.00, TE 1.00 }. Fantasy boards are not
   adjusted.
5. Missing from a source: if any other source ranks the prospect at a
   class_rank at or inside this source's depth, impute class_rank =
   depth + 1 for this source. Otherwise the source is skipped for him.
6. Weights from prospect_rank_sources.weight (5.1). score = weighted mean
   of points.
7. Order by score descending, then best class_rank ascending, then
   normalized name. consensus_rank = 1..n. position_rank within position.
8. rank_high = best class_rank, rank_low = worst, spread = population
   standard deviation of class_rank across sources that rank him (not
   imputed), sources_count = that number, source_ranks = those class ranks
   in ascending order (no source names, D15).
9. Tiers: walk the order. Start tier 1. A break falls after player i when
   score[i] - score[i+1] >= max(4.0, 0.12 * score[i]) and the current tier
   has at least 2 players. At most 8 tiers. After the 8th, no more breaks.
10. Projected draft slot: mean overall_rank across draft boards that list
    him, when 2 or more do. projected_pick = round(mean), projected_round =
    min(7, ceil(projected_pick / 32)). Otherwise both null, shown as "No
    draft projection".
11. Movement: rank_7d and rank_30d are the consensus_rank on the snapshot 7
    and 30 days before (null if none).

runRookieConsensus writes one prospect_consensus row per listed prospect,
lens and captured_on (Eastern date), upserting today's rows. If the
computed board has fewer than 12 prospects it writes nothing and throws
(a degenerate board is never stored). It is not called for a class in phase
archived or frozen.

The defaults in steps 3, 4, 6 and 9 are settings (section 21), visible in
admin only.

### 9.6 Failure rules

- A failed source is never an empty board. Its last good ranks are used for
  7 days, then it drops out of the consensus. Admin shows "Not read since
  {date}". The public page shows nothing about it (D15).
- If fewer than 2 sources are in force for the current class, the consensus
  is not rewritten and the page's "Updated" line keeps the last good date.
- The page reads only prospect_consensus and never recomputes the order.
- No sleeps. Concurrency limits only.

### 9.7 Draft picks and linking prospects to players

From nfl_draft_start on, for the class:

- Picks (5.4): set nfl_team, nfl_draft_round, nfl_draft_pick_in_round and
  nfl_draft_overall on the matched prospect. Each new pick writes a
  rookie_class_changes row of kind draft_pick.
- Linking, for each unlinked prospect: (1) external_ids.espn through
  db_playerids.csv to sleeper_id, then players by external_ids->>'sleeper';
  (2) history_players by normalized name + college + draft_year =
  class_year; (3) players by normalized name + position + metadata rookie
  year = class_year when exactly one row matches. On link set
  prospects.player_id.
- After nfl_draft_end, a prospect with no pick shows "Undrafted".

lib/rookie-class/pick-label.ts exports formatDraftPick({ round, pickInRound,
overall }): "Round 3, pick 24 (88th overall)". With pickInRound null:
"Round 3 (88th overall)". Ordinals are built in code (1st, 2nd, 3rd, 4th,
11th, 12th, 13th, 21st), with a test.

### 9.8 Declaration rules (lib/rookie-class/declare.ts, pure, tested)

declare_status is 'undecided' (default), 'declared' or 'withdrawn'.

- An admin edit sets declare_status_locked = true. A locked prospect is
  never changed by the rules below.
- Auto declared: from declaration_deadline + 3 days on, a listed prospect
  who is still 'undecided' and is on at least one draft board read after
  the deadline becomes 'declared' (declared_on stays null, shown as
  "Declared" without a date).
- Returned to school: a prospect who is absent from every source for the
  class on 2 consecutive successful runs and is listed by any source for
  class_year + 1 (the espn list for that year, the pff season, or ktc
  draftYear) is moved: class_year = class_year + 1, returned_from_class =
  the old class, returned_on = today, declare_status = 'undecided',
  declare_status_locked = false. His slug does not change.
- Every status change and every return writes a rookie_class_changes row
  of kind status.

## 10. Public page behavior

### 10.1 Routes

- app/rankings/rookies/page.tsx: current class.
- app/rankings/rookies/[year]/page.tsx: any class with status published.
  Unknown or unpublished year: notFound(). Year equal to the current class:
  redirect(307) to /rankings/rookies keeping the query string.
- app/rankings/rookies/unsubscribe/page.tsx: email opt-out (14A.5).
- app/rankings/rookies/layout.tsx: loads the two typefaces (18A) and wraps
  children in the .rookie-room scope.
- Both class pages render one shared server component,
  components/rookie-class/class-page.tsx.
- lib/rookie-class/href.ts exports rookieClassHref(year, currentYear,
  params?) and is the only place a class URL is built.

### 10.2 URL state (all server-read)

| Param | Values | Default |
| --- | --- | --- |
| format | any format slug | reader preference |
| view | consensus, owner, compare | consensus |
| pos | all, qb, rb, wr, te | all |
| picks | all, off, a league id | all |
| #p-{slug} | opens that dossier and scrolls to it | none |

Invalid values fall back to the default. canonical is always the bare class
URL. Controls are plain links (not client state) with aria-current. The
picks param only has meaning for the signed-in reader it belongs to: a
league id that is not one of the reader's leagues is treated as all, and
every share and copy link drops the picks param.

### 10.3 Metadata

- generateMetadata. Title: "{year} Dynasty Rookie Rankings: Consensus Big
  Board and College Careers". Description names the top three prospects and
  the update date. Open Graph image /api/og/rookies/{year}.
- JSON-LD: ItemList of the top 25 (itemListJsonLd), FAQPage, BreadcrumbList,
  dateModified = newest consensus captured_on.
- Archived or frozen class title: "{year} Rookie Class: Pre-Draft Rankings,
  Draft Results and Where They Are Now".

### 10.4 Section order

1. Masthead: h1 with the year, class switcher (links to every published
   class, newest first), lens toggle, "Updated {formatEastern}" with the
   zone label, phase line ("Pre-draft. 167 days to the NFL Draft.").
2. Class figures: listed prospects, projected first-round picks among them,
   quarterbacks in the top 12, days to the draft. One text node each.
3. Email line (14A.2). Current class only.
4. Your picks (13.2). Signed-in readers only. Current class only.
5. View switch: Consensus, {owner board name}, Side by side.
6. Position filter.
7. The board (10.5), grouped by tier (consensus) or by the owner's tier
   breaks (owner view).
8. Risers and fallers: the five largest 30-day moves each way.
9. Declaration tracker (10.9). Phases early and declared only.
10. Class strength (13.1).
11. What changed: the last 20 rookie_class_changes rows, dated (15.9).
12. About these rankings: three sentences, no source names (D15): "The
    consensus blends public NFL draft boards and fantasy rankings, and
    after the NFL draft it adds real rookie drafts from Sleeper leagues.
    It is recalculated every morning. {Owner board name} is one person's
    opinion and is kept separate." Then the pick price line (10.7).
13. FAQ (buildRookieClassFaq in lib/rookie-class/faq.ts, at least: who is
    the 1.01, what the consensus is, when it updates, what changes after
    the draft, how the owner board differs, how to get the email). No
    answer names an outside ranking source.
14. ShareStrip and the Discord section.

### 10.5 Board row and dossier

Each prospect is one li containing a native details element with id
p-{slug}. The summary is the row. No JavaScript is needed to open it.
components/rookie-class/board-row.tsx (server).

Row, desktop (one line): rank numeral, name, position, school, age on draft
day, projected round (or the real pick from formatDraftPick and the NFL
team once known), declared status in words while the phase is early or
declared ("Declared", "Undecided"), 30-day movement in words ("Up 3",
"Down 2", "No change", "New"), the agreement ruler (18A.5), and in
consensus view the owner's rank when a board is published ("Michael 3").

Row, under 640px: two lines. Line 1: rank, name. Line 2: position, school,
projected round or pick, status, movement. The ruler moves into the
dossier. Nothing is hidden.

Under the row, outside the details element, the reader's pick markers when
picks are on (13.2).

Dossier contents, in order:

1. Writeup (published text, or the template sentence from 11.4).
2. The owner's comment, when the published owner board has one, set as a
   margin note (18A.7) and labeled with the owner board name.
3. Where everyone has him: the large agreement ruler (18A.5) with the
   sentence beside it, for example "Consensus 4. Michael 7. Five sources
   rank him from 2 to 9. Michael is lower than the consensus by 3 and
   lower than 4 of the 5 sources." No source is named.
4. Career table: one row per season (season, school, class, head coach,
   team record, games, position stat columns per 15.3, postseason).
5. Career figure: season bars (18A.6) through ChartFigure.
6. Share of team production for the best season (18A.6), when team totals
   exist.
7. Honors list.
8. Draft slot ladder (18A.6): projected round before the draft, the real
   pick after it.
9. Measurables: height, weight, age on draft day, recruiting stars and
   national rank.
10. Rank history: step chart of consensus_rank over time (ChartFigure),
    with the 7-day and 30-day change in words.
11. CopyLinkButton for {class URL}?{params}#p-{slug}, ariaLabel "Copy link
    to {name}".

A small client component, components/rookie-class/hash-opener.tsx, opens
the details matching location.hash on load and on hashchange, then scrolls
it into view and moves focus to its summary.

Null handling: "No projection", "No statistics yet", "No market value",
never zero.

### 10.6 Compare view

view=compare shows consensus rank and owner rank side by side per prospect,
ordered by consensus, with the gap in words ("Michael has him 4 higher")
and the agreement ruler, where the cyan bar against the purple bar and the
source ticks shows where the owner stands apart. Reuse
components/ranking-boards/rank-gap-chip.tsx if its props fit, otherwise a
new chip in components/rookie-class/.

### 10.7 Pick prices (kept small on purpose)

One line of body text inside "About these rankings", no display numerals,
no section title: "A {year} first-round pick costs about {early} early,
{mid} mid and {late} late on {source display_name}. See the rookie draft
guide." It reads draft_pick_values for season = class_year through
loadLatestPickSnapshot with the reader's format and value source, and links
to /guides/dynasty-rookie-draft. If the source has no pick prices for the
format the line is omitted.

### 10.8 Archived and frozen classes

Same shell. The row shows final pre-draft consensus rank, the real pick
from formatDraftPick, NFL team, and "Worth now" (the linked player's
current value from the reader's value source, or "No market value"), with
the player name linking to /players/[slug]. After the freeze the column
reads prospect_final_values and is titled "Worth at the end of the {year}
season". An extra figure plots pre-draft rank against overall pick. No
email line, no your picks, no declaration tracker.

### 10.9 Declaration tracker

components/rookie-class/declaration-tracker.tsx, a section titled "Who has
declared". Three big figures: Declared, Undecided, Returning to school
(prospects with returned_from_class = this class). Under them the dated
status changes, newest first, from rookie_class_changes kind status
(at most 15, then "Show all" as a details element). Each returning player
is named with his school and a link to the class he moved to when that
class is published. Before the deadline the line "Underclassmen have until
{declaration_deadline, formatted Eastern date} to declare." is shown.

## 11. Writeups (automatic, D2)

### 11.1 Fact sheet

lib/rookie-class/fact-sheet.ts buildFactSheet(prospect, seasons, honors,
classContext) returns a plain JSON object: bio, per-season statistics, team
records, coaches, honors, position rank band ("top 5 at his position", "top
12", "top 24", or none), projected round, and after the draft the NFL team
and pick. It contains no outside prose and no exact consensus rank, so a
writeup does not go stale when a rank moves.

factHash(factSheet) is a sha256 of the sheet with keys sorted.

### 11.2 Daily writer: rookie-writeups (cron 12:20 UTC)

lib/rookie-class/writeup-run.ts runRookieWriteups(supabase). For the
current class and current + 1, in phase early, declared or drafted:

1. Candidates: listed prospects with at least one prospect_college_seasons
   row, whose prospect_writeup_meta row is missing, or has a fact_hash
   different from today's and is_locked = false. A prospect with status
   'failed' and attempts >= 3 is skipped until his fact hash changes.
2. Order by consensus rank (sflex), take the first rc_writeup_daily_cap
   (default 12).
3. One runStructuredCall per prospect, concurrency 3:
   - model: setting rc_writeup_model (default the value of ai.ai_model).
   - system: setting rc_writeup_prompt (seeded in the migration, editable in
     admin). Seed text states: write from the fact sheet only; no claim that
     is not in it; no comparison to named NFL players; no draft-slot
     prediction beyond the projected round given; do not state a ranking
     number; plain American English; ASCII punctuation; no superlatives
     without a number.
   - schema: { summary: string (max 280), career: string (max 900),
     strengths: string[] (max 3, each max 140), questions: string[] (max 3,
     each max 140) }.
   - userContent: the fact sheet JSON.
4. Grounding check (11.3). Pass: upsert prospect_writeups and set meta
   status 'published', fact_hash, model, generated_at. Fail: one retry with
   the failures appended to the user content. A second failure sets status
   'failed', attempts + 1 and stores validation_report. The public page
   then keeps the previous writeup if one exists, otherwise the template
   sentence.
5. revalidateTag(CACHE_TAGS.rookieClass) when anything was published.

The route records zero candidates as a successful run. The model is never
called for an archived or frozen class, and never with CFBD data absent.

### 11.3 Grounding check

lib/rookie-class/writeup-validate.ts: every number in the output must
appear in the fact sheet (compare digit strings after removing commas);
every capitalized school, team and award name must appear in the fact
sheet; length limits; ASCII only. Failures are stored in
prospect_writeup_meta.validation_report.

### 11.4 Template sentence (no model)

lib/rookie-class/template-line.ts templateLine(factSheet): for example
"{name} is a {class label} {position} at {school}. In {season} he had
{stat line}." With no statistics: "{name} is a {position} at {school}."
Used until a writeup is published, and as the meta description source.

### 11.5 Admin

/admin/rookie-class/[year]/writeups lists every listed prospect with
writeup status (published, failed, none, locked), the validation report,
and an edit form per field. Saving an edit publishes it and sets
is_locked = true, so the writer never overwrites the owner's words.
Buttons: "Unlock" (the writer may regenerate), "Regenerate now" (one
prospect), "Write all missing now" (at most 25 per press, rate limited
with claimRateLimitSlot({ bucket: "rookie-writeup-draft", max: 100,
windowSeconds: 3600 })), "Remove writeup" (deletes the public row and
locks the prospect on the template sentence).

## 12. Honors

- prospect_honors rows have origin 'manual' or 'derived'.
- Manual: entered in /admin/rookie-class/[year]/prospects from a fixed list
  (HONOR_TYPES in lib/rookie-class/honors.ts): heisman-winner,
  heisman-finalist, maxwell, walter-camp, davey-obrien, doak-walker,
  biletnikoff, mackey, consensus-all-american, first-team-all-american,
  first-team-all-conference, freshman-all-american. Each has a label and a
  season. A source_url field records where the owner confirmed it.
- Derived, written by the weekly job from CFBD games and records: national
  champion, playoff appearance, bowl win (with the bowl name), conference
  champion when the conference title game result is in /games. Derived rows
  are deleted and rewritten each run. Manual rows are never touched.

## 13. Class strength and your picks

### 13.1 Class strength (automatic, ships with the page)

lib/rookie-class/class-strength.ts: for a class, count listed prospects
with projected_round = 1 and with projected_round <= 2, by position. For
classes that have been drafted use real picks. The page shows the current
class against each earlier class as a bar per class with the count as
text, and a sentence built in code: "The {year} class projects {n} skill
players in round one. The last five classes averaged {m}."

No one maintains this by hand:

- The current class is computed on load from prospect_consensus.
- Classes before 2027 are backfilled once from history_players (skill
  players by round, 2015 on) by scripts/backfill-rookie-class-history.ts
  (one time, idempotent, never scheduled) into rookie_class_history.
- From 2027 on, the daily job writes a class's real counts into
  rookie_class_history when the class enters phase archived (9.1).

### 13.2 Your picks

For a signed-in reader, on the current class only. Never cached across
readers, never inside unstable_cache.

Data: lib/rookie-class/your-picks.ts loadReaderPicks(supabase, userId,
classYear): Promise<ReaderPicks>.

- Leagues: the reader's synced leagues, found the way
  loadUserOtherLeagues (lib/league-switcher-data.ts) finds them. When one
  league appears for two seasons the newest season is used.
- Picks: the reader's own roster row in each league,
  rosters.draft_pick_assets (PickAsset), keeping season = classYear.
- Stored rows only. No Sleeper request, no write, no cron.
- Position in the round, best first: PickAsset.slot when set (exact, with
  pick_label such as "1.03" and overall = (round - 1) * team count + slot);
  else the early, mid or late estimate from buildPickPositionResolver
  (lib/league-pick-position.ts), labeled "projected"; else unknown.
- ReaderPicks = { leagues: Array<{ leagueId, name, teamCount, colorIndex,
  picks: Array<{ round, slot: number | null, overall: number | null,
  label: string, third: "early" | "mid" | "late" | null, estimated:
  boolean }> }> }.

League colors: leagues are sorted by name and given colorIndex 0, 1, 2 and
so on. The palette is 18A.2 "league colors" (six flat colors). From the
seventh league on the colors repeat and the line is dashed. The league name
is always printed beside its color, so color is never the only signal.

Control (plain links, URL param picks): "All leagues" (default), one link
per league (its color square, then its name), "Hide my picks".

Panel "Your {year} picks" (components/rookie-class/your-picks.tsx):

- A big figure and sentence: "7 picks in 3 leagues" (all), or "3 picks in
  {league name}" (one league).
- All leagues: one line per league with its color square and name and the
  picks in words ("two firsts, one second"), then the tickets.
- A ticket per pick, sorted by overall pick, then round, then league name:
  a square-cornered block with a 6px top rule in the league color, the pick
  label in display numerals ("1.03", or "EARLY 1ST" when estimated, or
  "ROUND 2" when unknown), the league name, the tier that pick falls in on
  the board in view ("Tier 1"), and for an exact pick "The consensus has
  {name} here" linking to #p-{slug}. An estimated pick says "Projected
  from your league's standings" and gives the rank range of that third
  ("ranks 1 to 4"). An unknown pick says "Draft order not set" and gives
  the round's rank range.
- One league selected: only that league's tickets.

Markers on the board (pos = all only, consensus and owner views): under
the board row whose rank equals an exact pick's overall number, a 4px line
in the league color across the row and the text "YOUR PICK 1.03. {LEAGUE
NAME}" in the mono label style. An estimated pick is marked under the row
at the middle rank of its third with a dashed line and "YOUR PROJECTED
EARLY 1ST. {LEAGUE NAME}". Several markers stack. They are an unordered
list after the details element with aria-label "Your picks at this rank".
Unknown picks appear in the panel only.

Empty states: signed in with no synced league: "Sync a Sleeper league to
see your {year} picks on this board", linking to the existing league sync
entry page. Leagues but no class picks: "You hold no {year} rookie picks
in your synced leagues." A league whose rookie draft is done has no picks
left and is listed as "{league name}: rookie draft complete". Signed out:
the panel is not rendered.

### 13.3 Share image

app/api/og/rookies/[year]/route.tsx: the class year in the display face, the
top five names and positions, FF Beacon brand mark. No photos. view=owner
adds the owner board name and uses his order.

## 14. Sharing

- Every view is a URL (10.2). ShareStrip at the page end with the current
  URL including params (without picks).
- A "Copy link to this board" CopyLinkButton sits beside the view switch.
  In owner view its label is "Copy link to {owner board name}".
- Each dossier has its own copy link (10.5).

## 14A. Board change emails (D17)

### 14A.1 What is sent and when

At most one email a day per subscriber, and only on a day when the current
class has new rookie_class_changes rows since the last email run. It lists
what changed in short lines and links to /rankings/rookies. Cron
rookie-board-email at 12:40 UTC daily (after the sync and the writer).

### 14A.2 The opt-in line on the page

components/rookie-class/email-line.tsx, a slim full-width band under the
class figures.

- Signed in, not subscribed: the text "Get an email when this board
  changes. At most one a day." and a button "Email me changes".
- Signed in, subscribed: "You get an email when this board changes." and
  a button "Stop emails".
- The button is a form posting to a server action
  (app/rankings/rookies/actions.ts: subscribeBoardEmailsAction,
  unsubscribeBoardEmailsAction). Each resolves the user on the server,
  never trusts an id from the request, claims a rate limit slot
  (bucket "rookie-board-subscribe", max 10, windowSeconds 3600), writes or
  deletes the reader's rookie_board_subscriptions row, and returns the new
  state. The result is announced in an aria-live="polite" region. The
  button is at least 44 by 44 px.
- Signed out: "Sign in to get an email when this board changes." with a
  link to the sign-in page that returns to this page.
- The subscription is to the current class board, whichever class that is,
  and carries over at rollover.

### 14A.3 Sending

lib/rookie-class/board-email.ts sendBoardChangeEmails(supabase, now):

1. classYear = current class. changes = rookie_class_changes rows for it
   with id greater than last_change_id of the newest
   rookie_board_email_runs row for the class (first run: rows with
   happened_on = today). No changes: record the run with sent = 0 and stop.
2. Recipients: rookie_board_subscriptions rows, oldest first, with the
   address read from auth through the admin client (server only). Skip
   users with no confirmed email. Addresses are never logged.
3. Cap: at most rc_email_daily_cap (default 90) emails per run. Subscribers
   past the cap get a rookie_board_email_log row with status 'skipped_cap'
   and the admin overview shows the count.
4. Idempotency: before each send, insert the rookie_board_email_log row
   (unique on class_year, sent_on, user_id). A conflict means already sent
   today: skip.
5. Send with sendEmail (lib/email/send.ts), concurrency 4, with the
   headers List-Unsubscribe: <{site}/api/rookie-board/unsubscribe?token=...>
   and List-Unsubscribe-Post: List-Unsubscribe=One-Click. If SendEmailArgs
   has no headers field, add an optional one. A send that returns "not
   configured" or an error sets the log row status 'failed' with a short
   reason.
6. Write the rookie_board_email_runs row (first and last change id,
   recipients, sent, failed, skipped).

The route throws when every send failed and there was at least one
recipient. It never sends for an archived or frozen class.

### 14A.4 The email

lib/email/rookie-board-emails.ts buildBoardChangeEmail({ classYear, date,
changes, topFive, ownerBoardName, unsubscribeUrl }) returns { subject,
html, text } through buildBrandedEmail, so the site's standard header
(logo badge) and footer (social icons, address lines) are unchanged. The
body between them carries the page's look, translated to the email shell's
light ground, because lib/email/layout.ts explains why a dark email breaks
in Gmail:

- Square corners, 1px hairline rules, no gradient, no rounded button, no
  images in the body.
- Label line in a monospace stack, 11px, uppercase, letter-spacing: "FF
  BEACON ROOKIE BOARD. {formatEastern date}".
- The class year as a numeral 88px tall in a heavy condensed stack
  ("Big Shoulders Display", Impact, "Haettenschweiler", "Arial Narrow
  Bold", sans-serif). Web fonts do not load in most mail clients, so the
  fallbacks carry the look.
- A full-width bar, bgcolor #1B1F2A, white uppercase condensed type: "WHAT
  CHANGED".
- Up to 10 change rows, one table row each, hairline between: a 40px
  condensed rank numeral at left when the change has a rank, the player's
  name in bold uppercase, and the change in words ("Up 3 to 4th.",
  "Declared for the draft.", "New on the board at 22nd.", "Picked by the
  Jets, round 1, pick 6 (6th overall)."). More than 10: a last row "And
  {n} more changes on the board."
- Owner items (owner_board, owner_note) carry a 6px left border in #22D3EE
  and the text in Georgia italic, labeled with the owner board name.
- "THE TOP FIVE" as five short rows: rank, name, position, school.
- A square, flat button: bgcolor #7C3AED, white bold uppercase text, "SEE
  THE FULL BOARD", href {site}/rankings/rookies.
- Last line above the standard footer: "You asked for an email when the
  rookie board changes. Unsubscribe" with the unsubscribe link, and "or
  turn it off on the board page".
- Every interpolated string goes through esc(). The text alternative
  carries the same lines.
- Subject: "{year} rookie board: {first change in words}" and, when there
  are more, " and {n} more". Maximum 90 characters, truncated at a word.

### 14A.5 Unsubscribe

- rookie_board_email_tokens (internal) holds one random token per
  subscriber, created with the subscription through the admin client.
- POST /api/rookie-board/unsubscribe?token= (the one-click target): looks
  the token up, deletes the subscription and the token, returns 200.
  Rate limited by address (bucket "rookie-board-unsub", max 30,
  windowSeconds 3600). An unknown token returns 200 with no change (no
  oracle).
- GET of the link in the email body goes to
  /rankings/rookies/unsubscribe?token=, a page with one h1 and a form
  button "Stop these emails" that posts to the same handler, then shows
  "You will not get these emails anymore." A GET never unsubscribes on its
  own, because mail scanners follow links.

### 14A.6 Admin

/admin/rookie-class shows subscriber count, the last email run (date,
sent, failed, skipped at cap) and a button "Send a test to me", which
sends the email built from the latest changes to the signed-in admin's own
address only.

## 15. Data model

One migration per table, policies in the same file, access matrix in the
header comment. Policy names follow CLAUDE.md. "Public" below means: select
for anon and authenticated, all writes service role only
({table}_select_public and {table}_service_role_all). "Internal" means
service role only ({table}_service_role_all, no client policy). "Own" means
the reader's own rows only.

### 15.1 rookie_classes (public)

class_year int primary key; phase text not null check in ('early',
'declared','drafted','archived','frozen'); status text not null default
'draft' check in ('draft','published'); declaration_deadline date;
combine_start date; nfl_draft_start date; nfl_draft_end date; freeze_on
date; frozen_at timestamptz; overview text; created_at, updated_at
timestamptz. The select policy is status = 'published'.

### 15.2 prospects (public)

id uuid pk default gen_random_uuid(); slug text unique not null
("{normalized-name}-{class_year at creation}", with -2, -3 on collision,
assigned once); class_year int not null references rookie_classes;
first_name, last_name text; full_name text generated; position text not
null check in ('QB','RB','WR','TE','LB','DL','DB') (only the first four are
written in this build); school text; conference text; eligibility_class
text; birth_date date; height_inches int; weight_lbs int; hometown text;
high_school text; recruit_stars int; recruit_rating numeric; recruit_rank
int; declare_status text not null default 'undecided' check in
('undecided','declared','withdrawn'); declare_status_locked boolean not
null default false; declared_on date; returned_from_class int;
returned_on date; is_listed boolean not null default false; list_override
text check in ('force_in','force_out'); missed_runs int not null default
0; player_id uuid references players(id); nfl_team text; nfl_draft_round
int; nfl_draft_pick_in_round int; nfl_draft_overall int; external_ids
jsonb not null default '{}'; metadata jsonb not null default '{}' (full
original objects keyed by source slug); source_synced_at jsonb not null
default '{}'; created_at, updated_at.

metadata and external_ids are keyed by source slug, and this table is
public. To keep D15, the public loader selects named columns only and never
selects metadata, external_ids or source_synced_at, and a guard test
asserts that (section 22).

Indexes: (class_year, is_listed); unique on (external_ids->>'espn') where
not null; player_id; returned_from_class.

### 15.3 prospect_college_seasons (public)

prospect_id uuid references prospects on delete cascade; season int; school
text; conference text; class_label text; games int; pass_att, pass_cmp,
pass_yds, pass_td, pass_int, rush_att, rush_yds, rush_td, rec, rec_yds,
rec_td int; team_wins int; team_losses int; head_coach text; postseason
text; team_pass_yds, team_rush_yds, team_rec_yds int; metadata jsonb not
null default '{}'; updated_at. Primary key (prospect_id, season, school).
A null statistic means not recorded and is shown as a dash with the text
"not recorded", never 0.

### 15.4 prospect_honors (public)

id uuid pk; prospect_id references prospects on delete cascade; season int;
honor_slug text not null; label text not null; origin text not null check
in ('manual','derived'); detail text; source_url text; created_at. Unique
(prospect_id, season, honor_slug).

### 15.5 prospect_rank_sources (internal)

slug text pk; display_name text not null; kind text not null check in
('draft_board','fantasy_board'); lenses text[] not null default '{}';
weight numeric not null default 1; is_enabled boolean not null default
false; home_url text; sort_order int. Seeded per 5.1 (drafttek disabled,
the rest enabled).

### 15.6 prospect_source_runs (internal)

id bigint identity pk; source_slug references prospect_rank_sources;
class_year int; lens text; ran_at timestamptz not null default now(); ok
boolean not null; row_count int; matched_count int; error text. Index
(source_slug, class_year, ran_at desc). The error column holds a short
message only, no payloads.

### 15.7 prospect_rank_inputs (internal)

source_slug text references prospect_rank_sources; lens text not null
default 'all'; prospect_id uuid references prospects on delete cascade;
captured_on date not null; overall_rank int; position_rank int; metadata
jsonb not null default '{}'. Primary key (source_slug, lens, prospect_id,
captured_on).

### 15.8 prospect_consensus (public, derived)

class_year int; lens text; pool text not null default 'offense' check in
('offense','defense'); prospect_id uuid references prospects on delete
cascade; captured_on date; consensus_rank int not null; position_rank int
not null; tier int not null; score numeric not null; sources_count int not
null; source_ranks smallint[] not null default '{}'; rank_high int;
rank_low int; spread numeric; projected_pick int; projected_round int;
rank_7d int; rank_30d int; is_final_predraft boolean not null default
false. Primary key (class_year, lens, pool, prospect_id, captured_on).
Index (class_year, lens, pool, captured_on desc, consensus_rank).

Reads may pass 1,000 rows (history): page them with fetchAllRows and a
stable order on the primary key.

### 15.9 rookie_class_changes (public)

id bigint identity pk; class_year int; happened_on date; kind text check in
('rank_move','new_prospect','dropped','status','draft_pick','owner_board',
'owner_note','class'); prospect_id uuid null; body text not null;
created_at. Written by the daily job (a rank move of 3 or more inside the
top 36 of the sflex lens, a new listing, a drop, a status change or return
to school, a draft pick, the freeze) and from admin (owner_board when the
owner publishes: "Michael updated his superflex board."; owner_note for a
free-text note). body is a finished sentence in plain words and never
names a source.

### 15.10 Internal tables (service role only)

- prospect_aliases: source_slug, alias_normalized, prospect_id; pk
  (source_slug, alias_normalized).
- prospect_match_queue: id, source_slug, class_year, lens, name, position,
  school, overall_rank, raw jsonb, status ('open','linked','ignored'),
  resolved_prospect_id, created_at.
- prospect_writeup_meta: prospect_id pk references prospects on delete
  cascade; status text check in ('published','failed','removed'); fact_hash
  text; model text; generated_at timestamptz; attempts int not null default
  0; validation_report jsonb; is_locked boolean not null default false;
  edited_at timestamptz.
- rookie_owner_board_drafts: (class_year, lens) pk; doc jsonb (ordered
  entries: prospect_id, comment, tier_break_after); intro text; updated_at.
- rookie_class_source_cache: (source_slug, cache_key) pk; payload jsonb;
  fetched_at. Holds completed CFBD seasons.
- rookie_class_history: class_year, position, round, picks int; pk
  (class_year, position, round).
- rookie_board_email_tokens: user_id uuid pk references auth.users(id) on
  delete cascade; token uuid not null unique default gen_random_uuid();
  created_at.
- rookie_board_email_runs: id bigint identity pk; class_year int; ran_at
  timestamptz not null default now(); first_change_id bigint;
  last_change_id bigint; recipients int; sent int; failed int; skipped int.
- rookie_board_email_log: id bigint identity pk; class_year int; sent_on
  date; user_id uuid references auth.users(id) on delete cascade; status
  text check in ('sent','failed','skipped_cap'); reason text; created_at.
  Unique (class_year, sent_on, user_id). No email address is stored.

### 15.11 Public content tables

- prospect_writeups (public): prospect_id pk; summary, career text;
  strengths, questions text[]; published_at timestamptz. No model name, no
  report.
- rookie_owner_boards (public): (class_year, lens) pk; intro text;
  published_at timestamptz not null; updated_at.
- rookie_owner_board_entries (public): class_year, lens, prospect_id
  references prospects on delete cascade, rank_position int not null,
  tier_break_after boolean not null default false, comment text; pk
  (class_year, lens, prospect_id); unique (class_year, lens,
  rank_position).
- prospect_final_values (public): prospect_id references prospects on
  delete cascade; source_slug text (a value source); format_slug text;
  value numeric; captured_on date not null; pk (prospect_id, source_slug,
  format_slug). Written once by the freeze.

### 15.12 rookie_board_subscriptions (own)

user_id uuid pk references auth.users(id) on delete cascade; created_at
timestamptz not null default now(). Policies:
rookie_board_subscriptions_select_own, _insert_own, _delete_own (auth.uid()
= user_id), and _service_role_all. No update policy and no anon access.

### 15.13 Verification after the migrations

In one begin/rollback: as anon, select from each public table succeeds and
insert fails; select from each internal table returns no rows or is denied;
a rookie_classes row with status 'draft' is invisible to anon;
rookie_board_subscriptions is denied to anon. As authenticated (non-admin):
public and internal behave the same; a reader can insert, read and delete
only his own subscription row and cannot read another reader's. Confirm
every policy name in pg_policies. Run get_advisors for security.

## 16. RPC

publish_rookie_owner_board(p_class_year int, p_lens text): security definer,
execute revoked from public, anon and authenticated (all three named),
granted to service_role only. In one transaction: delete the lens's entries,
insert from the draft doc with rank_position = index + 1, upsert
rookie_owner_boards. Called through createAdminClient. It runs under the
PostgREST 8 second timeout, which is ample for 200 rows.

## 17. Server entry points

- Cron routes, each with verifyCronRequest, recordCronRun, runtime nodejs,
  maxDuration 300:
  - app/api/cron/sync-rookie-class/route.ts, "0 12 * * *".
  - app/api/cron/rookie-writeups/route.ts, "20 12 * * *".
  - app/api/cron/rookie-board-email/route.ts, "40 12 * * *".
  - app/api/cron/sync-rookie-college/route.ts, "30 11 * * 2".
- vercel.json entries, CRON_JOBS entries with addedOn, CronJobName union
  extended.
- scripts/sync-rookie-class.ts, scripts/sync-rookie-college.ts,
  scripts/rookie-writeups.ts, scripts/rookie-board-email.ts (the last takes
  --dry-run and prints the email text for the admin address without
  sending), with npm scripts sync:rookie-class, sync:rookie-college,
  rookie:writeups, rookie:board-email.
- lib/calculate-rookie-consensus.ts is reached by the daily cron (satisfies
  lib/derived-tables-scheduled.test.ts).
- app/api/rookie-board/unsubscribe/route.ts (14A.5).
- app/rankings/rookies/actions.ts ("use server"):
  subscribeBoardEmailsAction, unsubscribeBoardEmailsAction.
- app/admin/rookie-class/actions.ts ("use server"), every action starting
  with requireAdmin and zod validation:
  saveClassAction, saveProspectAction (override, declare status, bio
  edits), saveHonorAction, deleteHonorAction, resolveMatchAction,
  saveOwnerBoardDraftAction, publishOwnerBoardAction,
  unpublishOwnerBoardAction, addOwnerNoteAction, saveWriteupAction,
  unlockWriteupAction, regenerateWriteupAction, writeMissingWriteupsAction,
  removeWriteupAction, saveRookieClassSettingsAction, runSyncNowAction,
  runCollegeSyncNowAction (both coalesce single flight),
  sendTestBoardEmailAction. Each revalidates CACHE_TAGS.rookieClass and the
  admin path.

## 18. Client components and accessibility

Client components (everything else is server rendered):

- components/rookie-class/hash-opener.tsx (10.5).
- components/rookie-class/email-line.tsx (the form state and live region).
- app/admin/rookie-class/[year]/board/owner-board-editor.tsx (18.1).
- Admin forms.

### 18.1 Owner board editor

Copies board-editor.tsx: native HTML5 drag on li rows, never the only way
to move.

- Start state: if no draft exists, a "Start from the consensus" button
  fills the draft with the current consensus order for the lens. "Reset to
  consensus" asks for confirmation in the page (no browser dialog).
- Each row: position number, name, position, school, consensus rank, gap in
  words; buttons "Move up", "Move down"; a number field "Move to rank" with
  a Go button; a "Tier break after" checkbox; a comment textarea (label
  "Comment on {name}", max 600 characters, live count); "Remove from my
  board" (the prospect moves to an "Unranked" list with an "Add back"
  button).
- Every move announces through one aria-live="polite" region: "{name} moved
  to {n}".
- Autosave to the draft, debounced 700ms, with the existing SaveIndicator.
- "Publish" writes through the RPC, writes the owner_board change row
  (which the next morning's email carries), and shows "Published
  {formatEastern}". "Unpublish" removes the public rows. Draft and
  published states are shown in words.
- Lens tabs (Superflex, 1QB, TE premium when enabled). A "Copy public
  link" CopyLinkButton to /rankings/rookies?view=owner&format=...
- Validation on save: every prospect_id is a uuid in the class, no
  duplicates, at most 300 entries, comment length.
- All targets at least 44 by 44 px. Focus stays on the moved row's control
  after a move.

### 18.2 Page accessibility

- One h1. Sections are h2, tiers h3, dossier inner headings h4.
- The board is an ordered list. The rank numeral is the one text node for
  the rank (no hidden duplicate).
- details and summary give the disclosure semantics natively. The summary's
  text reads as: rank, name, position, school, then the rest. No link sits
  inside a summary.
- Movement is words, never an arrow alone. Color is never the only signal:
  league colors always sit beside the league name.
- Every chart goes through ChartFigure with a written summary and its data
  table.
- The row's agreement ruler is aria-hidden decoration with the same facts
  in the adjacent text "Ranked 2 to 9 across 5 sources". The large ruler in
  the dossier is role="img" with the sentence from 10.5 as its name.
- A link that opens a new tab says so in its accessible name.
- prefers-reduced-motion: no transitions at all.
- Contrast: all text pairs in 18A.2 meet 4.5:1, large numerals 3:1.

## 18A. Visual design (approved and locked, D4)

### 18A.1 Idea

The page is a draft room wall and a scouting ledger, built from type and
flat color. Nothing floats in a rounded box. The site's purple to cyan
gradient, card radius, drop shadows and lucide icons are not used inside
.rookie-room. The app shell around it is unchanged.

### 18A.2 Tokens (tailwind theme extension and CSS variables on .rookie-room)

| Token | Value | Use |
| --- | --- | --- |
| rr-ground | #07070D (existing base) | page ground |
| rr-panel | #0F0F1A (existing surface) | dossier ground |
| rr-chalk | #ECE8DD | display numerals, names, rules |
| rr-chalk-dim | #A9A596 | secondary text on ground (7.9:1) |
| rr-rule | #2B2A33 | hairlines |
| rr-purple | #A855F7 (brand) | flat slab: consensus |
| rr-cyan | #22D3EE (brand) | flat slab: owner board |
| rr-ink | #07070D | text on purple, cyan, chalk and league slabs |
| position colors | existing tokens | 6px position spine only |
| league colors | #FB923C, #A3E635, #F87171, #E879F9, #818CF8, #D6B98C | your picks only, in this order |

Text on rr-purple and rr-cyan is always rr-ink (6.5:1 and 11:1). Purple
means consensus and cyan means the owner board everywhere on the page.
League colors are used only for your picks (rules, squares and the ticket
top edge), never for text.

### 18A.3 Type

Loaded with next/font/google in app/rankings/rookies/layout.tsx as CSS
variables, display swap:

- Display: Big Shoulders Display, weights 700 and 900 (import
  Big_Shoulders_Display from next/font/google; if that export is missing
  because Google renamed the family, import Big_Shoulders). Variable
  --font-rr-display, tailwind family "rr-display". Uppercase. Used for rank
  numerals, the class year, section titles, tier labels and big figures.
- Note: Instrument Serif, 400 italic. Variable --font-rr-note, family
  "rr-note". Used only for the owner's words (comments, intro, the owner
  board title). It is how a reader sees at a glance that text is the
  owner's.
- Body: Geist Sans (existing). Data labels: Geist Mono (existing), 11px,
  uppercase, letter-spacing 0.08em.

Scale (clamp for fluid size): class year 96 to 220px; rank numeral in row
56 to 96px; top-three rank numeral 120 to 200px; section title 40 to 72px;
big figure 64 to 120px; name 22 to 34px (display 700); body 16px; label
11px. Display line-height 0.86. tabular-nums on all figures.

### 18A.4 Layout

- Max width 1240px, 12 columns, 24px gutters, 16px side padding on phones.
- Square corners everywhere (radius 0). Separation is by 1px rr-rule
  hairlines and by slabs, not by boxes.
- Masthead: the class year set at full display size, cropped by the right
  edge on wide screens (overflow hidden on the masthead only, the page never
  scrolls sideways). The h1 text sits beneath it at section-title size.
- Section titles sit on a full-width hairline with a mono label at the far
  right naming the section's unit ("RANK", "YARDS", "ROUND").
- The top three prospects are a "podium" band: three columns (stacked on
  phones), each with the oversized numeral, name, a one-line stat and the
  projected round. The first is a flat rr-purple slab with rr-ink type
  (rr-cyan in owner view). Two and three are chalk outlines on ground.
- Tier headers are a full-width chalk bar, 44px tall, rr-ink display type:
  "TIER 2" at left and the tier's rank range at right.
- The email line is a single hairline-bounded band, body text at left, the
  button at right (stacked on phones).

### 18A.5 Agreement ruler

Row size: a 160 by 24px ruler for one prospect. The x axis is class rank 1
to 36 (clamped), with ticks every 6 like yard marks. Each source is a 2px
chalk tick at its rank (from prospect_consensus.source_ranks, unnamed).
The consensus is a 6px rr-purple bar. The owner's rank, when published, is
a 6px rr-cyan bar. Inline SVG, every shape with an explicit fill,
aria-hidden with the facts in adjacent text.

Dossier size: full width of its column, 72px tall, the same axis with the
rank numbers printed at the yard marks, the purple bar labeled
"CONSENSUS {n}" above the line and the cyan bar labeled "{OWNER FIRST
NAME} {n}" below it, in the mono label style. When the two bars are within
2 ranks the labels are offset so they never overlap. role="img" with the
sentence from 10.5.

### 18A.6 Figures

- Career bars: one column per season. Bar height is the headline statistic
  (passing yards for QB, scrimmage yards for RB, receiving yards for WR and
  TE). The value is printed above each bar in display type. School name
  under each column. A change of school draws a vertical chalk rule between
  seasons labeled "Transfer".
- Share of team: a horizontal bar filled to the share, with the percent as
  a big figure beside it and the sentence "38 percent of Ohio State's
  receiving yards in 2026".
- Draft slot ladder: seven boxes for rounds 1 to 7. Before the draft the
  projected round is filled rr-chalk with rr-ink type and the projected
  pick range is written beneath ("Projected pick 4 to 9"). After the draft
  the real round is filled rr-purple with rr-ink type, and beneath it the
  overall pick as a big figure with the full line from formatDraftPick and
  the NFL team ("ROUND 3, PICK 24. 88TH OVERALL. NEW YORK JETS.").
- Rank history: step line, rank 1 at top, chalk line 2px, last point
  marked with the current rank as a figure.
- Measurables: height and weight as rulers with the prospect's tick and the
  class median tick for his position, both labeled.
- Class strength: one bar per class, the current class filled rr-purple,
  earlier classes chalk outline, counts printed at the bar end.
- Declaration tracker: three big figures side by side on hairlines, the
  dated changes beneath as a ledger: date in mono at left, sentence at
  right.
- Your picks ticket: 18A.4 square block, 6px top rule in the league color,
  pick label at big-figure size, league name in the mono label style with
  its color square (12 by 12px) before it.
- Pick marker on the board: a 4px rule in the league color across the row
  (dashed, 8px on and 6px off, when projected or when the color repeats),
  then the label text.
- Movement: words in mono caps ("UP 3" on a chalk chip with rr-ink text,
  "DOWN 2" outlined chalk, "NO CHANGE" in rr-chalk-dim).
- Status: "DECLARED" on a chalk chip with rr-ink text, "UNDECIDED" in
  rr-chalk-dim.

### 18A.7 Owner voice

- Owner comments render as a margin note: Instrument Serif italic 20 to
  24px, rr-chalk, a 6px rr-cyan rule on the left, with the mono label
  "{OWNER BOARD NAME}" above. No quotation marks added.
- Owner view: a full-width rr-cyan band under the masthead with rr-ink
  type: the board name in Instrument Serif italic at section-title size, the
  line "One person's rankings. Not the consensus.", the published time, and
  the intro text. The podium slab and the rank bar color switch to cyan.
- The about link (D3): in the owner band title, the first occurrence of
  rc_owner_first_name inside rc_owner_board_name is rendered as a link to
  rc_owner_about_path (/about) with target="_blank" and rel="noopener",
  underlined, rr-ink, with aria-label "{first name}, about the author,
  opens in a new tab". If the first name does not occur in the board name,
  the band adds the line "Rankings by {first name}" with the same link. The
  same link is used in the "About these rankings" sentence. It is never
  placed inside a summary element or a chip.
- In consensus view the owner's rank is a small cyan-outlined chip in the
  row reading "{first name} {rank}".

### 18A.8 Things the builder must not add

Gradients, glows, blurs, drop shadows, rounded corners, icons (lucide or
emoji), badge pills, glass panels, animated counters, entrance animations,
card grids. Hover and focus states are a color inversion (chalk ground,
ink text) and the site's focus-visible outline.

### 18A.9 Phone layout (360px)

Podium stacks. The row is two lines (10.5). Dossier figures stack full
width, tables scroll inside their own overflow-x container, the career
table keeps every column. The class year numeral shrinks to 96px and is not
cropped. Your picks tickets are one column. Pick markers wrap under the
row.

## 19. Registration points

- lib/sitemap/sections.ts: /rankings/rookies in STATIC_PATHS, and a dynamic
  section listing every published non-current class URL. The unsubscribe
  page is noindex and not in the sitemap.
- lib/nav-tree.ts: node "Rookie Rankings" under Rankings, and the admin node
  /admin/rookie-class.
- lib/breadcrumbs.ts ROUTE_LABELS; lib/site.ts SEARCHABLE_TOOLS (keywords:
  rookie rankings, rookie class, prospects, big board, devy).
- lib/llms/llms-txt.ts and llms-full-txt.ts entries.
- Cross-links: /guides/dynasty-rookie-draft and /rankings pages link to the
  rookie board; bump the guide's updatedAt.
- lib/cache-tags.ts: CACHE_TAGS.rookieClass.
- .env.local.example: CFBD_API_KEY.
- IndexNow ping for /rankings/rookies after a daily run that changed the
  top 12 (through after()).
- "rankings" is already a reserved route. No new top-level folder.

## 20. Module map

lib/rookie-class/
- types.ts: RookieLens, SourceBoard, SourceRow, Prospect, ConsensusRow,
  ClassPageData, ReaderPicks.
- lens.ts, current.ts, href.ts (sections 6, 7, 10.1).
- match.ts, school-aliases.ts (9.3).
- relevance.ts: isListed(prospect, inputs, sources): boolean (section 8).
- consensus.ts: computeConsensus(args): ConsensusRow[] (9.5, pure).
- declare.ts (9.8), pick-label.ts (9.7), freeze.ts (7.1).
- sources/espn.ts, pff.ts, tankathon.ts, drafttek.ts, ktc.ts,
  fantasypros-devy.ts, fantasypros-rookie.ts, league-drafts.ts: each exports
  fetchBoard(ctx: { classYear, lens }): Promise<SourceBoard>. sources/index.ts
  maps slug to adapter. Each has a parser test against a saved fixture in
  data/rookie-class/fixtures/. sources/draft-picks.ts reads picks (5.4).
- cfbd.ts: typed client with the call budget and the "not configured"
  result (5.2). college.ts: builds season rows.
- honors.ts, fact-sheet.ts, template-line.ts, writeup-validate.ts,
  writeup-run.ts, class-strength.ts, faq.ts, settings.ts.
- your-picks.ts (13.2), board-email.ts (14A.3), changes.ts (builds the
  rookie_class_changes sentences).
- load.ts: loadRookieClassPage(supabase, { classYear, lens, view, pos,
  format, source }): Promise<ClassPageData>. Each read wrapped in
  unstable_cache (tag rookieClass, hourly; a frozen class uses the tag
  only, with no time-based revalidation) and settle(), so one failed read
  drops one section. It selects named columns only (15.2). Reader-specific
  data (your picks, subscription state) is loaded separately and never
  cached.
- lib/sync-rookie-class.ts, lib/sync-rookie-college.ts,
  lib/calculate-rookie-consensus.ts.
- lib/email/rookie-board-emails.ts (14A.4).

components/rookie-class/
- class-page.tsx, masthead.tsx, class-figures.tsx, email-line.tsx,
  your-picks.tsx, pick-ticket.tsx, pick-markers.tsx, podium.tsx, board.tsx,
  tier-header.tsx, board-row.tsx, dossier.tsx, agreement-ruler.tsx,
  career-figure.tsx, team-share.tsx, slot-ladder.tsx, rank-history.tsx,
  measurables.tsx, movers.tsx, declaration-tracker.tsx, class-strength.tsx,
  change-log.tsx, about-rankings.tsx, owner-band.tsx, owner-note.tsx,
  compare-row.tsx, hash-opener.tsx.
One component per file, kebab-case.

## 21. Settings (beacon_settings, category rookie_class) and admin

Keys, seeded by migration, loaded by lib/rookie-class/settings.ts with code
fallbacks and a 60 second memo (bustMemo("settings:rookie_class") on save):

rc_owner_board_name (text, "Michael's Board"); rc_owner_first_name (text,
"Michael"); rc_owner_about_path (text, "/about"); rc_writeup_model (text);
rc_writeup_prompt (long text); rc_writeup_daily_cap (number, 12);
rc_factor_1qb, rc_factor_sflex, rc_factor_tep (json); rc_points_decay
(number, 0.07); rc_tier_min_gap (number, 4.0); rc_tier_gap_pct (number,
0.12); rc_min_class_size (number, 24); rc_tep_enabled (boolean, true);
rc_email_enabled (boolean, true); rc_email_daily_cap (number, 90).

Admin pages (each calls requireAdmin, one h1):

- /admin/rookie-class: classes with phase, status, counts, last run per
  source with ok or error and "Not read since", open match queue count,
  whether CFBD_API_KEY is set (yes or no, never the value), "Run sync now",
  "Run college sync now", and the email block (14A.6).
- /admin/rookie-class/[year]: class dates including freeze_on, overview
  text, publish toggle.
- /admin/rookie-class/[year]/board: the editor (18.1).
- /admin/rookie-class/[year]/prospects: table with search, list override,
  declare status (sets the lock), bio edits, honors editor, match queue.
- /admin/rookie-class/[year]/writeups: section 11.5.
- /admin/rookie-class/settings: the keys above and the source table
  (enable, weight).

## 22. Tests

- consensus.test.ts: ordering, lens factors, the tep half-weight rule,
  imputation, ties, tiers, projected round, source_ranks, degenerate board
  throws.
- match.test.ts: the traps in 9.3.
- relevance.test.ts, lens.test.ts, href.test.ts, declare.test.ts (the
  lock, auto declared, return to school), pick-label.test.ts (ordinals).
- current.test.ts: rollover on September 1 Eastern, the 24 minimum, and
  trackedClasses never returns a frozen class.
- freeze.test.ts: thinning keeps Mondays, the final pre-draft rows and the
  newest date; a second run is a no-op.
- One parser test per source adapter from fixtures, including a broken
  fixture that must trip the canary. ktc is tested in both page layouts.
- cfbd.test.ts: no key gives "not configured" and the weekly job writes
  nothing and does not throw.
- writeup-validate.test.ts: an invented number fails. writeup-run.test.ts:
  a locked prospect is never regenerated, the daily cap holds, a frozen
  class produces zero candidates.
- template-line.test.ts: nulls produce words, never zero.
- your-picks.test.ts: exact, estimated and unknown picks, overall number,
  color order, more than six leagues, a league that is not the reader's.
- board-email.test.ts: no changes sends nothing; a second run the same day
  sends nothing; the cap; names are escaped; the unsubscribe link and the
  text alternative are present; a frozen or archived class never sends.
- Unsubscribe route test: unknown token returns 200 and changes nothing; a
  GET does not unsubscribe.
- A guard test lib/rookie-class/guard.test.ts: no file under
  components/rookie-class or app/rankings/rookies imports
  lib/rookie-class/consensus.ts (pages read the derived table) or
  lucide-react; none of them contains a board source display name or slug
  from the seed list as a string literal; load.ts does not select metadata,
  external_ids or source_synced_at from prospects.
- Owner board action tests: duplicate ids, foreign prospect ids, over 300
  entries and long comments are rejected.
- A paging test with more than 1,000 prospect_consensus rows through a mock
  that reproduces the row cap.

## 23. Build order

progress.md entry format (copy the existing shape):

RC-T0xx | completed | title
     | files: ...
     | depends on: ...
     | design: ...
     | verified: yes (what was run)

Phase 1, data foundation
- RC-T001 docs/README.md row, CACHE_TAGS.rookieClass, .env.local.example.
- RC-T002 to RC-T009 one migration per table group in section 15 order
  (classes; prospects; college seasons; honors; sources, runs and inputs;
  consensus; changes; internal tables; public content tables;
  subscriptions), each with its policy verification. RC-T010 the RPC and
  settings seed. Regenerate types.
- RC-T011 types.ts, lens.ts, current.ts, href.ts with tests. Confirm the
  pff eligible year question.
- RC-T012 match.ts and school aliases with tests.
- RC-T013 to RC-T017 the source adapters with fixtures (espn, pff,
  tankathon, drafttek, fantasypros-devy).
- RC-T018 the ktc adapter with fixtures, the field confirmation and the
  tep comparison (5.1).
- RC-T019 relevance.ts, declare.ts, consensus.ts with tests.
- RC-T020 changes.ts, sync-rookie-class, calculate-rookie-consensus, cron
  route, script, registration. Run it and check the 2027 board by hand:
  Jeremiah Smith should be first.
- RC-T021 cfbd.ts with the "not configured" path and fixtures. RC-T022
  college.ts and sync-rookie-college with its cron. RC-T023 derived honors.
- RC-T024 fact sheet, template line, validation, writeup-run and its cron.

Phase 2, public page
- RC-T030 layout, fonts, tokens. RC-T031 load.ts. RC-T032 masthead, class
  figures, podium. RC-T033 board, tier header, row, agreement ruler.
  RC-T034 dossier and its figures. RC-T035 hash opener and copy links.
  RC-T036 movers, change log, about these rankings with the pick price
  line, FAQ. RC-T037 declaration tracker. RC-T038 class strength and the
  history backfill. RC-T039 metadata, JSON-LD, [year] route and redirect.
  RC-T040 registration points. RC-T041 share image.

Phase 3, owner tools
- RC-T050 admin overview and class page. RC-T051 prospects admin and match
  queue. RC-T052 honors editor. RC-T053 owner board editor and publish.
  RC-T054 owner view, compare view, owner band with the about link, and
  notes on the public page. RC-T055 settings page. RC-T056 writeups admin.

Phase 4, readers and after the draft
- RC-T060 your-picks.ts with tests. RC-T061 your picks panel, tickets,
  league switch and board markers.
- RC-T062 subscriptions actions and the email line. RC-T063 the email
  builder, board-email.ts, its cron, the unsubscribe route and page, the
  admin email block.
- RC-T064 draft picks reader (confirm the ESPN shape, else nflverse only),
  pick-label.ts, the drafted display.
- RC-T065 fantasypros-rookie and league-drafts adapters. RC-T066 player
  linking. RC-T067 archive display. RC-T068 freeze.ts and the frozen
  display.

Phase 5 (later, separate approval, not in this build): a page per prospect
(D12), defensive prospects for IDP leagues (D5), a rookie mock draft tool
("dynasty rookie mock draft" is 1K to 10K).

## 23A. Device pass

Check /rankings/rookies at 360, 768, 1280 and 1920 px in consensus, owner
and compare views, with a dossier open, signed in and signed out (cookie
stash method), with picks set to all, to one league and to off. Check
keyboard-only use of the board, the email line and the owner board editor,
and a screen reader read of one row, one dossier and the your picks panel.
Send the test email and check it in Gmail on the web in light and dark
mode and in one phone mail app. Delete any test rows created (owner board
drafts, notes, the tester's subscription and email log rows) and leave the
published state as the owner had it.

## 24. Launch checklist

- All four crons visible in cron health.
- 2027 class status published, at least 24 listed prospects, admin shows a
  read inside 24 hours for each enabled source.
- The owner publishes his superflex board or accepts launching without it.
- Sitemap contains /rankings/rookies. Submit it in Search Console.
- Final report lists every migration applied and every table created.

## 24A. Reminder the build's final message must give the owner

Put this in the NOTES section of the final message, in plain text:

- The rookie page is live without college statistics and without writeups
  until you add a free CollegeFootballData key.
- Get the key: open https://collegefootballdata.com/key, enter your email
  address, and the key arrives by email. It is free and allows 1,000
  requests a month. The page uses about 30.
- Add it in two places under the name CFBD_API_KEY: the .env.local file in
  the project, and Vercel (Project, Settings, Environment Variables, for
  Production and Preview). Then redeploy.
- Then open /admin/rookie-class and press "Run college sync now". College
  careers fill in within a few minutes. Writeups follow automatically, 12
  players a morning, or press "Write all missing now" on the writeups
  page.
- Confirm the 2027 declaration deadline date on /admin/rookie-class/2027.
- If your Resend plan is the free one, it allows 100 emails a day. Board
  emails stop at 90 a day and the admin page shows how many subscribers
  were skipped.

## 25. Risks the owner accepted by approving this plan

- Every ranking source is undocumented or unlicensed and may block us or
  change shape. The consensus degrades source by source. Admin shows which
  source has gone quiet.
- KeepTradeCut's terms (sections 2.1 and 2.2) prohibit scraping and reuse,
  and FantasyPros terms are believed to as well. The owner chose to use
  both. Neither is named on the public page.
- Writeups are published without a human read. The grounding check blocks
  invented numbers and names, not a clumsy sentence. The owner can edit or
  remove any writeup.
- Before the draft, a "fantasy" order is partly our own position
  adjustment of NFL draft boards.
- The projected round is derived from draft board ranks, not from mock
  drafts, so it is a rough guide until the real pick replaces it.
- The email volume is limited by the Resend plan.
