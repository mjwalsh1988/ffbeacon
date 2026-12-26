# Relay status badges: findings and fix design

Investigated 2026-12-26 against the working tree and the live database. Selects only; no source file and no row was changed. Line numbers are the working tree's.

## 1. Where the badge comes from

- Stored field: relays.availability (text, CHECK relays_availability_check: out, doubtful, questionable, active, ir, pup, released, signed, traded, suspended, waived, none). relays has no metadata column; the source post and the model's answer are on news_ingestions (text, quoted, ai_result).
- Written by: the classify model call. Schema enum lib/relays/extract.ts:61, prompt line lib/relays/extract.ts:93 (live copy: beacon_settings key bd_relay_extract_prompt, category brief_desk, last changed 2026-09-27). normalizeRelayExtraction (extract.ts:194) only checks that the word is in the list. writeRelay stores it (lib/relays/write.ts:460). Nothing maps "DNP" or "activated" in code and no player status is copied in.
- Rendered by: components/relays/relay-card.tsx:50 to 63 (labels), 105 to 108 (choice), 129 to 136 (two chips side by side). "Week 16" and "Out" are two separate chips. The week chip is the week the POST falls in (assignRelayWeek, lib/relays/week.ts:147) and shows on every in-season Relay. Next to the status it reads as one claim, "Week 16 Out".

### The two posts

lions-amon-ra-st-brown-rib-injury-practice (id 21a54492-b7a4-48e9-97d9-561f7b5c50e7)
- kind injury, availability out, week 16, timeline "Monday night vs. Giants", posted 2026-12-24 21:49 UTC, @AdamSchefter.
- headline: "Lions WR Amon-Ra St. Brown ruled out of practice due to rib injury."
- post: "Lions officially listed WR Amon-Ra St. Brown as a non-participant in today's practice due to his rib injury."
- quoted post: "Lions WR Amon-Ra St. Brown told reporters that he broke a rib and whether he can play Monday night vs. the Giants will be a pain tolerance issue."
- ai_result.relay.availability is "out". The model also turned "non-participant" into "ruled out of practice" in the headline.

cardinals-activate-jeremiyah-love-53-man-roster (id 74521de3-c9ca-4afc-a805-20cc6a0f7702)
- kind transaction, availability active, week 16, posted 2026-12-24 20:20 UTC, @AdamSchefter.
- headline: "Cardinals activated rookie RB Jeremiyah Love to their 53-man roster, hoping he plays Sunday at New Orleans."
- post: "Cardinals activated rookie RB Jeremiyah Love to their 53-man roster today, and the team is hoping he will play Sunday at New Orleans."
- ai_result.relay.availability is "active".

The report is right on both posts.

## 2. Root cause

Both cases have the same cause, in three parts:
1. The vocabulary has no value for practice participation, activation, elevation, a designation to return, "questionable to return", or "no injury designation". The model must choose between "none" and the nearest wrong word.
2. The prompt says only "Choose none unless the post states the status". It never says what each word means or that out, doubtful, questionable and active are official game designations. So a missed practice became out, and "activated" became active.
3. Nothing checks it. The grounding check covers numbers, names and teams, not availability.

Not a stale player status: the site's own player record contradicts the St. Brown badge (section 5).

Related defect: updateRelayText (write.ts:699 to 746) reuses the stored availability and never writes a new one, and refreshRelayForNativeEdit (lib/beacon-brief/curate.ts:1239 to 1244) does not pass the fresh one. When a reporter edits a post, or the owner edits a Relay, the badge cannot change. The admin Relays manager neither shows nor edits it.

## 3. How wide it is

Published Relays by stored value (since 2026-09-17; last 30 days in parentheses): active 365 (82), out 479 (98), questionable 156 (38), doubtful 11 (0), ir 153 (25), pup 19 (3), signed 189 (31), released 69 (8), traded 73 (0), suspended 40 (4), waived 31 (5), none 665 (101).

Method: I read the source text of every published Relay with a badge from the last 30 days (294 posts), wrote text rules from that reading, ran them in SQL over all badge rows, and read about 300 of the older ones the rules rejected or were unsure of, many in shortened form. The all-time figures are rule-based, so treat them as close, not exact.

Game status badges (out, doubtful, questionable, active):
- Last 30 days: 218 published. 78 state an official designation or "no injury designation". 140 do not.
- All time: 1,011 published. 320 do, 691 do not.

What the 691 really say (published, all time):
- Shown Active (303): no game status at all 225 (starting jobs, statistics, "returned to the game", "expected to play"), roster activation 46, practice squad elevation 15, full practice 16, limited practice 1.
- Shown Out (297): no stated absence 156 (carted off, tests pending, surgery, injured during a game), out for the season 63, expected to miss time 57, did not practice 13, week to week 6, practice window opened 1, injured reserve 1.
- Shown Questionable (89): "questionable to return" to a game in progress 32, no designation stated 42, day to day 7, week to week 4, practice reports 4.
- Shown Doubtful (2): one "to return", one with no designation.

The 63 season-ending and 57 longer absences are true in substance; "Out" beside a week number is the wrong form. The other groups are misleading.

Roster badges also wrong: about 19 of 153 ir, 7 of 19 pup, 5 of 69 released, 7 of 189 signed, 2 of 40 suspended.

