# Review: Relay status badges, investigation and fix design

Reviewed 2026-12-26. Selects only. No source file or row was changed.

## Verdict

BUILD WITH CHANGES. The root cause is right and the counts are right. The design is not safe as written in five places: the text check lets false badges through, a badge-only edit can hide a published report, the prompt goes live before the code that can answer it, the weekly Brief loses its "he is back" signal, and the stored-row script assigns some wrong badges. Build it as two pieces. The exact changes are in "Required changes".

Findings: 3 high, 6 medium, 4 low.

## How it was checked

- I took the TypeScript rules out of section 9 of the report as written and ran them on the text of all 1,605 stored Relays whose badge is not "none" (read through the Supabase tool, run on my machine). The report says this was never done.
- I read the source text of my own sample of 40 game badges from the last 30 days, of all 308 rows the script would give a new value, of the doubtful, active and questionable rows it keeps, of most of the kept "out" and "ir" rows, and samples of the rows it would clear.
- I wrote 47 test sentences against the check, then a shorter replacement check, and ran that on the same rows.

## 1. Root cause and readers

Confirmed. The model picks the value (lib/relays/extract.ts:61 and 93), only the word itself is checked (extract.ts:194), lib/relays/write.ts:460 stores it, and components/relays/relay-card.tsx:129 to 136 draws "Week 16" and "Out" side by side. updateRelayText (write.ts:704, 737) never writes a new value, and curate.ts:1242 does not pass one.

Projections do not read it. Discord cards, emails, both RSS feeds, the share image and structured data do not read it.

One reader is reported wrongly. The report says "Published Brief pages do not show the badge". They can: the relay_quote block (components/brief-desk/blocks/relay-quote.tsx:28) draws the live RelayCard. The published week 1, 2 and 3 Briefs contain that block, so a corrected badge will also change there (within 5 minutes, app/brief/[slug]/page.tsx:59). That is acceptable, but it must be known.

Writers: writeRelay is called from four places in curate.ts (1127, 1835, 2060, 2233) and from scripts/backfill-relays.ts. All go through assessRelay, so a check there covers them all.

## 2. The count

"140 of 218" is believable. The table has 218 published game badges in the last 30 days.

My sample of 40 (the report read every row in this window, so mine overlaps it; it was chosen by a hash of the row id): 14 supported, 26 not supported, 65 percent. The report's figure is 64 percent. Two of my 26 (Ferguson's season-ending surgery, Shough out indefinitely) are true in substance and wrong only in form.

By the TypeScript rules, all time: 295 of 1,011 have the stored word stated. Another 26 "active" rows are really "no injury designation". That agrees with the report's 320.

## 3. The vocabulary

Every new label is a phrase that cannot be mistaken for a game status, with one caution: "Questionable to return" begins with a game status word. It is the team's own wording, all 34 stored cases were right, and with no week beside it I accept it.

Accuracy of the new values on the stored rows, read by hand:

| New value | Rows | Wrong or overstated |
| --- | --- | --- |
| questionable_return | 34 | 0 |
| no_designation | 26 | 0 |
| practice_full | 16 | 0 |
| practice_limited | 2 | 0 |
| practice_dnp | 16 | 1 wrong player, 1 future tense |
| activated | 46 | 3 not yet happened |
| elevated | 16 | 1 stale |
| return_designated | 14 | 0 |
| out_season | 56 | 2 wrong, 3 overstated |
| sidelined | 60 | 0 false, 3 weaker than the post ("will not play Sunday") |
| week_to_week | 10 | 0 |
| day_to_day | 7 | 0 |

Smaller set: use 10 new values. Drop week_to_week and day_to_day. They cover 17 of 1,605 badges, the headline already carries those words, and each is one more near neighbor of "sidelined" for the model to confuse. Keep out_season and sidelined: they cover 116 true reports and the weekly Brief needs them. The practice values are the bug itself and must stay.

"No badge when unsure" is asked of the model and enforced only by the text check, which is the weak part (next section).

## 4. The code check. HIGH

It is biased the wrong way. On stored rows it does well: I found no kept "active" or "questionable" badge that its text contradicts. On sentences a reporter would plausibly write, 33 of my 47 test sentences got a false badge through. The model must also choose the wrong word for one to appear, but that is the exact failure being fixed. Examples that pass today:

- out: "Tests ruled out a fracture for Lions WR Amon-Ra St. Brown"
- out: "MRI has ruled out a torn ACL for Bears TE Colston Loveland"
- out: "St. Brown is out there today, working on a side field"
- out: "Coach declined to rule out QB Jaxson Dart for Sunday"
- out: "St. Brown has been ruled out for practice today" (the reported bug, one word different)
- out: "With Mike Evans ruled out Sunday, WR Ricky Pearsall did not practice today" (another player)
- active: "WR Terry McLaurin will not be active today"
- active: "Whether Ladd McConkey will be active tonight is a pregame decision"
- questionable: "RB James Cook is no longer questionable and will play"
- practice_full: "Joe Burrow was not a full participant today"
- practice_dnp: "Lamar Jackson, who did not practice Wednesday, was a full participant today"
- activated: "Cardinals have yet to activate RB Jeremiyah Love"; "Cardinals plan to activate RB Jeremiyah Love on Saturday"
- out_season: "Lions fear Aidan Hutchinson suffered a season-ending torn ACL" (a real stored post); "Colts QB avoided a season-ending injury"

Second cause: the quoted post counts as proof even when the reporter's own post is about something else. Of 12 kept game badges that rest only on the quoted post, 4 are wrong or stale:
- cooper-rush-starts-falcons-steelers-tua-oblique: headline is that Rush starts, badge "Out"
- puka-nacua-return-eagles-mcvay: could return next week, badge "Doubtful"
- lions-penei-sewell-mcl-sprain-mri and aaron-donald-inactive-return-giants-mnf: a status for a game already over, under a later report

More patterns for each case would repeat the return-week parser's three rounds. Use one short check that can only remove a badge:
1. A few positive phrases per value.
2. One shared list of doubt and negation words. If any stands BEFORE the matched phrase in the same sentence, the badge is dropped. Words after the phrase do not count, so "listed as questionable, is expected to play" keeps its badge.
3. "Ruled out" followed by an injury finding, or by practice or a walk-through with no game named, is dropped.
4. A post that reports practice participation never carries out, doubtful or active. Two different practice phrases in one post give no practice badge.
5. The quoted or reposted text counts only when the reporter's own text, without links, is 60 characters or shorter ("Puka update:"), AND the quoted text holds the last name of a player linked to the Relay as primary. assessRelay already has the names.

I wrote this for the four game values and ran it on the stored rows. It is a starting point for the builder (add the name rule in 5, which this code does not have):

- It keeps 274 of the 294 published game badges the section 9 rules keep: out 170 of 182, questionable 61 of 67, doubtful 7 of 9, active 36 of 36. It adds none. Three of the 20 it loses are ones listed above as wrong (Rush, Sewell, Donald) and a fourth is the Nacua "Doubtful".
- None of my 18 false game-status sentences gets through, against all 18 before. The one with a quoted post about another player still does until the name rule is added.

```ts
const DOUBT = /\b(?:not|never|no longer|yet to|whether|if|unless|could|might|may|likely|unlikely|expect\w*|hop(?:e|es|ing|eful)|plan(?:s|ning)?|fear\w*|believed|possib\w+|chance|doubt|declin\w+|refus\w+|avoid\w*|almost|potential\w*|candidate|consider\w*|until|week after)\b|n't\b/;
const P = {
  out: /\brul(?:e|es|ed|ing)(?: \w+)? out\b|\bdowngrad\w+ .{0,90}\bto out\b|\binactive\b|\b(?:listed|listing) .{0,60}\bas out\b|\b(?:is|are|be|officially|now) out (?!there|here|on the field)(?:for |of )?(?:today|tonight|sunday|monday|thursday|friday|saturday|this week|due to|vs|against)/,
  questionable: /\bquestionable\b/, doubtful: /\bdoubtful\b/,
  active: /\b(?:is|are|be|officially|both) active\b(?! roster| in )|^actives\b/,
};
const PRACT = /non-?participant|(?:did not|didn't|not|won't)(?: \w+)? practic|(?:limited|full)(?: \w+)? participant/;
export function stated(v, own, quoted) {
  const o = flat(own); const t = o.length <= 60 && quoted ? o + ". " + flat(quoted) : o;
  if (/has returned|returned to the game/.test(o)) return false;
  if (PRACT.test(t) && v !== "questionable") return false;
  if (/\b(?:questionable|doubtful|probable)(?: \w+)? to return\b/.test(t)) { if (v !== "out") return false; }
  for (const s of t.split(/(?<!\b(?:vs|jr|sr|st|no|[a-z]))[.!?;](?:\s|$)/)) {
    const m = P[v].exec(s); if (!m) continue;
    if (DOUBT.test(s.slice(0, m.index)) || /declin\w+ to$|refus\w+ to$/.test(s.slice(0, m.index).trim())) continue;
    if (v === "out" && /rul\w+ out (?:an?|any|fracture|break|tear|torn|surgery|structural|ligament)\b/.test(s)) continue;
    if (v === "out" && /rul/.test(m[0]) && /practice|walk-?through/.test(s.slice(m.index)) && !/game|suffered/.test(s.slice(m.index))) continue;
    if (v === "out" && /season/.test(s.slice(m.index)) && !/game/.test(s)) continue;
    if (v === "questionable" && /last week|no longer/.test(s)) continue;
    if (v === "doubtful" && /doubtful that/.test(s)) continue;
    return true;
  }
  return false;
}
```

