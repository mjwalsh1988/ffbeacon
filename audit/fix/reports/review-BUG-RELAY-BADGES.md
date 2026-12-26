# Review: BUG-RELAY-BADGES

Reviewed 2026-12-26. Selects and the script's dry run only. No source file or row was changed. `--apply` was never run.

## Verdict

FIX, THEN SHIP. The design, write path, migrations, card, admin action and Brief datasets are right, and both reported posts end up truthful. The evidence check still lets false badges through, and the script would leave at least 3 clearly false badges on published reports, or 7 counting the exempt list rows in finding 3.

Findings: 1 high, 3 medium, 5 low.

## Findings

### 1. HIGH. A game status that belongs to another player passes
lib/relays/availability-evidence.ts:102 (SOMEBODY_ELSE) and 215 (holds).

The primary player's name is only used for quoted posts. In the reporter's own text, any player's status counts for the Relay's player.

A stored, published case the script keeps:
- broncos-rule-out-harvey-waddle-questionable-chiefs, primary player RJ Harvey. Post: "Broncos ruled out RB RJ Harvey for Sunday's game vs. the Chiefs and are listing WR Jaylen Waddle as questionable." The badge stays "Questionable, Week 8". Harvey was ruled out.

Sentences that pass as "out":
- "Rams QB Matthew Stafford gets the start as Puka Nacua is ruled out."
- "Tyjae Spears is in line for a bigger role after the Titans ruled out Tony Pollard."
- "Tank Bigsby will start because Saquon Barkley is out for Sunday."
- "Jerome Ford gets the start, Quinshon Judkins has been ruled out."

Fix, two parts:
- Split the sentence into clauses (";", " while ", ", with ", " because ", " but ", " after the ", " as " before a capital, " and " before are/is/now/also). For out, doubtful, questionable and active, drop the badge when the clause naming the primary player carries a different game status and none of his clauses carries this one.
- Drop the badge when a clause carrying the status names no primary player and an earlier clause does, unless the clause's subject is "he".

I ran the first part on all 264 stored game badges the check keeps. It drops 2: Harvey (right) and jaguars-tuten-active-steelers (true: "who was listed as questionable ..., is active"). Do not count a status after "was listed as" as a different status, and Tuten should be kept. I did not run the second part, so check it against the stored rows before relying on it.

If the clause rule is not built, add Harvey to the script's fixed list with "none".

### 2. MEDIUM. Game statuses pass without an official designation for a game to come
lib/relays/availability-evidence.ts:131 to 147 and 223 to 243.

These pass and should not:
- out: "WR Chris Olave was out Wednesday with an illness." (a practice day)
- out: "WR Chris Olave is out today with an illness, coach says; practice resumes Thursday."
- out: "X-rays ruled out broken ribs for Lions WR Amon-Ra St. Brown." (the injury list at line 232 lacks "broken", "ribs" and similar)
- out: "Jerry Jones ruled out trading WR CeeDee Lamb."
- out: "The Browns ruled out Shedeur Sanders as the starter for Week 17."
- out: "Bills inactives: no surprises, James Cook is active."
- out: "WR Rome Odunze, inactive the past two games, is back today."
- out: "Rome Odunze, who was ruled out in Week 15, is expected to play Sunday."
- doubtful: "Nobody listed as doubtful for Dallas, though CeeDee Lamb sat out."
- doubtful: "A return this week is doubtful for Christian McCaffrey, Shanahan said."
- questionable: "A.J. Brown's future in Philadelphia is questionable."
- questionable: "Tee Higgins had a questionable offensive pass interference call."
- questionable: "49ers RB Christian McCaffrey, listed as questionable, is inactive."
- active: "Jets CB Sauce Gardner is active on social media again."
- questionable_return: "Mahomes was questionable to return but is back in the game."

Fix:
- out: remove "was", "tuesday" and "wednesday" from the "is out <day>" pattern (line 136). Drop when "illness", "personal" or "rest" follows "out today" with no game named. Replace the injury list at line 232 with: after "ruled out" allow only the end, "for", "of", "due", "with", "vs", "against", "tonight", "today", a day, or a name; and drop when "trad", "as the starter" or "broken" follows. Match "inactives" only when the player's name follows it.
- Past status: drop when "is back", "returned", "is expected to play" follows an "inactive" or "who was ruled out".
- questionable and doubtful: require "listed", "listing", "is", "are", "to questionable", or parentheses right before, and drop when the subject is "future", "return", "status" or "decision". Drop questionable when the same sentence says inactive, out or active.
- active: drop before "on social media", "for the first time in practice", "in trade".
- Add "nobody", "no one", "none", "no surprises" and "no intention" to DOUBT.