### Wrong badges, last 30 days (read by hand)

Shown Out, source says did not practice:
- lions-amon-ra-st-brown-rib-injury-practice; 49ers-evans-samuel-not-practicing-injuries; trevor-lawrence-non-participant-concussion

Shown Active, source says limited or full practice:
- Limited: jahmyr-gibbs-limited-participant-lions-practice
- Full: trevor-lawrence-full-participant-practice-sunday-cowboys; colston-loveland-full-participant-packers; jayden-daniels-full-participant-practice-sunday-texans; kenneth-walker-full-participant-chiefs-practice

Shown Active, source says activated to the roster:
- cardinals-activate-jeremiyah-love-53-man-roster; dolphins-activate-malik-willis-ir-start-packers; chargers-activate-derwin-james-ir-waive-jaleel-mclaughlin; broncos-activate-rj-harvey-ir-dolphins; patriots-activate-romeo-doubs-53-man-roster; steelers-activate-gennings-dunker-ir; panthers-activate-jonathon-brooks-injured-reserve; jets-activate-tvondre-sweat-injured-reserve

Shown Active, source says elevated from the practice squad:
- joe-mixon-returns-seahawks-rams; seahawks-elevate-rb-joe-mixon; texans-elevate-rb-jawhar-jordan-sunday-jacksonville; falcons-elevate-daniel-jones-browns; texans-elevate-rb-jawhar-jordan-commanders

Shown Questionable, source says questionable (or probable) to return to a game in progress:
- amon-ra-st-brown-questionable-rib-injury; falcons-rb-bijan-robinson-knee-injury-questionable; sione-vaki-questionable-ribs-neck-injury; tank-dell-questionable-shoulder-injury; jayden-daniels-ankle-injury-questionable; michael-penix-jr-shoulder-injury-questionable; seahawks-zach-charbonnet-shoulder-injury-questionable; treylon-burks-questionable-hip-injury; dolphins-ollie-gordon-ii-knee-injury-questionable; saints-tyler-shough-shoulder-probable-return

Shown Questionable, source gives no designation:
- chase-brown-ankle-sprain-colts ("in real doubt"); amon-ra-st-brown-ribs-mnf-giants ("a chance he's able to play"); jahmyr-gibbs-return-ankle-injury (returns); tommy-devito-ribs-injury-patriots-chiefs ("some doubt"); jahmyr-gibbs-unlikely-play-titans-ankle ("unlikely to play"); jayden-daniels-ankle-tests-monday (more tests); slovis-starts-beck-back-spasms-cardinals-eagles; will-anderson-eye-injury-steelers-optimistic; lions-jahmyr-gibbs-ankle-sprain-day-to-day (day to day); colston-loveland-mcl-sprain-ir-avoided (week to week)
- Outside the 30 day window's published set: amon-ra-st-brown-rib-injury-lions-giants (hidden, "pain tolerance").

Shown Out, source states no absence:
- bears-rb-kyle-monangai-carted-off-packers; rudolph-hamstring-howard-starts-steelers; eagles-joe-milton-high-ankle-sprain; eagles-joe-milton-ankle-injury; steelers-elevate-badgley-boswell-back-injury; brandon-aiyuk-out-again-return-timeline-uncertain; mike-evans-achilles-injury-49ers-chargers; trevor-lawrence-concussion-protocol-jaguars-steelers; bears-te-stephen-carlson-acl-injury; bears-lb-devin-bush-acl-tear; matt-lafleur-tucker-kraft-knee-not-acl-status-uncertain; tucker-kraft-leg-injury-packers-bills; sewell-return-six-weeks-regular-season; schwesinger-ankle-injury-hospitalized; jahmyr-gibbs-sideline-ruled-out; browns-schwesinger-ankle-injury; browns-lb-carson-schwesinger-carted-off; penei-sewell-knee-injury-lions; sewell-leg-injury-sunday; deshaun-watson-knee-surgery-march; seahawks-drew-lock-out-season-elbow-injury ("likely"); myles-garrett-hamstring-injury; trey-smith-ankle-kenneth-walker-chiefs-rams ("a good chance"); walker-little-season-ending-injury-jaguars ("feared"); deshaun-watson-knee-injury-browns; deshaun-watson-leg-injury-carted-off; brock-purdy-mid-ankle-sprain-giants; bears-colston-loveland-carted-locker-room; bucky-irving-ankle-injury-retirement-concerns
- Practice window opened: rams-davante-adams-21-day-practice-window-seahawks
- Week to week: carnell-tate-ankle-sprain-week-week; colston-loveland-knee-injury-bears-second-opinion; rams-tight-ends-higbee-allen-injuries

Shown Out, source says a longer absence (true, wrong form):
- Season: cowboys-ferguson-knee-surgery-revel-finger; joe-milton-season-over-high-ankle-sprain-tanner-mckee; aj-brown-out-henderson-designated-return; colts-sauce-gardner-neck-injury-season-ending; packers-tucker-kraft-mcl-tear-season; vikings-andrew-van-ginkel-out-season-shoulder-injury; browns-carson-schwesinger-season-ending-fracture; seahawks-price-acl-tear-season; seahawks-drew-lock-elbow-surgery-season-ending; deshaun-watson-out-season-surgery; deshaun-watson-out-season-knee-injury; malik-washington-acl-out-season
- Weeks or a game: rudolph-out-hamstring-howard-starter; d-andre-swift-knee-injury-out-dolphins ("not expected to play"); michael-penix-out-andy-dalton-qb1-falcons; 49ers-malik-mustapha-forearm-break-surgery; rattler-starts-shough-injury-saints; saints-tyler-shough-shoulder-injury-out-indefinitely; seahawks-quenton-nelson-knee-injury-return-monday