The same shape (a phrase, no doubt word before it in the sentence) must be used for the other new values. For "sidelined" the word "expected" belongs to its own phrase ("expected to miss"), so match that phrase whole. For out_season, "into the regular season" is not a match. Roster values already stored (signed, released, traded, waived, suspended, ir, pup) can keep the section 9 phrases plus the doubt rule.

Tests: every false sentence in this section must give no badge, beside the 31 cases in the report.

## 5. Migration 0430. HIGH for the prompt, the rest is safe

- Constraint: safe. Every stored value stays in the list, there are no triggers on relays, and the table is small. The live constraint matches the report. 0430 is the next free file number.
- Constraint order: it must be applied before the deploy. New code against the old constraint makes the insert throw, and the post is not published. Old code with new values is safe: an unknown value draws no badge.
- Prompt order: wrong in the design. The old code's answer format is locked to the old 12 words. With the new prompt live first, the model is told to answer "activated" or "out_season" and can only write "active" or "out". That makes the reported bug more likely until the deploy. Put the prompt in its own file, 0431, applied right AFTER the deploy. New code with the old prompt is safe because of the check.
- The setting is stored as a JSON string. The replace must be written as to_jsonb(replace(value #>> '{}', old, new)), as 0387 does. A plain replace on value misses line breaks and quotes. The live row holds the exact line to replace, once, and the headline sentence once.
- The row stays editable in admin. No policy change is needed (relays: public select, service role all; beacon_settings: service role only). No type regeneration.
- 0409 and later are in the folder, and the last migration recorded on the live database is client_error_reports (0408). 0430 does not depend on them, but the release list must keep this order clear.

## 6. The correction script. HIGH

What the TypeScript rules do to the whole table (all rows, published in parentheses). 767 rows change (758). 459 go to no badge. 308 get another value.

- active: 228 none (226), 46 activated, 26 no_designation, 15 elevated, 15 practice_full, 1 practice_limited; 36 kept
- out: 164 none (161), 60 sidelined (59), 56 out_season (55), 13 practice_dnp, 6 week_to_week, 2 ir, 1 return_designated; 183 kept (182)
- questionable: 43 none (42), 33 questionable_return (32), 7 day_to_day, 4 week_to_week, 3 practice_dnp, 1 practice_full; 67 kept
- doubtful: 1 none, 1 questionable_return; 9 kept
- ir: 13 none, 7 return_designated; 133 kept
- pup: 1 none, 6 return_designated; 12 kept
- released: 4 none, 1 signed; signed: 3 none, 2 traded, 1 elevated, 1 practice_limited; suspended: 2 none; traded and waived: no change

The totals agree with the report's estimate of 766 and 757.

Wrong new values among the 308, found by reading:
- Plainly false (5): eagles-rb-will-shipley-plantar-fascia-tear to "Injured reserve" (the post says Tank Bigsby is on IR); nick-bosa-calf-injury-49ers-cardinals to "Injured reserve" (the team is deciding); taylor-moton-blood-clot-lung-regular-season to "Out for the season" ("expected to miss time into the regular season"); lions-aidan-hutchinson-torn-acl-season-ending to "Out for the season" ("fear"); tua-tagovailoa-back-injury-falcons-return to "Did not practice" (that was Penix)
- Not yet happened (3): 49ers-activate-mykel-williams-seahawks, panthers-activate-jonathon-brooks-injured-reserve, patriots-activate-aj-brown-ir-jets
- Overstated (3): jaguars-davon-hamilton-torn-quad-out-season, packers-tucker-kraft-mcl-tear-season, 49ers-colton-mcgivitz-season-ending-ankle-injury
- Stale (1): joe-mixon-returns-seahawks-rams, a post-game statistic shown as "Elevated from practice squad"

So 12 of 308, about 4 percent, would swap one false badge for another. A random 55 held 3 of them. None of the rows sent to "no badge" becomes false.

Recommendation: the script only REMOVES. Under the section 9 rules that is 763 rows (754 published): active 331, out 301, questionable 91, ir 19, signed 7, pup 6, released 4, doubtful 2, suspended 2. The shorter check above will remove about 20 more. Then a fixed list of ids, in the script and read by a person, sets the correct value on the recent rows the week 16 Brief will read:

- lions-amon-ra-st-brown-rib-injury-practice: practice_dnp
- cardinals-activate-jeremiyah-love-53-man-roster: activated
- 49ers-evans-samuel-not-practicing-injuries: practice_dnp
- jeremiyah-love-activated-cardinals-53-man-roster: practice_limited
- joe-milton-season-over-high-ankle-sprain-tanner-mckee and cowboys-ferguson-knee-surgery-revel-finger: out_season
- colston-loveland-full-participant-packers and trevor-lawrence-full-participant-practice-sunday-cowboys: practice_full
- 49ers-open-practice-window-isaac-guerendo and rams-davante-adams-21-day-practice-window-seahawks: return_designated
- watson-jacobs-clear-injury-report-packers-bears and bears-thieneman-cleared-concussion-protocol-packers: no_designation
- seahawks-elevate-rb-joe-mixon: elevated
- rudolph-out-hamstring-howard-starter: sidelined

I read the source post of each of these. Delete correctedAvailability and its LADDER; nothing else needs them.

Script safety:
- It must write the relays table directly, never updateRelayText. There are no database triggers, so a direct update of availability sends nothing to Discord or email. Confirmed.
- Keep: dry run by default, saved old values, .eq on the old value, updated_at untouched.
- Also stop when any read fails, and fail when the number of saved rows differs from the number read.
- No headline or body edit belongs in the script. The St. Brown headline is one hand edit in the admin. That edit updates the existing Discord card; it does not post a new one.
- What changes for readers: Relay pages, feeds, player tabs, the home page grid (within 5 minutes), and the quoted cards in the week 1 to 3 Briefs. RSS, the share image and Discord do not change.

## 7. Other findings

MEDIUM 1. A badge-only correction can hide a published report. updateRelayText always re-runs the name and number check and sets the Relay hidden on a miss (write.ts:724 to 728). An owner who opens an old report to fix only its badge could take it off the site. It would also queue a needless Discord edit, since the card shows no badge. Give the badge its own small action that writes availability and nothing else, with requireAdmin, the enum check, and a refusal for a retracted Relay. RELAY_TEXT_EDIT stays as it is. The native-edit path in curate.ts still passes the fresh value through the check.

MEDIUM 2. The weekly Brief would keep some players on the injury list after they are back. Today a later "will start" post is stored as active and clears an earlier "out". After the fix it is none and clears nothing. Replaying each Tuesday-to-Tuesday period since September 8 gives 11 players who would now stay on the list. Some should (St. Brown, Jefferson). Some should not: Kyler Murray ("cleared concussion protocol, starts"), Michael Penix (named the starter), Joey Porter Jr. (season debut) and Kenneth Walker (full practice). Fix in buildInjuryTimelineDataset: practice_full clears an earlier out, doubtful or sidelined (not ir, pup, out_season or return_designated); and add a column later_report holding the headline of a newer Relay about the same player when it carries no status, so the writer sees it beside the row.

MEDIUM 3. Waiver targets would admit injured players. The list leaves out only players on the injury timeline (datasets.ts:976 on). Across the same periods 48 player rows leave the timeline, among them torn ACLs (Devin Bush, Stephen Carlson) and players carted off. Build the exclusion set separately: everyone on the timeline, plus every player whose newest Relay of kind injury in the period is not followed by active, no_designation, activated or practice_full. Update the waiver source note to say "players on the injury timeline or with an unresolved injury report".

MEDIUM 4. Raw values would show. injury-timeline.tsx:226 prints the stored word, so "out_season" would appear. The design covers this; it must also hold for editions already stored, with unknown words shown as they are.

MEDIUM 5. The "Week" chip is removed from every report without a game status. That is most in-season reports and goes further than the bug. Keep the plain "Week 16" chip on reports that have NO status badge. Show one combined chip for a game status, and only the status for every other badge. No information is lost that way except on the non-game badges, which is the point.

MEDIUM 6. The week can be the wrong one on Mondays. A week runs to Tuesday 9 AM Eastern, so a Monday post about next Sunday gets last week's number (amon-ra-st-brown-ribs-mnf-giants, posted Monday December 21 about week 16, is stored as week 15). Show the week in the badge only when the post was not made on a Monday before 6 PM or a Tuesday before 9 AM Eastern, through lib/datetime.ts. Otherwise show the status alone.

LOW 1. INJURED_AVAILABILITIES: without week_to_week it is out, doubtful, ir, pup, out_season, sidelined, return_designated.
LOW 2. The stat tile "Players ruled out or placed on IR" also counts out_season. Change the label to "Players ruled out, out for the season or placed on IR".
LOW 3. The evidence file must keep the typographic apostrophes as escapes, as drafted.
LOW 4. The admin select needs a real label, and its result must be announced in the manager's existing live region.

## 8. Fit with the tree, and the split

Uncommitted work by other batches is in lib/relays/write.ts, load.ts and threads.ts, lib/beacon-brief/curate.ts (about 300 changed lines), lib/brief-desk/datasets.ts, bundle.ts and their tests, app/admin/brief-desk/actions.ts, and injury-timeline.tsx. extract.ts, lib/relays/types.ts, relay-card.tsx and the relays manager are clean. Line numbers in the report match the tree. The builder must start after those batches are settled and must not revert them.

Split:
- Piece 1, the going-forward fix: 0430 (constraint), types, check, write path, card, admin badge control, Brief datasets, tests, and 0431 (prompt).
- Piece 2, the stored rows: the remove-only script with the fixed list. After piece 1 is live, and before the week 16 Brief is drafted (its run day is Tuesday, December 29).

Release order: 0430, deploy, 0431, script dry run, a person reads the list, script --apply, look at both reported pages.

## Required changes, in one list

1. Drop week_to_week and day_to_day: 10 new values, 22 in all with none. Remove their two prompt lines and add "A player called week to week or day to day is none".
2. Replace the check with the five removal rules in section 4. Add the listed sentences as tests.
3. Prompt in 0431, after the deploy, written with to_jsonb and #>>.
4. In the prompt, tighten three lines. activated: "the move has been made or is being made today. Not a plan, a hope or a date ahead." out_season: "the post states it as fact. Not when it is feared, believed, expected, likely or almost certain." practice_dnp: "for a practice that has taken place."
5. Badge correction as its own admin action, never through updateRelayText.
6. Injury timeline: practice_full clears, and later_report is added. Waiver exclusion set built separately.
7. Keep the "Week N" chip on reports with no badge; leave the week out of the badge in the Monday and early Tuesday window.
8. Script removes only, plus the 14 fixed rows above. Delete correctedAvailability.
9. Two pieces, in the release order above.

## Text the owner must see

New badge labels (10): No injury designation. Questionable to return. Did not practice. Limited in practice. Full practice. Activated to roster. Elevated from practice squad. Designated to return. Out for the season. Expected to miss time.

Unchanged labels: Out, Doubtful, Questionable, Active, Injured reserve, PUP list, Released, Signed, Traded, Suspended, Waived.

Combined form: "Out, Week 16" (also Doubtful, Questionable, Active, No injury designation).

Weekly Brief:
- Injury list note: "Players the period's Relays report as out, out for the season, expected to miss time, doubtful, on injured reserve, on PUP or designated to return, by their newest report. The status is from the report on the date shown." (the rest of the note stays)
- Waiver note: "excluding players on the injury timeline or with an unresolved injury report"
- Stat tile: "Players ruled out, out for the season or placed on IR"
- Column heading: "Later report"

Admin: "Status badge", "No badge".

St. Brown headline, by hand: "Lions listed WR Amon-Ra St. Brown as a non-participant in practice due to his rib injury."

Prompt: the wording in section 8 of the investigation with the changes in items 1 and 4.

## For the site owner to decide

1. Longer absences. When a report says a player is out for the season or will miss several weeks, the badge can say "Out for the season" or "Expected to miss time", or there can be no badge. My pick: show them. They were accurate and the weekly Brief relies on them.
2. Old reports. About 760 older reports show a status their source never stated. They can simply lose the badge, or a program can guess a better one, which was wrong about 1 time in 25. My pick: remove the badge, and set the right one by hand on the 14 recent reports.
3. A coach says a player "will not play Sunday" but the team has not listed him as out. The badge can say "Expected to miss time" or "Out". My pick: "Expected to miss time", because "Out" should mean the team's official status.

## Not checked

The live pages in a browser, a screen reader, and the teams' own sites. How often the new prompt picks the right word cannot be known until it runs; I recommend reading the first two days of badges after release.