### 3. MEDIUM. The older roster words are matched too loosely, and false ones stay after the script
lib/relays/availability-evidence.ts:170 to 174.

Kept by the script on published reports:
- cardinals-trade-marvin-harrison-jr: "Traded". The post says he "is on the verge of being dealt".
- rams-release-mevis-sign-grupe-jets: "Signed", primary player Harrison Mevis, who was released.
- "Suspended" on four reports that only place a player on the commissioner exempt list, which is not a suspension: josh-jacobs-commissioner-exempt-list, broncos-jonathon-cooper-commissioner-exempt-list, seahawks-cb-terrion-arnold-commissioners-exempt-list, packers-josh-jacobs-commissioner-exempt-list. A fifth, josh-jacobs-commissioner-exempt-time-suspension, passes on the word "suspension" while its headline speaks of "any potential suspension".

Sentences that pass:
- traded: "The Bengals have no intention of trading Tee Higgins." "Raiders are shopping Maxx Crosby in trade talks." "Steelers have a great deal of confidence in Will Howard."
- signed: "Bengals and Ja'Marr Chase are in contract talks." "Trey Hendrickson says no contract extension is close."
- released: "The team released its injury report; Bijan Robinson is limited." "Falcons RB has a cut on his hand." "WR will be a free agent in March."
- waived: "The NFL waived a fine for Lamb." suspended: "Rashee Rice's suspension appeal will be heard Tuesday."

Fix: match the act, not the noun. Drop on "talks", "verge", "shopping", "no intention", "potential suspension" and "appeal will". Remove /exempt/ from suspended. Remove bare /deal/, /contract/, /extension/, /\bcut\b/ and "free agent" without "now" or "cleared waivers". Require a name or position after "release" or "waive". Rerun the dry run and read what else it removes: some true trades are worded "Trade terms" or "Compensation".

### 4. MEDIUM. The new values also pass on sentences about something else
lib/relays/availability-evidence.ts:108 to 127, 157 to 162, 181 to 193.

- activated: "Commanders are activating the 21-day window for RB Austin Ekeler." "Cowboys activated the fifth-year option on DE." "Browns have three days left before they must activate Quinshon Judkins."
- elevated: "Rookie RB's play has elevated the QB position." "Bucs elevated CB and signed a WR to the practice squad."
- practice_dnp: "Josh Jacobs missed practice last week but is back today." "Josh Jacobs returned after missing practice Wednesday." "Chiefs did not practice today."
- practice_full: "The Bears held a full practice today."
- practice_limited: "Bears RB D'Andre Swift had limited work Sunday, 6 carries."
- sidelined: "Colts starter will miss practice Wednesday." (the reported bug in another form) "Mike Evans was expected to miss a month but returned today." "Tyreek Hill will not play for another team this year, agent says."
- ir: "Miami signed WR to replace Tyreek Hill, who went on injured reserve."
- no_designation: "Panthers WR Tetairoa McMillan has no injury status update from the team."

Fix: no "option" or "window" after activate; add "must" and "before" to AHEAD for it; no "position" or "play has" for elevated; apply the "last week" and "returned", "is back" drops to every practice value and sidelined; drop "full practice" after "held", "hold" or "first"; drop "limited work" with "carries" or "snaps"; no "practice" after "will miss" or "expected to miss"; "replac" to count after the match too; no "update" after "status".

Add the sentences in findings 1 to 4 to availability-evidence.test.ts.

### 5. LOW. The badge panel stays open beside a button that can hide the report
components/admin/brief-desk/relays-manager.tsx:671.

After "Save badge" succeeds the panel stays open. The stored badge now equals the chosen one, so pressing "Save and publish if grounded" next runs the full text edit. That can hide a published report or publish a hidden one. Fix: close the panel when the badge was saved, as a text save does.

### 6. LOW. The script leaves an untracked file
scripts/fix-relay-status-badges.ts:163. data/relay-status-badges/ is not in .gitignore. After `--apply` the tree is not clean, which the owner asked for. Commit the backup file or ignore the folder.

### 7. LOW. A lost season can be marked "season_ending: no"
lib/brief-desk/datasets.ts:741. season_ending comes from the timeline text alone. A Relay with availability out_season and no timeline text gives a row with "Out for the season", season_ending "no" and no_timeline "yes", and the Brief writer reads all three. Fix: "yes" when availability is out_season, with no expected return week.

### 8. LOW. A native edit of the source post replaces the owner's own badge
lib/relays/write.ts:757. The file header says the owner's choice "is kept as chosen". An edit to the source post writes the fresh value over it. That is reasonable because the post changed, but the comment should say so.