Shown Active, source states no game designation (starting jobs, statistics, in-game returns, "expected to play"):
- cardinals-monitor-jeremiyah-love-snaps-saints; zach-ertz-eagles-reception-record-carmichael; aidan-oconnell-raiders-contract-extension; falcons-start-daniel-jones-buccaneers-andy-dalton; eagles-tanner-mckee-starting-qb-texans; garett-bolles-breaks-sack-record-1437-plays; amon-ra-st-brown-returns-rib-injury; bo-nix-15th-fourth-quarter-comeback; fernando-mendoza-56-yard-td-run-second-longest-qb-season; jets-cade-klubnik-replaces-injured-geno-smith; quinn-ewers-starts-jaguars-60th-qb-season; shedeur-sanders-browns-giants-game; lions-starting-left-tackle-vikings; trevevyon-henderson-return-monday; denzel-boston-clears-concussion-protocol-browns-giants; james-cook-iii-td-streak-12-games; parker-washington-return-shoulder-injury-texans; drake-maye-sideline-kansas-city; jahmyr-gibbs-lions-walk-through-practice; deion-reacts-shedeur-latest-win-browns; bo-nix-game-winning-drives-record-rookie-qb; shedeur-sanders-browns-first-half-21-23-164-yards; matthew-stafford-ucl-sprain-throwing-elbow; jk-dobbins-jaguars-debut-steelers; tee-higgins-cleared-sunday-chiefs; giants-seahawks-nabers-tracy-skattebo-availability; 49ers-promote-brandin-cooks-active-roster; brock-purdy-2026-season-montana-young-comparison; jayden-daniels-clean-mri-ankle-practice-houston; garrett-hamstring-sunday-49ers; tank-dell-shoulder-injury-return; jayden-daniels-returns-game; falcons-penix-back-injury-lions; evans-buckner-play-49ers-giants; daniel-jones-falcons-seahawks-decision; brock-purdy-49ers-giants-sunday; brock-purdy-start-49ers-giants; brock-purdy-practice-49ers; jets-bailey-mri-looks-good-no-missed-time; sam-darnold-start-cowboys; shedeur-sanders-browns-starting-qb; fernando-mendoza-first-nfl-win-starter; rhamondre-stevenson-fourth-touchdown; charbonnet-returns-shoulder-injury; jaguars-cam-little-quinn-ewers-illness-active ("expected to be active"); sam-darnold-returns-starting-seahawks-quad-rib; caleb-williams-beats-lions-first-time-bears-nfc-north-lead

Roster badges wrong in the same window:
- Injured reserve: tristan-wirfs-ir-knee-injury (candidate only); bears-colston-loveland-knee-injury-ir (expected); rams-davante-adams-practice-window-mcvay (window not opening); cardinals-designate-love-return-injured-reserve (designated to return).
- PUP list: 49ers-open-practice-window-isaac-guerendo; bears-open-practice-window-coby-bryant; rams-davante-adams-practice-window
- Signed: jeremiyah-love-activated-cardinals-53-man-roster (limited in practice, activation expected next day); commanders-aiyuk-debut-week-14
- Released: bears-sign-yiadom-release-stevenson (the post is the signing)

## 4. What else reads it

Projections are NOT affected. No projection, ranking, value, start-sit, FAAB, waiver, Power Pulse, Positional WAR or Signal Scout code reads the relays table; every relays reader in app, lib, components and scripts was checked.

Readers of relays.availability:
- components/relays/relay-card.tsx, so every page that draws the card: /brief and its category, team, player and tag feeds, /brief/relay/[slug] and its earlier and later reports, the home page news grid, and the player profile's Beacon Brief tab.
- lib/brief-desk/bundle.ts:234 and 290: the raw value goes to the writing agent in the Relay list.
- lib/brief-desk/datasets.ts:671 injury_timeline (INJURED_AVAILABILITIES, line 37), which feeds the injury timeline and return planner blocks and the "Status" column.
- lib/brief-desk/datasets.ts:771 waiver_targets: a player on the injury timeline is left out of waiver targets.
- lib/brief-desk/datasets.ts:871 week_stat_tiles: "Players ruled out or placed on IR" counts every out and ir.
- Indirectly, the published weekly Brief, which stores its datasets on articles.metadata.datasets.

Not readers: Discord cards (headline and facts only), emails, the Relay share image (kind, headline, facts, source), both RSS feeds, structured data, the player profile's overview teaser (lib/player-profile.ts:1050).

Reported posts and the weekly Brief: neither is in a published edition (they fall in week 16, not yet written). Without this fix the week 16 Brief would list St. Brown as out unless a newer Relay replaced it.

Week 15 Brief (week-15-fantasy-football-news-injuries-2026): 26 injury rows. 22 match their source. Four carry "out" from a post that does not say it: Davante Adams (practice window opening; he was on IR), Joe Milton (season "in jeopardy"; since placed on IR), Brandon Aiyuk ("I don't think this week's gonna happen"), Mike Evans (post says he injured his Achilles). It is a dated record of week 15, so Lawrence, Love, Goedert and Judkins reading "out" is correct for that week even though they carry no designation now. I recommend leaving the edition as it is.

## 5. Player injury status elsewhere

- Stored at players.metadata.sleeper.injury_status (and players.status), written by lib/sync-sleeper-players.ts:436 to 459. Also player_weekly_projections.injury_status for the sleeper source.
- Schedule (vercel.json): daily 06:00 UTC, plus game-day runs on Sunday, Monday and Thursday in season. Last run 2026-12-26 06:01 UTC, success; 7 successes in 4 days. Weekly projections last ran 2026-12-26 12:00 UTC, success.
- Amon-Ra St. Brown: Questionable, Ribs. Contradicts the "Out" badge. Week 16 projection stands at 17.5 PPR (ffbeacon) and 18.3 (sleeper).
- Jeremiyah Love: no injury status, active. Projection 7.4 PPR for week 16. Consistent with being available; the badge was still wrong for what the post said.
- So player statuses are current. Two side notes, outside this fix: there is no extra game-day sync on Friday or Saturday, and late December has games on both days; and build-beacon-projections failed on Dec 23 and 24 with a statement timeout, then succeeded on Dec 25 and 26.

## 6. Fix design: vocabulary

Keep one column, one value per Relay. Extend the list; keep every existing value so old rows stay valid.

| Group | Value | Badge text |
| --- | --- | --- |
| Game | out | Out |
| Game | doubtful | Doubtful |
| Game | questionable | Questionable |
| Game | active | Active |
| Game | no_designation (new) | No injury designation |
| In game | questionable_return (new) | Questionable to return |
| Practice | practice_dnp (new) | Did not practice |
| Practice | practice_limited (new) | Limited in practice |
| Practice | practice_full (new) | Full practice |
| Roster | activated (new) | Activated to roster |
| Roster | elevated (new) | Elevated from practice squad |
| Roster | return_designated (new) | Designated to return |
| Roster | ir, pup, released, signed, traded, suspended, waived | unchanged |
| Outlook | out_season (new) | Out for the season |
| Outlook | sidelined (new) | Expected to miss time |
| Outlook | week_to_week (new) | Week to week |
| Outlook | day_to_day (new) | Day to day |
| None | none | no badge |

Decisions:
- The Outlook group goes one step past the brief. Without it, 120 season-ending and multi-week reports would lose their badge and fall out of the Brief Desk's injury timeline, which needs them. These labels never carry a week.
- "Activated to roster" rather than "Activated from IR": Love's post does not mention IR, and the prompt forbids adding what the post leaves out. It covers IR, PUP and the non-football injury list.
- "Expected to play", "will start" and "good to go" with no designation get no badge. The headline already says it.
- Week: the week shows only inside a Game-group badge, as one chip: "Out, Week 16". Every other Relay loses its week chip. The date stays in the footer and the week filter still works. The week is the post's week, which matched the game's week in every Monday post I read (all were about that night).

## 7. Fix design: code

1. lib/relays/types.ts
   - RELAY_AVAILABILITIES: the 24 values above, none included.
   - Add RELAY_AVAILABILITY_LABELS: Record<RelayAvailability, string> and RELAY_GAME_DESIGNATIONS = new Set(["out","doubtful","questionable","active","no_designation"]).
   - Add relayStatusBadge(availability, week): string | null. Null for null, none and any unknown value. Label alone, or `${label}, Week ${week}` when the value is a game designation and week is not null.

2. lib/relays/availability-evidence.ts (new, pure): the code in section 9. Exports availabilityIsStated and correctedAvailability.

3. lib/relays/extract.ts
   - Replace the availability line of RELAY_PROMPT_SECTION with the wording in section 8, so the seed equals the row.
   - normalizeRelayExtraction stays a shape check.

4. lib/relays/write.ts
   - assessRelay (after line 398): when the extraction's value is not stated by the post, set it to "none". Use ingestion.text, then quotedText(ingestion.quoted) or quotedText(ingestion.retweeted). It never hides the Relay. Return the dropped value so writeRelay can log one info line ("availability out dropped: the post does not state it").
   - RelayTextEdit: add optional availability. updateRelayText passes edit.availability ?? relay.availability ?? "none" to the normalizer and writes availability in the update at line 737. A value that came with opts.ai goes through availabilityIsStated; a value the owner picked is kept as chosen.

5. lib/beacon-brief/curate.ts:1242: pass availability: extraction.availability.

6. Admin correction (so the owner can fix a badge without a developer)
   - app/admin/brief-desk/actions.ts:78: add availability: z.enum(RELAY_AVAILABILITIES).optional() to RELAY_TEXT_EDIT.
   - app/admin/brief-desk/relays/page.tsx: select availability and pass it in the row.
   - components/admin/brief-desk/relays-manager.tsx: show "Badge: ..." in the row, and add a labeled native select to the edit form ("Status badge", first option "No badge").