### 9. LOW. Running the script again undoes later choices
scripts/fix-relay-status-badges.ts:124 to 138. A second run is idempotent, but once the owner sets badges in admin it removes any the post does not state and puts the 14 fixed rows back. The header says the first half. It should say to run it once only.

## 838 against 767

The numbers count different things. 767 was the older rules, which gave 308 rows a new value and cleared 459. The approved script only removes. By the older rules a remove-only run is 763 rows, and the review expected about 20 more, so about 783.

This run is 824 removals and 14 hand-set rows. Counting every row whose stored word is not supported, against 763 (hand-set rows included):
- signed 23 against 7, out 317 against 301, traded 13 against 0, questionable 103 against 91
- ir 25 against 19, suspended 6 against 2, doubtful 5 against 2, waived 2 against 0
- released 5 against 4, pup 7 against 6, active 332 against 331

That is 838 against 763, 75 more. About half are roster words (signed, traded, ir, suspended, waived, released, pup). The doubt words and the short-text rule for quoted posts now apply to them as well. Many of the removed trades and signings are true; that is the accepted direction.

## Script

- Dry run repeated: 1,605 badges, 838 changes, 828 published. Same as the build report.
- I read 56 published rows it would change and 346 published rows it would keep: all 263 game badges (167 out, 96 active, questionable and doubtful) and 83 of the 494 roster badges, plus a word search over the rest of the roster badges. My clause test ran on all 264 kept game badges, one of them unpublished.
- No change assigns a value by rule. Only the 14 hand-set rows get one. I read all 14 source posts and each value is right.
- Wrongly kept: Harvey (finding 1), Harrison, Mevis and the exempt list rows (finding 3). Two more are doubtful: commanders-sign-dj-humphries-tunsil-triceps ("Signed" is about Humphries, the linked player is Tunsil) and shaheed-jones-jr-out-seahawks (Shaheed "will not return", the word "out" is about Jones).
- St. Brown becomes "Did not practice" and Love "Activated to roster", neither with a week. The St. Brown headline still says "ruled out of practice" until the owner changes it by hand; his facts are right.
- Safe: idempotent, prints every row and the counts before writing, pages by 1,000 ordered by id, stops when the count differs, matches the old value on each update, and writes only `availability`. There are no triggers on relays, so nothing reaches Discord, email, feeds, updated_at or public_since.
- Caches: none by hand. The home page and /brief/[slug] refresh in 5 minutes, relay pages are read per request. The XML feeds do not carry the badge.

## Confirmed

- Write path: every writeRelay goes through assessRelay, which runs the check in code with either prompt. An unknown word from the model becomes "none". New code before 0431 is safe; old rows and old values still draw; old code shows no badge for a new value.
- 0430: the live constraint is the old list, no stored value is outside the new one, and no null exists. Safe before the deploy with the old code.
- 0431: the live prompt is a JSON string and holds each replaced sentence once. The new text is identical to lib/relays/extract.ts. It raises when the wording is missing. The row stays editable in admin. Neither file needs a policy change.
- lib/database.types.ts needs no regeneration for either file; a check constraint is not in it.
- Card: one badge, one text node, the week only with a game status, the plain week chip only with no badge, the word itself and not color.
- Discord text, emails, RSS, share images, structured data and the player profile loader's own query do not read the badge. The feeds, archives and home grid use the same card.
- Brief: a full practice or an activation takes a player off the list, practice and in-game notes do not, and unresolved injuries stay out of the waiver targets. The return planner reads only the return week. "Reported" goes through lib/datetime.ts. Old editions draw: known words get a label, unknown ones show as stored, and missing columns are left out.
- Admin: the select has a real label and help text, 44 px buttons, results announced in the live region. saveRelayBadge checks the admin first, then the id and the value against the list. It writes one column and refuses a retracted Relay.

## Evidence check, my sentences

94 sentences, 82 of which should give no badge. 53 of the 82 passed. They were written to tempt it, and a false badge also needs the model to pick the wrong word, so this is not a rate on live posts. On real posts it does far better: of the 263 kept published game badges I read, 1 is false (Harvey) and 1 is doubtful (Shaheed). The other wrong rows are roster badges.

## Checks run

- npm run typecheck: clean.
- eslint on the changed files, --max-warnings 0: clean.
- vitest on the eight named folders, default reporter: 55 files, 988 tests passed. The build report's 1,354 also covered lib/league-relay and more.

## Not checked

- A browser, a screen reader, npm run build, the full suite.
- The migrations and `--apply` were not run, not even rolled back.
- How often the model picks the right word with the new prompt.