7. components/relays/relay-card.tsx: delete AVAILABILITY_LABELS (50 to 63) and the week chip (129 to 131). Render relayStatusBadge(relay.availability, relay.week) as one ss-tag-ink chip. Update the header comment. No loader change; RelayCardData keeps both fields.

8. lib/brief-desk/datasets.ts
   - INJURED_AVAILABILITIES: out, doubtful, ir, pup, out_season, sidelined, week_to_week, return_designated (he is still on the reserve list).
   - buildInjuryTimelineDataset, line 683: also skip practice_dnp, practice_limited, practice_full and questionable_return, so a Wednesday practice report neither lists a player nor clears an earlier ruling.
   - Line 871: count out, out_season and ir.
   - source_note at 742: "Players the period's Relays report as out, out for the season, expected to miss time, week to week, doubtful, on injured reserve or on PUP, by their newest report." Keep the rest.
   - Accepted effect: a torn ACL or "carted off" post with no stated absence no longer lists the player until a later post states one. The headline still reaches the writer.

9. components/brief-desk/blocks/injury-timeline.tsx: STATUS_GROUPS gains out_season, sidelined, week_to_week and return_designated with the shared labels; the table's Status cell (line 226) shows the label, not the raw value. Stored editions hold old values and keep working. This file has uncommitted edits: build on them.

10. lib/database.types.ts: no change (the column stays string | null).

Tests:
- New lib/relays/availability-evidence.test.ts: both reported posts, the cases in section 9, and Relays with no quoted post.
- New lib/relays/types.test.ts: every value has a label; only game designations carry a week; week null gives no week; an unknown value gives null.
- extract.test.ts: the prompt names every value in RELAY_AVAILABILITIES, and the schema enum matches.
- write.test.ts: an unstated "out" is stored as none and the Relay still publishes; a native edit replaces the badge; an owner's edit without the field keeps it.
- datasets.test.ts: practice reports neither add nor clear; out_season counts in the tile; week_to_week is listed.
- New relay-card test: St. Brown shows "Did not practice" and no "Week 16"; an Out Relay shows the single text "Out, Week 16".

Accessibility: the badge is one real text node in the header paragraph, read before the headline. Each label is a full phrase and does not lean on color or on a neighboring chip.

## 8. Fix design: migration and prompt

supabase/migrations/0430_relay_status_vocabulary.sql. Check the number is still free. The table's policies do not change; repeat the relays and beacon_settings access notes in the header, as 0387 does. Apply BEFORE the code is deployed: new code against the old constraint fails its insert. Old code against the new constraint is safe.

```sql
alter table public.relays drop constraint if exists relays_availability_check;
alter table public.relays add constraint relays_availability_check
  check (availability in (
    'out','doubtful','questionable','active','no_designation','questionable_return',
    'practice_dnp','practice_limited','practice_full',
    'activated','elevated','return_designated',
    'ir','pup','released','signed','traded','suspended','waived',
    'out_season','sidelined','week_to_week','day_to_day','none'));
```

That is 24 values with none. The prompt row changes in the same file with replace() on bd_relay_extract_prompt, then a DO block that raises an exception if the row does not contain "practice_dnp" afterward. bb_categorize_prompt carries no copy of this section since 0315.

Replace this exact line:

availability: one of out, doubtful, questionable, active, ir, pup, released, signed, traded, suspended, waived, none. Choose none unless the post states the status.

With this text:

```text
availability: one value for the player the headline is about, chosen only from what the post says. A practice report, a roster move and a game status are three different things. Never turn one into another. When the post does not state one of these, or you are unsure, choose none. None is a good answer and a common one.

Game status, only when the post gives the team's official status for a game:
out: ruled out, listed as out, downgraded to out, or inactive.
doubtful: listed as doubtful.
questionable: listed as questionable for a game.
active: officially active on game day, on the actives list.
no_designation: no injury designation or game status, or off the injury report.
questionable_return: questionable, doubtful or probable to return to a game being played now.

Practice, when the post reports practice and gives no game status:
practice_dnp: did not practice, or a non-participant.
practice_limited: a limited participant.
practice_full: a full participant.

Roster move, when that is the news:
activated: activated from injured reserve, PUP or another list, or to the 53-man roster. This is not active.
elevated: elevated from the practice squad. This is not active.
return_designated: designated to return, or the practice window opened.
ir: placed on or remaining on injured reserve. Not a player who might go there.
pup: on the physically unable to perform list.
released, waived, signed, traded, suspended: the move has happened or is agreed. A player claimed off waivers is signed.

Length of an absence, when the post states it and gives no game status or roster move:
out_season: his season is over. Not when it is feared, likely or possible.
sidelined: he will miss a stated game or a stated number of games or weeks, or is out indefinitely.
week_to_week: called week to week.
day_to_day: called day to day.

Choose none for a player who left a game, was carted off, is having tests or surgery, has replaced someone, will start, is expected to play or is called good to go, unless the post also states one of the values above. Missing practice is never out. Being ruled out of practice is practice_dnp. Joining the 53-man roster is never active.
```

Also insert one sentence at the end of the headline paragraph, after "no quotation of the reporter.": " Use the post's own word for a practice report: a player who did not practice is never \"ruled out\"."

lib/relays/extract.ts must match the row word for word.

## 9. availability-evidence.ts

Drafted and run on the 31 sample posts below. Tighten the types when moving it in: TESTS and LADDER are keyed by RelayAvailability.

```ts
import type { RelayAvailability } from "./types";

type Status = RelayAvailability;

/** Lowercase, straight apostrophes, no links, single spaces. */
function flat(text: string | null | undefined): string {
  return (text ?? "")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const DAY = "(?:today|tonight|sunday|monday|tuesday|wednesday|thursday|friday|saturday|this week|week \\d+|vs|against)";
const SPAN = "(?:\\d+|one|two|three|four|five|six|eight|multiple|several|few|couple|month)";

const RULED_OUT = [
  /\brul(?:e|es|ed|ing)(?: \w+)? out\b(?! of [^.]{0,25}practice)(?! (?:for )?(?:the )?(?:rest of the |remainder of the )?(?:\d+ )?season)/,
  /\bdowngrad\w+ .{0,90}\bto out\b/,
  /\binactives?\b/,
  /\b(?:listed|listing) .{0,60}\bas out\b/,
  new RegExp(`\\b(?:is|are|be|was|remains?|officially|listed as|now) out(?: again)?(?: for)?(?: [\\w']+)? (?:${DAY}|due to|for the (?:rest|remainder) of the game)`),
  /\bremains out\b/,
  /will not return (?:today|tonight|to the game)/,
];
const RULED_OUT_HEDGED =
  /(?:chance|could|might|may|likely|unlikely|\bif\b)[^.]{0,60}\b(?:be|is) out\b|(?:not|n't|yet to)(?: \w+)? rul\w+ (?:\w+ ){0,3}out/;

const PLACED_ON_IR = /\b(?:plac|put)\w*[^.]{0,80}\b(?:injured reserve|ir)\b/;
const ON_IR = /(?:plac|put|going|mov|land|remain|\bon\b)\w*[^.]{0,80}\b(?:injured reserve|ir)\b/;
const IR_HEDGED =
  /(?:candidate|expected to land|expected to avoid|likely|could|consider\w*|possib\w+|avoid|\bnot (?:\w+ ){0,3}(?:plac|put)|decisions)[^.]{0,70}\b(?:injured reserve|ir)\b|\bir candidate/;

/** Does this text state this status? One entry per badge that needs proof. */
const TESTS: Record<string, (t: string) => boolean> = {
  out: (t) => RULED_OUT.some((r) => r.test(t)) && !RULED_OUT_HEDGED.test(t),
  doubtful: (t) => /\bdoubtful\b/.test(t) && !TESTS.questionable_return(t),
  questionable: (t) => /\bquestionable\b/.test(t) && !TESTS.questionable_return(t),
  active: (t) =>
    /\b(?:is|are|be|officially|both|listed as|now) active\b(?! roster)|\bactives\b|\bactive (?:today|tonight|vs|against)/.test(t) &&
    !/(?:expected|likely|hop\w+|could)[^.]{0,30}\bactive\b/.test(t),
  no_designation: (t) =>
    /\bno (?:official )?(?:injury|game) ?(?:status|designation)|not (?:have|carry) an? (?:injury|game) +(?:status|designation)|\b(?:off|removed from) (?:the )?(?:\w+ )?injury report|without an? (?:injury|game) (?:status|designation)/.test(t),
  questionable_return: (t) => /\b(?:questionable|doubtful|probable)(?: \w+)? to return\b/.test(t),
  practice_dnp: (t) =>
    /non-?participant|(?:did not|didn't|\bnot|won't|will not|missed|sit out|sat out|held out of|hasn't)(?: \w+)? practic(?:e|ed|ing)\b/.test(t),
  practice_limited: (t) =>
    /limited(?: \w+)? (?:participant|participation|practice|in practice|work)/.test(t) && !/unlikely/.test(t),
  practice_full: (t) =>
    /\bfull(?:y)?(?: \w+)? (?:participants?|participation|practice)|practiced (?:in )?full/.test(t) &&
    !/expected to be a full/.test(t),
  activated: (t) =>
    /\bactivat(?:e|ed|es|ing)\b/.test(t) && !/(?:not|n't) activat|(?:will|to) be activated|confident/.test(t),
  elevated: (t) => /\belevat(?:e|ed|es|ing)\b/.test(t),
  return_designated: (t) =>
    /designat\w+[^.]{0,60}(?:to|for) return|open\w*[^.]{0,60}practice window/.test(t) &&
    !/(?:not|n't|whether)[^.]{0,40} open/.test(t),
  ir: (t) => ON_IR.test(t) && !IR_HEDGED.test(t) && !/on track to be activated/.test(t),
  pup: (t) => /\bpup\b|physically unable/.test(t) && !/not on the pup/.test(t),
  out_season: (t) =>
    /(?:out|done|over|miss|sidelined|lost|down)[^.]{0,25} (?:for )?(?:the )?(?:rest of the |remainder of the |entire |2026 )?(?:regular |\d+ )?season\b|season(?:'s)? is (?:now )?over|season-ending|ending his (?:\w+ )?season|end his season|season to an end/.test(t) &&
    !/(?:could|might|may|feared|likely|jeopardy|pre-?season|chance|possib\w+|last|if not|facing|potential\w*)[^.]{0,80}season|last season/.test(t),
  week_to_week: (t) => /week[- ]to[- ]week/.test(t),
  day_to_day: (t) => /day[- ]to[- ]day/.test(t),
  sidelined: (t) =>
    (new RegExp(`\\b(?:will|to|now|is|are) (?:likely )?(?:miss|be sidelined|be out|out)[^.]{0,60}\\b${SPAN}\\b`).test(t) ||
      /\bout (?:for )?at least|out indefinitely|sidelined indefinitely|(?:will|expected to|going to) miss\b|sidelining him|(?:will not|won't|not expected to) play/.test(t)) &&
    !/not expected to miss/.test(t),
  signed: (t) => /\b(?:re-?)?sign(?:s|ed|ing|ng)?\b|claim|\bagree|\bdeal\b|contract|extension/.test(t),
  released: (t) => /releas|part(?:ing|ed)? ways|\bcut\b|cutting|clear\w* waivers|free agent|terminat|moving on/.test(t),
  waived: (t) => /waiv|\bcut\b|releas/.test(t),
  traded: (t) => /trad|acquir|deal|\bsend|exchange/.test(t),
  suspended: (t) => /suspen|exempt|\bban/.test(t),
};

export function availabilityIsStated(value: Status, own: string | null, quoted: string | null): boolean {
  if (value === "none") return true;
  const test = TESTS[value];
  if (!test) return false;
  const o = flat(own);
  if (/has returned|returned to the game/.test(o)) return false;
  return test(o) || test(flat(quoted));
}

const LADDER: Record<string, Status[]> = {
  out: ["out", "out_season", "practice_dnp", "return_designated", "ir", "week_to_week", "sidelined", "day_to_day"],
  doubtful: ["questionable_return", "doubtful"],
  questionable: ["questionable_return", "questionable", "practice_dnp", "practice_limited", "practice_full", "week_to_week", "day_to_day"],
  active: ["active", "no_designation", "activated", "elevated", "return_designated", "practice_full", "practice_limited"],
  ir: ["return_designated", "ir", "activated"],
  pup: ["return_designated", "activated", "pup"],
  released: ["released", "signed"],
  signed: ["signed", "activated", "elevated", "practice_limited", "traded"],
  waived: ["waived"],
  traded: ["traded"],
  suspended: ["suspended"],
};

export function correctedAvailability(stored: Status, own: string | null, quoted: string | null): Status {
  const ladder = LADDER[stored];
  if (!ladder) return stored;
  const texts = [flat(own), flat(quoted)];
  if (/has returned|returned to the game/.test(texts[0])) return "none";
  for (const t of texts) {
    if (!t) continue;
    if (stored === "ir" && PLACED_ON_IR.test(t) && !IR_HEDGED.test(t)) return "ir";
    const hit = ladder.find((v) => TESTS[v](t));
    if (hit) return hit;
  }
  return "none";
}
```

Test cases (stored value, post, quoted post, expected value). Several texts are shortened.

```ts
const cases: Array<[string, string, string | null, string]> = [
  ["out", "Lions officially listed WR Amon-Ra St. Brown as a non-participant in today\u2019s practice due to his rib injury. https://t.co/x", "Lions WR Amon-Ra St. Brown told reporters that he broke a rib and whether he can play Monday night vs. the Giants will be a pain tolerance issue.", "practice_dnp"],
  ["active", "Cardinals activated rookie RB Jeremiyah Love to their 53-man roster today, and the team is hoping he will play Sunday at New Orleans.", null, "activated"],
  ["signed", "Added help in Arizona: ", "Jeremiyah Love will be limited in practice today but coach Mike LaFleur said he's confident that Love will be activated to the 53 tomorrow.", "practice_limited"],
  ["active", "WR Amon-Ra St. Brown now has returned.", "Lions say WR Amon-Ra St. Brown is questionable to return tonight due to a rib injury.", "none"],
  ["questionable", "Lions say WR Amon-Ra St. Brown is questionable to return tonight due to a rib injury.", null, "questionable_return"],
  ["out", "Patriots ruled out RB TreVeyon Henderson for Sunday vs. Jets.", null, "out"],
  ["out", "Lions now have downgraded WR Amon-Ra St. Brown to out due to his rib injury.", null, "out"],
  ["out", "Tank Dell is inactive tonight: ", "Our inactives", "out"],
  ["out", "Bears RB Kyle Monangai was carted off vs. the Packers.", null, "none"],
  ["out", "Mason Rudolph will miss multiple weeks due to his Grade 3 hamstring strain.", null, "sidelined"],
  ["out", "The Patriots are concerned that QB Drake Maye fractured his ankle. Either way, he is out indefinitely, if not for the season.", null, "sidelined"],
  ["out", "Further testing revealed the team and Dart now are facing the possibility of season-ending knee surgery, sources tell ESPN.", null, "none"],
  ["out", "Browns QB Deshaun Watson is out for the season after sustaining a fracture.", null, "out_season"],
  ["out", "Andy Reid said \"there's a good chance\" Trey Smith (left ankle) will be out for Thursday's game against the Rams.", null, "none"],
  ["out", "Saints QB Tyler Shough is out indefinitely, as reported. Doctors consider it a six-week injury, meaning it's possible that Shough's season is over.", null, "sidelined"],
  ["active", "Bears S Dillon Thieneman has cleared concussion protocol and does not carry an injury  designation for Friday's game; he's good to go.", null, "no_designation"],
  ["active", "Bills TE Dalton Kincaid is active tonight vs. the Chiefs.", null, "active"],
  ["active", "49ers promoted WR Brandin Cooks to their active roster.", null, "none"],
  ["active", "Commanders look to be getting back their QB: ", "Jayden Daniels throwing again today. Expected to be a full participant in practice.", "none"],
  ["ir", "Browns placed QB Dillon Gabriel on injured reserve, designated for return, due to a back injury.", null, "ir"],
  ["ir", "#Jets rookie WR Omar Cooper Jr. is going to be placed on Injured Reserve, sources say. He'll be designated to return.", null, "ir"],
  ["ir", "Cardinals designated RB Jeremiyah Love to return from injured reserve today.", null, "return_designated"],
  ["ir", "#Rams star Myles Garrett, working his way back from knee surgery that landed him on Injured Reserve, is on track to be activated ahead of Sunday.", null, "none"],
  ["ir", "Bucs left tackle Tristan Wirfs is a strong IR candidate due to a knee issue from Sunday, per sources.", null, "none"],
  ["ir", "DT Daron Payne suffered a significant foot injury that will knock him out and likely land him IR", null, "none"],
  ["ir", "Falcons QB Michael Penix Jr. will not need surgery but he is going to be placed on injured reserve, per sources.", null, "ir"],
  ["out", "The Philadelphia Eagles are not planning to place quarterback Jalen Hurts on injured reserve, even as he remains sidelined indefinitely.", null, "sidelined"],
  ["ir", "Steelers DT Derrick Harmon, who remains on injured reserve, returned to practice.", null, "ir"],
  ["signed", "Colts announced they acquired center Sedrick Van Pran-Granger in exchange for a 2027 sixth-round draft pick.", null, "traded"],
  ["signed", "Veteran edge rusher Ogbo Okoronkwo is signng with the 49ers today.", null, "signed"],
  ["questionable", "Tests showed that Lions TB Jahmyr Gibbs suffered a low ankle sprain that will leave him day to day", null, "day_to_day"],
];
```

Result: all 31 pass.

## 10. Fix design: stored Relays

New one-time script scripts/fix-relay-status-badges.ts, after the migration. Dry run by default; writes only with --apply.
- Read relays where availability is not none, joined to news_ingestions (text, quoted, retweeted), paged by 1,000 with range, ordered by id.
- next = correctedAvailability(availability, text, quoted text or retweeted text). Print slug, old, new and the first 120 characters of the post for each change, then counts by old and new value.
- Update with .eq("id", id).eq("availability", old). Change availability only; leave updated_at, the headline and Discord alone.
- Write the old value of each changed row to data/relay-status-badges/before.json first, so it can be reversed.
- Idempotent for a finished run: corrected values are not in the script's ladder, or resolve to themselves.

Equivalent SQL for the two reported posts, if they should go first:

```sql
update public.relays set availability = 'practice_dnp'
  where slug = 'lions-amon-ra-st-brown-rib-injury-practice' and availability = 'out';
update public.relays set availability = 'activated'
  where slug = 'cardinals-activate-jeremiyah-love-53-man-roster' and availability = 'active';
```

One row each. St. Brown's headline still says "ruled out of practice". Recommended edit in the Relays manager: "Lions listed WR Amon-Ra St. Brown as a non-participant in practice due to his rib injury." That edit also refreshes its Discord card.

Expected size: about 766 rows, 757 of them published (active about 331 rows, out 302, questionable 91, ir 19, pup 7, signed 7, released 5, doubtful 2, suspended 2). About 460 of them end with no badge. These come from the SQL form of the rules; the TypeScript form in section 9 is slightly stricter and I did not run it over the table. The builder should compare the dry run with these figures and read the list before --apply. A total more than about 30 away needs an explanation first.

Caches: the Relay page and the feeds read the database on each request, so they change at once. The home page news is cached for 5 minutes (lib/home-content.ts:114, tag "home") and clears itself. Published Brief pages do not show the badge. No manual clearing is needed.

Order: migration 0430, deploy, script dry run, script --apply, then check both reported pages.

## 11. For the site owner to see before it ships

- New badge labels: No injury designation; Questionable to return; Did not practice; Limited in practice; Full practice; Activated to roster; Elevated from practice squad; Designated to return; Out for the season; Expected to miss time; Week to week; Day to day.
- A week number now appears only with a game status, as "Out, Week 16". Other reports lose their week badge.
- About 460 older reports lose their status badge, because the post never stated one.
- The new prompt wording in section 8, and the St. Brown headline edit in section 10.
- Admin only: the field name "Status badge" and its option "No badge".

## 12. Open points for the reviewer

- The Outlook group: keep it (my recommendation), or drop it and give those reports no badge.
- "Will not play Sunday, per the coach" becomes "Expected to miss time", because it is not an official designation. Mapping it to Out is defensible.
- A player reported out early in the week and then only "expected to play" stays on the Brief Desk injury timeline, because the second post no longer carries a value. Before, "active" cleared him. The writer still sees both headlines.
- Not checked: the live pages in a browser, and Detroit's or Arizona's own sites. The findings rest on the stored posts.
